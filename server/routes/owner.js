const express = require('express');
const mongoose = require('mongoose');
const Package = require('../models/Package');
const Stay = require('../models/Stay');
const Transportation = require('../models/Transportation');
const Agency = require('../models/Agency');
const { ownerAuth } = require('../middleware/auth');
const { BookingInputError } = require('../utils/pricing');
const { stayCalendar, vehicleCalendars } = require('../utils/availability');
const {
  isoDay, monthDays, indianToday, dayToDate
} = require('../utils/dates');
const { roomUnits } = require('../utils/stayRates');
const {
  parseCalendarChange, applyCalendarChange, calendarClashes, confirmCalendar
} = require('../utils/calendarChanges');
const { addVehicleCalendarRoutes, confirmVehicles, vehicleBoard } = require('../utils/vehicleChanges');
const { PARTS, PARTNER_FIELDS, partKind } = require('../utils/partners');
const { readOwnerReplyToken, readCalendarToken } = require('../utils/signedLinks');
const { sendOwnerReplyAlert, sendOwnerClashAlert } = require('../utils/ownerEmails');
const {
  roomsLabel, vehicleLabel, guestShortName, nights, isRevealed, hideContacts
} = require('../utils/bookingInfo');
const { bookingRef } = require('../utils/emailTemplates');
const { rateLimit } = require('../utils/rateLimit');

// The owner portal, for the partners who work with us: stay owners and bike rental agencies.
// Owners keep their calendar up to date (whole days closed, or fewer rooms on some nights),
// agencies write down their own bookings, and both answer our requests. They see what we pay
// them, never what the guest pays us, and never the guest's contact details: guests stay our
// customers.

const router = express.Router();
const MINUTE = 60 * 1000;

const isId = (value) => mongoose.isValidObjectId(String(value || ''));

const OWNER_FIELDS = 'stayId roomTypeName numberOfRooms extraBeds numberOfPeople mealPlan transportationId vehicleCount checkInDate checkOutDate '
  + `status requestExpiresAt specialRequests customer.name userId createdAt ${PARTNER_FIELDS}`;
const OWNER_BOOKING_POPULATE = [
  { path: 'userId', select: 'name' },
  { path: 'stayId', select: 'name' },
  { path: 'transportationId', select: 'name type' }
];

// A booking or request as a partner sees it: the stay's owner (kind 'stay') sees the rooms, the
// rental agency (kind 'vehicle') the vehicles. Load it with OWNER_FIELDS and OWNER_BOOKING_POPULATE.
const ownerView = (booking, kind) => {
  const part = PARTS[kind];
  const payout = booking[part.payout];
  const reply = booking[part.reply];
  return {
    _id: booking._id,
    kind,
    ref: bookingRef(booking._id),
    checkInDate: booking.checkInDate,
    checkOutDate: booking.checkOutDate,
    nights: nights(booking),
    ...(kind === 'vehicle' ? {
      vehicle: { _id: booking.transportationId?._id, name: booking.transportationId?.name || '', type: booking.transportationId?.type },
      vehicleCount: booking.vehicleCount || 1,
      label: booking.transportationId ? vehicleLabel(booking) : ''
    } : {
      stay: { _id: booking.stayId?._id, name: booking.stayId?.name || '' },
      rooms: booking.numberOfRooms || 1,
      roomTypeName: booking.roomTypeName,
      mealPlan: booking.mealPlan,
      roomsLabel: roomsLabel(booking),
      guests: booking.numberOfPeople
    }),
    // A first name and initial, once the booking is confirmed, so they can greet the guest.
    guestName: isRevealed(booking) ? guestShortName(booking) : undefined,
    note: hideContacts(booking.specialRequests),
    status: booking.status,
    requestExpiresAt: booking.status === 'booked' ? booking.requestExpiresAt : undefined,
    payout: typeof booking[part.cost] === 'number' ? booking[part.cost] : null,
    paid: payout ? {
      amount: payout.amount,
      paidOn: payout.paidOn,
      method: payout.method,
      reference: payout.reference
    } : null,
    askedAt: booking[part.askedAt],
    reply: reply ? { answer: reply.answer, note: reply.note, at: reply.at } : null
  };
};

const cleanNote = (value) => (typeof value === 'string' ? value.trim().slice(0, 500) || undefined : undefined);

