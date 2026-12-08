const express = require('express');
const mongoose = require('mongoose');
const { adminAuth } = require('../middleware/auth');
const Stay = require('../models/Stay');
const Transportation = require('../models/Transportation');
const Sightseeing = require('../models/Sightseeing');
const Destination = require('../models/Destination');
const AirportTransfer = require('../models/AirportTransfer');
const TourPackage = require('../models/TourPackage');
const Package = require('../models/Package');
const User = require('../models/User');
const Settings = require('../models/Settings');
const Enquiry = require('../models/Enquiry');
const Subscriber = require('../models/Subscriber');
const Message = require('../models/Message');
const { cloudinary, UPLOAD_FOLDER, ALLOWED_FORMATS, VIDEO_FORMATS, VIDEO_EAGER } = require('../config/cloudinary');
const {
  checkAvailability, scheduleOf, dayNumber, dayToDate, DAY_MS, expiredRequestFilter
} = require('../utils/availability');
const {
  calculateTripPricing, parseGuestCount, parseStartDate, BookingInputError
} = require('../utils/pricing');
const { planPackage } = require('../utils/packagePlan');
const {
  loadBooking, contactOf, sendBookingConfirmedEmail, sendBookingCancelledEmail, sendTripCompletedEmail, sendRefundEmail,
  sendPaymentReceivedEmail
} = require('../utils/bookingEmails');
const {
  METHOD_LABELS, round2, indianDay, amountPaid, balanceDue, parsePaidOn, parseAmount, ensureInvoiceNumber, invoiceFileName
} = require('../utils/payments');
const { invoicePdf } = require('../utils/invoice');
const { lastDailyRun } = require('../utils/dailyEmails');
const { normalisePhone } = require('../utils/phone');
const { getSettings, clearSettingsCache } = require('../utils/settings');
const { channelFrom, CHANNELS } = require('../utils/attribution');
const { requestExpiry, tourPackageCost, EMAIL_PATTERN } = require('../utils/bookingRequest');
const { emailStatus, deliverEmail } = require('../utils/emailService');
const { emailLayout, escapeHtml, formatMoney } = require('../utils/emailTemplates');
const { adminEmails, googleClientId } = require('../utils/authConfig');
const { getClientUrl } = require('../utils/clientUrl');
const { rateLimit } = require('../utils/rateLimit');

const router = express.Router();
router.use(adminAuth);

const isId = (value) => mongoose.isValidObjectId(String(value || ''));
const notFound = (res, label) => res.status(404).json({ message: `${label} not found` });

// ---------------------------------------------------------------------------------------
// Catalog CRUD. Each resource lists the fields an admin may set; anything else in the
// request is ignored. Items still used by bookings or packages are hidden, not deleted,
// so old bookings never lose their stay/vehicle/activity.
// ---------------------------------------------------------------------------------------

const pick = (body, fields, refFields = []) => {
  const data = {};
  for (const field of fields) {
    if (!(field in body)) continue;
    let value = body[field];
    if (refFields.includes(field) && (value === '' || value === undefined)) value = null;
    data[field] = value;
  }
  return data;
};

const RESOURCES = [
  {
    path: 'stays',
    Model: Stay,
    label: 'Stay',
    sort: { createdAt: -1 },
    select: '+costPerNight',
    fields: ['name', 'category', 'pricePerNight', 'costPerNight', 'maxOccupancy', 'amenities', 'images', 'location', 'description', 'isActive', 'totalRooms', 'unavailableDates'],
    inUse: (id) => Package.exists({ stayId: id }).then((p) => p || TourPackage.exists({ stayId: id }))
  },
  {
    path: 'transportation',
    Model: Transportation,
    label: 'Vehicle',
    sort: { createdAt: -1 },
    select: '+costPerDay',
    fields: ['type', 'name', 'pricePerDay', 'costPerDay', 'description', 'features', 'images', 'isActive', 'totalQuantity', 'unavailableDates'],
    inUse: (id) => Package.exists({ transportationId: id }).then((p) => p || TourPackage.exists({ transportationId: id }))
  },
  {
    path: 'sightseeing',
    Model: Sightseeing,
    label: 'Experience',
    sort: { createdAt: -1 },
    select: '+costPerPerson',
    fields: ['name', 'pricePerPerson', 'costPerPerson', 'duration', 'description', 'location', 'images', 'highlights', 'included', 'isActive', 'maxSlotsPerDay', 'unavailableDates'],
    inUse: (id) => Package.exists({ $or: [{ sightseeingIds: id }, { 'sightseeingSchedule.sightseeing': id }] })
      .then((p) => p || TourPackage.exists({ sightseeingIds: id }))
  },
  {
    path: 'destinations',
    Model: Destination,
    label: 'Destination',
    sort: { createdAt: -1 },
    fields: ['name', 'description', 'location', 'type', 'images', 'bestTimeToVisit', 'isActive'],
    inUse: async () => null
  },
  {
    path: 'airport-transfers',
    Model: AirportTransfer,
    label: 'Pickup vehicle',
    sort: { price: 1 },
    // Bookings keep their own copy of the vehicle and price, so these can always be deleted.
    select: '+cost',
    fields: ['vehicleType', 'price', 'cost', 'description', 'maxPassengers', 'isActive', 'images'],
    inUse: async () => null
  },
  {
    path: 'tour-packages',
    Model: TourPackage,
    label: 'Package',
    sort: { createdAt: -1 },
    populate: [{ path: 'stayId', select: 'name' }, { path: 'transportationId', select: 'name' }, { path: 'sightseeingIds', select: 'name' }],
    select: '+costPerPerson',
    fields: ['title', 'description', 'price', 'costPerPerson', 'image', 'stayId', 'transportationId', 'sightseeingIds', 'destinations', 'duration', 'itinerary', 'inclusions', 'exclusions', 'suitableFor', 'isActive'],
    refFields: ['stayId', 'transportationId'],
    inUse: (id) => Package.exists({ tourPackageId: id })
  }
];

