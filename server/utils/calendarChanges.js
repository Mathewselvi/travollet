const mongoose = require('mongoose');
const Stay = require('../models/Stay');
const { BookingInputError } = require('./pricing');
const { dayNumber, dayToDate, indianToday } = require('./dates');
const { roomUnits } = require('./stayRates');
const { stayCalendar } = require('./availability');

const MAX_RANGE_DAYS = 366;

const parseDay = (value, label) => {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) throw new BookingInputError(`Choose the ${label}.`);
  return dayNumber(date);
};

// { from, to } → { first, last } day numbers. `word` is what is being chosen: nights of a stay,
// days of a vehicle.
const parseRange = (body, word) => {
  const first = parseDay(body.from, `first ${word}`);
  const last = body.to ? parseDay(body.to, `last ${word}`) : first;
  if (last < first) throw new BookingInputError(`The last ${word} must be on or after the first.`);
  if (last - first + 1 > MAX_RANGE_DAYS) throw new BookingInputError('Change at most a year at a time.');
  if (last < indianToday()) throw new BookingInputError(`${word === 'night' ? 'Nights' : 'Days'} in the past can't be changed.`);
  return { first, last };
};

// A change to a stay's calendar, from the team or the owner, over a range of nights:
//   { from, to, close: true | false }                  close or reopen the whole stay
//   { from, to, roomType, rooms: number | null }       rooms we may sell (null: all of them)
// Nights before today are left alone.
const parseCalendarChange = (stay, body = {}) => {
  const { first, last } = parseRange(body, 'night');
  const range = { first: Math.max(first, indianToday()), last };

  if (body.close !== undefined) return { ...range, kind: 'close', close: body.close === true || body.close === 'true' };

  const units = roomUnits(stay);
  let unit = units[0];
  if (unit.id !== null) {
    unit = units.find((u) => u.id === String(body.roomType || ''));
    if (!unit) throw new BookingInputError('Choose the room type to change.');
  }
  let rooms = null;
  if (body.rooms !== null && body.rooms !== undefined && body.rooms !== '') {
    rooms = Number(body.rooms);
    if (!Number.isInteger(rooms) || rooms < 0 || rooms > unit.totalRooms) {
      throw new BookingInputError(`Rooms open must be between 0 and ${unit.totalRooms}${unit.name ? ` (${unit.name})` : ''}.`);
    }
    // All of them is the normal state, so nothing needs to be kept.
    if (rooms === unit.totalRooms) rooms = null;
  }
  return { ...range, kind: 'rooms', unit, rooms };
};

const daysOf = ({ first, last }) => {
  const days = [];
  for (let day = first; day <= last; day += 1) days.push(day);
  return days;
};

// Saves the change, and notes who last updated the calendar and when. Old entries (more than a
// month ago) are cleared out on the way.
const applyCalendarChange = async (stay, change, by) => {
  const stamp = { availabilityUpdatedAt: new Date(), availabilityUpdatedBy: by };
  const from = dayToDate(change.first);
  const to = dayToDate(change.last);
  const longAgo = dayToDate(indianToday() - 31);

  if (change.kind === 'close') {
    const update = change.close
      ? { $addToSet: { unavailableDates: { $each: daysOf(change).map(dayToDate) } }, $set: stamp }
      : { $pull: { unavailableDates: { $gte: from, $lte: to } }, $set: stamp };
    await Stay.updateOne({ _id: stay._id }, update);
  } else {
    const roomType = change.unit.id ? new mongoose.Types.ObjectId(change.unit.id) : null;
    await Stay.updateOne({ _id: stay._id }, {
      $pull: { roomsOpen: { $or: [{ date: { $gte: from, $lte: to }, roomType }, { date: { $lt: longAgo } }] } },
      $set: stamp
    });
    if (change.rooms !== null) {
      const entries = daysOf(change).map((day) => ({ date: dayToDate(day), rooms: change.rooms, ...(roomType ? { roomType } : {}) }));
      await Stay.updateOne({ _id: stay._id }, { $push: { roomsOpen: { $each: entries } } });
    }
  }
  return Stay.findById(stay._id).lean();
};

// Nights in the change where confirmed guests need more rooms than are now open. A group that
// booked the full property needs every room.
const calendarClashes = async (stay, change) => {
  const calendar = await stayCalendar(stay, change.first, change.last);
  const clashes = [];
  for (const { day, units } of calendar) {
    const wholeConfirmed = units.some((unit) => unit.whole && unit.booked > 0);
    for (const unit of units) {
      if (change.kind === 'rooms' && unit.id !== change.unit.id) continue;
      const booked = !unit.whole && wholeConfirmed ? unit.total : unit.booked;
      if (booked > unit.open) {
        clashes.push({ date: dayToDate(day), roomType: unit.name || undefined, booked, open: unit.open });
      }
    }
  }
  return clashes;
};

// "My calendar is up to date": nothing changes except the date guests see.
const confirmCalendar = (stay, by) => Stay.updateOne(
  { _id: stay._id },
  { $set: { availabilityUpdatedAt: new Date(), availabilityUpdatedBy: by } }
);

module.exports = {
  parseRange, daysOf, parseCalendarChange, applyCalendarChange, calendarClashes, confirmCalendar
};
