const mongoose = require('mongoose');
const Stay = require('../models/Stay');
const Transportation = require('../models/Transportation');
const Sightseeing = require('../models/Sightseeing');
const AirportTransfer = require('../models/AirportTransfer');
const { DAY_MS, dayNumber, dayToDate, nightsOf } = require('./dates');
const {
  unitFor, stayQuote, roomsFor, mealPlanOf, MEAL_LABELS
} = require('./stayRates');
const { guestStayName } = require('./catalog');

const MAX_GUESTS = 50;
const MAX_ROOMS = 20;
const MAX_NIGHTS = 30;
const MAX_VEHICLES_PER_TYPE = 10;

// A problem with the customer's input. Routes turn it into a 4xx response with this message.
class BookingInputError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const parseGuestCount = (value) => {
  const guests = Number(value);
  if (!Number.isInteger(guests) || guests < 1 || guests > MAX_GUESTS) {
    throw new BookingInputError(`Number of travellers must be between 1 and ${MAX_GUESTS}.`);
  }
  return guests;
};

// How many of one vehicle (2 scooters for 4 friends). Defaults to 1.
const parseVehicleCount = (value) => {
  if (value === undefined || value === null || value === '') return 1;
  const count = Number(value);
  if (!Number.isInteger(count) || count < 1 || count > MAX_VEHICLES_PER_TYPE) {
    throw new BookingInputError(`Number of vehicles must be between 1 and ${MAX_VEHICLES_PER_TYPE}.`);
  }
  return count;
};

const parseRoomCount = (value) => {
  const rooms = Number(value);
  if (!Number.isInteger(rooms) || rooms < 1 || rooms > MAX_ROOMS) {
    throw new BookingInputError(`Number of rooms must be between 1 and ${MAX_ROOMS}.`);
  }
  return rooms;
};

// Check-in dates arrive as 'YYYY-MM-DD' (UTC midnight). One day of slack keeps Indian
// late-night bookings from being rejected as "in the past".
const parseStartDate = (value, { allowPast = false } = {}) => {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) {
    throw new BookingInputError('Please choose a valid check-in date.');
  }
  if (!allowPast && date.getTime() < Date.now() - DAY_MS) {
    throw new BookingInputError('Check-in date cannot be in the past.');
  }
  return dayToDate(dayNumber(date));
};

const parseStayDates = (checkInDate, checkOutDate, options) => {
  const start = parseStartDate(checkInDate, options);
  const endRaw = new Date(checkOutDate);
  if (!checkOutDate || Number.isNaN(endRaw.getTime())) {
    throw new BookingInputError('Please choose a valid check-out date.');
  }
  const end = dayToDate(dayNumber(endRaw));
  const nights = dayNumber(end) - dayNumber(start);
  if (nights < 1) throw new BookingInputError('Check-out must be at least one day after check-in.');
  if (nights > MAX_NIGHTS) {
    throw new BookingInputError(`Stays longer than ${MAX_NIGHTS} nights need a custom quote. Please message us.`);
  }
  return { start, end, nights };
};

// Default day for the k-th activity: spread over the trip, starting the day after arrival.
const defaultActivityDay = (index, firstDay, nights) => Math.min(firstDay + (index % Math.max(1, nights)) + 1, firstDay + nights);

// Activities with the day each one happens, and optionally the start time and whether it is a
// private trip. Accepts [{ sightseeing, date, time, private }] or a plain list of ids.
// Experiences booked on their own default to the first day; in a trip, to the day after arrival.
const normaliseSchedule = ({ sightseeingSchedule, sightseeingIds }, start, end, { onFirstDay = false } = {}) => {
  const firstDay = dayNumber(start);
  const lastDay = dayNumber(end);
  const nights = lastDay - firstDay;
  const items = Array.isArray(sightseeingSchedule) && sightseeingSchedule.length
    ? sightseeingSchedule.map((s) => ({
      sightseeing: s && s.sightseeing,
      date: s && s.date,
      time: s && typeof s.time === 'string' ? s.time.trim().slice(0, 5) : '',
      private: Boolean(s && (s.private === true || s.private === 'true'))
    }))
    : (Array.isArray(sightseeingIds) ? sightseeingIds : []).map((id) => ({ sightseeing: id }));

  const seen = new Set();
  const schedule = [];
  items.forEach((item, index) => {
    const rawId = item.sightseeing && item.sightseeing._id ? item.sightseeing._id : item.sightseeing;
    const id = rawId ? String(rawId) : '';
    if (!mongoose.isValidObjectId(id)) return;
    let day = item.date ? dayNumber(item.date) : NaN;
    if (Number.isNaN(day)) day = onFirstDay ? firstDay : defaultActivityDay(index, firstDay, nights);
    if (day < firstDay || day > lastDay) {
      throw new BookingInputError('Each experience must be on one of your trip days.');
    }
    const key = `${id}:${day}`;
    if (seen.has(key)) return;
    seen.add(key);
    schedule.push({ sightseeing: id, date: dayToDate(day), time: item.time || '', private: Boolean(item.private) });
  });
  return schedule;
};

