const { dayNumber } = require('./dates');
const { wholeUnit, extraBedsOf } = require('./stayRates');
const { budgetOf } = require('./budgets');

// What guests may see of stays, vehicles and experiences. Everything goes through a list of allowed
// fields, so a new private field (an owner's phone, our buying price) can never leak by mistake.
// Guests deal only with us: the stay's real name (when the team gives it a display name), its
// exact address and pin, and the owner's details stay private. A confirmed guest gets the
// name, address, map link and arrival note, and the front desk's number from the day before
// check-in.

const STAY_FIELDS = [
  '_id', 'category', 'propertyType', 'pricePerNight', 'maxOccupancy', 'amenities', 'images', 'location',
  'distanceKm', 'driveMinutes', 'description', 'isActive', 'totalRooms', 'unavailableDates', 'breakfastIncluded',
  'weekendPercent', 'checkInTime', 'checkOutTime', 'view', 'heater', 'hotWater', 'roadAccess', 'mobileSignal',
  'wifi', 'houseRules', 'childPolicy', 'teamNote', 'headsUp', 'lastVisitedOn', 'availabilityUpdatedAt',
  'createdAt', 'updatedAt'
];
const ROOM_TYPE_FIELDS = ['_id', 'name', 'pricePerNight', 'maxOccupancy', 'totalRooms', 'bed', 'features', 'images'];

const ACTIVITY_FIELDS = [
  '_id', 'name', 'pricePerPerson', 'duration', 'durationHours', 'description', 'location', 'images', 'highlights',
  'included', 'notIncluded', 'isActive', 'maxSlotsPerDay', 'unavailableDates', 'slots', 'privatePrice',
  'privateGroupSize', 'privateOnly', 'timeline', 'difficulty', 'minAge', 'notSuitableFor', 'whatToBring',
  'hotelPickup', 'pickupNote', 'rainPlan', 'bestTime', 'closedSeasons', 'teamNote', 'headsUp', 'lastVisitedOn',
  'createdAt', 'updatedAt'
];

const VEHICLE_FIELDS = [
  '_id', 'type', 'name', 'pricePerDay', 'description', 'features', 'images', 'isActive', 'totalQuantity',
  'availabilityUpdatedAt', 'engineCc', 'gear', 'seats', 'helmets', 'kmPerDay', 'extraKmPrice', 'deposit',
  'fuelNote', 'rentalDay', 'handover', 'minAge', 'documents', 'teamNote', 'headsUp', 'lastVisitedOn',
  'createdAt', 'updatedAt'
];

const plain = (doc) => (doc && typeof doc.toObject === 'function' ? doc.toObject() : doc);
const isPopulated = (value) => Boolean(value && typeof value === 'object' && !Array.isArray(value) && 'name' in value);

const copy = (source, fields) => {
  const result = {};
  for (const field of fields) {
    if (source[field] !== undefined) result[field] = source[field];
  }
  return result;
};

const validPoint = (point) => Boolean(point && Number.isFinite(point.lat) && Number.isFinite(point.lng)
  && Math.abs(point.lat) <= 90 && Math.abs(point.lng) <= 180);

// Rounded to two decimals: about a kilometre, enough to show the area on a map.
const roughArea = (point) => (validPoint(point)
  ? { lat: Math.round(point.lat * 100) / 100, lng: Math.round(point.lng * 100) / 100 }
  : undefined);

const mapLinkFor = (point) => (validPoint(point) ? `https://www.google.com/maps/search/?api=1&query=${point.lat},${point.lng}` : undefined);

const decoded = (text) => {
  try { return decodeURIComponent(text); } catch { return text; }
};

