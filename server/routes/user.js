const express = require('express');
const mongoose = require('mongoose');
const Stay = require('../models/Stay');
const Transportation = require('../models/Transportation');
const Sightseeing = require('../models/Sightseeing');
const Destination = require('../models/Destination');
const AirportTransfer = require('../models/AirportTransfer');
const Gallery = require('../models/Gallery');
const TourPackage = require('../models/TourPackage');
const {
  calculateTripPricing, parseStayDates, parseGuestCount, BookingInputError
} = require('../utils/pricing');
const {
  freeRoomsByUnit, freeVehicles, vehicleCalendars, activityLoad, stayCalendar, placesLeft, openDays, closedReason, placesFor
} = require('../utils/availability');
const {
  dayNumber, isoDay, nightsOf, monthDays, indianToday
} = require('../utils/dates');
const {
  stayQuote, nightRate, roomUnits, roomsFor, extraBedsFor, unitFor
} = require('../utils/stayRates');
const { publicStay, publicActivity, publicVehicle } = require('../utils/catalog');
const { withRatings } = require('../utils/reviews');
const { getSettings, advanceFor } = require('../utils/settings');
const { rateLimit } = require('../utils/rateLimit');
const {
  readWishes, rankStays, labelsOf, plainReason, PICKS
} = require('../utils/stayFinder');
const { aiPicks } = require('../utils/aiPicker');
const { guideFor } = require('../utils/virtualGuide');

const router = express.Router();

const { BUDGET_IDS: CATEGORIES, budgetOf, budgetFilter } = require('../utils/budgets');
const MAX_CALENDAR_MONTHS_AHEAD = 18;

// Optional ?checkIn&checkOut on listing pages. Bad or missing dates just mean "no date filter".
const optionalDates = (query) => {
  if (!query.checkIn || !query.checkOut) return null;
  try {
    return parseStayDates(query.checkIn, query.checkOut);
  } catch {
    return null;
  }
};

const optionalGuests = (value) => {
  try {
    return parseGuestCount(value);
  } catch {
    return 1;
  }
};

// ?month=YYYY-MM for the calendars: from this month up to a year and a half ahead.
const calendarMonth = (value) => {
  const month = monthDays(value);
  const today = indianToday();
  if (!month || month.last < today - 31 || month.first > today + MAX_CALENDAR_MONTHS_AHEAD * 31) {
    throw new BookingInputError('Choose a month from now until next year.');
  }
  return month;
};

const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// `select` loads private fields the public versions need (the exact position, for the rough
// area); publicStay and publicActivity decide what is sent.
const findActiveById = async (Model, id, res, label, select = '') => {
  if (!mongoose.isValidObjectId(id)) {
    res.status(404).json({ message: `${label} not found` });
    return null;
  }
  const doc = await Model.findOne({ _id: id, isActive: true }).select(select).lean();
  if (!doc) res.status(404).json({ message: `${label} not found` });
  return doc;
};

// Each room type of a stay for these dates and travellers: rooms needed and free, whether it
// fits, and the price for the stay (seasons and weekends included). Cheapest first.
const roomOptions = (stay, freeUnits, nights, guests) => freeUnits
  .map(({ unit, free }) => {
    const roomsNeeded = roomsFor(unit, guests);
    const quote = stayQuote(stay, unit, nights, roomsNeeded, guests);
    return {
      roomTypeId: unit.id,
      name: unit.name,
      ...(unit.whole ? { whole: true } : {}),
      maxOccupancy: unit.maxOccupancy,
      roomsNeeded,
      extraBeds: quote.extraBeds,
      freeRooms: free,
      fits: roomsNeeded <= unit.totalRooms,
      available: roomsNeeded <= free,
      total: quote.stayTotal,
      nights: quote.nightly.map(({ day, price, label }) => ({ date: isoDay(day), price, label }))
    };
  })
  .sort((a, b) => Number(b.available) - Number(a.available) || a.total - b.total);