// Tour packages list activities without days; spread them over the trip, each at its first
// start time when it has start times.
const buildPackageSchedule = (sightseeingIds, start, nights) => {
  const firstDay = dayNumber(start);
  return (sightseeingIds || []).map((id, index) => {
    const entry = {
      sightseeing: String(id && id._id ? id._id : id),
      date: dayToDate(defaultActivityDay(index, firstDay, nights))
    };
    if (id && id.slots && id.slots.length) entry.time = id.slots[0].time;
    return entry;
  });
};

// The start time and price of one experience on the trip. With start times, the time asked for
// (or the first one); a private trip is priced per group of `privateGroupSize`.
const priceActivity = (activity, item, guests) => {
  let time;
  if (activity.slots && activity.slots.length) {
    time = item.time || activity.slots[0].time;
    if (!activity.slots.some((slot) => slot.time === time)) {
      throw new BookingInputError(`Please choose one of the start times for ${activity.name}.`);
    }
  }
  const isPrivate = Boolean(activity.privateOnly || item.private);
  if (isPrivate && typeof activity.privatePrice !== 'number') {
    throw new BookingInputError(`${activity.name} can't be booked as a private trip.`);
  }
  if (!isPrivate) {
    return {
      entry: { sightseeing: item.sightseeing, date: item.date, time, private: false },
      price: activity.pricePerPerson * guests,
      cost: costTimes(activity.costPerPerson, guests)
    };
  }
  const groups = activity.privateGroupSize ? Math.ceil(guests / activity.privateGroupSize) : 1;
  return {
    entry: { sightseeing: item.sightseeing, date: item.date, time, private: true },
    price: activity.privatePrice * groups,
    cost: costTimes(activity.privateCost, groups),
    groups
  };
};

const optionalDate = (value, label) => {
  if (!value) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new BookingInputError(`Please enter a valid ${label}.`);
  return date;
};

const shortText = (value, max = 100) => (typeof value === 'string' ? value.trim().slice(0, max) : undefined);

// Pickup/drop vehicles. Prices always come from the database; the browser only says
// which vehicles and how many.
const priceAirportTransfer = async (airportPickup, details, { requireTimes = false } = {}) => {
  if (!airportPickup || !details || !Array.isArray(details.vehicles) || details.vehicles.length === 0) {
    return { total: 0, cost: 0, details: undefined };
  }

  const requestedTypes = details.vehicles.map((v) => String(v.vehicleType || ''));
  const options = await AirportTransfer.find({ vehicleType: { $in: requestedTypes }, isActive: true }).select('+cost');
  const optionByType = new Map(options.map((o) => [o.vehicleType, o]));

  const vehicles = details.vehicles.map((v) => {
    const option = optionByType.get(String(v.vehicleType || ''));
    if (!option) {
      throw new BookingInputError(`The "${v.vehicleType}" transfer is no longer available. Please choose another vehicle.`);
    }
    const count = Number(v.count);
    if (!Number.isInteger(count) || count < 1 || count > MAX_VEHICLES_PER_TYPE) {
      throw new BookingInputError('Invalid number of pickup/drop vehicles.');
    }
    return { vehicleType: option.vehicleType, count, price: option.price, image: option.images?.[0], cost: option.cost };
  });
  const knownCost = vehicles.every((v) => typeof v.cost === 'number');

  const arrivalTime = optionalDate(details.arrivalTime, 'pickup time');
  const departureTime = optionalDate(details.departureTime, 'drop time');
  if (requireTimes && !arrivalTime && !departureTime) {
    throw new BookingInputError('Add the pickup or drop time so we can plan your transfer.');
  }

  return {
    total: vehicles.reduce((sum, v) => sum + v.price * v.count, 0),
    cost: knownCost ? vehicles.reduce((sum, v) => sum + v.cost * v.count, 0) : null,
    details: {
      vehicles: vehicles.map(({ cost, ...vehicle }) => vehicle),
      pickupPoint: shortText(details.pickupPoint),
      arrivalFlight: shortText(details.arrivalFlight, 40),
      arrivalTime,
      dropPoint: shortText(details.dropPoint),
      departureFlight: shortText(details.departureFlight, 40),
      departureTime
    }
  };
};