for (const resource of RESOURCES) {
  const { path, Model, label, fields, refFields, populate, sort, inUse, select = '' } = resource;

  router.get(`/${path}`, async (req, res) => {
    let query = Model.find().select(select).sort(sort);
    if (populate) query = query.populate(populate);
    res.json(await query);
  });

  router.get(`/${path}/:id`, async (req, res) => {
    if (!isId(req.params.id)) return notFound(res, label);
    const doc = await Model.findById(req.params.id).select(select);
    if (!doc) return notFound(res, label);
    res.json(doc);
  });

  router.post(`/${path}`, async (req, res) => {
    const doc = await Model.create(pick(req.body, fields, refFields));
    res.status(201).json({ message: `${label} added`, item: doc });
  });

  router.put(`/${path}/:id`, async (req, res) => {
    if (!isId(req.params.id)) return notFound(res, label);
    const doc = await Model.findByIdAndUpdate(req.params.id, pick(req.body, fields, refFields), { returnDocument: 'after', runValidators: true }).select(select);
    if (!doc) return notFound(res, label);
    res.json({ message: `${label} updated`, item: doc });
  });

  router.delete(`/${path}/:id`, async (req, res) => {
    if (!isId(req.params.id)) return notFound(res, label);
    const doc = await Model.findById(req.params.id);
    if (!doc) return notFound(res, label);

    if (await inUse(doc._id)) {
      doc.isActive = false;
      await doc.save();
      return res.json({
        softDeleted: true,
        message: `${label} is used by existing bookings or packages, so it was hidden from the website instead of deleted.`
      });
    }
    await doc.deleteOne();
    res.json({ message: `${label} deleted` });
  });
}

// ---------------------------------------------------------------------------------------
// Image uploads go straight from the admin's browser to Cloudinary with this signature.
// ?kind=video is for the home page banner video: video formats only, and the sizes the website
// plays are made in the background (see config/cloudinary.js).
// ---------------------------------------------------------------------------------------
router.get('/upload-signature', (req, res) => {
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;
  if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET) {
    return res.status(503).json({ message: 'Image uploads are not set up: add the CLOUDINARY_* settings on the server.' });
  }
  const timestamp = Math.round(Date.now() / 1000);
  const params = req.query.kind === 'video'
    ? { timestamp, folder: UPLOAD_FOLDER, allowed_formats: VIDEO_FORMATS, eager: VIDEO_EAGER, eager_async: true }
    : { timestamp, folder: UPLOAD_FOLDER, allowed_formats: ALLOWED_FORMATS };
  const signature = cloudinary.utils.api_sign_request(params, CLOUDINARY_API_SECRET);
  res.json({ ...params, signature, apiKey: CLOUDINARY_API_KEY, cloudName: CLOUDINARY_CLOUD_NAME });
});

// ---------------------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------------------
const CONFIRMED = ['confirmed', 'completed'];
const firstRow = (rows) => rows[0] || { total: 0, count: 0 };

// Money still to collect on confirmed and completed trips: their totals minus what was paid.
const stillToCollect = () => Package.aggregate([
  { $match: { status: { $in: CONFIRMED }, paymentStatus: 'pending' } },
  { $project: { balance: { $subtract: ['$pricing.grandTotal', { $sum: '$payments.amount' }] } } },
  { $match: { balance: { $gt: 0 } } },
  { $group: { _id: null, total: { $sum: '$balance' }, count: { $sum: 1 } } }
]).then(firstRow);

