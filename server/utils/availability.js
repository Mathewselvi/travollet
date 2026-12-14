const Package = require('../models/Package');
const Stay = require('../models/Stay');
const Transportation = require('../models/Transportation');
const Sightseeing = require('../models/Sightseeing');
const VehicleHold = require('../models/VehicleHold');
const {
  DAY_MS, dayNumber, dayToDate, formatDay, nightsOf, monthDayOf
} = require('./dates');
const { roomUnits, unitFor } = require('./stayRates');
const { guestStayName } = require('./catalog');

// Bookings that hold rooms/vehicles/places: confirmed or completed trips, and requests
// still inside their hold time. Requests sent from the old website have no hold time, so
// they hold nothing; they show as expired and the team can still confirm them.
const holdsInventory = (now = new Date()) => ({
  $or: [
    { status: { $in: ['confirmed', 'completed'] } },
    { status: 'booked', requestExpiresAt: { $gt: now } }
  ]
});

// Requests whose hold time has passed, or that never had one (old website).
const expiredRequestFilter = (now = new Date()) => ({ status: 'booked', requestExpiresAt: { $not: { $gt: now } } });

const isRequestExpired = (booking, now = new Date()) => (
  booking.status === 'booked' && !(booking.requestExpiresAt && new Date(booking.requestExpiresAt) > now)
);

// First blocked day among `days`, or undefined.
const firstBlockedDay = (unavailableDates = [], days) => {
  const blocked = new Set(unavailableDates.map(dayNumber));
  return days.find((day) => blocked.has(day));
};

const overlappingBookings = (field, ids, start, end, excludeId, extraFields = '') => Package.find({
  [field]: { $in: ids },
  checkInDate: { $lt: end },
  checkOutDate: { $gt: start },
  ...(excludeId ? { _id: { $ne: excludeId } } : {}),
  ...holdsInventory()
}).select(`${field} numberOfRooms vehicleCount checkInDate checkOutDate ${extraFields}`).lean();

// ---------------------------------------------------------------------------------------
// Stays. Rooms are counted per room type and per night. On each night we may sell the rooms
// the calendar says are open (set by the team or by the owner), otherwise all of them; none on
// nights the whole stay is closed. The full property shares the rooms: while it is booked no
// room can be sold, and it can only be sold on nights when every room is open and none is taken.
// ---------------------------------------------------------------------------------------

// Bookings of the full property are counted under this key, rooms under their room type's id.
const WHOLE_KEY = 'whole';
const unitKeyOf = (unit) => (unit.whole ? WHOLE_KEY : unit.id || '');

// Rooms open on each night, per room type: Map `${roomTypeId}|${day}` → rooms set in the calendar.
const openOverrides = (stay) => {
  const map = new Map();
  for (const entry of stay.roomsOpen || []) {
    map.set(`${entry.roomType ? String(entry.roomType) : ''}|${dayNumber(entry.date)}`, entry.rooms);
  }
  return map;
};

const roomsOpenOn = (stay, unit, day, { overrides = openOverrides(stay), closed } = {}) => {
  const closedDays = closed || new Set((stay.unavailableDates || []).map(dayNumber));
  if (closedDays.has(day)) return 0;
  const set = overrides.get(`${unit.id || ''}|${day}`);
  return set === undefined ? unit.totalRooms : Math.max(0, Math.min(set, unit.totalRooms));
};

// Rooms taken on each night of `days` for each room type of a stay (and the full property), from
// its bookings: Map unitKey → Map day → { booked, held }. `held` are requests still waiting.
const roomsTaken = (stay, bookings, days) => {
  const units = roomUnits(stay);
  const rooms = units.filter((unit) => !unit.whole);
  const whole = units.find((unit) => unit.whole);
  const taken = new Map([...units.map((unit) => [unitKeyOf(unit), new Map()]), [WHOLE_KEY, new Map()]]);
  const wanted = new Set(days);
  for (const booking of bookings) {
    // A booking whose room type was removed counts against the first room.
    const named = unitFor(stay, booking.roomTypeId);
    const unit = named || (whole && String(booking.roomTypeId || '') === whole.id ? whole : rooms[0] || units[0]);
    const perDay = taken.get(unitKeyOf(unit));
    const kind = booking.status === 'booked' ? 'held' : 'booked';
    for (let day = dayNumber(booking.checkInDate); day < dayNumber(booking.checkOutDate); day += 1) {
      if (!wanted.has(day)) continue;
      const entry = perDay.get(day) || { booked: 0, held: 0 };
      entry[kind] += unit.whole ? 1 : booking.numberOfRooms || 1;
      perDay.set(day, entry);
    }
  }
  return taken;
};