// Stays in a budget group ('all' for every stay; groups by price, see utils/budgets.js). With dates, each stay gets the cheapest room
// type that fits the travellers (`quote`), `freeRooms` and `roomsNeeded`, and stays that can't
// fit the group are left out, or with ?includeFull=1 kept with `available: false`, so guests
// see them and can ask us for something similar.
router.get('/stays/:category', async (req, res) => {
  const { category } = req.params;
  if (category !== 'all' && !CATEGORIES.includes(category)) {
    return res.status(400).json({ message: 'Invalid category' });
  }

  const filter = { isActive: true, ...(category === 'all' ? {} : budgetFilter(category)) };
  const stays = await Stay.find(filter).select('+coordinates').sort({ pricePerNight: 1 }).lean();
  const guests = optionalGuests(req.query.guests);
  const dates = optionalDates(req.query);
  const rated = new Map((await withRatings('stay', stays.map((s) => ({ _id: s._id })))).map((r) => [String(r._id), r]));

  const list = stays.map((stay) => {
    const { rating, reviewCount } = rated.get(String(stay._id)) || {};
    // Rooms of its biggest kind (the full property only when that is all it sells).
    const units = roomUnits(stay);
    const rooms = units.filter((unit) => !unit.whole);
    return {
      stay,
      item: {
        ...publicStay(stay),
        rating,
        reviewCount,
        roomsNeeded: Math.min(...(rooms.length ? rooms : units).map((unit) => roomsFor(unit, guests)))
      }
    };
  });
  if (!dates) return res.json(list.map(({ item }) => item));

  const nights = nightsOf(dates.start, dates.end);
  const free = await freeRoomsByUnit(stays, dates.start, dates.end);
  const result = [];
  for (const { stay, item } of list) {
    const options = roomOptions(stay, free[stay._id], nights, guests);
    const best = options.find((o) => o.available) || options.find((o) => o.fits) || options[0];
    const available = Boolean(best && best.available);
    if (!available && req.query.includeFull !== '1') continue;
    result.push({
      ...item,
      available,
      roomsNeeded: best.roomsNeeded,
      freeRooms: best.freeRooms,
      quote: {
        total: best.total,
        nights: nights.length,
        rooms: best.roomsNeeded,
        extraBeds: best.extraBeds,
        roomTypeId: best.roomTypeId,
        roomTypeName: best.name
      }
    });
  }
  res.json(result.sort((a, b) => Number(b.available) - Number(a.available)));
});


// "Find my stay": { budget (per night, for the group), guests, checkIn, checkOut (optional), wants:
// ['pool', 'mountain_view', 'family', 'couple', 'quiet'] }. Our rules keep the stays that are free
// and fit the group near the budget; an AI picks the best three and says why (plain reasons when
// the AI is off or doesn't answer). Prices always come from our own rates.
router.post(
  '/find-my-stay',
  rateLimit({
    name: 'find-my-stay',
    windowMs: 60 * 60 * 1000,
    max: 30,
    message: 'You have searched a lot in the last hour. Please try again a little later, or message us and we will help you choose.'
  }),
  async (req, res) => {
    const body = req.body || {};
    const wishes = readWishes(body);
    const guests = parseGuestCount(body.guests ?? 2);
    const dated = Boolean(body.checkIn || body.checkOut);
    const dates = dated ? parseStayDates(body.checkIn, body.checkOut) : null;

    const stays = await Stay.find({ isActive: true }).select('+coordinates').lean();
    const rated = new Map((await withRatings('stay', stays.map((s) => ({ _id: s._id })))).map((r) => [String(r._id), r]));
    const nights = dates ? nightsOf(dates.start, dates.end) : [];
    const free = dates ? await freeRoomsByUnit(stays, dates.start, dates.end) : null;

    const candidates = [];
    for (const stay of stays) {
      const { rating, reviewCount } = rated.get(String(stay._id)) || {};
      const item = { ...publicStay(stay), rating, reviewCount };
      if (dates) {
        const best = roomOptions(stay, free[stay._id], nights, guests).find((option) => option.available);
        if (!best) continue;
        candidates.push({
          item: {
            ...item,
            available: true,
            roomsNeeded: best.roomsNeeded,
            freeRooms: best.freeRooms,
            quote: { total: best.total, nights: nights.length, rooms: best.roomsNeeded, extraBeds: best.extraBeds, roomTypeId: best.roomTypeId, roomTypeName: best.name }
          },
          nightly: Math.round(best.total / nights.length)
        });
      } else {
        // Without dates: the cheapest room type that can hold the group, at its usual price.
        const best = roomUnits(stay)
          .map((unit) => ({ unit, rooms: roomsFor(unit, guests) }))
          .filter(({ unit, rooms }) => rooms <= unit.totalRooms)
          .map(({ unit, rooms }) => ({
            unit, rooms, nightly: (unit.pricePerNight || 0) * rooms + (unit.extraBedPrice || 0) * extraBedsFor(unit, guests, rooms)
          }))
          .sort((a, b) => a.nightly - b.nightly)[0];
        if (!best || !best.nightly) continue;
        candidates.push({ item: { ...item, roomsNeeded: best.rooms }, nightly: best.nightly });
      }
    }

    const { ranked, shortlist, lowestNightly } = rankStays(candidates, wishes);
    const count = Math.min(PICKS, shortlist.length);
    const ai = await aiPicks({
      wishes, guests, nights: nights.length, dated: Boolean(dates), shortlist, labels: labelsOf, count
    });

    // The AI's picks first, then our own order to make up three.
    const chosen = ai ? ai.picks.map(({ index, reason }) => ({ entry: shortlist[index], reason })) : [];
    for (const entry of shortlist) {
      if (chosen.length >= count) break;
      if (!chosen.some((pick) => pick.entry === entry)) chosen.push({ entry, reason: plainReason(entry, wishes, guests) });
    }
    const card = ({ entry, reason }) => ({
      ...entry.item,
      nightlyForGroup: entry.nightly,
      overBudgetBy: entry.overBy,
      matches: entry.matches,
      reason
    });
    const picked = new Set(chosen.map(({ entry }) => entry));

    res.json({
      picks: chosen.map(card),
      // A few more that also fit, for "see more".
      more: ranked.filter((entry) => !picked.has(entry)).slice(0, 6).map((entry) => card({ entry, reason: plainReason(entry, wishes, guests) })),
      byAi: Boolean(ai),
      dated: Boolean(dates),
      nights: nights.length,
      guests,
      budget: wishes.budget,
      wants: wishes.preferences,
      freeStays: candidates.length,
      lowestNightly
    });
  }
);