// Money that came in since `monthStart`: every payment dated this month. Bookings marked paid
// before payments were itemised count with their total on the day they were marked paid.
const receivedSince = (monthStart) => Package.aggregate([
  {
    $match: {
      paymentStatus: { $ne: 'refunded' },
      $or: [
        { 'payments.paidOn': { $gte: monthStart } },
        { paymentStatus: 'paid', 'payments.0': { $exists: false }, paidAt: { $gte: monthStart } }
      ]
    }
  },
  {
    $project: {
      amount: {
        $cond: [
          { $gt: [{ $size: { $ifNull: ['$payments', []] } }, 0] },
          { $sum: { $map: { input: { $filter: { input: '$payments', as: 'p', cond: { $gte: ['$$p.paidOn', monthStart] } } }, as: 'p', in: '$$p.amount' } } },
          '$pricing.grandTotal'
        ]
      }
    }
  },
  { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } }
]).then(firstRow);

const hasCost = { $isNumber: '$costTotal' };
const profitOf = { $subtract: ['$pricing.grandTotal', '$costTotal'] };

// Money received this month and what we kept after paying the stays, drivers and operators.
// Bookings without a cost are counted separately so the profit is never a guess.
const profitThisMonth = (monthStart) => Package.aggregate([
  { $match: { paymentStatus: 'paid', paidAt: { $gte: monthStart } } },
  {
    $group: {
      _id: null,
      profit: { $sum: { $cond: [hasCost, profitOf, 0] } },
      missingCost: { $sum: { $cond: [hasCost, 0, 1] } }
    }
  }
]).then((rows) => rows[0] || { profit: 0, missingCost: 0 });

// Requests this month per channel (Meta ads, Instagram, Google…): how many came, how many
// were confirmed, their value and profit.
const sourcesThisMonth = (monthStart) => Package.aggregate([
  { $match: { status: { $ne: 'draft' }, createdAt: { $gte: monthStart } } },
  {
    $group: {
      _id: { $ifNull: ['$channel', 'direct'] },
      requests: { $sum: 1 },
      confirmed: { $sum: { $cond: [{ $in: ['$status', CONFIRMED] }, 1, 0] } },
      value: { $sum: { $cond: [{ $in: ['$status', CONFIRMED] }, '$pricing.grandTotal', 0] } },
      profit: { $sum: { $cond: [{ $and: [{ $in: ['$status', CONFIRMED] }, hasCost] }, profitOf, 0] } },
      missingCost: { $sum: { $cond: [{ $and: [{ $in: ['$status', CONFIRMED] }, { $not: [hasCost] }] }, 1, 0] } }
    }
  },
  { $sort: { requests: -1, value: -1 } }
]).then((rows) => rows.map(({ _id, ...row }) => ({ channel: _id, ...row })));

router.get('/dashboard', async (req, res) => {
  const now = new Date();
  const today = dayToDate(dayNumber(now));
  const weekAhead = new Date(today.getTime() + 7 * DAY_MS);
  // This month in India; payment days are calendar dates, like trip dates.
  const indianToday = dayToDate(indianDay(now));
  const monthStart = new Date(Date.UTC(indianToday.getUTCFullYear(), indianToday.getUTCMonth(), 1));

  const [
    pendingRequests, expiredRequests, upcomingConfirmed, arrivalsThisWeek, unpaid, paidThisMonth,
    newEnquiries, unreadMessages, recentPackages, settings, totalStays, totalTransportation,
    totalSightseeing, totalTourPackages, profit, sources
  ] = await Promise.all([
    Package.countDocuments({ status: 'booked', requestExpiresAt: { $gt: now } }),
    // Only expired requests the team can still act on: the trip hasn't started yet.
    Package.countDocuments({ ...expiredRequestFilter(now), checkInDate: { $gte: today } }),
    Package.countDocuments({ status: 'confirmed', checkInDate: { $gte: today } }),
    Package.countDocuments({ status: 'confirmed', checkInDate: { $gte: today, $lt: weekAhead } }),
    stillToCollect(),
    receivedSince(monthStart),
    Enquiry.countDocuments({ status: 'new' }),
    Message.countDocuments({ isAdmin: false, isRead: false }),
    Package.find({ status: { $ne: 'draft' } })
      .populate('userId', 'name email')
      .populate('tourPackageId', 'title')
      .populate('stayId', 'name category')
      .populate('transportationId', 'name')
      .populate('sightseeingSchedule.sightseeing', 'name')
      .populate('sightseeingIds', 'name')
      .sort({ createdAt: -1 })
      .limit(8),
    getSettings(),
    Stay.countDocuments({ isActive: true }),
    Transportation.countDocuments({ isActive: true }),
    Sightseeing.countDocuments({ isActive: true }),
    TourPackage.countDocuments({ isActive: true }),
    profitThisMonth(monthStart),
    sourcesThisMonth(monthStart)
  ]);

  res.json({
    pendingRequests,
    expiredRequests,
    upcomingConfirmed,
    arrivalsThisWeek,
    unpaidAmount: unpaid.total,
    unpaidCount: unpaid.count,
    paidThisMonth: paidThisMonth.total,
    profitThisMonth: profit.profit,
    paidMissingCost: profit.missingCost,
    sourcesThisMonth: sources,
    newEnquiries,
    unreadMessages,
    recentPackages,
    settingsComplete: Boolean(settings.phone && settings.whatsappNumber && settings.email),
    // Booking requests reach the team only by email.
    emailReady: emailStatus().configured && adminEmails().length > 0,
    totalStays,
    totalTransportation,
    totalSightseeing,
    totalTourPackages
  });
});