const NONE = { booked: 0, held: 0 };

// One night of a stay, for each room type and the full property: rooms open, booked, held and
// free. `wholeBooked`: the full property is booked (or held), so the rooms are taken by it.
// `roomsTaken`: a room is booked or closed, so the full property can't be sold.
const nightOfStay = (stay, units, taken, day, options) => {
  const rows = units.map((unit) => {
    const used = taken.get(unitKeyOf(unit)).get(day) || NONE;
    const open = roomsOpenOn(stay, unit, day, options);
    return { unit, open, booked: used.booked, held: used.held, free: Math.max(0, open - used.booked - used.held) };
  });
  const wholeUsed = taken.get(WHOLE_KEY).get(day) || NONE;
  const wholeBooked = wholeUsed.booked + wholeUsed.held > 0;
  const roomsBusy = rows.some((row) => !row.unit.whole && (row.booked + row.held > 0 || row.open < row.unit.totalRooms));
  for (const row of rows) {
    if (row.unit.whole && roomsBusy) {
      row.free = 0;
      row.roomsTaken = true;
    }
    if (!row.unit.whole && wholeBooked) {
      row.free = 0;
      row.wholeBooked = true;
    }
  }
  return rows;
};

const stayBookings = (stayIds, start, end, excludeId) => overlappingBookings(
  'stayId', stayIds, start, end, excludeId, 'roomTypeId status'
);

// Free rooms of each room type (and the full property, 0 or 1) for each stay over the dates (the
// fewest free on any night): { [stayId]: [{ unit, free }] }.
const freeRoomsByUnit = async (stays, checkIn, checkOut, excludeId) => {
  const nights = nightsOf(checkIn, checkOut);
  const bookings = stays.length ? await stayBookings(stays.map((s) => s._id), new Date(checkIn), new Date(checkOut), excludeId) : [];
  const result = {};
  for (const stay of stays) {
    const mine = bookings.filter((b) => String(b.stayId) === String(stay._id));
    const taken = roomsTaken(stay, mine, nights);
    const options = { overrides: openOverrides(stay), closed: new Set((stay.unavailableDates || []).map(dayNumber)) };
    const units = roomUnits(stay);
    const free = units.map(() => Infinity);
    for (const day of nights) {
      nightOfStay(stay, units, taken, day, options).forEach((row, i) => { free[i] = Math.min(free[i], row.free); });
    }
    result[stay._id] = units.map((unit, i) => ({ unit, free: free[i] === Infinity ? 0 : free[i] }));
  }
  return result;
};

// Free rooms for each stay over the dates, all room types together (for a place rented only
// whole, 1 when it is free): { [stayId]: number }.
const freeRoomsByStay = async (stays, checkIn, checkOut, excludeId) => {
  const byUnit = await freeRoomsByUnit(stays, checkIn, checkOut, excludeId);
  return Object.fromEntries(Object.entries(byUnit).map(([id, units]) => {
    const rooms = units.filter((u) => !u.unit.whole);
    return [id, (rooms.length ? rooms : units).reduce((sum, u) => sum + u.free, 0)];
  }));
};

// A month (or any days) of a stay's calendar, night by night and room type by room type:
// how many rooms are open, booked, held by requests and still free. For the admin and owner
// calendars and the guests' price calendar.
const stayCalendar = async (stay, firstDay, lastDay) => {
  const days = [];
  for (let day = firstDay; day <= lastDay; day += 1) days.push(day);
  const bookings = await stayBookings([stay._id], dayToDate(firstDay), dayToDate(lastDay + 1));
  const taken = roomsTaken(stay, bookings, days);
  const overrides = openOverrides(stay);
  const closed = new Set((stay.unavailableDates || []).map(dayNumber));
  const units = roomUnits(stay);
  return days.map((day) => ({
    day,
    closed: closed.has(day),
    units: nightOfStay(stay, units, taken, day, { overrides, closed }).map((row) => ({
      id: row.unit.id,
      name: row.unit.name,
      whole: Boolean(row.unit.whole),
      total: row.unit.totalRooms,
      open: row.open,
      custom: overrides.get(`${row.unit.id || ''}|${day}`) !== undefined,
      booked: row.booked,
      held: row.held,
      free: row.free,
      wholeBooked: Boolean(row.wholeBooked),
      roomsTaken: Boolean(row.roomsTaken)
    }))
  }));
};

