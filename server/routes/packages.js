const express = require('express');
const mongoose = require('mongoose');
const Package = require('../models/Package');
const { auth, optionalAuth } = require('../middleware/auth');
const { checkAvailability, dayNumber } = require('../utils/availability');
const { calculateTripPricing, parseStartDate } = require('../utils/pricing');
const { sendBookingRequestEmails, sendCustomerCancellationNotice, BOOKING_EMAIL_POPULATE } = require('../utils/bookingEmails');
const { amountPaid, ensureInvoiceNumber, invoiceFileName } = require('../utils/payments');
const { invoicePdf } = require('../utils/invoice');
const { getSettings } = require('../utils/settings');
const { rateLimit } = require('../utils/rateLimit');
const { attributionFrom } = require('../utils/attribution');
const {
  requestExpiry, guestContact, accountContact, forCustomer, cleanSpecialRequests, guestRequestLimits
} = require('../utils/bookingRequest');

const router = express.Router();

// Online payment is switched off. A customer sends a booking *request*; the team confirms
// it by phone/WhatsApp and collects payment offline (UPI / cash on arrival).

const POPULATE_FULL = [
  { path: 'tourPackageId', select: 'title duration image' },
  { path: 'stayId' },
  { path: 'transportationId' },
  { path: 'sightseeingIds' },
  { path: 'sightseeingSchedule.sightseeing', select: 'name duration images pricePerPerson location' }
];

// The only trip fields a customer may set. Prices, status, payment and owner are server-side.
const tripInput = (body) => ({
  stayId: body.stayId || undefined,
  numberOfRooms: body.numberOfRooms,
  transportationId: body.transportationId || undefined,
  vehicleCount: body.vehicleCount,
  sightseeingIds: body.sightseeingIds,
  sightseeingSchedule: body.sightseeingSchedule,
  numberOfPeople: body.numberOfPeople,
  checkInDate: body.checkInDate,
  checkOutDate: body.checkOutDate,
  airportPickup: Boolean(body.airportPickup),
  airportTransferDetails: body.airportTransferDetails,
  requireTransferTimes: true
});

const findOwnBooking = (req, extra = {}) => {
  if (!mongoose.isValidObjectId(req.params.id)) return null;
  return Package.findOne({ _id: req.params.id, userId: req.user._id, ...extra });
};

const availabilityFor = (trip, excludePackageId) => checkAvailability({
  stayId: trip.stayId,
  numberOfRooms: trip.numberOfRooms,
  transportationId: trip.transportationId,
  vehicleCount: trip.vehicleCount,
  schedule: trip.sightseeingSchedule,
  checkInDate: trip.checkInDate,
  checkOutDate: trip.checkOutDate,
  numberOfPeople: trip.numberOfPeople,
  excludePackageId
});

// Saves a custom trip as a draft. The client sends it as a request right after (PUT /:id/book).
router.post('/create', auth,
  rateLimit({ name: 'trip-create', windowMs: 60 * 60 * 1000, max: 40, key: (req) => String(req.user._id) }),
  async (req, res) => {
    const trip = await calculateTripPricing(tripInput(req.body));

    const availability = await availabilityFor(trip);
    if (!availability.available) {
      return res.status(400).json({ message: availability.message });
    }

    const booking = await Package.create({
      ...trip,
      userId: req.user._id,
      specialRequests: cleanSpecialRequests(req.body.specialRequests),
      status: 'draft',
      source: 'website'
    });

    res.status(201).json({ message: 'Trip saved', package: forCustomer(booking) });
  });


// Sends a trip as a booking request in one step, with or without an account. This is how
// single items are requested (just a stay, just a jeep safari, just a scooter) and how
// visitors without an account send a custom trip. Guests give a name and phone number;
// their request holds rooms for at most a day.
router.post('/request', optionalAuth, ...guestRequestLimits,
  rateLimit({ name: 'trip-create', windowMs: 60 * 60 * 1000, max: 40, key: (req) => (req.user ? String(req.user._id) : '') }),
  async (req, res) => {
    const guest = req.user ? null : guestContact(req.body.customer);
    const trip = await calculateTripPricing(tripInput(req.body));

    const availability = await availabilityFor(trip);
    if (!availability.available) {
      return res.status(400).json({ message: availability.message });
    }

    const customer = guest || await accountContact(req.user, req.body.phone);
    const booking = await Package.create({
      ...trip,
      userId: req.user?._id,
      customer,
      source: 'website',
      ...attributionFrom(req.body.attribution),
      specialRequests: cleanSpecialRequests(req.body.specialRequests),
      status: 'booked',
      requestExpiresAt: await requestExpiry({ guest: !req.user }),
      paymentStatus: 'pending'
    });

    await sendBookingRequestEmails(booking._id);
    res.status(201).json({ message: 'Booking request sent', package: forCustomer(await booking.populate(POPULATE_FULL)) });
  });