// ---------------------------------------------------------------------------------------
// Bookings
// ---------------------------------------------------------------------------------------
const BOOKING_POPULATE = [
  { path: 'userId', select: 'name email phone' },
  { path: 'tourPackageId', select: 'title duration' },
  { path: 'stayId', select: 'name category pricePerNight location' },
  { path: 'transportationId', select: 'name type pricePerDay' },
  { path: 'sightseeingIds', select: 'name pricePerPerson' },
  { path: 'sightseeingSchedule.sightseeing', select: 'name' }
];

// Fields only admins see: our cost and the private notes.
const ADMIN_FIELDS = '+costTotal +adminNotes';

const TRANSITIONS = {
  draft: ['cancelled'],
  booked: ['confirmed', 'cancelled'],
  confirmed: ['completed', 'cancelled'],
  completed: [],
  cancelled: []
};

const loadBookingOr404 = async (req, res) => {
  if (!isId(req.params.id)) {
    notFound(res, 'Booking');
    return null;
  }
  const booking = await Package.findById(req.params.id).select(ADMIN_FIELDS);
  if (!booking) notFound(res, 'Booking');
  return booking;
};

const recheck = (booking) => checkAvailability({
  stayId: booking.stayId,
  numberOfRooms: booking.numberOfRooms || 1,
  transportationId: booking.transportationId,
  vehicleCount: booking.vehicleCount || 1,
  schedule: scheduleOf(booking),
  checkInDate: booking.checkInDate,
  checkOutDate: booking.checkOutDate,
  numberOfPeople: booking.numberOfPeople,
  excludePackageId: booking._id
});

router.get('/packages', async (req, res) => {
  const packages = await Package.find({ status: { $ne: 'draft' } })
    .select(ADMIN_FIELDS)
    .populate(BOOKING_POPULATE)
    .sort({ createdAt: -1 });
  res.json(packages);
});

router.get('/packages/:id', async (req, res) => {
  if (!isId(req.params.id)) return notFound(res, 'Booking');
  const booking = await Package.findById(req.params.id).select(ADMIN_FIELDS).populate(BOOKING_POPULATE);
  if (!booking) return notFound(res, 'Booking');
  res.json(booking);
});

// Confirm / cancel / complete. Confirming checks the rooms are still free unless `force` is sent.
router.put('/packages/:id/status', async (req, res) => {
  const booking = await loadBookingOr404(req, res);
  if (!booking) return;
  const { status, force } = req.body;

  if (!TRANSITIONS[booking.status]?.includes(status)) {
    return res.status(400).json({ message: `A "${booking.status}" booking can't be changed to "${status}".` });
  }

  if (status === 'confirmed' && !force) {
    const availability = await recheck(booking);
    if (!availability.available) {
      return res.status(409).json({ message: availability.message, canForce: true });
    }
  }

  booking.status = status;
  if (status === 'confirmed') booking.requestExpiresAt = undefined;
  if (status === 'cancelled') {
    booking.cancelledBy = 'admin';
    booking.cancelledAt = new Date();
  }
  await booking.save();

  if (status === 'confirmed') await sendBookingConfirmedEmail(booking._id);
  if (status === 'cancelled') await sendBookingCancelledEmail(booking._id);
  if (status === 'completed') await sendTripCompletedEmail(booking._id);

  res.json({ message: `Booking ${status}`, package: await booking.populate(BOOKING_POPULATE) });
});

// ---------------------------------------------------------------------------------------
// Payments. Customers pay the team directly (UPI, bank transfer, cash); the team records each
// amount here, usually an advance and later the balance. The first payment gives the booking
// its invoice number, and the customer gets a receipt with the invoice attached.
// ---------------------------------------------------------------------------------------
const PAYABLE = ['booked', 'confirmed', 'completed'];

const paymentInput = (input = {}) => ({
  method: Object.hasOwn(METHOD_LABELS, input.method) ? input.method : 'upi',
  reference: typeof input.reference === 'string' ? input.reference.trim().slice(0, 100) || undefined : undefined,
  paidOn: parsePaidOn(input.paidOn),
  recordedAt: new Date()
});

// paymentStatus and paidAt that go with the payments a booking has.
const paidFields = (total, paid, lastPaidOn) => (paid >= total
  ? { $set: { paymentStatus: 'paid', paidAt: lastPaidOn } }
  : { $set: { paymentStatus: 'pending' }, $unset: { paidAt: 1 } });