// Lowest price and number of stays per category, for honest "from ₹…" labels.
router.get('/stay-categories', async (req, res) => {
  const prices = (await Stay.find({ isActive: true }).select('pricePerNight').lean()).map((s) => s.pricePerNight || 0);
  res.json(CATEGORIES.map((category) => {
    const inGroup = prices.filter((price) => budgetOf(price) === category);
    return {
      category,
      count: inGroup.length,
      minPrice: inGroup.length ? Math.min(...inGroup) : null,
      maxPrice: inGroup.length ? Math.max(...inGroup) : null
    };
  }));
});


// Bikes, scooters and cabs. With dates, each one gets `freeCount` (how many are free for all of
// them) and `quote` (the price for those days); ones with none free are left out, or with
// ?includeFull=1 kept with `available: false`.
router.get('/transportation', async (req, res) => {
  const vehicles = await Transportation.find({ isActive: true }).sort({ pricePerDay: 1 }).lean();
  const listed = vehicles.map((vehicle) => publicVehicle(vehicle));
  const dates = optionalDates(req.query);
  if (!dates) return res.json(listed);

  const free = await freeVehicles(vehicles, dates.start, dates.end);
  const result = listed.map((vehicle) => ({
    ...vehicle,
    freeCount: free[vehicle._id],
    available: free[vehicle._id] > 0,
    quote: { total: vehicle.pricePerDay * dates.nights, days: dates.nights }
  }));
  if (req.query.includeFull !== '1') return res.json(result.filter((v) => v.available));
  res.json(result.sort((a, b) => Number(b.available) - Number(a.available)));
});


// Experiences. With dates, each one gets `availableDays` (YYYY-MM-DD, check-in to check-out)
// that still have room for the travellers; experiences with no free day are left out, or with
// ?includeFull=1 kept with `available: false`.
router.get('/sightseeing', async (req, res) => {
  const activities = await Sightseeing.find({ isActive: true }).select('+coordinates').sort({ pricePerPerson: 1 }).lean();
  const listed = await withRatings('activity', activities.map((activity) => publicActivity(activity)));
  const dates = optionalDates(req.query);
  if (!dates) return res.json(listed);

  const guests = optionalGuests(req.query.guests);
  const firstDay = dayNumber(dates.start);
  const lastDay = dayNumber(dates.end);
  const load = await activityLoad(activities, firstDay, lastDay);

  const result = [];
  activities.forEach((activity, index) => {
    const availableDays = openDays(load, activity, firstDay, lastDay, guests);
    if (availableDays.length) result.push({ ...listed[index], availableDays, available: true });
    else if (req.query.includeFull === '1') result.push({ ...listed[index], availableDays, available: false });
  });
  res.json(result.sort((a, b) => Number(b.available) - Number(a.available)));
});


router.get('/destinations', async (req, res) => {
  const destinations = await Destination.find({ isActive: true }).sort({ createdAt: -1 });
  res.json(destinations);
});