// ---------------------------------------------------------------------------------------
// Vehicles
// ---------------------------------------------------------------------------------------

// Day by day, for each vehicle: how many there are, out with the agency's own customers or in for
// repair (`out`), booked, on hold for requests and still free:
// { [vehicleId]: [{ day, closed, total, out, booked, held, free }] }.
// A vehicle is taken from the pickup day up to, not including, the return day.
const vehicleCalendars = async (vehicles, firstDay, lastDay, excludeId) => {
  const days = [];
  for (let day = firstDay; day <= lastDay; day += 1) days.push(day);
  const ids = vehicles.map((v) => v._id);
  const start = dayToDate(firstDay);
  const end = dayToDate(lastDay + 1);
  const [bookings, holds] = ids.length && days.length ? await Promise.all([
    overlappingBookings('transportationId', ids, start, end, excludeId, 'status'),
    VehicleHold.find({ vehicle: { $in: ids }, from: { $lt: end }, to: { $gte: start } }).select('vehicle from to count').lean()
  ]) : [[], []];

  const result = {};
  for (const vehicle of vehicles) {
    const id = String(vehicle._id);
    const total = vehicle.totalQuantity || 1;
    const closedDays = new Set((vehicle.unavailableDates || []).map(dayNumber));
    const mine = bookings.filter((b) => String(b.transportationId) === id)
      .map((b) => ({ from: dayNumber(b.checkInDate), until: dayNumber(b.checkOutDate), count: b.vehicleCount || 1, held: b.status === 'booked' }));
    const theirs = holds.filter((h) => String(h.vehicle) === id)
      .map((h) => ({ from: dayNumber(h.from), until: dayNumber(h.to) + 1, count: h.count }));
    const used = (list, day) => list.reduce((sum, b) => (b.from <= day && day < b.until ? sum + b.count : sum), 0);
    result[id] = days.map((day) => {
      const closed = closedDays.has(day);
      const out = used(theirs, day);
      const booked = used(mine.filter((b) => !b.held), day);
      const held = used(mine.filter((b) => b.held), day);
      return { day, closed, total, out, booked, held, free: closed ? 0 : Math.max(0, total - out - booked - held) };
    });
  }
  return result;
};

// Free vehicles of each kind over the dates (the fewest free on any day): { [vehicleId]: number }.
const freeVehicles = async (vehicles, checkIn, checkOut, excludeId) => {
  const days = nightsOf(checkIn, checkOut);
  if (!days.length) return Object.fromEntries(vehicles.map((v) => [v._id, 0]));
  const calendars = await vehicleCalendars(vehicles, days[0], days[days.length - 1], excludeId);
  return Object.fromEntries(Object.entries(calendars).map(([id, list]) => [id, Math.min(...list.map((d) => d.free))]));
};

// ---------------------------------------------------------------------------------------
// Experiences. Places are counted per day, or per start time when the experience has start
// times. A private trip takes whole groups of places (a jeep of its own takes the jeep's seats).
// ---------------------------------------------------------------------------------------

// Activities of a booking with their day. Bookings made before activities had a day
// are counted on the day after check-in.
const scheduleOf = (booking) => {
  if (booking.sightseeingSchedule && booking.sightseeingSchedule.length) return booking.sightseeingSchedule;
  const day = Math.min(dayNumber(booking.checkInDate) + 1, dayNumber(booking.checkOutDate));
  return (booking.sightseeingIds || []).map((id) => ({ sightseeing: id, date: dayToDate(day) }));
};

// The yearly closed season a day falls in ('MM-DD' to 'MM-DD', may run over the new year).
const closedSeasonOn = (activity, day) => {
  const monthDay = monthDayOf(day);
  return (activity.closedSeasons || []).find((season) => (season.from <= season.to
    ? monthDay >= season.from && monthDay <= season.to
    : monthDay >= season.from || monthDay <= season.to)) || null;
};

// Why an experience is not running on a day, or ''.
const closedReason = (activity, day) => {
  if ((activity.unavailableDates || []).some((d) => dayNumber(d) === day)) return 'Not running';
  const season = closedSeasonOn(activity, day);
  return season ? (season.reason || 'Closed for the season') : '';
};