// Adds a payment if nobody changed the booking's payments meanwhile (a double click records it
// once). Resolves to the updated booking, or null if it changed.
const addPayment = async (booking, payment) => {
  const total = booking.pricing.grandTotal;
  const paid = round2(amountPaid(booking) + payment.amount);
  const { $set, $unset } = paidFields(total, paid, payment.paidOn);
  return Package.findOneAndUpdate(
    { _id: booking._id, payments: { $size: booking.payments.length }, paymentStatus: { $ne: 'refunded' } },
    { $push: { payments: payment }, $set, ...($unset ? { $unset } : {}) },
    { returnDocument: 'after' }
  ).select(ADMIN_FIELDS);
};

router.post('/packages/:id/payments', async (req, res) => {
  const booking = await loadBookingOr404(req, res);
  if (!booking) return;
  if (!PAYABLE.includes(booking.status)) throw new BookingInputError('Payments can be recorded for requests and for confirmed or completed bookings.');
  if (booking.paymentStatus === 'refunded') throw new BookingInputError('This booking has been refunded.');
  const balance = balanceDue(booking);
  if (balance <= 0) throw new BookingInputError('This booking is already paid in full.');
  const amount = parseAmount(req.body.amount);
  if (amount > balance) throw new BookingInputError(`That is more than the balance of ${formatMoney(balance)}.`);

  const updated = await addPayment(booking, { amount, ...paymentInput(req.body) });
  if (!updated) return res.status(409).json({ message: 'This booking was just changed. Refresh the page and try again.' });
  await ensureInvoiceNumber(updated);

  const email = contactOf(updated).email;
  const emailed = req.body.notifyCustomer !== false && email
    ? await sendPaymentReceivedEmail(updated._id, updated.payments.at(-1)._id)
    : false;
  let message = `Payment of ${formatMoney(amount)} saved.`;
  if (emailed) message += ` Receipt and invoice emailed to ${email}.`;
  else if (req.body.notifyCustomer !== false) message += email ? ' The email could not be sent.' : ' No email on this booking: share the invoice on WhatsApp.';
  res.status(201).json({ message, emailed: Boolean(emailed), package: await updated.populate(BOOKING_POPULATE) });
});

// Removes a payment entered by mistake.
router.delete('/packages/:id/payments/:paymentId', async (req, res) => {
  const booking = await loadBookingOr404(req, res);
  if (!booking) return;
  if (booking.paymentStatus === 'refunded') throw new BookingInputError('This booking has been refunded, so its payments can no longer be changed.');
  const payment = isId(req.params.paymentId) ? booking.payments.id(req.params.paymentId) : null;
  if (!payment) return notFound(res, 'Payment');
  payment.deleteOne();
  if (amountPaid(booking) < booking.pricing.grandTotal) {
    booking.paymentStatus = 'pending';
    booking.paidAt = undefined;
  }
  await booking.save();
  res.json({ message: 'Payment removed', package: await booking.populate(BOOKING_POPULATE) });
});

// Older shortcut, kept for the API: 'paid' records the whole balance as received today,
// 'pending' removes every payment.
router.put('/packages/:id/payment-status', async (req, res) => {
  const { paymentStatus } = req.body;
  if (!['pending', 'paid'].includes(paymentStatus)) {
    return res.status(400).json({ message: "paymentStatus must be 'pending' or 'paid'" });
  }
  const booking = await loadBookingOr404(req, res);
  if (!booking) return;
  if (booking.paymentStatus === 'refunded') {
    return res.status(400).json({ message: 'This booking has already been refunded' });
  }

  let updated = booking;
  if (paymentStatus === 'paid' && balanceDue(booking) > 0) {
    updated = await addPayment(booking, { amount: balanceDue(booking), ...paymentInput({ method: req.body.method }) });
    if (!updated) return res.status(409).json({ message: 'This booking was just changed. Refresh the page and try again.' });
    await ensureInvoiceNumber(updated);
  } else if (paymentStatus === 'pending') {
    booking.payments = [];
    booking.paymentStatus = 'pending';
    booking.paidAt = undefined;
    await booking.save();
  }
  res.json({ message: `Payment marked as ${paymentStatus}`, package: await updated.populate(BOOKING_POPULATE) });
});

router.put('/packages/:id/refund', async (req, res) => {
  const booking = await loadBookingOr404(req, res);
  if (!booking) return;
  if (booking.paymentStatus === 'refunded') throw new BookingInputError('This booking has already been refunded.');
  if (amountPaid(booking) <= 0) {
    return res.status(400).json({ message: 'Only bookings with a payment can be refunded.' });
  }

  booking.paymentStatus = 'refunded';
  booking.refundedAt = new Date();
  await booking.save();
  await sendRefundEmail(booking._id);
  res.json({ message: 'Refund recorded', package: await booking.populate(BOOKING_POPULATE) });
});