// Saves a partner's yes or no while the request is still open, and tells the team.
const recordReply = async (booking, body, kind) => {
  const answer = String(body.answer || '');
  if (!['yes', 'no'].includes(answer)) throw new BookingInputError('Choose yes or no.');
  if (booking.status !== 'booked') {
    throw new BookingInputError(booking.status === 'confirmed'
      ? 'This booking is already confirmed. Thank you!'
      : 'This request is closed, so no answer is needed.');
  }
  const reply = { answer, note: cleanNote(body.note), at: new Date(), by: 'owner' };
  const saved = await Package.updateOne({ _id: booking._id, status: 'booked' }, { $set: { [PARTS[kind].reply]: reply } });
  if (!saved.matchedCount) throw new BookingInputError('This request was just closed, so no answer is needed.');
  await sendOwnerReplyAlert(booking._id, kind);
  return reply;
};

const replyLimit = rateLimit({ name: 'owner-reply', windowMs: 15 * MINUTE, max: 60 });

// ---------------------------------------------------------------------------------------
// Links that work without signing in, from WhatsApp or email. Opening the link only shows the
// request; the answer is saved when the owner presses a button (email scanners open links).
// ---------------------------------------------------------------------------------------

// The booking a link is about and for which partner, or null. A link stops working when the
// booking is moved to another stay or vehicle.
const bookingFromToken = async (token) => {
  const data = readOwnerReplyToken(token);
  if (!data || !isId(data.b)) return null;
  const kind = data.v ? 'vehicle' : 'stay';
  const booking = await Package.findById(data.b).select(OWNER_FIELDS).populate(OWNER_BOOKING_POPULATE);
  const item = booking?.[PARTS[kind].ref];
  if (!item || String(item._id) !== String(data.v || data.s)) return null;
  return { booking, kind };
};

const expiredLink = { message: 'This link has expired or is not valid. Please call or WhatsApp us, or answer in your owner portal.' };

router.get('/reply/:token', replyLimit, async (req, res) => {
  const found = await bookingFromToken(req.params.token);
  if (!found) return res.status(404).json(expiredLink);
  const { booking, kind } = found;
  res.json({ request: ownerView(booking, kind), open: booking.status === 'booked' });
});

router.post('/reply/:token', replyLimit, async (req, res) => {
  const found = await bookingFromToken(req.params.token);
  if (!found) return res.status(404).json(expiredLink);
  const reply = await recordReply(found.booking, req.body, found.kind);
  res.json({ message: reply.answer === 'yes' ? 'Thank you! We will confirm the guest and let you know.' : 'Thank you for letting us know. We will tell the guest.', reply });
});

// "My calendar is up to date", from the reminder: one stay, or all of an agency's vehicles.
// Resolves to { name, agency, updatedAt, confirm() } or null.
const calendarFromToken = async (token) => {
  const data = readCalendarToken(token);
  if (data && isId(data.a)) {
    const agency = await Agency.findById(data.a).select('name');
    if (!agency) return null;
    const vehicles = await Transportation.find({ agency: agency._id, isActive: true }).select('availabilityUpdatedAt');
    const times = vehicles.map((v) => v.availabilityUpdatedAt);
    return {
      name: agency.name,
      agency: true,
      // The one checked longest ago.
      updatedAt: times.length && times.every(Boolean) ? new Date(Math.min(...times)) : null,
      confirm: () => confirmVehicles(vehicles.map((v) => v._id), 'owner')
    };
  }
  if (!data || !isId(data.s)) return null;
  const stay = await Stay.findById(data.s).select('name availabilityUpdatedAt');
  return stay && { name: stay.name, updatedAt: stay.availabilityUpdatedAt || null, confirm: () => confirmCalendar(stay, 'owner') };
};

router.get('/calendar-check/:token', replyLimit, async (req, res) => {
  const calendar = await calendarFromToken(req.params.token);
  if (!calendar) return res.status(404).json(expiredLink);
  res.json({ stay: { name: calendar.name, availabilityUpdatedAt: calendar.updatedAt }, agency: Boolean(calendar.agency) });
});

router.post('/calendar-check/:token', replyLimit, async (req, res) => {
  const calendar = await calendarFromToken(req.params.token);
  if (!calendar) return res.status(404).json(expiredLink);
  await calendar.confirm();
  res.json({ message: 'Thank you! Your calendar is marked as checked today.' });
});

// ---------------------------------------------------------------------------------------
// Signed-in owners
// ---------------------------------------------------------------------------------------
router.use(ownerAuth);

const ownedIds = (req) => (req.user.ownedStays || []).map(String);

const ownedStayOr404 = async (req, res) => {
  if (!isId(req.params.id) || !ownedIds(req).includes(String(req.params.id))) {
    res.status(404).json({ message: 'Stay not found' });
    return null;
  }
  const stay = await Stay.findById(req.params.id).lean();
  if (!stay) res.status(404).json({ message: 'Stay not found' });
  return stay;
};