const hasSlots = (activity) => Boolean(activity.slots && activity.slots.length);
const firstSlotTime = (activity) => (hasSlots(activity) ? activity.slots[0].time : '');

// The start time a booking entry uses: its own if the experience still has it, else the first.
const slotTimeOf = (activity, time) => {
  if (!hasSlots(activity)) return '';
  return activity.slots.some((slot) => slot.time === time) ? time : firstSlotTime(activity);
};

const capacityOf = (activity, time) => {
  if (!hasSlots(activity)) return activity.maxSlotsPerDay || 50;
  return (activity.slots.find((slot) => slot.time === time) || activity.slots[0]).capacity;
};

const slotLabel = (activity, time) => {
  const slot = hasSlots(activity) ? activity.slots.find((s) => s.time === time) : null;
  return slot ? (slot.label ? `${slot.label}, ${slot.time}` : slot.time) : '';
};

// Places a group takes: one per person, or whole groups for a private trip.
const placesFor = (activity, people, isPrivate) => {
  if (!isPrivate || !activity || !activity.privateGroupSize) return people;
  return Math.ceil(people / activity.privateGroupSize) * activity.privateGroupSize;
};

// Places already taken per experience, day and start time:
// Map `${activityId}|${day}|${time}` → places ('' as time for experiences without start times).
const activityLoad = async (activities, fromDay, toDay, excludeId) => {
  const list = activities.filter((a) => a && a._id);
  if (!list.length) return new Map();
  const byId = new Map(list.map((a) => [String(a._id), a]));
  const ids = [...byId.keys()];
  const from = dayToDate(fromDay);
  const until = dayToDate(toDay + 1);

  const bookings = await Package.find({
    $and: [
      holdsInventory(),
      excludeId ? { _id: { $ne: excludeId } } : {},
      {
        $or: [
          { sightseeingSchedule: { $elemMatch: { sightseeing: { $in: ids }, date: { $gte: from, $lt: until } } } },
          {
            sightseeingIds: { $in: ids },
            'sightseeingSchedule.0': { $exists: false },
            checkInDate: { $gte: dayToDate(fromDay - 1), $lt: until }
          }
        ]
      }
    ]
  }).select('sightseeingIds sightseeingSchedule numberOfPeople checkInDate checkOutDate').lean();

  const load = new Map();
  for (const booking of bookings) {
    for (const entry of scheduleOf(booking)) {
      const activity = byId.get(String(entry.sightseeing));
      const day = dayNumber(entry.date);
      if (!activity || day < fromDay || day > toDay) continue;
      const key = `${activity._id}|${day}|${slotTimeOf(activity, entry.time)}`;
      load.set(key, (load.get(key) || 0) + placesFor(activity, booking.numberOfPeople || 0, entry.private));
    }
  }
  return load;
};

const placesTaken = (load, activity, day, time) => load.get(`${activity._id}|${day}|${slotTimeOf(activity, time)}`) || 0;

// Places left on a day (at a start time), and why none if it is closed.
const placesLeft = (load, activity, day, time) => {
  const reason = closedReason(activity, day);
  if (reason) return { left: 0, closed: reason };
  const slot = slotTimeOf(activity, time);
  return { left: Math.max(0, capacityOf(activity, slot) - placesTaken(load, activity, day, slot)), closed: '' };
};