// The invoice as a PDF, once something has been paid.
router.get('/packages/:id/invoice', async (req, res) => {
  if (!isId(req.params.id)) return notFound(res, 'Booking');
  const booking = await loadBooking(req.params.id);
  if (!booking) return notFound(res, 'Booking');
  if (amountPaid(booking) <= 0) throw new BookingInputError('Record a payment first: the invoice shows what has been received.');
  await ensureInvoiceNumber(booking);
  const pdf = await invoicePdf(booking, await getSettings());
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `attachment; filename="${invoiceFileName(booking)}"`,
    'Cache-Control': 'private, no-store'
  });
  res.send(pdf);
});

// Guest left early: shorten the stay (frees the remaining nights) and complete the booking.
router.put('/packages/:id/early-checkout', async (req, res) => {
  const booking = await loadBookingOr404(req, res);
  if (!booking) return;
  if (!['booked', 'confirmed'].includes(booking.status)) {
    return res.status(400).json({ message: 'Only active bookings can be checked out early.' });
  }
  const newCheckOut = new Date(req.body.checkOutDate);
  if (Number.isNaN(newCheckOut.getTime())) return res.status(400).json({ message: 'Please choose a valid date.' });
  const day = dayNumber(newCheckOut);
  if (day <= dayNumber(booking.checkInDate) || day >= dayNumber(booking.checkOutDate)) {
    return res.status(400).json({ message: 'The new check-out must be after check-in and before the original check-out.' });
  }

  booking.checkOutDate = dayToDate(day);
  booking.status = 'completed';
  await booking.save();
  res.json({ message: 'Early checkout saved', package: await booking.populate(BOOKING_POPULATE) });
});

router.put('/packages/:id/notes', async (req, res) => {
  const booking = await loadBookingOr404(req, res);
  if (!booking) return;
  booking.adminNotes = typeof req.body.adminNotes === 'string' ? req.body.adminNotes.trim().slice(0, 2000) : '';
  await booking.save();
  res.json({ message: 'Notes saved', package: await booking.populate(BOOKING_POPULATE) });
});

// What this booking costs us (paid to the stay, driver or operator). Empty clears it.
router.put('/packages/:id/cost', async (req, res) => {
  const booking = await loadBookingOr404(req, res);
  if (!booking) return;
  const raw = req.body.costTotal;
  if (raw === '' || raw === null || raw === undefined) {
    booking.costTotal = undefined;
  } else {
    const cost = Number(raw);
    if (!Number.isFinite(cost) || cost < 0 || cost > 10000000) throw new BookingInputError('Enter the cost as a number, for example 6500.');
    booking.costTotal = Math.round(cost);
  }
  await booking.save();
  res.json({ message: 'Cost saved', package: await booking.populate(BOOKING_POPULATE) });
});

// How the customer found us. Website requests fill this in by themselves; the team can correct it.
router.put('/packages/:id/channel', async (req, res) => {
  if (!CHANNELS.includes(req.body.channel)) throw new BookingInputError('Choose where this customer came from.');
  const booking = await loadBookingOr404(req, res);
  if (!booking) return;
  booking.channel = req.body.channel;
  await booking.save();
  res.json({ message: 'Source saved', package: await booking.populate(BOOKING_POPULATE) });
});

router.delete('/packages/:id', async (req, res) => {
  const booking = await loadBookingOr404(req, res);
  if (!booking) return;
  await booking.deleteOne();
  res.json({ message: 'Booking deleted' });
});