// Adds up buying prices. null when any part has no cost set, so profit is never guessed.
const addCosts = (parts) => (parts.some((part) => part === null)
  ? null
  : parts.reduce((sum, part) => sum + part, 0));
// A unit cost times quantities, or null when the cost is not set.
const costTimes = (unitCost, ...quantities) => (typeof unitCost === 'number'
  ? quantities.reduce((total, n) => total * n, unitCost)
  : null);

// Single source of truth for what a trip costs. Used for the live price preview, when a trip
// is saved, when a draft is edited, for guest requests and for bookings an admin enters.
// A trip can be anything from a full holiday to a single item: just a stay, just a vehicle,
// just an experience or just a pickup. For a vehicle the dates are the pickup and return
// days; for experiences alone they are the experience day and the day after.
const calculateTripPricing = async ({
  stayId,
  roomTypeId,
  mealPlan,
  numberOfRooms,
  transportationId,
  vehicleCount,
  sightseeingIds,
  sightseeingSchedule,
  numberOfPeople,
  checkInDate,
  checkOutDate,
  airportPickup,
  airportTransferDetails,
  allowPastDates = false,
  requireTransferTimes = false
}) => {
  const guests = parseGuestCount(numberOfPeople);
  const { start, end, nights } = parseStayDates(checkInDate, checkOutDate, { allowPast: allowPastDates });

  let stay = null;
  let unit = null;
  let meal = null;
  let rooms = 0;
  if (stayId) {
    if (!mongoose.isValidObjectId(String(stayId))) throw new BookingInputError('Please choose a valid stay.');
    stay = await Stay.findOne({ _id: stayId, isActive: true })
      .select('+costPerNight +roomTypes.costPerNight +roomTypes.extraBedCost +mealPlans.costPerPerson');
    if (!stay) throw new BookingInputError('The selected stay is no longer available.', 404);
    const name = guestStayName(stay);

    if (roomTypeId && !mongoose.isValidObjectId(String(roomTypeId))) throw new BookingInputError('Please choose a valid room.');
    unit = unitFor(stay, roomTypeId);
    if (!unit) throw new BookingInputError(`That room is no longer offered at ${name}. Please choose another.`, 404);
    const where = unit.name ? `The ${unit.name} at ${name}` : name;

    const occupancy = unit.maxOccupancy;
    const minRooms = roomsFor(unit, guests);
    rooms = numberOfRooms === undefined || numberOfRooms === null || numberOfRooms === '' || unit.whole
      ? minRooms
      : parseRoomCount(numberOfRooms);
    if (unit.whole && guests > occupancy) {
      throw new BookingInputError(`${name} as a full property takes up to ${occupancy} guests. Please choose rooms for a bigger group, or message us.`);
    }
    if (rooms < minRooms) {
      const beds = unit.maxExtraBeds ? ` (${occupancy + unit.maxExtraBeds} with extra beds)` : '';
      throw new BookingInputError(`${where} sleeps up to ${occupancy} per room${beds}, so ${guests} travellers need at least ${minRooms} rooms.`);
    }
    if (rooms > unit.totalRooms) {
      throw new BookingInputError(`${where} has only ${unit.totalRooms} room(s). Please choose fewer rooms or another ${unit.name ? 'room' : 'stay'}.`);
    }

    if (mealPlan) {
      meal = mealPlanOf(stay, String(mealPlan));
      if (!meal) throw new BookingInputError(`${MEAL_LABELS[mealPlan] || 'That meal plan'} is not offered at ${name}.`);
      if (meal.plan === 'breakfast' && stay.breakfastIncluded) meal = null;
    }
  }

  let transportation = null;
  let vehicles = 0;
  if (transportationId) {
    if (!mongoose.isValidObjectId(String(transportationId))) {
      throw new BookingInputError('Invalid transportation selection.');
    }
    transportation = await Transportation.findOne({ _id: transportationId, isActive: true }).select('+costPerDay');
    if (!transportation) {
      throw new BookingInputError('The selected transportation is no longer available.', 404);
    }
    vehicles = parseVehicleCount(vehicleCount);
    if (vehicles > (transportation.totalQuantity || 1)) {
      throw new BookingInputError(`We have only ${transportation.totalQuantity || 1} × ${transportation.name}. Please choose fewer.`);
    }
  }

  const requestedSchedule = normaliseSchedule({ sightseeingSchedule, sightseeingIds }, start, end, { onFirstDay: !stay && !transportation });
  const activityIds = [...new Set(requestedSchedule.map((s) => s.sightseeing))];
  const activities = activityIds.length
    ? await Sightseeing.find({ _id: { $in: activityIds }, isActive: true }).select('+costPerPerson +privateCost')
    : [];
  const activityById = new Map(activities.map((a) => [String(a._id), a]));
  const pricedActivities = requestedSchedule
    .filter((s) => activityById.has(s.sightseeing))
    .map((s) => priceActivity(activityById.get(s.sightseeing), s, guests));
  const schedule = pricedActivities.map((a) => a.entry);
  if (requestedSchedule.length && !schedule.length && !stay && !transportation) {
    throw new BookingInputError('The selected experience is no longer available.', 404);
  }

  const airport = await priceAirportTransfer(airportPickup, airportTransferDetails, { requireTimes: requireTransferTimes });

  if (!stay && !transportation && !schedule.length && !airport.details) {
    throw new BookingInputError('Please choose something to book: a stay, a vehicle, an experience or a pickup.');
  }

  const quote = stay ? stayQuote(stay, unit, nightsOf(start, end), rooms, guests, meal) : null;
  const stayTotal = quote ? quote.stayTotal : 0;
  const mealsTotal = quote ? quote.mealsTotal : 0;
  const transportationTotal = transportation ? transportation.pricePerDay * nights * vehicles : 0;
  const sightseeingTotal = pricedActivities.reduce((total, a) => total + a.price, 0);

  const vehicleCost = transportation ? costTimes(transportation.costPerDay, nights, vehicles) : 0;
  const costTotal = addCosts([
    quote ? quote.ownerCost : 0,
    vehicleCost,
    ...pricedActivities.map((a) => a.cost),
    airport.cost
  ]);

  return {
    stayId: stay ? stay._id : undefined,
    roomTypeId: unit && unit.id ? unit.id : undefined,
    roomTypeName: unit && unit.name ? unit.name : undefined,
    mealPlan: meal ? meal.plan : undefined,
    numberOfRooms: rooms,
    extraBeds: quote ? quote.extraBeds : 0,
    transportationId: transportation ? transportation._id : undefined,
    vehicleCount: transportation ? vehicles : undefined,
    sightseeingIds: [...new Set(schedule.map((s) => s.sightseeing))],
    sightseeingSchedule: schedule,
    numberOfPeople: guests,
    numberOfDays: nights,
    checkInDate: start,
    checkOutDate: end,
    airportPickup: Boolean(airport.details),
    airportTransferDetails: airport.details,
    pricing: {
      stayTotal,
      mealsTotal,
      transportationTotal,
      sightseeingTotal,
      airportTransfer: airport.total,
      grandTotal: stayTotal + mealsTotal + transportationTotal + sightseeingTotal + airport.total
    },
    costTotal: costTotal === null ? undefined : costTotal,
    // What we pay the stay's owner (rooms, extra beds and meals), for the owner payout.
    stayCost: quote && quote.ownerCost !== null ? quote.ownerCost : undefined,
    // What we pay the vehicle's rental agency.
    vehicleCost: transportation && vehicleCost !== null ? vehicleCost : undefined,
    // Not saved with the booking: each night's price (seasons, weekends) and each experience's
    // price, for the price preview.
    breakdown: {
      nights: quote ? quote.nightly.map(({ day, price, percent, label }) => ({ date: dayToDate(day), price, percent, label })) : [],
      rooms,
      roomTypeName: unit && unit.name ? unit.name : undefined,
      // Part of pricing.stayTotal.
      bedsTotal: quote ? quote.bedsTotal : 0,
      mealsPerPerson: meal ? meal.pricePerPerson : undefined,
      activities: pricedActivities.map((a) => ({
        sightseeing: a.entry.sightseeing,
        date: a.entry.date,
        time: a.entry.time,
        private: a.entry.private,
        groups: a.groups,
        price: a.price
      }))
    }
  };
};

module.exports = {
  BookingInputError,
  addCosts,
  costTimes,
  calculateTripPricing,
  priceActivity,
  buildPackageSchedule,
  parseGuestCount,
  parseRoomCount,
  parseVehicleCount,
  parseStartDate,
  parseStayDates,
  DAY_MS,
  MAX_GUESTS
};
