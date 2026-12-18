const { dayNumber, weekdayOf } = require('./dates');

// Friday and Saturday nights.
const WEEKEND_NIGHTS = new Set([5, 6]);

const MEAL_LABELS = {
  breakfast: 'Breakfast',
  half_board: 'Breakfast & dinner',
  full_board: 'All meals'
};

// What guests, emails and invoices call the whole property booked by one group.
const WHOLE_NAME = 'Full Property';

const hasWhole = (stay) => Boolean(stay && stay.wholeProperty && stay.wholeProperty._id
  && typeof stay.wholeProperty.pricePerNight === 'number');

// The full property as one more thing to book: one "room" that takes every real room.
const wholeUnit = (stay) => (hasWhole(stay) ? {
  id: String(stay.wholeProperty._id),
  name: WHOLE_NAME,
  whole: true,
  pricePerNight: stay.wholeProperty.pricePerNight,
  costPerNight: stay.wholeProperty.costPerNight,
  maxOccupancy: Math.max(1, stay.wholeProperty.maxGuests || 1),
  totalRooms: 1
} : null);

// A room type's extra beds: how many fit in one room (0 without a price), and for one bed a night
// the guest's price and our cost.
const extraBedsOf = (roomType) => (typeof roomType.extraBedPrice === 'number' ? {
  maxExtraBeds: roomType.maxExtraBeds ?? 1,
  extraBedPrice: roomType.extraBedPrice,
  extraBedCost: roomType.extraBedCost
} : { maxExtraBeds: 0 });

// The fewest rooms that take the group, using extra beds where the room has them.
const roomsFor = (unit, guests) => Math.ceil(guests / (unit.maxOccupancy + (unit.maxExtraBeds || 0)));

// The extra beds a group needs in that many rooms: one for each guest beyond what the rooms sleep.
const extraBedsFor = (unit, guests, rooms) => (unit.maxExtraBeds
  ? Math.min(Math.max(0, guests - unit.maxOccupancy * rooms), unit.maxExtraBeds * rooms)
  : 0);

// The kinds of room a stay sells, then the full property when it can be booked whole. A stay
// from before rooms existed sells one kind: its own price, guests per room and number of rooms
// (`id` null). `id` is the room type's id, or the full property's.
const roomUnits = (stay) => {
  const whole = wholeUnit(stay);
  if ((stay.roomTypes && stay.roomTypes.length) || whole) {
    const rooms = (stay.roomTypes || []).map((roomType) => ({
      id: String(roomType._id),
      name: roomType.name,
      pricePerNight: roomType.pricePerNight,
      costPerNight: roomType.costPerNight,
      maxOccupancy: Math.max(1, roomType.maxOccupancy || 1),
      totalRooms: Math.max(1, roomType.totalRooms || 1),
      ...extraBedsOf(roomType)
    }));
    return whole ? [...rooms, whole] : rooms;
  }
  return [{
    id: null,
    name: null,
    pricePerNight: stay.pricePerNight,
    costPerNight: stay.costPerNight,
    maxOccupancy: Math.max(1, stay.maxOccupancy || 1),
    totalRooms: Math.max(1, stay.totalRooms || 1)
  }];
};

// The room type a booking uses: the one it names, or the first one for bookings that name none
// (tour packages, bookings made before the stay had room types). null if it no longer exists.
const unitFor = (stay, roomTypeId) => {
  const units = roomUnits(stay);
  if (!roomTypeId || units[0].id === null) return units[0];
  return units.find((unit) => unit.id === String(roomTypeId)) || null;
};

// The season a night falls in. When seasons overlap, the biggest change wins.
const seasonOn = (stay, day) => {
  let found = null;
  for (const season of stay.seasons || []) {
    if (dayNumber(season.from) <= day && day <= dayNumber(season.to) && (!found || season.percent > found.percent)) {
      found = season;
    }
  }
  return found;
};

// What one room costs on one night: the room's price, changed by the season the night is in,
// otherwise by the weekend change on Friday and Saturday nights (they never add up). Our buying
// price changes by the same percentage. cost is null when the buying price is not set.
const nightRate = (stay, unit, day) => {
  const season = seasonOn(stay, day);
  let percent = 0;
  let label = '';
  if (season) {
    percent = season.percent;
    label = season.label || 'Season';
  } else if (stay.weekendPercent && WEEKEND_NIGHTS.has(weekdayOf(day))) {
    percent = stay.weekendPercent;
    label = 'Weekend';
  }
  const adjust = (amount) => (typeof amount === 'number' ? Math.max(0, Math.round(amount * (1 + percent / 100))) : null);
  return { day, price: adjust(unit.pricePerNight), cost: adjust(unit.costPerNight), percent, label };
};

const mealPlanOf = (stay, plan) => (stay.mealPlans || []).find((meal) => meal.plan === plan) || null;

// The rooms (with their extra beds) and meals for a stay: every night priced on its own. Extra
// beds cost the same every night; meals are per guest per night.
const stayQuote = (stay, unit, nights, rooms, guests, meal = null) => {
  const nightly = nights.map((day) => nightRate(stay, unit, day));
  const perRoom = nightly.reduce((sum, night) => sum + night.price, 0);
  const roomCost = nightly.every((night) => night.cost !== null)
    ? nightly.reduce((sum, night) => sum + night.cost, 0) * rooms
    : null;
  const extraBeds = extraBedsFor(unit, guests, rooms);
  const bedsTotal = extraBeds ? unit.extraBedPrice * extraBeds * nights.length : 0;
  let bedsCost = 0;
  if (extraBeds) bedsCost = typeof unit.extraBedCost === 'number' ? unit.extraBedCost * extraBeds * nights.length : null;
  const mealsTotal = meal ? meal.pricePerPerson * guests * nights.length : 0;
  let mealsCost = 0;
  if (meal) mealsCost = typeof meal.costPerPerson === 'number' ? meal.costPerPerson * guests * nights.length : null;
  return {
    nightly,
    extraBeds,
    bedsTotal,
    // The rooms with their extra beds, without meals.
    stayTotal: perRoom * rooms + bedsTotal,
    mealsTotal,
    // What we pay the owner: rooms, extra beds and meals. null when part of it is not known.
    ownerCost: roomCost === null || bedsCost === null || mealsCost === null ? null : roomCost + bedsCost + mealsCost
  };
};

// " + 1 extra bed" after the rooms of a booking that has them, else ''.
const extraBedsText = (booking) => (booking.extraBeds > 0 ? ` + ${booking.extraBeds} extra bed${booking.extraBeds === 1 ? '' : 's'}` : '');

// "2 × Deluxe Room", "1 × Deluxe Room + 1 extra bed", "1 room", or "Full Property" for a booking.
const roomsLabelOf = (booking) => {
  if (booking.roomTypeName === WHOLE_NAME) return WHOLE_NAME;
  const rooms = booking.numberOfRooms || 1;
  return `${booking.roomTypeName ? `${rooms} × ${booking.roomTypeName}` : `${rooms} room${rooms === 1 ? '' : 's'}`}${extraBedsText(booking)}`;
};

module.exports = {
  WEEKEND_NIGHTS, MEAL_LABELS, WHOLE_NAME, hasWhole, wholeUnit, extraBedsOf, roomUnits, unitFor, seasonOn, nightRate, mealPlanOf, stayQuote, roomsFor, extraBedsFor, extraBedsText, roomsLabelOf
};
