const Package = require('../models/Package');
const Stay = require('../models/Stay');
const Transportation = require('../models/Transportation');
const Sightseeing = require('../models/Sightseeing');

const DAY_MS = 24 * 60 * 60 * 1000;

// Calendar dates are stored as UTC midnight ('2026-12-10' → 2026-12-10T00:00:00Z), so all
// whole-day maths uses UTC day numbers. This keeps results the same on a UTC server (Vercel)
// and on a laptop in India.
const dayNumber = (date) => Math.floor(new Date(date).getTime() / DAY_MS);
const dayToDate = (day) => new Date(day * DAY_MS);
const formatDay = (day) => dayToDate(day).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

// The nights a stay covers: check-in night up to, not including, check-out.
const nightsOf = (checkIn, checkOut) => {
  const nights = [];
  for (let d = dayNumber(checkIn); d < dayNumber(checkOut); d += 1) nights.push(d);
  return nights;
};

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

// Highest number of units in use on any single one of `days`.
const peakUsage = (bookings, days, unitsOf) => {
  let peak = 0;
  for (const day of days) {
    let used = 0;
    for (const booking of bookings) {
      if (dayNumber(booking.checkInDate) <= day && day < dayNumber(booking.checkOutDate)) used += unitsOf(booking);
    }
    peak = Math.max(peak, used);
  }
  return peak;
};

const overlappingBookings = (field, ids, start, end, excludeId) => Package.find({
  [field]: { $in: ids },
  checkInDate: { $lt: end },
  checkOutDate: { $gt: start },
  ...(excludeId ? { _id: { $ne: excludeId } } : {}),
  ...holdsInventory()
}).select(`${field} numberOfRooms vehicleCount checkInDate checkOutDate`).lean();

// Free rooms for each stay over the given dates: { [stayId]: number }.
const freeRoomsByStay = async (stays, checkIn, checkOut, excludeId) => {
  const nights = nightsOf(checkIn, checkOut);
  const bookings = await overlappingBookings('stayId', stays.map((s) => s._id), new Date(checkIn), new Date(checkOut), excludeId);
  const free = {};
  for (const stay of stays) {
    if (firstBlockedDay(stay.unavailableDates, nights) !== undefined) {
      free[stay._id] = 0;
      continue;
    }
    const mine = bookings.filter((b) => String(b.stayId) === String(stay._id));
    free[stay._id] = Math.max(0, (stay.totalRooms || 1) - peakUsage(mine, nights, (b) => b.numberOfRooms || 1));
  }
  return free;
};

// Free vehicles of each type over the given dates (a booking uses `vehicleCount` of them).
const freeVehicles = async (vehicles, checkIn, checkOut, excludeId) => {
  const days = nightsOf(checkIn, checkOut);
  const bookings = await overlappingBookings('transportationId', vehicles.map((v) => v._id), new Date(checkIn), new Date(checkOut), excludeId);
  const free = {};
  for (const vehicle of vehicles) {
    if (firstBlockedDay(vehicle.unavailableDates, days) !== undefined) {
      free[vehicle._id] = 0;
      continue;
    }
    const mine = bookings.filter((b) => String(b.transportationId) === String(vehicle._id));
    free[vehicle._id] = Math.max(0, (vehicle.totalQuantity || 1) - peakUsage(mine, days, (b) => b.vehicleCount || 1));
  }
  return free;
};

// Activities of a booking with their day. Bookings made before activities had a day
// are counted on the day after check-in.
const scheduleOf = (booking) => {
  if (booking.sightseeingSchedule && booking.sightseeingSchedule.length) return booking.sightseeingSchedule;
  const day = Math.min(dayNumber(booking.checkInDate) + 1, dayNumber(booking.checkOutDate));
  return (booking.sightseeingIds || []).map((id) => ({ sightseeing: id, date: dayToDate(day) }));
};

// People already booked per activity per day, as a Map of `${activityId}:${day}` → people.
const activityLoad = async (activityIds, fromDay, toDay, excludeId) => {
  const ids = [...new Set(activityIds.map(String))];
  if (!ids.length) return new Map();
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

  const wanted = new Set(ids);
  const load = new Map();
  for (const booking of bookings) {
    for (const entry of scheduleOf(booking)) {
      const id = String(entry.sightseeing);
      const day = dayNumber(entry.date);
      if (!wanted.has(id) || day < fromDay || day > toDay) continue;
      const key = `${id}:${day}`;
      load.set(key, (load.get(key) || 0) + (booking.numberOfPeople || 0));
    }
  }
  return load;
};

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Can this trip be booked? Resolves to { available: true } or { available: false, message }.
// Every part is optional: a booking may be just a vehicle or just an experience.
const checkAvailability = async ({
  stayId,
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

    const blockedNight = firstBlockedDay(stay.unavailableDates, nights);
    if (blockedNight !== undefined) {
      return { available: false, message: `${stay.name} is not taking guests on ${formatDay(blockedNight)}.` };
    }
    const freeRooms = (await freeRoomsByStay([stay], start, end, excludePackageId))[stay._id];
    if (freeRooms < numberOfRooms) {
      return {
        available: false,
        message: freeRooms > 0
          ? `Only ${plural(freeRooms, 'room')} left at ${stay.name} for these dates.`
          : `No rooms available at ${stay.name} for these dates.`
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
    const load = await activityLoad(ids, Math.min(...days), Math.max(...days), excludePackageId);
    const requested = new Map();

    for (const item of schedule) {
      const id = String(item.sightseeing);
      const day = dayNumber(item.date);
      const activity = byId.get(id);
      if (!activity) return { available: false, message: 'One of the selected experiences is no longer available.' };
      if ((activity.unavailableDates || []).some((d) => dayNumber(d) === day)) {
        return { available: false, message: `${activity.name} is not running on ${formatDay(day)}.` };
      }
      const key = `${id}:${day}`;
      requested.set(key, (requested.get(key) || 0) + numberOfPeople);
      const capacity = activity.maxSlotsPerDay || 50;
      const booked = load.get(key) || 0;
      if (booked + requested.get(key) > capacity) {
        const left = Math.max(0, capacity - booked);
        return {
          available: false,
          message: left
            ? `${activity.name} has only ${plural(left, 'place')} left on ${formatDay(day)}.`
            : `${activity.name} is full on ${formatDay(day)}.`
        };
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
  freeRoomsByStay,
  freeVehicles,
  activityLoad,
  scheduleOf,
  checkAvailability
};