// One destination plus experiences that take place there.
router.get('/destinations/:id', async (req, res) => {
  const destination = await findActiveById(Destination, req.params.id, res, 'Destination');
  if (!destination) return;
  const pattern = new RegExp(escapeRegex(destination.name), 'i');
  const experiences = await Sightseeing.find({
    isActive: true,
    $or: [{ location: pattern }, { name: pattern }, { description: pattern }]
  }).select('+coordinates').limit(6).lean();
  res.json({ destination, experiences: experiences.map((activity) => publicActivity(activity)) });
});


router.get('/stays/details/:id', async (req, res) => {
  const stay = await findActiveById(Stay, req.params.id, res, 'Stay', '+coordinates');
  if (!stay) return;
  const [rated] = await withRatings('stay', [publicStay(stay)]);
  res.json(rated);
});


// The virtual guide for a stay: places to see, eat and do nearby, with rounded distances.
router.get('/stays/details/:id/guide', rateLimit({ name: 'guide', windowMs: 60 * 1000, max: 60 }), async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Stay not found' });
  const guide = await guideFor(req.params.id);
  if (!guide) return res.status(404).json({ message: 'Stay not found' });
  res.set('Cache-Control', 'public, max-age=600');
  res.json(guide);
});


// The room types of a stay for dates and travellers, with what is free and the price of each.
router.get('/stays/details/:id/rooms', async (req, res) => {
  const stay = await findActiveById(Stay, req.params.id, res, 'Stay');
  if (!stay) return;
  const dates = parseStayDates(req.query.checkIn, req.query.checkOut);
  const guests = parseGuestCount(req.query.guests || 1);
  const free = await freeRoomsByUnit([stay], dates.start, dates.end);
  res.json({
    nights: dates.nights,
    guests,
    options: roomOptions(stay, free[stay._id], nightsOf(dates.start, dates.end), guests)
  });
});


// A month of a stay's nights for the guests' price calendar: each night's lowest room price
// (with seasons and weekends) and whether any room is free. ?guests leaves out room types
// that are too small for the group.
router.get('/stays/details/:id/calendar', async (req, res) => {
  const stay = await findActiveById(Stay, req.params.id, res, 'Stay');
  if (!stay) return;
  const { first, last } = calendarMonth(req.query.month);
  const guests = optionalGuests(req.query.guests);
  const today = indianToday();
  const calendar = await stayCalendar(stay, first, last);
  res.json({
    month: req.query.month,
    updatedAt: stay.availabilityUpdatedAt || null,
    days: calendar.map(({ day, closed, units }) => {
      const past = day < today;
      const options = units
        .map((u) => ({ ...u, needed: roomsFor(unitFor(stay, u.id), guests) }))
        .filter((u) => u.needed <= u.total);
      const open = options.filter((u) => u.free >= u.needed);
      const prices = (open.length ? open : options).map((u) => ({ ...nightRate(stay, unitFor(stay, u.id), day), whole: u.whole }));
      const cheapest = prices.length ? prices.reduce((a, b) => (b.price < a.price ? b : a)) : null;
      const openRooms = open.filter((u) => !u.whole);
      return {
        date: isoDay(day),
        available: !past && !closed && open.length > 0,
        // A few rooms left: worth booking soon.
        fewLeft: !past && openRooms.length > 0 && openRooms.every((u) => u.free - u.needed < 1),
        price: cheapest ? cheapest.price : null,
        label: cheapest ? cheapest.label : '',
        // The price is for the full property (the group needs it, or the stay only sells it whole).
        ...(cheapest && cheapest.whole ? { whole: true } : {})
      };
    })
  });
});


router.get('/transportation/details/:id', async (req, res) => {
  const vehicle = await findActiveById(Transportation, req.params.id, res, 'Vehicle');
  if (!vehicle) return;
  const dates = optionalDates(req.query);
  if (!dates) return res.json(publicVehicle(vehicle));
  const free = await freeVehicles([vehicle], dates.start, dates.end);
  res.json({ ...publicVehicle(vehicle), freeCount: free[vehicle._id], available: free[vehicle._id] > 0 });
});


// A month of a vehicle for the guests' calendar: how many are free each day. ?count=2 asks for
// days when that many are free together.
router.get('/transportation/details/:id/calendar', async (req, res) => {
  const vehicle = await findActiveById(Transportation, req.params.id, res, 'Vehicle');
  if (!vehicle) return;
  const { first, last } = calendarMonth(req.query.month);
  const count = Math.min(10, Math.max(1, Math.floor(Number(req.query.count)) || 1));
  const today = indianToday();
  const calendar = (await vehicleCalendars([vehicle], first, last))[vehicle._id];
  res.json({
    month: req.query.month,
    updatedAt: vehicle.availabilityUpdatedAt || null,
    days: calendar.map(({ day, free }) => ({
      date: isoDay(day),
      available: day >= today && free >= count,
      free: day >= today ? free : 0
    }))
  });
});


