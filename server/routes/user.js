const express = require('express');
const mongoose = require('mongoose');
const Stay = require('../models/Stay');
const Transportation = require('../models/Transportation');
const Sightseeing = require('../models/Sightseeing');
const Destination = require('../models/Destination');
const AirportTransfer = require('../models/AirportTransfer');
const { calculateTripPricing, parseStayDates, parseGuestCount } = require('../utils/pricing');
const {
  freeRoomsByStay, freeVehicles, activityLoad, dayNumber, dayToDate
} = require('../utils/availability');
const { rateLimit } = require('../utils/rateLimit');

const router = express.Router();

const CATEGORIES = ['basic', 'premium', 'luxury'];

// Optional ?checkIn&checkOut on listing pages. Bad or missing dates just mean "no date filter".
const optionalDates = (query) => {
  if (!query.checkIn || !query.checkOut) return null;
  try {
    return parseStayDates(query.checkIn, query.checkOut);
  } catch {
    return null;
  }
};

const optionalGuests = (value) => {
  try {
    return parseGuestCount(value);
  } catch {
    return 1;
  }
};

const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const findActiveById = async (Model, id, res, label) => {
  if (!mongoose.isValidObjectId(id)) {
    res.status(404).json({ message: `${label} not found` });
    return null;
  }
  const doc = await Model.findOne({ _id: id, isActive: true });
  if (!doc) res.status(404).json({ message: `${label} not found` });
  return doc;
};


// Stays in a category ('all' for every category). With dates, each stay gets `freeRooms` and
// `roomsNeeded` for the travellers, and stays that can't fit the group are left out.
router.get('/stays/:category', async (req, res) => {
  const { category } = req.params;
  if (category !== 'all' && !CATEGORIES.includes(category)) {
    return res.status(400).json({ message: 'Invalid category' });
  }

  const filter = { isActive: true, ...(category === 'all' ? {} : { category }) };
  const stays = await Stay.find(filter).sort({ pricePerNight: 1 }).lean();
  const guests = optionalGuests(req.query.guests);
  const dates = optionalDates(req.query);

  const withRooms = stays.map((stay) => ({
    ...stay,
    roomsNeeded: Math.ceil(guests / Math.max(1, stay.maxOccupancy || 1))
  }));
  if (!dates) return res.json(withRooms);

  const free = await freeRoomsByStay(stays, dates.start, dates.end);
  res.json(withRooms
    .map((stay) => ({ ...stay, freeRooms: free[stay._id] }))
    .filter((stay) => stay.freeRooms >= stay.roomsNeeded));
});


// Lowest price and number of stays per category, for honest "from ₹…" labels.
router.get('/stay-categories', async (req, res) => {
  const rows = await Stay.aggregate([
    { $match: { isActive: true } },
    { $group: { _id: '$category', count: { $sum: 1 }, minPrice: { $min: '$pricePerNight' }, maxPrice: { $max: '$pricePerNight' } } }
  ]);
  res.json(CATEGORIES.map((category) => {
    const row = rows.find((r) => r._id === category);
    return { category, count: row?.count || 0, minPrice: row?.minPrice ?? null, maxPrice: row?.maxPrice ?? null };
  }));
});


router.get('/transportation', async (req, res) => {
  const vehicles = await Transportation.find({ isActive: true }).sort({ pricePerDay: 1 }).lean();
  const dates = optionalDates(req.query);
  if (!dates) return res.json(vehicles);

  const free = await freeVehicles(vehicles, dates.start, dates.end);
  res.json(vehicles.map((v) => ({ ...v, freeCount: free[v._id] })).filter((v) => v.freeCount > 0));
});


// Experiences. With dates, each one gets `availableDays` (YYYY-MM-DD, check-in to check-out)
// that still have room for the travellers; experiences with no free day are left out.
router.get('/sightseeing', async (req, res) => {
  const activities = await Sightseeing.find({ isActive: true }).sort({ pricePerPerson: 1 }).lean();
  const dates = optionalDates(req.query);
  if (!dates) return res.json(activities);

  const guests = optionalGuests(req.query.guests);
  const firstDay = dayNumber(dates.start);
  const lastDay = dayNumber(dates.end);
  const load = await activityLoad(activities.map((a) => a._id), firstDay, lastDay);

  const result = [];
  for (const activity of activities) {
    const blocked = new Set((activity.unavailableDates || []).map(dayNumber));
    const capacity = activity.maxSlotsPerDay || 50;
    const availableDays = [];
    for (let day = firstDay; day <= lastDay; day += 1) {
      if (blocked.has(day)) continue;
      if ((load.get(`${activity._id}:${day}`) || 0) + guests > capacity) continue;
      availableDays.push(dayToDate(day).toISOString().slice(0, 10));
    }
    if (availableDays.length) result.push({ ...activity, availableDays });
  }
  res.json(result);
});


router.get('/destinations', async (req, res) => {
  const destinations = await Destination.find({ isActive: true }).sort({ createdAt: -1 });
  res.json(destinations);
});


// One destination plus experiences that take place there.
router.get('/destinations/:id', async (req, res) => {
  const destination = await findActiveById(Destination, req.params.id, res, 'Destination');
  if (!destination) return;
  const pattern = new RegExp(escapeRegex(destination.name), 'i');
  const experiences = await Sightseeing.find({
    isActive: true,
    $or: [{ location: pattern }, { name: pattern }, { description: pattern }]
  }).limit(6);
  res.json({ destination, experiences });
});


router.get('/stays/details/:id', async (req, res) => {
  const stay = await findActiveById(Stay, req.params.id, res, 'Stay');
  if (stay) res.json(stay);
});


router.get('/transportation/details/:id', async (req, res) => {
  const vehicle = await findActiveById(Transportation, req.params.id, res, 'Transportation');
  if (vehicle) res.json(vehicle);
});


router.get('/sightseeing/details/:id', async (req, res) => {
  const activity = await findActiveById(Sightseeing, req.params.id, res, 'Experience');
  if (activity) res.json(activity);
});


// Live price preview for the Customize page and the single-item request form. Same
// calculation as booking, so the preview always matches what is saved. Every part is
// optional, but at least one must be chosen. Never returns our buying price.
router.post('/calculate-price',
  rateLimit({ name: 'price', windowMs: 60 * 1000, max: 120 }),
  async (req, res) => {
    const trip = await calculateTripPricing({
      stayId: req.body.stayId || undefined,
      numberOfRooms: req.body.numberOfRooms,
      transportationId: req.body.transportationId || undefined,
      vehicleCount: req.body.vehicleCount,
      sightseeingIds: req.body.sightseeingIds,
      sightseeingSchedule: req.body.sightseeingSchedule,
      numberOfPeople: req.body.numberOfPeople,
      checkInDate: req.body.checkInDate,
      checkOutDate: req.body.checkOutDate,
      airportPickup: Boolean(req.body.airportPickup),
      airportTransferDetails: req.body.airportTransferDetails
    });

    res.json({
      pricing: trip.pricing,
      numberOfNights: trip.numberOfDays,
      numberOfRooms: trip.numberOfRooms,
      vehicleCount: trip.vehicleCount
    });
  });


router.get('/airport-transfers', async (req, res) => {
  const transfers = await AirportTransfer.find({ isActive: true }).sort({ price: 1 });
  res.json(transfers);
});

module.exports = router;