// A booking taken by phone or WhatsApp. Either a tour package (tourPackageId) or a custom trip.
// If the rooms look taken, returns 409 with canForce so the admin can save it anyway.
router.post('/packages', async (req, res) => {
  const body = req.body;
  const name = String(body.customer?.name || '').trim().slice(0, 80);
  const phone = normalisePhone(body.customer?.phone);
  const email = String(body.customer?.email || '').trim().toLowerCase();
  if (!name) throw new BookingInputError("Enter the customer's name.");
  if (!phone) throw new BookingInputError("Enter the customer's phone number (with country code if outside India).");
  if (email && !EMAIL_PATTERN.test(email)) throw new BookingInputError('That email address does not look right.');

  let trip;
  if (body.tourPackageId) {
    if (!isId(body.tourPackageId)) throw new BookingInputError('Choose a package.');
    const tourPackage = await TourPackage.findById(body.tourPackageId)
      .populate('stayId').populate('transportationId').populate('sightseeingIds');
    if (!tourPackage) throw new BookingInputError('That package no longer exists.');
    const guests = parseGuestCount(body.numberOfPeople);
    const plan = await planPackage(tourPackage, parseStartDate(body.checkInDate, { allowPast: true }), guests);
    if (!plan.checkInDate) throw new BookingInputError(plan.message);
    const total = tourPackage.price * guests;
    const costTotal = await tourPackageCost(tourPackage._id, plan, guests);
    trip = {
      tourPackageId: tourPackage._id,
      stayId: tourPackage.stayId._id,
      transportationId: tourPackage.transportationId?._id,
      sightseeingIds: tourPackage.sightseeingIds.map((s) => s._id),
      sightseeingSchedule: plan.schedule,
      numberOfPeople: guests,
      numberOfRooms: plan.rooms,
      numberOfDays: tourPackage.duration.days,
      checkInDate: plan.checkInDate,
      checkOutDate: plan.checkOutDate,
      pricing: { stayTotal: total, transportationTotal: 0, sightseeingTotal: 0, airportTransfer: 0, grandTotal: total },
      costTotal: costTotal ?? undefined,
      availability: plan.available ? { available: true } : { available: false, message: plan.message }
    };
  } else {
    trip = await calculateTripPricing({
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
      allowPastDates: true
    });
    trip.availability = await checkAvailability({
      stayId: trip.stayId,
      numberOfRooms: trip.numberOfRooms,
      transportationId: trip.transportationId,
      vehicleCount: trip.vehicleCount,
      schedule: trip.sightseeingSchedule,
      checkInDate: trip.checkInDate,
      checkOutDate: trip.checkOutDate,
      numberOfPeople: trip.numberOfPeople
    });
  }

  // The team may type the real cost if it differs from the catalogue.
  if (body.costTotal !== undefined && body.costTotal !== null && body.costTotal !== '') {
    const cost = Number(body.costTotal);
    if (!Number.isFinite(cost) || cost < 0) throw new BookingInputError('Enter the cost as a number, for example 6500.');
    trip.costTotal = Math.round(cost);
  }

  const { availability, ...tripData } = trip;

  // Money already received: body.payment = { amount, method, reference, paidOn }, the amount
  // left empty for the whole total. The older paymentStatus: 'paid' means paid in full.
  const total = tripData.pricing.grandTotal;
  const received = body.payment && typeof body.payment === 'object' ? body.payment : (body.paymentStatus === 'paid' ? {} : null);
  let payment = null;
  if (received && total > 0) {
    const amount = received.amount === undefined || received.amount === null || received.amount === '' ? total : parseAmount(received.amount);
    if (amount > total) throw new BookingInputError(`The amount received is more than the total of ${formatMoney(total)}.`);
    payment = { amount, ...paymentInput(received) };
  }

  if (!availability.available && !body.force) {
    return res.status(409).json({ message: availability.message, canForce: true });
  }

  const status = body.status === 'confirmed' ? 'confirmed' : 'booked';
  const paid = Boolean(payment && payment.amount >= total);
  const account = email ? await User.findOne({ email, emailVerified: true }) : null;

  const booking = await Package.create({
    ...tripData,
    userId: account?._id,
    customer: { name, phone, email: email || undefined },
    source: 'admin',
    channel: channelFrom(body.channel),
    status,
    requestExpiresAt: status === 'booked' ? await requestExpiry() : undefined,
    payments: payment ? [payment] : [],
    paymentStatus: paid ? 'paid' : 'pending',
    paidAt: paid ? payment.paidOn : undefined,
    specialRequests: typeof body.specialRequests === 'string' ? body.specialRequests.trim().slice(0, 1000) : undefined,
    adminNotes: typeof body.adminNotes === 'string' ? body.adminNotes.trim().slice(0, 2000) : undefined
  });

  if (payment) await ensureInvoiceNumber(booking);
  // The confirmation carries the invoice when money was received.
  if (status === 'confirmed' && email && body.notifyCustomer) {
    await sendBookingConfirmedEmail(booking._id);
  }

  res.status(201).json({ message: 'Booking added', package: await booking.populate(BOOKING_POPULATE) });
});

// ---------------------------------------------------------------------------------------
// Business settings (Admin → Settings)
// ---------------------------------------------------------------------------------------
const SETTINGS_TEXT = ['businessName', 'address', 'aboutText'];
const SETTINGS_URLS = ['mapUrl', 'instagramUrl', 'facebookUrl', 'googleReviewUrl'];
const SETTINGS_PHONES = ['phone', 'whatsappNumber'];

router.get('/settings', async (req, res) => {
  const doc = await Settings.findOne({ key: 'business' });
  res.json(doc || new Settings({ key: 'business' }));
});

router.put('/settings', async (req, res) => {
  const update = {};
  const body = req.body;

  for (const field of SETTINGS_TEXT) {
    if (field in body) update[field] = String(body[field] || '').trim();
  }
  if ('businessName' in update && !update.businessName) update.businessName = 'Travollet';

  for (const field of SETTINGS_PHONES) {
    if (!(field in body)) continue;
    const raw = String(body[field] || '').trim();
    if (!raw) {
      update[field] = '';
      continue;
    }
    const phone = normalisePhone(raw);
    if (!phone) throw new BookingInputError(`${field === 'phone' ? 'Phone' : 'WhatsApp'} number does not look right. Add the country code if outside India.`);
    update[field] = phone;
  }

  if ('email' in body) {
    const email = String(body.email || '').trim().toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new BookingInputError('Email address does not look right.');
    update.email = email;
  }

  for (const field of SETTINGS_URLS) {
    if (!(field in body)) continue;
    const url = String(body[field] || '').trim();
    if (url && !/^https?:\/\/\S+$/i.test(url)) throw new BookingInputError('Links must start with https://');
    update[field] = url;
  }

  if ('requestHoldHours' in body) {
    const hours = Number(body.requestHoldHours);
    if (!Number.isInteger(hours) || hours < 1 || hours > 336) throw new BookingInputError('Hold time must be between 1 and 336 hours.');
    update.requestHoldHours = hours;
  }

  const doc = await Settings.findOneAndUpdate(
    { key: 'business' },
    { $set: update, $setOnInsert: { key: 'business' } },
    { returnDocument: 'after', upsert: true, runValidators: true }
  );
  clearSettingsCache();
  res.json({ message: 'Settings saved', settings: doc });
});

