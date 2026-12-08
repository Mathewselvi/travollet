const mongoose = require('mongoose');
const Stay = require('../models/Stay');
const Transportation = require('../models/Transportation');
const Sightseeing = require('../models/Sightseeing');
const AirportTransfer = require('../models/AirportTransfer');
const { DAY_MS, dayNumber, dayToDate } = require('./availability');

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

// Activities with the day each one happens. Accepts [{ sightseeing, date }] or a plain list of ids.
// Experiences booked on their own default to the first day; in a trip, to the day after arrival.
const normaliseSchedule = ({ sightseeingSchedule, sightseeingIds }, start, end, { onFirstDay = false } = {}) => {
  const firstDay = dayNumber(start);
  const lastDay = dayNumber(end);
  const nights = lastDay - firstDay;
  const items = Array.isArray(sightseeingSchedule) && sightseeingSchedule.length
    ? sightseeingSchedule.map((s) => ({ sightseeing: s && s.sightseeing, date: s && s.date }))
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
    schedule.push({ sightseeing: id, date: dayToDate(day) });
  });
  return schedule;
};

// Tour packages list activities without days; spread them over the trip.
const buildPackageSchedule = (sightseeingIds, start, nights) => {
  const firstDay = dayNumber(start);
  return (sightseeingIds || []).map((id, index) => ({
    sightseeing: String(id && id._id ? id._id : id),
    date: dayToDate(defaultActivityDay(index, firstDay, nights))
  }));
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
  let rooms = 0;
  if (stayId) {
    if (!mongoose.isValidObjectId(String(stayId))) throw new BookingInputError('Please choose a valid stay.');
    stay = await Stay.findOne({ _id: stayId, isActive: true }).select('+costPerNight');
    if (!stay) throw new BookingInputError('The selected stay is no longer available.', 404);

    const occupancy = Math.max(1, stay.maxOccupancy || 1);
    const minRooms = Math.ceil(guests / occupancy);
    rooms = numberOfRooms === undefined || numberOfRooms === null || numberOfRooms === ''
      ? minRooms
      : parseRoomCount(numberOfRooms);
    if (rooms < minRooms) {
      throw new BookingInputError(`${stay.name} sleeps up to ${occupancy} per room, so ${guests} travellers need at least ${minRooms} rooms.`);
    }
    if (rooms > (stay.totalRooms || 1)) {
      throw new BookingInputError(`${stay.name} has only ${stay.totalRooms || 1} room(s). Please choose fewer rooms or another stay.`);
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
    ? await Sightseeing.find({ _id: { $in: activityIds }, isActive: true }).select('+costPerPerson')
    : [];
  const activityById = new Map(activities.map((a) => [String(a._id), a]));
  const schedule = requestedSchedule.filter((s) => activityById.has(s.sightseeing));
  if (requestedSchedule.length && !schedule.length && !stay && !transportation) {
    throw new BookingInputError('The selected experience is no longer available.', 404);
  }

  const airport = await priceAirportTransfer(airportPickup, airportTransferDetails, { requireTimes: requireTransferTimes });

  if (!stay && !transportation && !schedule.length && !airport.details) {
    throw new BookingInputError('Please choose something to book: a stay, a vehicle, an experience or a pickup.');
  }

  const stayTotal = stay ? stay.pricePerNight * nights * rooms : 0;
  const transportationTotal = transportation ? transportation.pricePerDay * nights * vehicles : 0;
  const sightseeingTotal = schedule.reduce((total, s) => total + activityById.get(s.sightseeing).pricePerPerson * guests, 0);

  const costTotal = addCosts([
    stay ? costTimes(stay.costPerNight, nights, rooms) : 0,
    transportation ? costTimes(transportation.costPerDay, nights, vehicles) : 0,
    ...schedule.map((s) => costTimes(activityById.get(s.sightseeing).costPerPerson, guests)),
    airport.cost
  ]);

  return {
    stayId: stay ? stay._id : undefined,
    numberOfRooms: rooms,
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
      transportationTotal,
      sightseeingTotal,
      airportTransfer: airport.total,
      grandTotal: stayTotal + transportationTotal + sightseeingTotal + airport.total
    },
    costTotal: costTotal === null ? undefined : costTotal
  };
};

module.exports = {
  BookingInputError,
  addCosts,
  costTimes,
  calculateTripPricing,
  buildPackageSchedule,
  parseGuestCount,
  parseRoomCount,
  parseVehicleCount,
  parseStartDate,
  parseStayDates,
  DAY_MS,
  MAX_GUESTS
};
