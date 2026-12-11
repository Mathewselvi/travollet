const { dayNumber, weekdayOf } = require('./dates');

// Friday and Saturday nights.
const WEEKEND_NIGHTS = new Set([5, 6]);

const MEAL_LABELS = {
  breakfast: 'Breakfast',
  half_board: 'Breakfast & dinner',
  full_board: 'All meals'
};

// The kinds of room a stay sells. A stay without room types sells one kind: its own price,
// guests per room and number of rooms. `id` is the room type's id, or null.
const roomUnits = (stay) => {
  if (stay.roomTypes && stay.roomTypes.length) {
    return stay.roomTypes.map((roomType) => ({
      id: String(roomType._id),
      name: roomType.name,
      pricePerNight: roomType.pricePerNight,
      costPerNight: roomType.costPerNight,
      maxOccupancy: Math.max(1, roomType.maxOccupancy || 1),
      totalRooms: Math.max(1, roomType.totalRooms || 1)
    }));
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

// The rooms (and meals) for a stay: every night priced on its own. Meals are per guest per night.
const stayQuote = (stay, unit, nights, rooms, guests, meal = null) => {
  const nightly = nights.map((day) => nightRate(stay, unit, day));
  const perRoom = nightly.reduce((sum, night) => sum + night.price, 0);
  const roomCost = nightly.every((night) => night.cost !== null)
    ? nightly.reduce((sum, night) => sum + night.cost, 0) * rooms
    : null;
  const mealsTotal = meal ? meal.pricePerPerson * guests * nights.length : 0;
  let mealsCost = 0;
  if (meal) mealsCost = typeof meal.costPerPerson === 'number' ? meal.costPerPerson * guests * nights.length : null;
  return {
    nightly,
    roomTotal: perRoom * rooms,
    roomCost,
    mealsTotal,
    mealsCost,
    // What we pay the owner: rooms and meals. null when part of it is not known.
    ownerCost: roomCost === null || mealsCost === null ? null : roomCost + mealsCost
  };
};

module.exports = { WEEKEND_NIGHTS, MEAL_LABELS, roomUnits, unitFor, seasonOn, nightRate, mealPlanOf, stayQuote };