// ---------------------------------------------------------------------------------------
// Emails and sign-in (Admin → Settings): what the server is set up for, and a test email.
// These come from the server's environment variables, so they are shown here, not edited.
// ---------------------------------------------------------------------------------------
router.get('/setup-status', async (req, res) => {
  const email = emailStatus();
  const daily = await lastDailyRun();
  res.json({
    googleSignIn: Boolean(googleClientId()),
    email: email.configured,
    emailFrom: email.from,
    adminEmails: adminEmails(),
    websiteUrl: getClientUrl() || '',
    // The morning emails (trip reminders, expired requests, the team's summary).
    dailyEmails: {
      secretSet: Boolean(String(process.env.CRON_SECRET || '').trim()),
      lastRunAt: daily?.ranAt || null,
      lastResult: daily?.result || null
    }
  });
});

const emailProblem = (error) => {
  const text = String(error?.message || error || '');
  if (/535|Username and Password not accepted|Invalid login|BadCredentials/i.test(text)) {
    return 'The mail server refused the sign-in. SMTP_USER must be the Gmail address and SMTP_PASS an app password made for that same address (Google Account → Security → App passwords).';
  }
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|ECONNECTION|greeting/i.test(text)) {
    return 'Could not reach the mail server. Check SMTP_HOST (smtp.gmail.com) and SMTP_PORT (587).';
  }
  return text.slice(0, 300) || 'The email could not be sent.';
};

router.post('/test-email',
  rateLimit({ name: 'test-email', windowMs: 15 * 60 * 1000, max: 5, key: (req) => String(req.user._id) }),
  async (req, res) => {
    const team = adminEmails();
    const to = team.length ? team : [req.user.email];
    const settings = await getSettings();
    try {
      await deliverEmail(to.join(', '), `Test email from ${settings.businessName || 'your website'}`, emailLayout({
        title: 'Emails are working',
        body: `<p>This test was sent from Admin → Settings by ${escapeHtml(req.user.name)}.</p>
          <p>Booking requests, enquiries and chat messages will reach ${escapeHtml(to.join(', '))}, and customers get their emails from ${escapeHtml(emailStatus().from)}.</p>`,
        settings
      }));
    } catch (error) {
      console.error('[EMAIL] Test email failed:', error.message);
      return res.status(502).json({ message: emailProblem(error) });
    }
    res.json({ message: `Test email sent to ${to.join(', ')}. Check that inbox, and the spam folder.` });
  });

// ---------------------------------------------------------------------------------------
// Enquiries from the Contact page
// ---------------------------------------------------------------------------------------
router.get('/enquiries', async (req, res) => {
  res.json(await Enquiry.find().sort({ createdAt: -1 }).limit(300));
});

router.put('/enquiries/:id', async (req, res) => {
  if (!isId(req.params.id)) return notFound(res, 'Enquiry');
  if (!['new', 'contacted', 'closed'].includes(req.body.status)) {
    return res.status(400).json({ message: 'Invalid status' });
  }
  const enquiry = await Enquiry.findByIdAndUpdate(req.params.id, { status: req.body.status }, { returnDocument: 'after' });
  if (!enquiry) return notFound(res, 'Enquiry');
  res.json({ message: 'Enquiry updated', enquiry });
});

router.delete('/enquiries/:id', async (req, res) => {
  if (!isId(req.params.id)) return notFound(res, 'Enquiry');
  const enquiry = await Enquiry.findByIdAndDelete(req.params.id);
  if (!enquiry) return notFound(res, 'Enquiry');
  res.json({ message: 'Enquiry deleted' });
});

// Newsletter sign-ups from the footer.
router.get('/subscribers', async (req, res) => {
  res.json(await Subscriber.find().sort({ createdAt: -1 }).limit(5000));
});

router.delete('/subscribers/:id', async (req, res) => {
  if (!isId(req.params.id)) return notFound(res, 'Subscriber');
  const subscriber = await Subscriber.findByIdAndDelete(req.params.id);
  if (!subscriber) return notFound(res, 'Subscriber');
  res.json({ message: 'Removed from the newsletter list' });
});

module.exports = router;