// The vehicles of the agency this person works for.
const ownedVehicles = (req) => (req.user.ownedAgency
  ? Transportation.find({ agency: req.user.ownedAgency }).sort({ type: 1, name: 1 }).lean()
  : Promise.resolve([]));
const ownedVehicleIds = async (req) => (await ownedVehicles(req)).map((v) => v._id);

const ownedVehicleOr404 = async (req, res) => {
  const vehicle = isId(req.params.id) && req.user.ownedAgency
    ? await Transportation.findOne({ _id: req.params.id, agency: req.user.ownedAgency }).lean()
    : null;
  if (!vehicle) res.status(404).json({ message: 'Vehicle not found' });
  return vehicle;
};

// Requests waiting for an answer, upcoming confirmed bookings and money owed for a partner's
// stays (kind 'stay') or vehicles.
const partSummary = async (kind, ids) => {
  const part = PARTS[kind];
  const today = dayToDate(indianToday());
  const mine = { [part.ref]: { $in: ids } };
  const perItem = { $group: { _id: `$${part.ref}`, count: { $sum: 1 } } };
  const [waiting, upcoming, unpaid] = await Promise.all([
    Package.aggregate([
      { $match: { ...mine, status: 'booked', requestExpiresAt: { $gt: new Date() }, [part.reply]: { $exists: false } } },
      perItem
    ]),
    Package.aggregate([
      { $match: { ...mine, status: 'confirmed', checkOutDate: { $gte: today } } },
      perItem
    ]),
    // Money we owe them: trips that have started and are not paid out yet.
    Package.aggregate([
      { $match: { ...mine, status: { $in: ['confirmed', 'completed'] }, checkInDate: { $lte: today }, [part.payout]: { $exists: false }, [part.cost]: { $gt: 0 } } },
      { $group: { _id: null, total: { $sum: `$${part.cost}` }, count: { $sum: 1 } } }
    ])
  ]);
  const countOf = (rows, id) => rows.find((r) => String(r._id) === String(id))?.count || 0;
  return {
    counts: (id) => ({ waitingRequests: countOf(waiting, id), upcomingBookings: countOf(upcoming, id) }),
    unpaid: unpaid[0] || { total: 0, count: 0 }
  };
};

router.get('/me', async (req, res) => {
  const ids = ownedIds(req).filter(isId).map((id) => new mongoose.Types.ObjectId(id));
  const today = indianToday();
  const [stays, vehicles, agency] = await Promise.all([
    Stay.find({ _id: { $in: ids } }).sort({ name: 1 }).lean(),
    ownedVehicles(req),
    req.user.ownedAgency ? Agency.findById(req.user.ownedAgency).select('name').lean() : null
  ]);
  const [stayPart, vehiclePart, calendars] = await Promise.all([
    partSummary('stay', ids),
    partSummary('vehicle', vehicles.map((v) => v._id)),
    vehicleCalendars(vehicles, today, today)
  ]);
  res.json({
    name: req.user.name,
    email: req.user.email,
    unpaid: {
      total: stayPart.unpaid.total + vehiclePart.unpaid.total,
      count: stayPart.unpaid.count + vehiclePart.unpaid.count
    },
    stays: stays.map((stay) => ({
      _id: stay._id,
      name: stay.name,
      location: stay.location,
      image: stay.images?.[0],
      isActive: stay.isActive,
      rooms: roomUnits(stay).map((unit) => ({ id: unit.id, name: unit.name, whole: Boolean(unit.whole), totalRooms: unit.totalRooms })),
      availabilityUpdatedAt: stay.availabilityUpdatedAt || null,
      availabilityUpdatedBy: stay.availabilityUpdatedBy || null,
      ...stayPart.counts(stay._id)
    })),
    agency: agency ? { _id: agency._id, name: agency.name } : null,
    vehicles: vehicles.map((vehicle) => ({
      _id: vehicle._id,
      name: vehicle.name,
      type: vehicle.type,
      image: vehicle.images?.[0],
      isActive: vehicle.isActive,
      total: vehicle.totalQuantity || 1,
      freeToday: calendars[vehicle._id][0].free,
      availabilityUpdatedAt: vehicle.availabilityUpdatedAt || null,
      availabilityUpdatedBy: vehicle.availabilityUpdatedBy || null,
      ...vehiclePart.counts(vehicle._id)
    }))
  });
});

// ---------------------------------------------------------------------------------------
// A rental agency's vehicles: how many are free each day, and the agency's own bookings.
// ---------------------------------------------------------------------------------------
const calendarLimit = rateLimit({ name: 'owner-calendar', windowMs: 15 * MINUTE, max: 200, key: (req) => String(req.user._id) });