router.get('/sightseeing/details/:id', async (req, res) => {
  const activity = await findActiveById(Sightseeing, req.params.id, res, 'Experience', '+coordinates');
  if (!activity) return;
  const [rated] = await withRatings('activity', [publicActivity(activity)]);
  res.json(rated);
});


// A month of an experience for the guests' calendar: places left on each day, per start time
// when it has start times, and why it is closed (the season, a day off).
router.get('/sightseeing/details/:id/calendar', async (req, res) => {
  const activity = await findActiveById(Sightseeing, req.params.id, res, 'Experience');
  if (!activity) return;
  const { first, last } = calendarMonth(req.query.month);
  const guests = optionalGuests(req.query.guests);
  const isPrivate = activity.privateOnly || req.query.private === '1';
  const needed = placesFor(activity, guests, isPrivate);
  const today = indianToday();
  const load = await activityLoad([activity], first, last);
  const times = activity.slots && activity.slots.length ? activity.slots : [{ time: '' }];

  const days = [];
  for (let day = first; day <= last; day += 1) {
    const reason = closedReason(activity, day);
    const slots = times.map((slot) => {
      const { left } = placesLeft(load, activity, day, slot.time);
      return { time: slot.time || undefined, label: slot.label || undefined, left, available: day >= today && !reason && left >= needed };
    });
    days.push({
      date: isoDay(day),
      closed: reason || undefined,
      available: slots.some((s) => s.available),
      slots: activity.slots && activity.slots.length ? slots : undefined,
      left: slots.reduce((sum, s) => sum + s.left, 0)
    });
  }
  res.json({ month: req.query.month, needed, days });
});


// Live price preview for the Customize page, the stay and experience pages and the request
// form. Same calculation as booking, so the preview always matches what is saved. Every part
// is optional, but at least one must be chosen. Never returns our buying price. `advance` is
// what the guest pays to secure the booking once we confirm.
router.post('/calculate-price',
  rateLimit({ name: 'price', windowMs: 60 * 1000, max: 120 }),
  async (req, res) => {
    const trip = await calculateTripPricing({
      stayId: req.body.stayId || undefined,
      roomTypeId: req.body.roomTypeId || undefined,
      mealPlan: req.body.mealPlan || undefined,
      numberOfRooms: req.body.numberOfRooms,
      transportationId: req.body.transportationId || undefined,
      vehicleCount: req.body.vehicleCount,
      sightseeingIds: req.body.sightseeingIds,
      sightseeingSchedule: req.body.sightseeingSchedule,
      numberOfPeople: req.body.numberOfPeople,
      checkInDate: req.body.checkInDate,
      checkOutDate: req.body.checkOutDate,
      airportPickup: Boolean(req.body.airportPickup),
      airportTransferDetails: req.body.airportTransferDetails
    });

    res.json({
      pricing: trip.pricing,
      numberOfNights: trip.numberOfDays,
      numberOfRooms: trip.numberOfRooms,
      extraBeds: trip.extraBeds,
      vehicleCount: trip.vehicleCount,
      roomTypeId: trip.roomTypeId,
      roomTypeName: trip.roomTypeName,
      mealPlan: trip.mealPlan,
      sightseeingSchedule: trip.sightseeingSchedule,
      breakdown: trip.breakdown,
      advance: advanceFor(trip.pricing.grandTotal, await getSettings())
    });
  });


router.get('/airport-transfers', async (req, res) => {
  const transfers = await AirportTransfer.find({ isActive: true }).sort({ price: 1 });
  res.json(transfers);
});


// Active-item counts for every section. The front end uses this to hide links that lead to empty
// pages, and to show them again the moment items are added.
router.get('/catalog-counts', async (req, res) => {
  const [stayDocs, experiences, vehicles, packages, destinations, gallery] = await Promise.all([
    Stay.find({ isActive: true }).select('pricePerNight').lean(),
    Sightseeing.countDocuments({ isActive: true }),
    Transportation.countDocuments({ isActive: true }),
    TourPackage.countDocuments({ isActive: true }),
    Destination.countDocuments({ isActive: true }),
    Gallery.countDocuments()
  ]);
  const stays = { basic: 0, premium: 0, luxury: 0 };
  stayDocs.forEach((s) => {
    const { budgetOf } = require('../utils/budgets');
    const id = budgetOf(s.pricePerNight);
    if (stays[id] !== undefined) stays[id] += 1;
  });
  res.json({ stays, experiences, vehicles, packages, destinations, gallery });
});

module.exports = router;
