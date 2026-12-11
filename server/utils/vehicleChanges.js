const mongoose = require('mongoose');
const Package = require('../models/Package');
const Transportation = require('../models/Transportation');
const VehicleHold = require('../models/VehicleHold');
const { BookingInputError } = require('./pricing');
const {
  dayNumber, dayToDate, indianToday, isoDay, monthDays
} = require('./dates');
const { parseRange, daysOf } = require('./calendarChanges');
const { vehicleCalendars } = require('./availability');
const { contactOf, guestShortName, isRevealed } = require('./bookingInfo');
const { bookingRef } = require('./emailTemplates');

// The calendar of a vehicle we rent out: how many are free each day. The team (admin panel) and
// the rental agency (owner portal) keep it the same way: they write down the agency's own
// bookings, which take vehicles away from ours, or close whole days.

const BOARD_DAYS = 14;

const stamp = (by) => ({ availabilityUpdatedAt: new Date(), availabilityUpdatedBy: by });

const reload = (vehicle) => Transportation.findById(vehicle._id).select('+agency').lean();

// Days where confirmed guests need more of the vehicle than is now left for us.
const vehicleClashes = async (vehicle, { first, last }) => {
  const days = (await vehicleCalendars([vehicle], first, last))[vehicle._id];
  return days
    .map(({ day, closed, total, out, booked }) => ({ date: dayToDate(day), booked, open: closed ? 0 : Math.max(0, total - out) }))
    .filter((d) => d.booked > d.open);
};

// Closes days (none of the vehicle can be rented) or opens them again. Days before today are
// left alone.
const closeVehicleDays = async (vehicle, body, by) => {
  const range = parseRange(body, 'day');
  range.first = Math.max(range.first, indianToday());
  const close = body.close === true || body.close === 'true';
  await Transportation.updateOne({ _id: vehicle._id }, close
    ? { $addToSet: { unavailableDates: { $each: daysOf(range).map(dayToDate) } }, $set: stamp(by) }
    : { $pull: { unavailableDates: { $gte: dayToDate(range.first), $lte: dayToDate(range.last) } }, $set: stamp(by) });
  return { range, close, clashes: close ? await vehicleClashes(await reload(vehicle), range) : [] };
};

// Writes down one of the agency's own bookings: { from, to, count, note }. Both days count.
const addVehicleHold = async (vehicle, body, by) => {
  const range = parseRange(body, 'day');
  const total = vehicle.totalQuantity || 1;
  const count = body.count === undefined || body.count === '' || body.count === null ? 1 : Number(body.count);
  if (!Number.isInteger(count) || count < 1 || count > total) {
    throw new BookingInputError(total === 1 ? 'There is only one of this vehicle.' : `How many are out? Between 1 and ${total}.`);
  }
  const hold = await VehicleHold.create({
    vehicle: vehicle._id,
    from: dayToDate(range.first),
    to: dayToDate(range.last),
    count,
    note: typeof body.note === 'string' ? body.note.trim().slice(0, 100) || undefined : undefined,
    by
  });
  await Transportation.updateOne({ _id: vehicle._id }, { $set: stamp(by) });
  return { hold, range, clashes: await vehicleClashes(vehicle, { ...range, first: Math.max(range.first, indianToday()) }) };
};

// Resolves to whether there was one to remove.
const removeVehicleHold = async (vehicle, holdId, by) => {
  if (!mongoose.isValidObjectId(String(holdId))) return false;
  const removed = await VehicleHold.findOneAndDelete({ _id: holdId, vehicle: vehicle._id });
  if (!removed) return false;
  await Transportation.updateOne({ _id: vehicle._id }, { $set: stamp(by) });
  return true;
};

// "Our calendars are up to date": nothing changes except when they were last checked.
const confirmVehicles = (vehicleIds, by) => Transportation.updateMany({ _id: { $in: vehicleIds } }, { $set: stamp(by) });

