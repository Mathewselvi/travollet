const express = require('express');
const mongoose = require('mongoose');
const { optionalAuth } = require('../middleware/auth');
const TourPackage = require('../models/TourPackage');
const Package = require('../models/Package');
const { parseGuestCount, parseStartDate } = require('../utils/pricing');
const { planPackage } = require('../utils/packagePlan');
const { sendBookingRequestEmails } = require('../utils/bookingEmails');
const { attributionFrom } = require('../utils/attribution');
const {
  requestExpiry, guestContact, accountContact, tourPackageCosts, forCustomer, cleanSpecialRequests, guestRequestLimits
} = require('../utils/bookingRequest');
const { publicStay, publicActivity, publicVehicle } = require('../utils/catalog');
const { autoAskOwner } = require('../utils/ownerEmails');

const router = express.Router();

const GROUPS = ['couple', 'family', 'friends', 'solo'];

const populatePackage = (query) => query
  .populate('stayId')
  .populate('transportationId')
  .populate('sightseeingIds');

// A package as guests see it: its stay, vehicle and experiences through the public lists of fields.
const publicPackage = (doc) => {
  const pkg = doc && typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  if (pkg.stayId && typeof pkg.stayId === 'object') pkg.stayId = publicStay(pkg.stayId);
  if (pkg.transportationId && typeof pkg.transportationId === 'object') pkg.transportationId = publicVehicle(pkg.transportationId);
  if (Array.isArray(pkg.sightseeingIds)) {
    pkg.sightseeingIds = pkg.sightseeingIds.map((a) => (a && typeof a === 'object' ? publicActivity(a) : a));
  }
  delete pkg.costPerPerson;
  return pkg;
};

const optionalGuests = (value) => {
  const guests = Number(value);
  return Number.isInteger(guests) && guests >= 1 && guests <= 50 ? guests : null;
};

const optionalStart = (value) => {
  if (!value) return null;
  try {
    return parseStartDate(value);
  } catch {
    return null;
  }
};


// Active packages. With ?checkIn=YYYY-MM-DD&guests=N each package also gets its total price
// and whether it is available on that date. ?for=couple|family|friends|solo lists matches first.
router.get('/', async (req, res) => {
  const packages = await populatePackage(TourPackage.find({ isActive: true }).sort({ createdAt: -1 })).lean();
  const guests = optionalGuests(req.query.guests);
  const start = optionalStart(req.query.checkIn);
  const group = GROUPS.includes(req.query.for) ? req.query.for : null;

  const results = await Promise.all(packages.map(async (pkg) => {
    const result = { ...publicPackage(pkg), matchesGroup: group ? (pkg.suitableFor || []).includes(group) : true };
    if (guests) result.totalPrice = pkg.price * guests;
    if (guests && start) {
      const plan = await planPackage(pkg, start, guests);
      result.availability = { available: plan.available, message: plan.message || '' };
    }
    return result;
  }));

  results.sort((a, b) => Number(b.matchesGroup) - Number(a.matchesGroup));
  res.json(results);
});


router.get('/:id', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Package not found' });
  const tourPackage = await populatePackage(TourPackage.findOne({ _id: req.params.id, isActive: true }));
  if (!tourPackage) return res.status(404).json({ message: 'Package not found' });
  res.json(publicPackage(tourPackage));
});


// Is this package available on a date for N travellers? Used live on the package page.
router.get('/:id/availability', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Package not found' });
  const tourPackage = await populatePackage(TourPackage.findOne({ _id: req.params.id, isActive: true }));
  if (!tourPackage) return res.status(404).json({ message: 'Package not found' });

  const guests = parseGuestCount(req.query.guests);
  const start = parseStartDate(req.query.checkIn);
  const plan = await planPackage(tourPackage, start, guests);
  res.json({
    available: plan.available,
    message: plan.message || '',
    checkInDate: plan.checkInDate,
    checkOutDate: plan.checkOutDate,
    rooms: plan.rooms,
    totalPrice: plan.totalPrice
  });
});


// Request a tour package, with or without an account. No online payment: it becomes a
// request ('booked') that holds the rooms until the team confirms it or the hold time passes.
// Both sides get an email. Guests give a name and phone; their request holds for at most a day.
router.post('/:id/book', optionalAuth, ...guestRequestLimits, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Tour Package not found' });
  const guest = req.user ? null : guestContact(req.body.customer);
  const guests = parseGuestCount(req.body.numberOfPeople);
  const start = parseStartDate(req.body.checkInDate);

  const tourPackage = await populatePackage(TourPackage.findOne({ _id: req.params.id, isActive: true }));
  if (!tourPackage) return res.status(404).json({ message: 'This package is not available right now.' });

  const plan = await planPackage(tourPackage, start, guests);
  if (!plan.available) return res.status(400).json({ message: plan.message });

  const customer = guest || await accountContact(req.user, req.body.phone);
  const total = tourPackage.price * guests;
  const { costTotal, stayCost, vehicleCost } = await tourPackageCosts(tourPackage._id, plan, guests);
  const booking = await Package.create({
    userId: req.user?._id,
    customer,
    source: 'website',
    ...attributionFrom(req.body.attribution),
    tourPackageId: tourPackage._id,
    stayId: tourPackage.stayId._id,
    transportationId: tourPackage.transportationId?._id,
    sightseeingIds: tourPackage.sightseeingIds.map((s) => s._id),
    sightseeingSchedule: plan.schedule,
    numberOfPeople: guests,
    roomTypeId: plan.roomTypeId,
    roomTypeName: plan.roomTypeName,
    numberOfRooms: plan.rooms,
    numberOfDays: tourPackage.duration.days,
    checkInDate: plan.checkInDate,
    checkOutDate: plan.checkOutDate,
    pricing: {
      stayTotal: total, // the package price is all-inclusive, so it is recorded against the stay
      transportationTotal: 0,
      sightseeingTotal: 0,
      airportTransfer: 0,
      grandTotal: total
    },
    costTotal: costTotal ?? undefined,
    stayCost: stayCost ?? undefined,
    vehicleCost: vehicleCost ?? undefined,
    specialRequests: cleanSpecialRequests(req.body.specialRequests),
    status: 'booked',
    requestExpiresAt: await requestExpiry({ guest: !req.user }),
    paymentStatus: 'pending'
  });

  await sendBookingRequestEmails(booking._id);
  await autoAskOwner(booking._id);
  const saved = forCustomer(booking);
  res.status(201).json({ ...saved, tourPackageId: { _id: tourPackage._id, title: tourPackage.title, duration: tourPackage.duration, image: tourPackage.image } });
});

module.exports = router;