// Two weeks of all their vehicles side by side: ?from=YYYY-MM-DD.
router.get('/vehicles/board', async (req, res) => {
  res.json(await vehicleBoard(await ownedVehicles(req), req.query.from));
});

router.post('/vehicles/confirm', calendarLimit, async (req, res) => {
  await confirmVehicles(await ownedVehicleIds(req), 'owner');
  res.json({ message: 'Thank you! All your vehicles are marked as checked today.' });
});

addVehicleCalendarRoutes(router, '/vehicles', {
  load: ownedVehicleOr404,
  by: 'owner',
  limit: [calendarLimit],
  onClash: (vehicle, clashes) => sendOwnerClashAlert(vehicle, clashes, 'vehicle')
});

// A month of one stay: for each night and room type, rooms open, booked, on hold and free.
router.get('/stays/:id/calendar', async (req, res) => {
  const stay = await ownedStayOr404(req, res);
  if (!stay) return;
  const month = monthDays(req.query.month);
  if (!month) throw new BookingInputError('Choose a month.');
  const today = indianToday();
  const calendar = await stayCalendar(stay, month.first, month.last);
  res.json({
    stay: { _id: stay._id, name: stay.name, rooms: roomUnits(stay).map((u) => ({ id: u.id, name: u.name, whole: Boolean(u.whole), totalRooms: u.totalRooms })) },
    month: req.query.month,
    availabilityUpdatedAt: stay.availabilityUpdatedAt || null,
    days: calendar.map(({ day, closed, units }) => ({ date: isoDay(day), past: day < today, closed, units }))
  });
});

router.put('/stays/:id/availability', calendarLimit, async (req, res) => {
  const stay = await ownedStayOr404(req, res);
  if (!stay) return;
  const change = parseCalendarChange(stay, req.body);
  const updated = await applyCalendarChange(stay, change, 'owner');
  const clashes = await calendarClashes(updated, change);
  if (clashes.length) await sendOwnerClashAlert(updated, clashes);
  res.json({
    message: clashes.length
      ? 'Saved. Some of these nights already have confirmed guests: those bookings stay on, and we will call you about them.'
      : 'Calendar saved',
    clashes
  });
});

router.post('/stays/:id/availability/confirm', async (req, res) => {
  const stay = await ownedStayOr404(req, res);
  if (!stay) return;
  await confirmCalendar(stay, 'owner');
  res.json({ message: 'Thank you! Guests now see that your calendar was checked today.' });
});

// Bookings of this partner's stays and vehicles, as they may see them. One booking with both
// a stay and a vehicle of theirs is listed once for each.
const partnerBookings = async (req, filter, sort, limit) => {
  const vehicles = await ownedVehicleIds(req);
  const lists = await Promise.all([['stay', ownedIds(req)], ['vehicle', vehicles]].map(async ([kind, ids]) => (ids.length
    ? (await Package.find({ [PARTS[kind].ref]: { $in: ids }, ...filter })
      .select(OWNER_FIELDS).populate(OWNER_BOOKING_POPULATE).sort({ checkInDate: sort }).limit(limit))
      .map((booking) => ownerView(booking, kind))
    : [])));
  return lists.flat().sort((a, b) => (a.checkInDate - b.checkInDate) * sort);
};

// Requests waiting for an answer (still on hold).
router.get('/requests', async (req, res) => {
  res.json(await partnerBookings(req, { status: 'booked', requestExpiresAt: { $gt: new Date() } }, 1, 200));
});

// kind says which part of the booking the answer is about: the 'stay' (default) or the 'vehicle'.
router.post('/requests/:id/reply', replyLimit, async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Request not found' });
  const kind = partKind(req.body?.kind);
  const ids = kind === 'vehicle' ? await ownedVehicleIds(req) : ownedIds(req);
  const booking = await Package.findOne({ _id: req.params.id, [PARTS[kind].ref]: { $in: ids } }).select(OWNER_FIELDS);
  if (!booking) return res.status(404).json({ message: 'Request not found' });
  const reply = await recordReply(booking, req.body, kind);
  res.json({ message: 'Thank you, we have your answer.', reply });
});

// Confirmed guests: ?when=upcoming (default) or past.
router.get('/bookings', async (req, res) => {
  const today = dayToDate(indianToday());
  const past = req.query.when === 'past';
  res.json(await partnerBookings(
    req,
    { status: { $in: ['confirmed', 'completed'] }, checkOutDate: past ? { $lt: today } : { $gte: today } },
    past ? -1 : 1,
    past ? 100 : 300
  ));
});

module.exports = router;