// A month of one vehicle: the days, the agency's own bookings and ours. The agency (audience
// 'owner') sees a guest's first name and initial once confirmed, the team sees the full name.
const vehicleMonth = async (vehicle, monthText, audience) => {
  const month = monthDays(monthText);
  if (!month) throw new BookingInputError('Choose a month.');
  const from = dayToDate(month.first);
  const until = dayToDate(month.last + 1);
  const now = new Date();
  const today = indianToday();
  const [calendars, holds, bookings] = await Promise.all([
    vehicleCalendars([vehicle], month.first, month.last),
    VehicleHold.find({ vehicle: vehicle._id, from: { $lt: until }, to: { $gte: from } }).sort({ from: 1 }).lean(),
    Package.find({
      transportationId: vehicle._id,
      $or: [{ status: { $in: ['confirmed', 'completed'] } }, { status: 'booked', requestExpiresAt: { $gt: now } }],
      checkInDate: { $lt: until },
      checkOutDate: { $gt: from }
    }).select('customer userId status checkInDate checkOutDate vehicleCount').populate('userId', 'name').sort({ checkInDate: 1 })
  ]);
  return {
    vehicle: {
      _id: vehicle._id,
      name: vehicle.name,
      type: vehicle.type,
      total: vehicle.totalQuantity || 1,
      availabilityUpdatedAt: vehicle.availabilityUpdatedAt || null,
      availabilityUpdatedBy: vehicle.availabilityUpdatedBy || null
    },
    month: monthText,
    days: calendars[vehicle._id].map(({ day, ...rest }) => ({ date: isoDay(day), past: day < today, ...rest })),
    holds: holds.map((h) => ({
      _id: h._id,
      from: isoDay(dayNumber(h.from)),
      to: isoDay(dayNumber(h.to)),
      count: h.count,
      note: h.note || '',
      by: h.by
    })),
    bookings: bookings.map((b) => ({
      _id: b._id,
      ref: bookingRef(b._id),
      status: b.status,
      name: audience === 'admin' ? contactOf(b).name : (isRevealed(b) ? guestShortName(b) : ''),
      checkInDate: b.checkInDate,
      checkOutDate: b.checkOutDate,
      count: b.vehicleCount || 1
    }))
  };
};

// Two weeks of several vehicles side by side, from a day (today when not given).
const vehicleBoard = async (vehicles, fromText) => {
  const today = indianToday();
  const asked = fromText ? dayNumber(fromText) : today;
  const first = Number.isNaN(asked) ? today : Math.max(today, Math.min(asked, today + 540));
  const last = first + BOARD_DAYS - 1;
  const calendars = await vehicleCalendars(vehicles, first, last);
  return {
    from: isoDay(first),
    to: isoDay(last),
    days: daysOf({ first, last }).map(isoDay),
    vehicles: vehicles.map((v) => ({
      _id: v._id,
      name: v.name,
      type: v.type,
      total: v.totalQuantity || 1,
      isActive: v.isActive,
      availabilityUpdatedAt: v.availabilityUpdatedAt || null,
      days: calendars[v._id].map(({ day, ...rest }) => ({ date: isoDay(day), ...rest }))
    }))
  };
};

// The calendar routes of a vehicle, the same for the team and for agencies: `load(req, res)`
// finds a vehicle this person may change (or answers 404), `by` is 'admin' or 'owner', and
// `onClash(vehicle, clashes)` is called when a change clashes with confirmed guests.
const addVehicleCalendarRoutes = (router, path, { load, by, limit = [], onClash }) => {
  const saved = async (res, vehicle, clashes, message) => {
    if (clashes.length && onClash) await onClash(vehicle, clashes);
    let text = message;
    if (clashes.length) {
      text = by === 'owner'
        ? 'Saved. Some of these days already have confirmed bookings: they stay on, and we will call you about them.'
        : 'Saved, but on some of these days more are booked than are left.';
    }
    res.json({ message: text, clashes });
  };

  router.get(`${path}/:id/calendar`, async (req, res) => {
    const vehicle = await load(req, res);
    if (vehicle) res.json(await vehicleMonth(vehicle, req.query.month, by));
  });

  router.put(`${path}/:id/availability`, ...limit, async (req, res) => {
    const vehicle = await load(req, res);
    if (!vehicle) return;
    const { close, clashes } = await closeVehicleDays(vehicle, req.body || {}, by);
    await saved(res, vehicle, clashes, close ? 'Days closed' : 'Days open again');
  });

  router.post(`${path}/:id/availability/confirm`, ...limit, async (req, res) => {
    const vehicle = await load(req, res);
    if (!vehicle) return;
    await confirmVehicles([vehicle._id], by);
    res.json({ message: 'Marked as checked today' });
  });

  router.post(`${path}/:id/holds`, ...limit, async (req, res) => {
    const vehicle = await load(req, res);
    if (!vehicle) return;
    const { clashes } = await addVehicleHold(vehicle, req.body || {}, by);
    await saved(res.status(201), vehicle, clashes, 'Booking added to the calendar');
  });

  router.delete(`${path}/:id/holds/:holdId`, ...limit, async (req, res) => {
    const vehicle = await load(req, res);
    if (!vehicle) return;
    if (!await removeVehicleHold(vehicle, req.params.holdId, by)) return res.status(404).json({ message: 'That booking was already removed.' });
    res.json({ message: 'Removed from the calendar' });
  });
};

module.exports = {
  addVehicleCalendarRoutes, confirmVehicles, vehicleBoard
};