// Days (YYYY-MM-DD) from `firstDay` to `lastDay` with room for `places` at some start time.
const openDays = (load, activity, firstDay, lastDay, people, isPrivate = false) => {
  const needed = placesFor(activity, people, isPrivate || activity.privateOnly);
  const times = hasSlots(activity) ? activity.slots.map((s) => s.time) : [''];
  const days = [];
  for (let day = firstDay; day <= lastDay; day += 1) {
    if (times.some((time) => placesLeft(load, activity, day, time).left >= needed)) {
      days.push(dayToDate(day).toISOString().slice(0, 10));
    }
  }
  return days;
};

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Can this trip be booked? Resolves to { available: true } or { available: false, message }.
// Every part is optional: a booking may be just a vehicle or just an experience.
const checkAvailability = async ({
  stayId,
  roomTypeId,
  numberOfRooms = 1,
  transportationId,
  vehicleCount = 1,
  schedule = [],
  checkInDate,
  checkOutDate,
  numberOfPeople = 1,
  excludePackageId
}) => {
  const start = new Date(checkInDate);
  const end = new Date(checkOutDate);
  const nights = nightsOf(start, end);

  if (stayId) {
    const stay = await Stay.findById(stayId).lean();
    if (!stay) return { available: false, message: 'This stay is no longer available.' };
    const name = guestStayName(stay);

    const blockedNight = firstBlockedDay(stay.unavailableDates, nights);
    if (blockedNight !== undefined) {
      return { available: false, message: `${name} is not taking guests on ${formatDay(blockedNight)}.` };
    }
    const unit = unitFor(stay, roomTypeId);
    if (!unit) return { available: false, message: `That room type is no longer offered at ${name}.` };
    const units = (await freeRoomsByUnit([stay], start, end, excludePackageId))[stay._id];
    const freeRooms = units.find((u) => u.unit.id === unit.id).free;
    if (unit.whole && freeRooms < 1) {
      return { available: false, message: `${name} can't be booked as a full property for these dates: some rooms are already taken.` };
    }
    if (!unit.whole && freeRooms < numberOfRooms) {
      const what = unit.name ? `${unit.name} at ${name}` : name;
      return {
        available: false,
        message: freeRooms > 0
          ? `Only ${plural(freeRooms, 'room')} left in ${what} for these dates.`
          : `No rooms available in ${what} for these dates.`
      };
    }
  }

  if (transportationId) {
    const vehicle = await Transportation.findById(transportationId).lean();
    if (!vehicle) return { available: false, message: 'The selected vehicle is no longer available.' };
    const blockedDay = firstBlockedDay(vehicle.unavailableDates, nights);
    if (blockedDay !== undefined) {
      return { available: false, message: `${vehicle.name} is not available on ${formatDay(blockedDay)}.` };
    }
    const free = (await freeVehicles([vehicle], start, end, excludePackageId))[vehicle._id];
    const wanted = vehicleCount || 1;
    if (free < wanted) {
      return {
        available: false,
        message: free > 0
          ? `Only ${free} × ${vehicle.name} left for these dates.`
          : `${vehicle.name} is fully booked for these dates.`
      };
    }
  }

  if (schedule.length) {
    const ids = [...new Set(schedule.map((item) => String(item.sightseeing)))];
    const activities = await Sightseeing.find({ _id: { $in: ids } }).lean();
    const byId = new Map(activities.map((a) => [String(a._id), a]));
    const days = schedule.map((item) => dayNumber(item.date));
    const load = await activityLoad(activities, Math.min(...days), Math.max(...days), excludePackageId);
    const requested = new Map();

    for (const item of schedule) {
      const activity = byId.get(String(item.sightseeing));
      if (!activity) return { available: false, message: 'One of the selected experiences is no longer available.' };
      const day = dayNumber(item.date);
      const reason = closedReason(activity, day);
      if (reason) {
        return { available: false, message: `${activity.name} is not running on ${formatDay(day)}${reason !== 'Not running' ? ` (${reason})` : ''}.` };
      }
      const time = slotTimeOf(activity, item.time);
      const key = `${activity._id}|${day}|${time}`;
      requested.set(key, (requested.get(key) || 0) + placesFor(activity, numberOfPeople, item.private));
      const capacity = capacityOf(activity, time);
      const taken = placesTaken(load, activity, day, time);
      if (taken + requested.get(key) > capacity) {
        const left = Math.max(0, capacity - taken);
        const when = `${formatDay(day)}${time ? ` at ${time}` : ''}`;
        let message = `${activity.name} is full on ${when}.`;
        if (left) {
          message = item.private
            ? `${activity.name} has only ${plural(left, 'place')} left on ${when}: not enough for a private trip.`
            : `${activity.name} has only ${plural(left, 'place')} left on ${when}.`;
        }
        return { available: false, message };
      }
    }
  }

  return { available: true };
};

module.exports = {
  DAY_MS,
  dayNumber,
  dayToDate,
  formatDay,
  nightsOf,
  holdsInventory,
  expiredRequestFilter,
  isRequestExpired,
  firstBlockedDay,
  openOverrides,
  roomsOpenOn,
  freeRoomsByUnit,
  freeRoomsByStay,
  stayCalendar,
  vehicleCalendars,
  freeVehicles,
  activityLoad,
  placesLeft,
  placesFor,
  openDays,
  closedReason,
  closedSeasonOn,
  slotTimeOf,
  slotLabel,
  capacityOf,
  scheduleOf,
  checkAvailability
};