// Sends a saved (draft) trip to the team as a booking request and emails both sides.
router.put('/:id/book', auth, async (req, res) => {
  const booking = await findOwnBooking(req);
  if (!booking) return res.status(404).json({ message: 'Booking not found' });
  if (booking.status !== 'draft') {
    return res.status(400).json({ message: 'This booking request has already been sent.' });
  }

  parseStartDate(booking.checkInDate);
  const customer = await accountContact(req.user, req.body?.phone);

  const availability = await availabilityFor(booking, booking._id);
  if (!availability.available) {
    return res.status(400).json({ message: availability.message });
  }

  // Atomic, so a double-click can't send the request (and the emails) twice.
  const requested = await Package.findOneAndUpdate(
    { _id: booking._id, status: 'draft' },
    {
      status: 'booked',
      requestExpiresAt: await requestExpiry(),
      customer,
      ...attributionFrom(req.body?.attribution)
    },
    { returnDocument: 'after' }
  );
  if (!requested) {
    return res.status(400).json({ message: 'This booking request has already been sent.' });
  }

  await sendBookingRequestEmails(requested._id);
  res.json({ message: 'Booking request sent', package: requested });
});


router.get('/my-packages', auth, async (req, res) => {
  const packages = await Package.find({ userId: req.user._id })
    .populate('tourPackageId', 'title duration image')
    .populate('stayId', 'name category pricePerNight location images')
    .populate('transportationId', 'name type pricePerDay images')
    .populate('sightseeingIds', 'name pricePerPerson location images')
    .sort({ createdAt: -1 });

  res.json(packages);
});


// The customer's invoice (PDF), once the team has recorded a payment.
router.get('/:id/invoice', auth, async (req, res) => {
  const query = findOwnBooking(req);
  const booking = query && await query.populate(BOOKING_EMAIL_POPULATE);
  if (!booking) return res.status(404).json({ message: 'Booking not found' });
  if (amountPaid(booking) <= 0) return res.status(404).json({ message: 'Your invoice is ready once we have received a payment.' });
  await ensureInvoiceNumber(booking);
  const pdf = await invoicePdf(booking, await getSettings());
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `attachment; filename="${invoiceFileName(booking)}"`,
    'Cache-Control': 'private, no-store'
  });
  res.send(pdf);
});


router.get('/:id', auth, async (req, res) => {
  const query = findOwnBooking(req);
  const booking = query && await query.populate(POPULATE_FULL);
  if (!booking) return res.status(404).json({ message: 'Booking not found' });
  res.json(booking);
});


// Edits a draft. Anything not sent keeps its saved value; prices are always recalculated.
router.put('/:id', auth, async (req, res) => {
  const booking = await findOwnBooking(req, { status: 'draft' });
  if (!booking) {
    return res.status(404).json({ message: 'Booking not found or it can no longer be changed' });
  }

  const body = req.body || {};
  const trip = await calculateTripPricing({
    stayId: 'stayId' in body ? body.stayId || undefined : booking.stayId,
    numberOfRooms: body.numberOfRooms ?? (booking.numberOfRooms || undefined),
    transportationId: 'transportationId' in body ? body.transportationId || undefined : booking.transportationId,
    vehicleCount: body.vehicleCount ?? booking.vehicleCount,
    sightseeingSchedule: body.sightseeingSchedule ?? (body.sightseeingIds ? undefined : booking.sightseeingSchedule),
    sightseeingIds: body.sightseeingIds ?? booking.sightseeingIds,
    numberOfPeople: body.numberOfPeople ?? booking.numberOfPeople,
    checkInDate: body.checkInDate ?? booking.checkInDate,
    checkOutDate: body.checkOutDate ?? booking.checkOutDate,
    airportPickup: body.airportPickup ?? booking.airportPickup,
    airportTransferDetails: body.airportTransferDetails ?? booking.airportTransferDetails,
    requireTransferTimes: true
  });

  const availability = await availabilityFor(trip, booking._id);
  if (!availability.available) {
    return res.status(400).json({ message: availability.message });
  }

  booking.set({
    ...trip,
    specialRequests: 'specialRequests' in body ? cleanSpecialRequests(body.specialRequests) : booking.specialRequests
  });
  await booking.save();

  res.json({ message: 'Trip updated', package: forCustomer(booking) });
});


// Customers can cancel a request any time, and a confirmed trip until the check-in day.
router.put('/:id/cancel', auth, async (req, res) => {
  const booking = await findOwnBooking(req);
  if (!booking) return res.status(404).json({ message: 'Booking not found' });

  if (booking.status === 'completed' || booking.status === 'cancelled') {
    return res.status(400).json({ message: 'This booking can no longer be cancelled.' });
  }
  if (booking.status === 'confirmed' && dayNumber(new Date()) >= dayNumber(booking.checkInDate)) {
    return res.status(400).json({ message: 'Your trip has already started. Please call or WhatsApp us to make changes.' });
  }

  const teamWasHoldingIt = booking.status === 'booked' || booking.status === 'confirmed';
  booking.status = 'cancelled';
  booking.cancelledBy = 'customer';
  booking.cancelledAt = new Date();
  await booking.save();

  if (teamWasHoldingIt) {
    await sendCustomerCancellationNotice(booking._id);
  }

  res.json({ message: 'Booking cancelled' });
});


// Removes an unsent draft or a cancelled booking from the customer's list.
router.delete('/:id', auth, async (req, res) => {
  const booking = await findOwnBooking(req);
  if (!booking) return res.status(404).json({ message: 'Booking not found' });

  if (!['draft', 'cancelled'].includes(booking.status)) {
    return res.status(400).json({ message: 'Only unsent or cancelled bookings can be removed.' });
  }
  await Package.deleteOne({ _id: booking._id });
  res.json({ message: 'Booking removed' });
});

module.exports = router;