// The exact position from what the team pastes: "10.0889, 77.0595" or a full Google Maps link.
// A place link's pin (…!3d10.0348!4d77.0388) comes first: its "@10.03,77.01" is only the middle
// of the map on screen, which can be kilometres away. null when there is none.
const parseCoordinates = (value) => {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const point = { lat: Number(value.lat), lng: Number(value.lng) };
    return validPoint(point) ? point : null;
  }
  const text = decoded(String(value || ''));
  const match = /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/.exec(text)
    || /[?&](?:q|query|destination|ll)=(-?\d{1,2}\.\d+),[\s+]*(-?\d{1,3}\.\d+)/.exec(text)
    || /\/(?:place|search)\/(-?\d{1,2}\.\d+),[\s+]*(-?\d{1,3}\.\d+)/.exec(text)
    || /@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/.exec(text)
    || /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(text);
  if (!match) return null;
  const point = { lat: Number(match[1]), lng: Number(match[2]) };
  return validPoint(point) ? point : null;
};

// Short links from the Google Maps share button (maps.app.goo.gl/…) hide the position: Google
// forwards them to the full link. Only Google's own addresses are followed, a few steps at most.
const SHORT_MAP_LINK = /^(?:maps\.app\.goo\.gl|goo\.gl|g\.co)$/i;
const GOOGLE_ADDRESS = /(?:^|\.)(?:google\.[a-z]{2,3}(?:\.[a-z]{2})?|goo\.gl|g\.co)$/i;
const isShortMapLink = (value) => {
  try { return SHORT_MAP_LINK.test(new URL(String(value || '').trim()).hostname); } catch { return false; }
};
const followShortMapLink = async (value) => {
  if (!isShortMapLink(value)) return null;
  let address = new URL(String(value).trim());
  const signal = AbortSignal.timeout(5000);
  try {
    for (let step = 0; step < 4; step++) {
      const res = await fetch(address.href, { redirect: 'manual', signal, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; TravolletAdmin/1.0)' } });
      if (res.body) res.body.cancel().catch(() => {});
      const next = res.status >= 300 && res.status < 400 && res.headers.get('location');
      if (!next) return null;
      address = new URL(next, address);
      if (!GOOGLE_ADDRESS.test(address.hostname)) return null;
      const point = parseCoordinates(address.href);
      if (point) return point;
    }
  } catch {
    return null;
  }
  return null;
};

// parseCoordinates, following a short Google Maps link when that is what was pasted.
const readMapPosition = async (value) => parseCoordinates(value) || followShortMapLink(value);

// The name guests see before their booking is confirmed.
const guestStayName = (stay) => (stay && (stay.displayName || stay.name)) || '';

// A stay as guests see it. `reveal` (confirmed bookings) adds the real name, address, map and
// arrival note; `revealPhone` adds the front desk's number.
const publicStay = (doc, { reveal = false, revealPhone = false } = {}) => {
  const stay = plain(doc);
  if (!stay || typeof stay !== 'object') return stay;
  const result = copy(stay, STAY_FIELDS);
  result.name = reveal ? stay.name : guestStayName(stay);
  // The budget group always follows the price (older stays may still have a group chosen by hand).
  if (typeof stay.pricePerNight === 'number') result.category = budgetOf(stay.pricePerNight);
  if (Array.isArray(stay.roomTypes)) {
    result.roomTypes = stay.roomTypes.map((doc) => {
      const roomType = plain(doc);
      const { maxExtraBeds, extraBedPrice } = extraBedsOf(roomType);
      return { ...copy(roomType, ROOM_TYPE_FIELDS), ...(maxExtraBeds > 0 ? { maxExtraBeds, extraBedPrice } : {}) };
    });
  }
  // The full property is one more choice next to the rooms (`whole: true`), with how many rooms
  // it has, so every page that lists rooms offers it too.
  const whole = wholeUnit(stay);
  if (whole) {
    const rooms = (stay.roomTypes || []).reduce((sum, roomType) => sum + (roomType.totalRooms || 1), 0);
    result.roomTypes = [...(result.roomTypes || []), {
      _id: whole.id, name: whole.name, whole: true, pricePerNight: whole.pricePerNight, maxOccupancy: whole.maxOccupancy, totalRooms: 1, rooms
    }];
  }
  if (Array.isArray(stay.mealPlans)) result.mealPlans = stay.mealPlans.map((meal) => ({ plan: meal.plan, pricePerPerson: meal.pricePerPerson }));
  if (Array.isArray(stay.seasons)) {
    result.seasons = stay.seasons.map((season) => ({ label: season.label, from: season.from, to: season.to, percent: season.percent }));
  }
  const area = roughArea(stay.coordinates);
  if (area) result.area = area;

  if (reveal) {
    for (const field of ['address', 'arrivalNote']) if (stay[field]) result[field] = stay[field];
    const link = stay.mapLink || mapLinkFor(stay.coordinates);
    if (link) result.mapLink = link;
    if (validPoint(stay.coordinates)) result.coordinates = { lat: stay.coordinates.lat, lng: stay.coordinates.lng };
    if (stay.displayName && stay.displayName !== stay.name) result.listedAs = stay.displayName;
  }
  if (reveal && revealPhone && stay.frontDeskPhone) result.frontDeskPhone = stay.frontDeskPhone;
  return result;
};

// An experience as guests see it. `reveal` (confirmed bookings) adds the meeting point.
const publicActivity = (doc, { reveal = false } = {}) => {
  const activity = plain(doc);
  if (!activity || typeof activity !== 'object') return activity;
  const result = copy(activity, ACTIVITY_FIELDS);
  const area = roughArea(activity.coordinates);
  if (area) result.area = area;
  if (reveal) {
    if (activity.meetingPoint) result.meetingPoint = activity.meetingPoint;
    const link = mapLinkFor(activity.coordinates);
    if (link) result.mapLink = link;
  }
  return result;
};

// A vehicle as guests see it: never the rental agency it comes from or what it costs us.
// `reveal` (confirmed bookings) adds where and when they get the keys.
const publicVehicle = (doc, { reveal = false } = {}) => {
  const vehicle = plain(doc);
  if (!vehicle || typeof vehicle !== 'object') return vehicle;
  const result = copy(vehicle, VEHICLE_FIELDS);
  if (reveal && vehicle.handoverNote) result.handoverNote = vehicle.handoverNote;
  return result;
};

// Private fields to load when a confirmed guest may see them.
const STAY_REVEAL_SELECT = '+address +mapLink +coordinates +arrivalNote +frontDeskPhone';
const ACTIVITY_REVEAL_SELECT = '+meetingPoint +coordinates';
const VEHICLE_REVEAL_SELECT = '+handoverNote';

const REVEAL_STATUSES = ['confirmed', 'completed'];

// The front desk's number is shared from the day before check-in until check-out.
const phoneDue = (booking, now = new Date()) => booking.status === 'confirmed'
  && dayNumber(now) >= dayNumber(booking.checkInDate) - 1
  && dayNumber(now) <= dayNumber(booking.checkOutDate);

// A booking's stay, vehicle and experiences as its guest may see them now.
const publicBookingItems = (data, now = new Date()) => {
  const reveal = REVEAL_STATUSES.includes(data.status);
  if (isPopulated(data.stayId)) data.stayId = publicStay(data.stayId, { reveal, revealPhone: phoneDue(data, now) });
  if (isPopulated(data.transportationId)) data.transportationId = publicVehicle(data.transportationId, { reveal });
  if (Array.isArray(data.sightseeingIds)) {
    data.sightseeingIds = data.sightseeingIds.map((item) => (isPopulated(item) ? publicActivity(item, { reveal }) : item));
  }
  if (Array.isArray(data.sightseeingSchedule)) {
    data.sightseeingSchedule = data.sightseeingSchedule.map((entry) => (entry && isPopulated(entry.sightseeing)
      ? { ...entry, sightseeing: publicActivity(entry.sightseeing, { reveal }) }
      : entry));
  }
  return data;
};

module.exports = {
  publicStay,
  publicActivity,
  publicVehicle,
  publicBookingItems,
  guestStayName,
  parseCoordinates,
  readMapPosition,
  isShortMapLink,
  roughArea,
  validPoint,
  mapLinkFor,
  phoneDue,
  STAY_REVEAL_SELECT,
  ACTIVITY_REVEAL_SELECT,
  VEHICLE_REVEAL_SELECT,
  REVEAL_STATUSES
};
