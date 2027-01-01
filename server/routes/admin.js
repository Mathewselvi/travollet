const express = require('express');
const mongoose = require('mongoose');
const { adminAuth } = require('../middleware/auth');
const Stay = require('../models/Stay');
const Transportation = require('../models/Transportation');
const Sightseeing = require('../models/Sightseeing');
const Destination = require('../models/Destination');
const GuidePlace = require('../models/GuidePlace');
const AirportTransfer = require('../models/AirportTransfer');
const TourPackage = require('../models/TourPackage');
const Package = require('../models/Package');
const User = require('../models/User');
const Settings = require('../models/Settings');
const Enquiry = require('../models/Enquiry');
const Subscriber = require('../models/Subscriber');
const Message = require('../models/Message');
const Review = require('../models/Review');
const Agency = require('../models/Agency');
const VehicleHold = require('../models/VehicleHold');
const { cloudinary, UPLOAD_FOLDER, ALLOWED_FORMATS, VIDEO_FORMATS, VIDEO_EAGER } = require('../config/cloudinary');
const {
  checkAvailability, scheduleOf, dayNumber, dayToDate, DAY_MS, expiredRequestFilter, stayCalendar, freeVehicles, holdsInventory
} = require('../utils/availability');
const { isoDay, monthDays, indianToday } = require('../utils/dates');
const { roomUnits } = require('../utils/stayRates');
const { readMapPosition, isShortMapLink } = require('../utils/catalog');
const {
  parseCalendarChange, applyCalendarChange, calendarClashes, confirmCalendar
} = require('../utils/calendarChanges');
const { ownerReplyToken } = require('../utils/signedLinks');
const {
  sendOwnerRequestEmail, sendPartnersConfirmed, sendPartnersCancelled, sendVehicleReleased, sendVehicleConfirmed, sendOwnerPayoutEmail,
  sendOwnerInvite, ownersOf, agencyAccounts
} = require('../utils/ownerEmails');
const { PARTS, PARTNER_FIELDS, partKind } = require('../utils/partners');
const agencyRoutes = require('./adminAgencies');
const { inviteLink, INVITE_DAYS } = require('../utils/invites');
const { roomsLabel } = require('../utils/bookingInfo');
const {
  calculateTripPricing, parseGuestCount, parseStartDate, BookingInputError
} = require('../utils/pricing');
const { planPackage } = require('../utils/packagePlan');
const {
  loadBooking, contactOf, sendBookingConfirmedEmail, sendBookingCancelledEmail, sendTripCompletedEmail, sendRefundEmail,
  sendPaymentReceivedEmail, ownerAskText
} = require('../utils/bookingEmails');
const {
  METHOD_LABELS, round2, indianDay, amountPaid, balanceDue, parsePaidOn, parseAmount, ensureInvoiceNumber, invoiceFileName
} = require('../utils/payments');
const { invoicePdf } = require('../utils/invoice');
const { lastDailyRun } = require('../utils/dailyEmails');
const { normalisePhone } = require('../utils/phone');
const { getSettings, clearSettingsCache, advanceFor } = require('../utils/settings');
const { channelFrom, CHANNELS } = require('../utils/attribution');
const { requestExpiry, tourPackageCosts, EMAIL_PATTERN } = require('../utils/bookingRequest');
const { emailStatus, deliverEmail } = require('../utils/emailService');
const {
  emailLayout, escapeHtml, formatMoney, whatsappLink
} = require('../utils/emailTemplates');
const { adminEmails, googleClientId } = require('../utils/authConfig');
const { getClientUrl } = require('../utils/clientUrl');
const { rateLimit } = require('../utils/rateLimit');

const router = express.Router();
router.use(adminAuth);

const isId = (value) => mongoose.isValidObjectId(String(value || ''));
const notFound = (res, label) => res.status(404).json({ message: `${label} not found` });

// ---------------------------------------------------------------------------------------
// Catalog CRUD. Each resource lists the fields an admin may set; anything else in the
// request is ignored. Items still used by bookings or packages are hidden, not deleted,
// so old bookings never lose their stay/vehicle/activity.
// ---------------------------------------------------------------------------------------

const pick = (body, fields, refFields = []) => {
  const data = {};
  for (const field of fields) {
    if (!(field in body)) continue;
    let value = body[field];
    if (refFields.includes(field) && (value === '' || value === undefined)) value = null;
    data[field] = value;
  }
  return data;
};

// Private details only admins see: buying prices, the exact location, owners and operators.
const STAY_PRIVATE = '+costPerNight +roomTypes.costPerNight +roomTypes.extraBedCost +wholeProperty.costPerNight +mealPlans.costPerPerson +address +mapLink +coordinates '
  + '+arrivalNote +frontDeskPhone +ownerName +ownerPhone +ownerWhatsapp +payoutDetails';
const VEHICLE_PRIVATE = '+costPerDay +agency +handoverNote';
const ACTIVITY_PRIVATE = '+costPerPerson +privateCost +meetingPoint +coordinates +operatorName +operatorPhone';

const optionalPhone = (data, field, label) => {
  if (!(field in data)) return;
  const raw = String(data[field] || '').trim();
  if (!raw) {
    data[field] = undefined;
    return;
  }
  const phone = normalisePhone(raw);
  if (!phone) throw new BookingInputError(`${label} does not look right. Add the country code if outside India.`);
  data[field] = phone;
};

// "10.0889, 77.0595" or a Google Maps link (short maps.app.goo.gl ones too) → { lat, lng }.
// Taken from the map link when no position is typed.
const prepareLocation = async (data) => {
  if ('coordinates' in data) {
    const empty = data.coordinates === null || data.coordinates === '' || data.coordinates === undefined;
    const point = empty ? null : await readMapPosition(data.coordinates);
    if (!empty && !point && isShortMapLink(data.coordinates)) {
      throw new BookingInputError('Could not read the position from that short map link. Open it in Google Maps, copy the full link from the address bar (or the numbers, like 10.0889, 77.0595) and paste that instead.');
    }
    if (!empty && !point) throw new BookingInputError('Location must be "latitude, longitude" (for example 10.0889, 77.0595) or a Google Maps link.');
    data.coordinates = point || undefined;
  }
  if (data.mapLink && !data.coordinates) {
    const point = await readMapPosition(data.mapLink);
    if (point) data.coordinates = point;
  }
  if (data.mapLink && !/^https?:\/\/\S+$/i.test(String(data.mapLink).trim())) throw new BookingInputError('The map link must start with https://');
};

// The full property: { pricePerNight, costPerNight, maxGuests } (and its _id once saved), or
// empty when the stay only sells rooms.
const prepareWholeProperty = (data) => {
  if (!('wholeProperty' in data)) return;
  const value = data.wholeProperty;
  if (!value || typeof value !== 'object' || value.offered === false) {
    data.wholeProperty = undefined;
    return;
  }
  const number = (v) => (v === '' || v === null || v === undefined ? NaN : Number(v));
  const price = number(value.pricePerNight);
  const cost = number(value.costPerNight);
  const guests = number(value.maxGuests);
  if (!Number.isFinite(price) || price < 0) throw new BookingInputError('Full property: add the price per night.');
  if (!Number.isInteger(guests) || guests < 1 || guests > 200) throw new BookingInputError('Full property: add the most guests it takes (1 to 200).');
  if (value.costPerNight !== undefined && value.costPerNight !== null && value.costPerNight !== '' && (!Number.isFinite(cost) || cost < 0)) {
    throw new BookingInputError('Full property: your cost must be 0 or more.');
  }
  data.wholeProperty = {
    ...(value._id && mongoose.isValidObjectId(String(value._id)) ? { _id: value._id } : {}),
    pricePerNight: price,
    ...(Number.isFinite(cost) ? { costPerNight: cost } : {}),
    maxGuests: guests
  };
};

// Each room's extra beds: a price (0 when free) and how many fit in the room (1 when not said),
// or neither.
const prepareExtraBeds = (data) => {
  if (!Array.isArray(data.roomTypes)) return;
  const empty = (v) => v === undefined || v === null || v === '';
  data.roomTypes = data.roomTypes.map((room) => {
    if (!room || typeof room !== 'object') return room;
    const { extraBedPrice, extraBedCost, maxExtraBeds, ...rest } = room;
    if (empty(extraBedPrice)) {
      if (Number(maxExtraBeds) > 0 || Number(extraBedCost) > 0) throw new BookingInputError(`${room.name || 'Room'}: add the extra bed price, or leave all the extra bed boxes empty.`);
      return rest;
    }
    const beds = empty(maxExtraBeds) ? 1 : Number(maxExtraBeds);
    if (beds === 0) return rest;
    if (!Number.isInteger(beds) || beds < 0 || beds > 5) throw new BookingInputError(`${room.name || 'Room'}: extra beds per room must be between 0 and 5.`);
    return { ...rest, extraBedPrice, maxExtraBeds: beds, ...(empty(extraBedCost) ? {} : { extraBedCost }) };
  });
};

const prepareStay = async (data, doc) => {
  optionalPhone(data, 'ownerPhone', "The owner's phone");
  optionalPhone(data, 'ownerWhatsapp', "The owner's WhatsApp number");
  optionalPhone(data, 'frontDeskPhone', 'The front desk phone');
  await prepareLocation(data);
  for (const season of Array.isArray(data.seasons) ? data.seasons : []) {
    if (season && season.from && season.to && new Date(season.to) < new Date(season.from)) {
      throw new BookingInputError(`The season "${season.label || ''}" ends before it starts.`);
    }
  }
  if (Array.isArray(data.mealPlans)) {
    const plans = data.mealPlans.map((m) => m && m.plan);
    if (new Set(plans).size !== plans.length) throw new BookingInputError('Each meal plan can be added once.');
  }
  prepareExtraBeds(data);
  prepareWholeProperty(data);
  // Every stay sells rooms, the full property, or both (stays from before rooms existed keep
  // their own price).
  const rooms = 'roomTypes' in data ? data.roomTypes || [] : (doc && doc.roomTypes) || [];
  const whole = 'wholeProperty' in data ? data.wholeProperty : doc && doc.wholeProperty;
  const changesRooms = 'roomTypes' in data || 'wholeProperty' in data;
  const oldStyle = !doc && data.pricePerNight !== undefined && data.pricePerNight !== null;
  if (!rooms.length && !whole && (doc ? changesRooms : !oldStyle)) {
    throw new BookingInputError('Add the full property price, or at least one room.');
  }
  // The full property can't be turned off while upcoming guests have it booked.
  const oldWhole = doc && doc.wholeProperty && doc.wholeProperty._id;
  if (oldWhole && 'wholeProperty' in data && String((whole && whole._id) || '') !== String(oldWhole)) {
    const booked = await Package.exists({
      stayId: doc._id, roomTypeId: oldWhole, checkOutDate: { $gte: dayToDate(indianToday()) }, ...holdsInventory()
    });
    if (booked) throw new BookingInputError('The full property has upcoming bookings, so it can\'t be turned off. Close it in the calendar instead.');
  }
  // A room type that upcoming guests have booked can't be removed: set its rooms to 0 in the
  // calendar instead, or wait until they have stayed.
  if (doc && Array.isArray(data.roomTypes)) {
    const kept = new Set(data.roomTypes.filter((r) => r && r._id).map((r) => String(r._id)));
    const removed = (doc.roomTypes || []).filter((r) => !kept.has(String(r._id)));
    if (removed.length) {
      const booked = await Package.findOne({
        stayId: doc._id,
        roomTypeId: { $in: removed.map((r) => r._id) },
        checkOutDate: { $gte: dayToDate(indianToday()) },
        ...holdsInventory()
      }).select('roomTypeName');
      if (booked) {
        throw new BookingInputError(`"${booked.roomTypeName || 'That room'}" has upcoming bookings, so it can't be removed. Close its rooms in the calendar instead.`);
      }
    }
  }
};

const prepareActivity = async (data, doc) => {
  optionalPhone(data, 'operatorPhone', "The operator's phone");
  await prepareLocation(data);
  if (Array.isArray(data.slots)) {
    data.slots = data.slots.filter(Boolean).sort((a, b) => String(a.time).localeCompare(String(b.time)));
    const times = data.slots.map((slot) => slot.time);
    if (new Set(times).size !== times.length) throw new BookingInputError('Each start time can be added once.');
  }
  const privateOnly = 'privateOnly' in data ? data.privateOnly : doc?.privateOnly;
  const privatePrice = 'privatePrice' in data ? data.privatePrice : doc?.privatePrice;
  if (privateOnly && (privatePrice === null || privatePrice === undefined || privatePrice === '')) {
    throw new BookingInputError('Set the private trip price, or untick "Private trips only".');
  }
};

const prepareVehicle = async (data) => {
  if (data.agency && (!isId(data.agency) || !await Agency.exists({ _id: data.agency }))) throw new BookingInputError('Choose the rental agency from the list.');
};

const RESOURCES = [
  {
    path: 'stays',
    Model: Stay,
    label: 'Stay',
    sort: { createdAt: -1 },
    select: STAY_PRIVATE,
    fields: [
      'name', 'displayName', 'category', 'propertyType', 'pricePerNight', 'costPerNight', 'maxOccupancy', 'amenities',
      'images', 'location', 'distanceKm', 'driveMinutes', 'description', 'isActive', 'totalRooms', 'unavailableDates',
      'roomTypes', 'wholeProperty', 'mealPlans', 'breakfastIncluded', 'weekendPercent', 'seasons', 'checkInTime', 'checkOutTime', 'view',
      'heater', 'hotWater', 'roadAccess', 'mobileSignal', 'wifi', 'houseRules', 'childPolicy', 'teamNote', 'headsUp',
      'lastVisitedOn', 'address', 'mapLink', 'coordinates', 'arrivalNote', 'frontDeskPhone', 'ownerName', 'ownerPhone',
      'ownerWhatsapp', 'payoutDetails'
    ],
    prepare: prepareStay,
    inUse: (id) => Package.exists({ stayId: id }).then((p) => p || TourPackage.exists({ stayId: id }))
  },
  {
    path: 'transportation',
    Model: Transportation,
    label: 'Vehicle',
    sort: { createdAt: -1 },
    populate: [{ path: 'agency', select: 'name' }],
    select: VEHICLE_PRIVATE,
    fields: [
      'type', 'name', 'pricePerDay', 'costPerDay', 'description', 'features', 'images', 'isActive', 'totalQuantity',
      'engineCc', 'gear', 'seats', 'helmets', 'kmPerDay', 'extraKmPrice', 'deposit', 'fuelNote', 'rentalDay', 'handover',
      'minAge', 'documents', 'teamNote', 'headsUp', 'lastVisitedOn', 'agency', 'handoverNote', 'unavailableDates'
    ],
    refFields: ['agency'],
    prepare: prepareVehicle,
    inUse: (id) => Package.exists({ transportationId: id }).then((p) => p || TourPackage.exists({ transportationId: id })),
    removed: (id) => VehicleHold.deleteMany({ vehicle: id })
  },
  {
    path: 'sightseeing',
    Model: Sightseeing,
    label: 'Experience',
    sort: { createdAt: -1 },
    select: ACTIVITY_PRIVATE,
    fields: [
      'name', 'pricePerPerson', 'costPerPerson', 'duration', 'durationHours', 'description', 'location', 'images',
      'highlights', 'included', 'notIncluded', 'isActive', 'maxSlotsPerDay', 'unavailableDates', 'slots', 'privatePrice',
      'privateCost', 'privateGroupSize', 'privateOnly', 'timeline', 'difficulty', 'minAge', 'notSuitableFor',
      'whatToBring', 'hotelPickup', 'pickupNote', 'rainPlan', 'bestTime', 'closedSeasons', 'teamNote', 'headsUp',
      'lastVisitedOn', 'meetingPoint', 'coordinates', 'operatorName', 'operatorPhone'
    ],
    prepare: prepareActivity,
    inUse: (id) => Package.exists({ $or: [{ sightseeingIds: id }, { 'sightseeingSchedule.sightseeing': id }] })
      .then((p) => p || TourPackage.exists({ sightseeingIds: id }))
  },
  {
    path: 'destinations',
    Model: Destination,
    label: 'Destination',
    sort: { createdAt: -1 },
    fields: ['name', 'description', 'location', 'type', 'images', 'bestTimeToVisit', 'coordinates', 'isActive'],
    prepare: prepareLocation,
    inUse: async () => null
  },
  {
    path: 'guide-places',
    Model: GuidePlace,
    label: 'Guide place',
    sort: { category: 1, name: 1 },
    fields: ['name', 'category', 'area', 'description', 'tip', 'foodType', 'priceLevel', 'openHours', 'image', 'coordinates', 'isActive'],
    prepare: async (data, doc) => {
      await prepareLocation(data);
      if ((!doc || 'coordinates' in data) && !data.coordinates) throw new BookingInputError('Add the map position: paste a Google Maps link or "latitude, longitude".');
    },
    inUse: async () => null
  },
  {
    path: 'airport-transfers',
    Model: AirportTransfer,
    label: 'Pickup vehicle',
    sort: { price: 1 },
    // Bookings keep their own copy of the vehicle and price, so these can always be deleted.
    select: '+cost',
    fields: ['vehicleType', 'price', 'cost', 'description', 'maxPassengers', 'isActive', 'images'],
    inUse: async () => null
  },
  {
    path: 'tour-packages',
    Model: TourPackage,
    label: 'Package',
    sort: { createdAt: -1 },
    populate: [{ path: 'stayId', select: 'name' }, { path: 'transportationId', select: 'name' }, { path: 'sightseeingIds', select: 'name' }],
    select: '+costPerPerson',
    fields: ['title', 'description', 'price', 'costPerPerson', 'image', 'stayId', 'transportationId', 'sightseeingIds', 'destinations', 'duration', 'itinerary', 'inclusions', 'exclusions', 'suitableFor', 'isActive'],
    refFields: ['stayId', 'transportationId'],
    inUse: (id) => Package.exists({ tourPackageId: id })
  }
];

for (const resource of RESOURCES) {
  const {
    path, Model, label, fields, refFields, populate, sort, inUse, select = '', prepare, removed
  } = resource;

  router.get(`/${path}`, async (req, res) => {
    let query = Model.find().select(select).sort(sort);
    if (populate) query = query.populate(populate);
    res.json(await query);
  });

  router.get(`/${path}/:id`, async (req, res) => {
    if (!isId(req.params.id)) return notFound(res, label);
    const doc = await Model.findById(req.params.id).select(select);
    if (!doc) return notFound(res, label);
    res.json(doc);
  });

  router.post(`/${path}`, async (req, res) => {
    const data = pick(req.body, fields, refFields);
    if (prepare) await prepare(data, null);
    const created = await Model.create(data);
    res.status(201).json({ message: `${label} added`, item: await Model.findById(created._id).select(select) });
  });

  // Loads, changes and saves, so the model's own checks run (a stay's room types set its
  // "from" price and number of rooms).
  router.put(`/${path}/:id`, async (req, res) => {
    if (!isId(req.params.id)) return notFound(res, label);
    const doc = await Model.findById(req.params.id).select(select);
    if (!doc) return notFound(res, label);
    const data = pick(req.body, fields, refFields);
    if (prepare) await prepare(data, doc);
    doc.set(data);
    await doc.save();
    res.json({ message: `${label} updated`, item: await Model.findById(doc._id).select(select) });
  });

  router.delete(`/${path}/:id`, async (req, res) => {
    if (!isId(req.params.id)) return notFound(res, label);
    const doc = await Model.findById(req.params.id);
    if (!doc) return notFound(res, label);

    if (await inUse(doc._id)) {
      doc.isActive = false;
      await doc.save();
      return res.json({
        softDeleted: true,
        message: `${label} is used by existing bookings or packages, so it was hidden from the website instead of deleted.`
      });
    }
    await doc.deleteOne();
    if (removed) await removed(doc._id);
    res.json({ message: `${label} deleted` });
  });
}

// ---------------------------------------------------------------------------------------
// Image uploads go straight from the admin's browser to Cloudinary with this signature.
// ?kind=video is for the home page banner video: video formats only, and the sizes the website
// plays are made in the background (see config/cloudinary.js).
// ---------------------------------------------------------------------------------------
router.get('/upload-signature', (req, res) => {
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;
  if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET) {
    return res.status(503).json({ message: 'Image uploads are not set up: add the CLOUDINARY_* settings on the server.' });
  }
  const timestamp = Math.round(Date.now() / 1000);
  const params = req.query.kind === 'video'
    ? { timestamp, folder: UPLOAD_FOLDER, allowed_formats: VIDEO_FORMATS, eager: VIDEO_EAGER, eager_async: true }
    : { timestamp, folder: UPLOAD_FOLDER, allowed_formats: ALLOWED_FORMATS };
  const signature = cloudinary.utils.api_sign_request(params, CLOUDINARY_API_SECRET);
  res.json({ ...params, signature, apiKey: CLOUDINARY_API_KEY, cloudName: CLOUDINARY_CLOUD_NAME });
});

// ---------------------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------------------
const CONFIRMED = ['confirmed', 'completed'];
const firstRow = (rows) => rows[0] || { total: 0, count: 0 };

// Money still to collect on confirmed and completed trips: their totals minus what was paid.
const stillToCollect = () => Package.aggregate([
  { $match: { status: { $in: CONFIRMED }, paymentStatus: 'pending' } },
  { $project: { balance: { $subtract: ['$pricing.grandTotal', { $sum: '$payments.amount' }] } } },
  { $match: { balance: { $gt: 0 } } },
  { $group: { _id: null, total: { $sum: '$balance' }, count: { $sum: 1 } } }
]).then(firstRow);

// Money that came in since `monthStart`: every payment dated this month. Bookings marked paid
// before payments were itemised count with their total on the day they were marked paid.
const receivedSince = (monthStart) => Package.aggregate([
  {
    $match: {
      paymentStatus: { $ne: 'refunded' },
      $or: [
        { 'payments.paidOn': { $gte: monthStart } },
        { paymentStatus: 'paid', 'payments.0': { $exists: false }, paidAt: { $gte: monthStart } }
      ]
    }
  },
  {
    $project: {
      amount: {
        $cond: [
          { $gt: [{ $size: { $ifNull: ['$payments', []] } }, 0] },
          { $sum: { $map: { input: { $filter: { input: '$payments', as: 'p', cond: { $gte: ['$$p.paidOn', monthStart] } } }, as: 'p', in: '$$p.amount' } } },
          '$pricing.grandTotal'
        ]
      }
    }
  },
  { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } }
]).then(firstRow);

const hasCost = { $isNumber: '$costTotal' };
const profitOf = { $subtract: ['$pricing.grandTotal', '$costTotal'] };

// Money received this month and what we kept after paying the stays, drivers and operators.
// Bookings without a cost are counted separately so the profit is never a guess.
const profitThisMonth = (monthStart) => Package.aggregate([
  { $match: { paymentStatus: 'paid', paidAt: { $gte: monthStart } } },
  {
    $group: {
      _id: null,
      profit: { $sum: { $cond: [hasCost, profitOf, 0] } },
      missingCost: { $sum: { $cond: [hasCost, 0, 1] } }
    }
  }
]).then((rows) => rows[0] || { profit: 0, missingCost: 0 });

// Requests this month per channel (Meta ads, Instagram, Google…): how many came, how many
// were confirmed, their value and profit.
const sourcesThisMonth = (monthStart) => Package.aggregate([
  { $match: { status: { $ne: 'draft' }, createdAt: { $gte: monthStart } } },
  {
    $group: {
      _id: { $ifNull: ['$channel', 'direct'] },
      requests: { $sum: 1 },
      confirmed: { $sum: { $cond: [{ $in: ['$status', CONFIRMED] }, 1, 0] } },
      value: { $sum: { $cond: [{ $in: ['$status', CONFIRMED] }, '$pricing.grandTotal', 0] } },
      profit: { $sum: { $cond: [{ $and: [{ $in: ['$status', CONFIRMED] }, hasCost] }, profitOf, 0] } },
      missingCost: { $sum: { $cond: [{ $and: [{ $in: ['$status', CONFIRMED] }, { $not: [hasCost] }] }, 1, 0] } }
    }
  },
  { $sort: { requests: -1, value: -1 } }
]).then((rows) => rows.map(({ _id, ...row }) => ({ channel: _id, ...row })));

// Partners (stay owners or rental agencies) we asked about a request, with no answer yet.
const unansweredPartners = (kind, now) => Package.countDocuments({
  status: 'booked', requestExpiresAt: { $gt: now }, [PARTS[kind].askedAt]: { $exists: true }, [PARTS[kind].reply]: { $exists: false }
});

// What we owe partners for trips that have started.
const owedToPartners = (kind, today, extra = {}) => Package.aggregate([
  { $match: { status: { $in: CONFIRMED }, checkInDate: { $lte: today }, [PARTS[kind].payout]: { $exists: false }, [PARTS[kind].cost]: { $gt: 0 }, ...extra } },
  { $group: { _id: null, total: { $sum: `$${PARTS[kind].cost}` }, count: { $sum: 1 } } }
]).then(firstRow);

router.get('/dashboard', async (req, res) => {
  const now = new Date();
  const today = dayToDate(dayNumber(now));
  const weekAhead = new Date(today.getTime() + 7 * DAY_MS);
  // This month in India; payment days are calendar dates, like trip dates.
  const indianToday = dayToDate(indianDay(now));
  const monthStart = new Date(Date.UTC(indianToday.getUTCFullYear(), indianToday.getUTCMonth(), 1));

  const [
    pendingRequests, expiredRequests, upcomingConfirmed, arrivalsThisWeek, unpaid, paidThisMonth,
    newEnquiries, unreadMessages, recentPackages, settings, totalStays, totalTransportation,
    totalSightseeing, totalTourPackages, profit, sources, ownerRepliesWaiting, ownerPayoutsDue, staleCalendars, newReviews
  ] = await Promise.all([
    Package.countDocuments({ status: 'booked', requestExpiresAt: { $gt: now } }),
    // Only expired requests the team can still act on: the trip hasn't started yet.
    Package.countDocuments({ ...expiredRequestFilter(now), checkInDate: { $gte: today } }),
    Package.countDocuments({ status: 'confirmed', checkInDate: { $gte: today } }),
    Package.countDocuments({ status: 'confirmed', checkInDate: { $gte: today, $lt: weekAhead } }),
    stillToCollect(),
    receivedSince(monthStart),
    Enquiry.countDocuments({ status: 'new' }),
    Message.countDocuments({ isAdmin: false, isRead: false }),
    Package.find({ status: { $ne: 'draft' } })
      .populate('userId', 'name email')
      .populate('tourPackageId', 'title')
      .populate('stayId', 'name category')
      .populate('transportationId', 'name')
      .populate('sightseeingSchedule.sightseeing', 'name')
      .populate('sightseeingIds', 'name')
      .sort({ createdAt: -1 })
      .limit(8),
    getSettings(),
    Stay.countDocuments({ isActive: true }),
    Transportation.countDocuments({ isActive: true }),
    Sightseeing.countDocuments({ isActive: true }),
    TourPackage.countDocuments({ isActive: true }),
    profitThisMonth(monthStart),
    sourcesThisMonth(monthStart),
    unansweredPartners('stay', now),
    owedToPartners('stay', today),
    // Calendars nobody has touched for two weeks: guests may be shown rooms that are gone.
    Stay.countDocuments({ isActive: true, $or: [{ availabilityUpdatedAt: { $exists: false } }, { availabilityUpdatedAt: { $lt: new Date(now.getTime() - 14 * DAY_MS) } }] }),
    Review.countDocuments({ createdAt: { $gte: new Date(now.getTime() - 7 * DAY_MS) } })
  ]);

  // Bike and vehicle rentals from agencies.
  const agencyVehicles = await Transportation.find({ agency: { $exists: true, $ne: null } }).select('isActive availabilityUpdatedAt').lean();
  const agencyVehicleIds = agencyVehicles.map((v) => v._id);
  const weekAgo = new Date(now.getTime() - 7 * DAY_MS);
  const [agencyRepliesWaiting, agencyPayoutsDue, vehiclesOut] = await Promise.all([
    unansweredPartners('vehicle', now),
    owedToPartners('vehicle', today, { transportationId: { $in: agencyVehicleIds } }),
    // Vehicles with our guests today.
    Package.aggregate([
      { $match: { status: 'confirmed', transportationId: { $ne: null }, checkInDate: { $lte: indianToday }, checkOutDate: { $gt: indianToday } } },
      { $group: { _id: null, count: { $sum: { $ifNull: ['$vehicleCount', 1] } } } }
    ]).then((rows) => rows[0]?.count || 0)
  ]);

  res.json({
    agencyRepliesWaiting,
    agencyPayoutsDue: agencyPayoutsDue.total,
    agencyPayoutsDueCount: agencyPayoutsDue.count,
    vehiclesOut,
    staleVehicles: agencyVehicles.filter((v) => v.isActive && !(v.availabilityUpdatedAt && v.availabilityUpdatedAt >= weekAgo)).length,
    pendingRequests,
    expiredRequests,
    upcomingConfirmed,
    arrivalsThisWeek,
    unpaidAmount: unpaid.total,
    unpaidCount: unpaid.count,
    paidThisMonth: paidThisMonth.total,
    profitThisMonth: profit.profit,
    paidMissingCost: profit.missingCost,
    sourcesThisMonth: sources,
    ownerRepliesWaiting,
    ownerPayoutsDue: ownerPayoutsDue.total,
    ownerPayoutsDueCount: ownerPayoutsDue.count,
    staleCalendars,
    newReviews,
    newEnquiries,
    unreadMessages,
    recentPackages,
    settingsComplete: Boolean(settings.phone && settings.whatsappNumber && settings.email),
    // Booking requests reach the team only by email.
    emailReady: emailStatus().configured && adminEmails().length > 0,
    totalStays,
    totalTransportation,
    totalSightseeing,
    totalTourPackages
  });
});

// ---------------------------------------------------------------------------------------
// Bookings
// ---------------------------------------------------------------------------------------
const BOOKING_POPULATE = [
  { path: 'userId', select: 'name email phone' },
  { path: 'tourPackageId', select: 'title duration' },
  { path: 'stayId', select: 'name displayName category pricePerNight location +ownerName +ownerPhone +ownerWhatsapp' },
  { path: 'transportationId', select: 'name type pricePerDay +agency', populate: { path: 'agency', select: 'name contactName phone whatsapp' } },
  { path: 'sightseeingIds', select: 'name pricePerPerson' },
  { path: 'sightseeingSchedule.sightseeing', select: 'name slots' }
];

// Fields only admins see: our cost, the private notes and what is between us and the stay's
// owner or the rental agency.
const ADMIN_FIELDS = `+costTotal +adminNotes ${PARTNER_FIELDS}`;

const TRANSITIONS = {
  draft: ['cancelled'],
  booked: ['confirmed', 'cancelled'],
  confirmed: ['completed', 'cancelled'],
  completed: [],
  cancelled: []
};

const loadBookingOr404 = async (req, res) => {
  if (!isId(req.params.id)) {
    notFound(res, 'Booking');
    return null;
  }
  const booking = await Package.findById(req.params.id).select(ADMIN_FIELDS);
  if (!booking) notFound(res, 'Booking');
  return booking;
};

const recheck = (booking) => checkAvailability({
  stayId: booking.stayId,
  roomTypeId: booking.roomTypeId,
  numberOfRooms: booking.numberOfRooms || 1,
  transportationId: booking.transportationId,
  vehicleCount: booking.vehicleCount || 1,
  schedule: scheduleOf(booking),
  checkInDate: booking.checkInDate,
  checkOutDate: booking.checkOutDate,
  numberOfPeople: booking.numberOfPeople,
  excludePackageId: booking._id
});

router.get('/packages', async (req, res) => {
  const packages = await Package.find({ status: { $ne: 'draft' } })
    .select(ADMIN_FIELDS)
    .populate(BOOKING_POPULATE)
    .sort({ createdAt: -1 });
  res.json(packages);
});

router.get('/packages/:id', async (req, res) => {
  if (!isId(req.params.id)) return notFound(res, 'Booking');
  const booking = await Package.findById(req.params.id).select(ADMIN_FIELDS).populate(BOOKING_POPULATE);
  if (!booking) return notFound(res, 'Booking');
  res.json(booking);
});

// Confirm / cancel / complete. Confirming checks the rooms are still free unless `force` is sent.
router.put('/packages/:id/status', async (req, res) => {
  const booking = await loadBookingOr404(req, res);
  if (!booking) return;
  const { status, force } = req.body;

  if (!TRANSITIONS[booking.status]?.includes(status)) {
    return res.status(400).json({ message: `A "${booking.status}" booking can't be changed to "${status}".` });
  }

  if (status === 'confirmed' && !force) {
    const availability = await recheck(booking);
    if (!availability.available) {
      return res.status(409).json({ message: availability.message, canForce: true });
    }
  }

  const wasConfirmed = booking.status === 'confirmed';
  booking.status = status;
  if (status === 'confirmed') booking.requestExpiresAt = undefined;
  if (status === 'cancelled') {
    booking.cancelledBy = 'admin';
    booking.cancelledAt = new Date();
  }
  await booking.save();

  if (status === 'confirmed') {
    await sendBookingConfirmedEmail(booking._id);
    await sendPartnersConfirmed(booking._id);
  }
  if (status === 'cancelled') {
    await sendBookingCancelledEmail(booking._id);
    await sendPartnersCancelled(booking._id, { wasConfirmed });
  }
  if (status === 'completed') await sendTripCompletedEmail(booking._id);

  res.json({ message: `Booking ${status}`, package: await booking.populate(BOOKING_POPULATE) });
});

// ---------------------------------------------------------------------------------------
// Payments. Customers pay the team directly (UPI, bank transfer, cash); the team records each
// amount here, usually an advance and later the balance. The first payment gives the booking
// its invoice number, and the customer gets a receipt with the invoice attached.
// ---------------------------------------------------------------------------------------
const PAYABLE = ['booked', 'confirmed', 'completed'];

const paymentInput = (input = {}) => ({
  method: Object.hasOwn(METHOD_LABELS, input.method) ? input.method : 'upi',
  reference: typeof input.reference === 'string' ? input.reference.trim().slice(0, 100) || undefined : undefined,
  paidOn: parsePaidOn(input.paidOn),
  recordedAt: new Date()
});

// paymentStatus and paidAt that go with the payments a booking has.
const paidFields = (total, paid, lastPaidOn) => (paid >= total
  ? { $set: { paymentStatus: 'paid', paidAt: lastPaidOn } }
  : { $set: { paymentStatus: 'pending' }, $unset: { paidAt: 1 } });

// Adds a payment if nobody changed the booking's payments meanwhile (a double click records it
// once). Resolves to the updated booking, or null if it changed.
const addPayment = async (booking, payment) => {
  const total = booking.pricing.grandTotal;
  const paid = round2(amountPaid(booking) + payment.amount);
  const { $set, $unset } = paidFields(total, paid, payment.paidOn);
  return Package.findOneAndUpdate(
    { _id: booking._id, payments: { $size: booking.payments.length }, paymentStatus: { $ne: 'refunded' } },
    { $push: { payments: payment }, $set, ...($unset ? { $unset } : {}) },
    { returnDocument: 'after' }
  ).select(ADMIN_FIELDS);
};

router.post('/packages/:id/payments', async (req, res) => {
  const booking = await loadBookingOr404(req, res);
  if (!booking) return;
  if (!PAYABLE.includes(booking.status)) throw new BookingInputError('Payments can be recorded for requests and for confirmed or completed bookings.');
  if (booking.paymentStatus === 'refunded') throw new BookingInputError('This booking has been refunded.');
  const balance = balanceDue(booking);
  if (balance <= 0) throw new BookingInputError('This booking is already paid in full.');
  const amount = parseAmount(req.body.amount);
  if (amount > balance) throw new BookingInputError(`That is more than the balance of ${formatMoney(balance)}.`);

  const updated = await addPayment(booking, { amount, ...paymentInput(req.body) });
  if (!updated) return res.status(409).json({ message: 'This booking was just changed. Refresh the page and try again.' });
  await ensureInvoiceNumber(updated);

  const email = contactOf(updated).email;
  const emailed = req.body.notifyCustomer !== false && email
    ? await sendPaymentReceivedEmail(updated._id, updated.payments.at(-1)._id)
    : false;
  let message = `Payment of ${formatMoney(amount)} saved.`;
  if (emailed) message += ` Receipt and invoice emailed to ${email}.`;
  else if (req.body.notifyCustomer !== false) message += email ? ' The email could not be sent.' : ' No email on this booking: share the invoice on WhatsApp.';
  res.status(201).json({ message, emailed: Boolean(emailed), package: await updated.populate(BOOKING_POPULATE) });
});

// Removes a payment entered by mistake.
router.delete('/packages/:id/payments/:paymentId', async (req, res) => {
  const booking = await loadBookingOr404(req, res);
  if (!booking) return;
  if (booking.paymentStatus === 'refunded') throw new BookingInputError('This booking has been refunded, so its payments can no longer be changed.');
  const payment = isId(req.params.paymentId) ? booking.payments.id(req.params.paymentId) : null;
  if (!payment) return notFound(res, 'Payment');
  payment.deleteOne();
  if (amountPaid(booking) < booking.pricing.grandTotal) {
    booking.paymentStatus = 'pending';
    booking.paidAt = undefined;
  }
  await booking.save();
  res.json({ message: 'Payment removed', package: await booking.populate(BOOKING_POPULATE) });
});

// Older shortcut, kept for the API: 'paid' records the whole balance as received today,
// 'pending' removes every payment.
router.put('/packages/:id/payment-status', async (req, res) => {
  const { paymentStatus } = req.body;
  if (!['pending', 'paid'].includes(paymentStatus)) {
    return res.status(400).json({ message: "paymentStatus must be 'pending' or 'paid'" });
  }
  const booking = await loadBookingOr404(req, res);
  if (!booking) return;
  if (booking.paymentStatus === 'refunded') {
    return res.status(400).json({ message: 'This booking has already been refunded' });
  }

  let updated = booking;
  if (paymentStatus === 'paid' && balanceDue(booking) > 0) {
    updated = await addPayment(booking, { amount: balanceDue(booking), ...paymentInput({ method: req.body.method }) });
    if (!updated) return res.status(409).json({ message: 'This booking was just changed. Refresh the page and try again.' });
    await ensureInvoiceNumber(updated);
  } else if (paymentStatus === 'pending') {
    booking.payments = [];
    booking.paymentStatus = 'pending';
    booking.paidAt = undefined;
    await booking.save();
  }
  res.json({ message: `Payment marked as ${paymentStatus}`, package: await updated.populate(BOOKING_POPULATE) });
});

router.put('/packages/:id/refund', async (req, res) => {
  const booking = await loadBookingOr404(req, res);
  if (!booking) return;
  if (booking.paymentStatus === 'refunded') throw new BookingInputError('This booking has already been refunded.');
  if (amountPaid(booking) <= 0) {
    return res.status(400).json({ message: 'Only bookings with a payment can be refunded.' });
  }

  booking.paymentStatus = 'refunded';
  booking.refundedAt = new Date();
  await booking.save();
  await sendRefundEmail(booking._id);
  res.json({ message: 'Refund recorded', package: await booking.populate(BOOKING_POPULATE) });
});

// The invoice as a PDF, once something has been paid.
router.get('/packages/:id/invoice', async (req, res) => {
  if (!isId(req.params.id)) return notFound(res, 'Booking');
  const booking = await loadBooking(req.params.id);
  if (!booking) return notFound(res, 'Booking');
  if (amountPaid(booking) <= 0) throw new BookingInputError('Record a payment first: the invoice shows what has been received.');
  await ensureInvoiceNumber(booking);
  const pdf = await invoicePdf(booking, await getSettings());
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `attachment; filename="${invoiceFileName(booking)}"`,
    'Cache-Control': 'private, no-store'
  });
  res.send(pdf);
});

// Guest left early: shorten the stay (frees the remaining nights) and complete the booking.
router.put('/packages/:id/early-checkout', async (req, res) => {
  const booking = await loadBookingOr404(req, res);
  if (!booking) return;
  if (!['booked', 'confirmed'].includes(booking.status)) {
    return res.status(400).json({ message: 'Only active bookings can be checked out early.' });
  }
  const newCheckOut = new Date(req.body.checkOutDate);
  if (Number.isNaN(newCheckOut.getTime())) return res.status(400).json({ message: 'Please choose a valid date.' });
  const day = dayNumber(newCheckOut);
  if (day <= dayNumber(booking.checkInDate) || day >= dayNumber(booking.checkOutDate)) {
    return res.status(400).json({ message: 'The new check-out must be after check-in and before the original check-out.' });
  }

  booking.checkOutDate = dayToDate(day);
  booking.status = 'completed';
  await booking.save();
  res.json({ message: 'Early checkout saved', package: await booking.populate(BOOKING_POPULATE) });
});

router.put('/packages/:id/notes', async (req, res) => {
  const booking = await loadBookingOr404(req, res);
  if (!booking) return;
  booking.adminNotes = typeof req.body.adminNotes === 'string' ? req.body.adminNotes.trim().slice(0, 2000) : '';
  await booking.save();
  res.json({ message: 'Notes saved', package: await booking.populate(BOOKING_POPULATE) });
});

// What this booking costs us (paid to the stay, driver or operator). Empty clears it.
router.put('/packages/:id/cost', async (req, res) => {
  const booking = await loadBookingOr404(req, res);
  if (!booking) return;
  const raw = req.body.costTotal;
  if (raw === '' || raw === null || raw === undefined) {
    booking.costTotal = undefined;
  } else {
    const cost = Number(raw);
    if (!Number.isFinite(cost) || cost < 0 || cost > 10000000) throw new BookingInputError('Enter the cost as a number, for example 6500.');
    booking.costTotal = Math.round(cost);
  }
  await booking.save();
  res.json({ message: 'Cost saved', package: await booking.populate(BOOKING_POPULATE) });
});

// How the customer found us. Website requests fill this in by themselves; the team can correct it.
router.put('/packages/:id/channel', async (req, res) => {
  if (!CHANNELS.includes(req.body.channel)) throw new BookingInputError('Choose where this customer came from.');
  const booking = await loadBookingOr404(req, res);
  if (!booking) return;
  booking.channel = req.body.channel;
  await booking.save();
  res.json({ message: 'Source saved', package: await booking.populate(BOOKING_POPULATE) });
});

router.delete('/packages/:id', async (req, res) => {
  const booking = await loadBookingOr404(req, res);
  if (!booking) return;
  await booking.deleteOne();
  res.json({ message: 'Booking deleted' });
});

// ---------------------------------------------------------------------------------------
// The partners of a booking: the stay's owner, and the rental agency its vehicle comes from
// (`part=vehicle`). Ask them (WhatsApp message with an answer link, or email to their owner
// portal account), note their answer after a call, and record what we paid them.
// ---------------------------------------------------------------------------------------
const loadPartBookingOr404 = async (req, res, kind = partKind(req.query.part || req.body?.part)) => {
  const booking = await loadBookingOr404(req, res);
  if (!booking) return {};
  const itemId = booking[PARTS[kind].ref];
  if (!itemId) {
    res.status(400).json({ message: `This booking has no ${kind}.` });
    return {};
  }
  return { booking, kind, itemId };
};

// Who to ask and pay for a stay (kind 'stay') or a vehicle.
const partnerDetails = async (itemId, kind) => {
  if (kind === 'vehicle') {
    const vehicle = await Transportation.findById(itemId).select('name +agency').populate('agency').lean();
    const agency = vehicle?.agency;
    return {
      stayName: vehicle?.name || '',
      agencyName: agency?.name || '',
      ownerName: agency?.contactName || '',
      ownerPhone: agency?.phone || '',
      ownerWhatsapp: agency?.whatsapp || '',
      payoutDetails: agency?.payoutDetails || '',
      accounts: await agencyAccounts(agency?._id)
    };
  }
  const stay = await Stay.findById(itemId).select('name +ownerName +ownerPhone +ownerWhatsapp +payoutDetails').lean();
  return {
    stayName: stay?.name || '',
    ownerName: stay?.ownerName || '',
    ownerPhone: stay?.ownerPhone || '',
    ownerWhatsapp: stay?.ownerWhatsapp || '',
    payoutDetails: stay?.payoutDetails || '',
    accounts: await ownersOf(itemId)
  };
};

router.get('/packages/:id/owner', async (req, res) => {
  const { booking, kind, itemId } = await loadPartBookingOr404(req, res);
  if (!booking) return;
  await booking.populate(BOOKING_POPULATE);
  const part = PARTS[kind];
  const partner = await partnerDetails(itemId, kind);
  const clientUrl = getClientUrl();
  const phone = partner.ownerWhatsapp || partner.ownerPhone;
  const settings = await getSettings();
  const advance = advanceFor(booking.pricing?.grandTotal, settings);
  const margin = typeof booking.costTotal === 'number' ? booking.pricing.grandTotal - booking.costTotal : null;
  const cost = booking[part.cost];
  res.json({
    ...partner,
    accounts: partner.accounts.map((a) => ({ _id: a._id, name: a.name, email: a.email })),
    replyLink: clientUrl && booking.status === 'booked' ? `${clientUrl}/owner/reply/${ownerReplyToken(booking, kind)}` : '',
    whatsappLink: phone && booking.status === 'booked' ? whatsappLink(phone, ownerAskText(booking, kind)) : (phone ? whatsappLink(phone) : ''),
    askedAt: booking[part.askedAt] || null,
    reply: booking[part.reply] || null,
    payout: booking[part.payout] || null,
    stayCost: typeof cost === 'number' ? cost : null,
    advance,
    margin,
    // The advance should cover our margin, so we are paid even if the guest pays the rest at the property.
    advanceCoversMargin: margin === null ? null : advance >= margin
  });
});

// channel 'email' emails the partner's portal account; 'whatsapp' only notes that we asked
// (the admin's browser opens WhatsApp with the message).
router.post('/packages/:id/ask-owner', async (req, res) => {
  const { booking, kind, itemId } = await loadPartBookingOr404(req, res);
  if (!booking) return;
  const vehicle = kind === 'vehicle';
  if (booking.status !== 'booked') throw new BookingInputError(`Only requests waiting for confirmation can be sent to the ${vehicle ? 'agency' : 'owner'}.`);
  if (req.body.channel === 'email') {
    const { accounts } = await partnerDetails(itemId, kind);
    if (!accounts.length) {
      throw new BookingInputError(vehicle
        ? 'This agency has no login yet. Add their email in Admin → Bike Agencies, or ask on WhatsApp.'
        : 'This stay has no owner portal account. Add one in Admin → Owners, or ask on WhatsApp.');
    }
    const sent = await sendOwnerRequestEmail(booking._id, kind);
    if (!sent) return res.status(502).json({ message: 'The email could not be sent. Ask on WhatsApp instead.' });
    return res.json({ message: `Asked ${accounts.map((a) => a.name).join(', ')} by email.` });
  }
  await Package.updateOne({ _id: booking._id }, { [PARTS[kind].askedAt]: new Date() });
  res.json({ message: `Noted that you asked the ${vehicle ? 'agency' : 'owner'}.` });
});

// The partner's answer, typed in by the team after a call. Empty answer clears it.
router.put('/packages/:id/owner-reply', async (req, res) => {
  const { booking, kind } = await loadPartBookingOr404(req, res);
  if (!booking) return;
  const answer = String(req.body.answer || '');
  if (!answer) {
    booking[PARTS[kind].reply] = undefined;
  } else {
    if (!['yes', 'no'].includes(answer)) throw new BookingInputError('Choose yes or no.');
    booking[PARTS[kind].reply] = {
      answer,
      note: typeof req.body.note === 'string' ? req.body.note.trim().slice(0, 500) || undefined : undefined,
      at: new Date(),
      by: 'admin'
    };
  }
  await booking.save();
  const who = kind === 'vehicle' ? "Agency's" : "Owner's";
  res.json({ message: `${who} answer ${answer ? 'saved' : 'cleared'}`, package: await booking.populate(BOOKING_POPULATE) });
});

// What we paid the partner for this booking. An empty amount removes it.
router.put('/packages/:id/owner-payout', async (req, res) => {
  const { booking, kind } = await loadPartBookingOr404(req, res);
  if (!booking) return;
  const { payout } = PARTS[kind];
  const who = kind === 'vehicle' ? 'Agency' : 'Owner';
  if (req.body.amount === '' || req.body.amount === null || req.body.amount === undefined) {
    booking[payout] = undefined;
    await booking.save();
    return res.json({ message: `${who} payment removed`, package: await booking.populate(BOOKING_POPULATE) });
  }
  if (!['confirmed', 'completed'].includes(booking.status)) throw new BookingInputError(`Pay ${kind === 'vehicle' ? 'agencies' : 'owners'} for confirmed or completed bookings.`);
  const amount = parseAmount(req.body.amount);
  booking[payout] = {
    amount,
    paidOn: parsePaidOn(req.body.paidOn),
    method: Object.hasOwn(METHOD_LABELS, req.body.method) ? req.body.method : 'upi',
    reference: typeof req.body.reference === 'string' ? req.body.reference.trim().slice(0, 100) || undefined : undefined
  };
  await booking.save();
  const emailed = req.body.notifyOwner !== false ? await sendOwnerPayoutEmail(booking._id, kind) : false;
  res.json({
    message: `${who} payment of ${formatMoney(amount)} saved.${emailed ? ` The ${who.toLowerCase()} was emailed.` : ''}`,
    package: await booking.populate(BOOKING_POPULATE)
  });
});

// ---------------------------------------------------------------------------------------
// Moving a booking to another vehicle, usually another agency's when the first one has none
// left. The guest keeps the price they were given; only what we pay changes.
// ---------------------------------------------------------------------------------------

// Every vehicle with how many are free on the booking's dates, what we would pay, and whose it is.
router.get('/packages/:id/vehicles', async (req, res) => {
  const { booking } = await loadPartBookingOr404(req, res, 'vehicle');
  if (!booking) return;
  const vehicles = await Transportation.find({ isActive: true }).select('name type pricePerDay totalQuantity unavailableDates +costPerDay +agency').populate('agency', 'name').lean();
  const free = await freeVehicles(vehicles, booking.checkInDate, booking.checkOutDate, booking._id);
  const days = Math.max(1, dayNumber(booking.checkOutDate) - dayNumber(booking.checkInDate));
  const count = booking.vehicleCount || 1;
  // The same kind first: another scooty for a scooty.
  const kind = vehicles.find((v) => String(v._id) === String(booking.transportationId))?.type;
  res.json(vehicles.map((v) => ({
    _id: v._id,
    name: v.name,
    type: v.type,
    agency: v.agency?.name || '',
    current: String(v._id) === String(booking.transportationId),
    free: free[v._id],
    enough: free[v._id] >= count,
    cost: typeof v.costPerDay === 'number' ? v.costPerDay * days * count : null
  })).sort((a, b) => Number(b.enough) - Number(a.enough) || Number(b.type === kind) - Number(a.type === kind) || a.name.localeCompare(b.name)));
});

router.put('/packages/:id/vehicle', async (req, res) => {
  const { booking } = await loadPartBookingOr404(req, res, 'vehicle');
  if (!booking) return;
  if (!['booked', 'confirmed'].includes(booking.status)) throw new BookingInputError('Only requests and confirmed bookings can be moved.');
  const vehicle = isId(req.body.transportationId)
    ? await Transportation.findOne({ _id: req.body.transportationId, isActive: true }).select('+costPerDay').lean()
    : null;
  if (!vehicle) throw new BookingInputError('Choose a vehicle.');
  if (String(vehicle._id) === String(booking.transportationId)) throw new BookingInputError('The booking already has that vehicle.');
  const count = booking.vehicleCount || 1;
  const free = (await freeVehicles([vehicle], booking.checkInDate, booking.checkOutDate, booking._id))[vehicle._id];
  if (free < count && req.body.force !== true) {
    return res.status(409).json({ message: free > 0 ? `Only ${free} × ${vehicle.name} free on these dates.` : `No ${vehicle.name} is free on these dates.`, canForce: true });
  }

  const wasConfirmed = booking.status === 'confirmed';
  await sendVehicleReleased(booking._id, { wasConfirmed });
  const days = Math.max(1, dayNumber(booking.checkOutDate) - dayNumber(booking.checkInDate));
  const cost = typeof vehicle.costPerDay === 'number' ? vehicle.costPerDay * days * count : undefined;
  // Our total cost follows when both vehicles' costs are known; otherwise it must be typed in.
  booking.costTotal = typeof booking.costTotal === 'number' && typeof booking.vehicleCost === 'number' && cost !== undefined
    ? Math.max(0, booking.costTotal - booking.vehicleCost + cost)
    : undefined;
  booking.transportationId = vehicle._id;
  booking.vehicleCost = cost;
  booking.vehicleAskedAt = undefined;
  booking.vehicleReply = undefined;
  booking.vehiclePayout = undefined;
  await booking.save();
  if (wasConfirmed) await sendVehicleConfirmed(booking._id);
  res.json({ message: `Moved to ${vehicle.name}. The guest's price stays the same.`, package: await booking.populate(BOOKING_POPULATE) });
});

// A booking taken by phone or WhatsApp. Either a tour package (tourPackageId) or a custom trip.
// If the rooms look taken, returns 409 with canForce so the admin can save it anyway.
router.post('/packages', async (req, res) => {
  const body = req.body;
  const name = String(body.customer?.name || '').trim().slice(0, 80);
  const phone = normalisePhone(body.customer?.phone);
  const email = String(body.customer?.email || '').trim().toLowerCase();
  if (!name) throw new BookingInputError("Enter the customer's name.");
  if (!phone) throw new BookingInputError("Enter the customer's phone number (with country code if outside India).");
  if (email && !EMAIL_PATTERN.test(email)) throw new BookingInputError('That email address does not look right.');

  let trip;
  if (body.tourPackageId) {
    if (!isId(body.tourPackageId)) throw new BookingInputError('Choose a package.');
    const tourPackage = await TourPackage.findById(body.tourPackageId)
      .populate('stayId').populate('transportationId').populate('sightseeingIds');
    if (!tourPackage) throw new BookingInputError('That package no longer exists.');
    const guests = parseGuestCount(body.numberOfPeople);
    const plan = await planPackage(tourPackage, parseStartDate(body.checkInDate, { allowPast: true }), guests);
    if (!plan.checkInDate) throw new BookingInputError(plan.message);
    const total = tourPackage.price * guests;
    const { costTotal, stayCost, vehicleCost } = await tourPackageCosts(tourPackage._id, plan, guests);
    trip = {
      tourPackageId: tourPackage._id,
      stayId: tourPackage.stayId._id,
      transportationId: tourPackage.transportationId?._id,
      sightseeingIds: tourPackage.sightseeingIds.map((s) => s._id),
      sightseeingSchedule: plan.schedule,
      numberOfPeople: guests,
      roomTypeId: plan.roomTypeId,
      roomTypeName: plan.roomTypeName,
      stayCost: stayCost ?? undefined,
      vehicleCost: vehicleCost ?? undefined,
      numberOfRooms: plan.rooms,
      numberOfDays: tourPackage.duration.days,
      checkInDate: plan.checkInDate,
      checkOutDate: plan.checkOutDate,
      pricing: { stayTotal: total, transportationTotal: 0, sightseeingTotal: 0, airportTransfer: 0, grandTotal: total },
      costTotal: costTotal ?? undefined,
      availability: plan.available ? { available: true } : { available: false, message: plan.message }
    };
  } else {
    trip = await calculateTripPricing({
      stayId: body.stayId || undefined,
      roomTypeId: body.roomTypeId || undefined,
      mealPlan: body.mealPlan || undefined,
      numberOfRooms: body.numberOfRooms,
      transportationId: body.transportationId || undefined,
      vehicleCount: body.vehicleCount,
      sightseeingIds: body.sightseeingIds,
      sightseeingSchedule: body.sightseeingSchedule,
      numberOfPeople: body.numberOfPeople,
      checkInDate: body.checkInDate,
      checkOutDate: body.checkOutDate,
      airportPickup: Boolean(body.airportPickup),
      airportTransferDetails: body.airportTransferDetails,
      allowPastDates: true
    });
    trip.availability = await checkAvailability({
      stayId: trip.stayId,
      roomTypeId: trip.roomTypeId,
      numberOfRooms: trip.numberOfRooms,
      transportationId: trip.transportationId,
      vehicleCount: trip.vehicleCount,
      schedule: trip.sightseeingSchedule,
      checkInDate: trip.checkInDate,
      checkOutDate: trip.checkOutDate,
      numberOfPeople: trip.numberOfPeople
    });
  }

  // The team may type the real cost if it differs from the catalogue.
  if (body.costTotal !== undefined && body.costTotal !== null && body.costTotal !== '') {
    const cost = Number(body.costTotal);
    if (!Number.isFinite(cost) || cost < 0) throw new BookingInputError('Enter the cost as a number, for example 6500.');
    trip.costTotal = Math.round(cost);
  }

  const { availability, breakdown, ...tripData } = trip;

  // Money already received: body.payment = { amount, method, reference, paidOn }, the amount
  // left empty for the whole total. The older paymentStatus: 'paid' means paid in full.
  const total = tripData.pricing.grandTotal;
  const received = body.payment && typeof body.payment === 'object' ? body.payment : (body.paymentStatus === 'paid' ? {} : null);
  let payment = null;
  if (received && total > 0) {
    const amount = received.amount === undefined || received.amount === null || received.amount === '' ? total : parseAmount(received.amount);
    if (amount > total) throw new BookingInputError(`The amount received is more than the total of ${formatMoney(total)}.`);
    payment = { amount, ...paymentInput(received) };
  }

  if (!availability.available && !body.force) {
    return res.status(409).json({ message: availability.message, canForce: true });
  }

  const status = body.status === 'confirmed' ? 'confirmed' : 'booked';
  const paid = Boolean(payment && payment.amount >= total);
  const account = email ? await User.findOne({ email, emailVerified: true }) : null;

  const booking = await Package.create({
    ...tripData,
    userId: account?._id,
    customer: { name, phone, email: email || undefined },
    source: 'admin',
    channel: channelFrom(body.channel),
    status,
    requestExpiresAt: status === 'booked' ? await requestExpiry() : undefined,
    payments: payment ? [payment] : [],
    paymentStatus: paid ? 'paid' : 'pending',
    paidAt: paid ? payment.paidOn : undefined,
    specialRequests: typeof body.specialRequests === 'string' ? body.specialRequests.trim().slice(0, 1000) : undefined,
    adminNotes: typeof body.adminNotes === 'string' ? body.adminNotes.trim().slice(0, 2000) : undefined
  });

  if (payment) await ensureInvoiceNumber(booking);
  // The confirmation carries the invoice when money was received.
  if (status === 'confirmed' && email && body.notifyCustomer) {
    await sendBookingConfirmedEmail(booking._id);
  }
  if (status === 'confirmed') await sendPartnersConfirmed(booking._id);

  res.status(201).json({ message: 'Booking added', package: await booking.populate(BOOKING_POPULATE) });
});

// ---------------------------------------------------------------------------------------
// Business settings (Admin → Settings)
// ---------------------------------------------------------------------------------------
const SETTINGS_TEXT = ['businessName', 'address', 'aboutText'];
const SETTINGS_URLS = ['mapUrl', 'instagramUrl', 'facebookUrl', 'googleReviewUrl'];
const SETTINGS_PHONES = ['phone', 'whatsappNumber'];

router.get('/settings', async (req, res) => {
  const doc = await Settings.findOne({ key: 'business' });
  res.json(doc || new Settings({ key: 'business' }));
});

router.put('/settings', async (req, res) => {
  const update = {};
  const body = req.body;

  for (const field of SETTINGS_TEXT) {
    if (field in body) update[field] = String(body[field] || '').trim();
  }
  if ('businessName' in update && !update.businessName) update.businessName = 'Travollet';

  for (const field of SETTINGS_PHONES) {
    if (!(field in body)) continue;
    const raw = String(body[field] || '').trim();
    if (!raw) {
      update[field] = '';
      continue;
    }
    const phone = normalisePhone(raw);
    if (!phone) throw new BookingInputError(`${field === 'phone' ? 'Phone' : 'WhatsApp'} number does not look right. Add the country code if outside India.`);
    update[field] = phone;
  }

  if ('email' in body) {
    const email = String(body.email || '').trim().toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new BookingInputError('Email address does not look right.');
    update.email = email;
  }

  for (const field of SETTINGS_URLS) {
    if (!(field in body)) continue;
    const url = String(body[field] || '').trim();
    if (url && !/^https?:\/\/\S+$/i.test(url)) throw new BookingInputError('Links must start with https://');
    update[field] = url;
  }

  if ('requestHoldHours' in body) {
    const hours = Number(body.requestHoldHours);
    if (!Number.isInteger(hours) || hours < 1 || hours > 336) throw new BookingInputError('Hold time must be between 1 and 336 hours.');
    update.requestHoldHours = hours;
  }

  if ('advancePercent' in body) {
    const percent = Number(body.advancePercent);
    if (!Number.isInteger(percent) || percent < 0 || percent > 100) throw new BookingInputError('The advance must be between 0 and 100%.');
    update.advancePercent = percent;
  }

  if ('googleRating' in body) {
    const raw = body.googleRating;
    const rating = Number(raw);
    if (raw !== '' && raw !== null && (!Number.isFinite(rating) || rating < 0 || rating > 5)) throw new BookingInputError('The Google rating must be between 0 and 5.');
    update.googleRating = raw === '' || raw === null ? null : Math.round(rating * 10) / 10;
  }

  if ('googleReviewCount' in body) {
    const raw = body.googleReviewCount;
    const count = Number(raw);
    if (raw !== '' && raw !== null && (!Number.isInteger(count) || count < 0)) throw new BookingInputError('The number of Google reviews must be a whole number.');
    update.googleReviewCount = raw === '' || raw === null ? null : count;
  }

  if ('autoAskOwners' in body) update.autoAskOwners = body.autoAskOwners === true;

  const doc = await Settings.findOneAndUpdate(
    { key: 'business' },
    { $set: update, $setOnInsert: { key: 'business' } },
    { returnDocument: 'after', upsert: true, runValidators: true }
  );
  clearSettingsCache();
  res.json({ message: 'Settings saved', settings: doc });
});

// ---------------------------------------------------------------------------------------
// Emails and sign-in (Admin → Settings): what the server is set up for, and a test email.
// These come from the server's environment variables, so they are shown here, not edited.
// ---------------------------------------------------------------------------------------
router.get('/setup-status', async (req, res) => {
  const email = emailStatus();
  const daily = await lastDailyRun();
  res.json({
    googleSignIn: Boolean(googleClientId()),
    email: email.configured,
    emailFrom: email.from,
    adminEmails: adminEmails(),
    websiteUrl: getClientUrl() || '',
    // The morning emails (trip reminders, expired requests, the team's summary).
    dailyEmails: {
      secretSet: Boolean(String(process.env.CRON_SECRET || '').trim()),
      lastRunAt: daily?.ranAt || null,
      lastResult: daily?.result || null
    }
  });
});

const emailProblem = (error) => {
  const text = String(error?.message || error || '');
  if (/535|Username and Password not accepted|Invalid login|BadCredentials/i.test(text)) {
    return 'The mail server refused the sign-in. SMTP_USER must be the Gmail address and SMTP_PASS an app password made for that same address (Google Account → Security → App passwords).';
  }
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|ECONNECTION|greeting/i.test(text)) {
    return 'Could not reach the mail server. Check SMTP_HOST (smtp.gmail.com) and SMTP_PORT (587).';
  }
  return text.slice(0, 300) || 'The email could not be sent.';
};

router.post('/test-email',
  rateLimit({ name: 'test-email', windowMs: 15 * 60 * 1000, max: 5, key: (req) => String(req.user._id) }),
  async (req, res) => {
    const team = adminEmails();
    const to = team.length ? team : [req.user.email];
    const settings = await getSettings();
    try {
      await deliverEmail(to.join(', '), `Test email from ${settings.businessName || 'your website'}`, emailLayout({
        title: 'Emails are working',
        body: `<p>This test was sent from Admin → Settings by ${escapeHtml(req.user.name)}.</p>
          <p>Booking requests, enquiries and chat messages will reach ${escapeHtml(to.join(', '))}, and customers get their emails from ${escapeHtml(emailStatus().from)}.</p>`,
        settings
      }));
    } catch (error) {
      console.error('[EMAIL] Test email failed:', error.message);
      return res.status(502).json({ message: emailProblem(error) });
    }
    res.json({ message: `Test email sent to ${to.join(', ')}. Check that inbox, and the spam folder.` });
  });

// ---------------------------------------------------------------------------------------
// Enquiries from the Contact page
// ---------------------------------------------------------------------------------------
router.get('/enquiries', async (req, res) => {
  res.json(await Enquiry.find().sort({ createdAt: -1 }).limit(300));
});

router.put('/enquiries/:id', async (req, res) => {
  if (!isId(req.params.id)) return notFound(res, 'Enquiry');
  if (!['new', 'contacted', 'closed'].includes(req.body.status)) {
    return res.status(400).json({ message: 'Invalid status' });
  }
  const enquiry = await Enquiry.findByIdAndUpdate(req.params.id, { status: req.body.status }, { returnDocument: 'after' });
  if (!enquiry) return notFound(res, 'Enquiry');
  res.json({ message: 'Enquiry updated', enquiry });
});

router.delete('/enquiries/:id', async (req, res) => {
  if (!isId(req.params.id)) return notFound(res, 'Enquiry');
  const enquiry = await Enquiry.findByIdAndDelete(req.params.id);
  if (!enquiry) return notFound(res, 'Enquiry');
  res.json({ message: 'Enquiry deleted' });
});

// Newsletter sign-ups from the footer.
router.get('/subscribers', async (req, res) => {
  res.json(await Subscriber.find().sort({ createdAt: -1 }).limit(5000));
});

router.delete('/subscribers/:id', async (req, res) => {
  if (!isId(req.params.id)) return notFound(res, 'Subscriber');
  const subscriber = await Subscriber.findByIdAndDelete(req.params.id);
  if (!subscriber) return notFound(res, 'Subscriber');
  res.json({ message: 'Removed from the newsletter list' });
});

// ---------------------------------------------------------------------------------------
// Stay calendars: night by night and room type by room type, what is open, booked and held,
// with the bookings behind it. The team and the stay's owner (owner portal) change it the same way.
// ---------------------------------------------------------------------------------------
const stayOr404 = async (req, res) => {
  if (!isId(req.params.id)) {
    notFound(res, 'Stay');
    return null;
  }
  const stay = await Stay.findById(req.params.id).lean();
  if (!stay) notFound(res, 'Stay');
  return stay;
};

router.get('/stays/:id/calendar', async (req, res) => {
  const stay = await stayOr404(req, res);
  if (!stay) return;
  const month = monthDays(req.query.month);
  if (!month) throw new BookingInputError('Choose a month.');
  const from = dayToDate(month.first);
  const until = dayToDate(month.last + 1);
  const [calendar, bookings, owners] = await Promise.all([
    stayCalendar(stay, month.first, month.last),
    Package.find({
      stayId: stay._id,
      status: { $in: ['booked', 'confirmed', 'completed'] },
      checkInDate: { $lt: until },
      checkOutDate: { $gt: from }
    }).select('customer userId status requestExpiresAt checkInDate checkOutDate numberOfRooms extraBeds numberOfPeople roomTypeName roomTypeId mealPlan')
      .populate('userId', 'name').sort({ checkInDate: 1 }),
    ownersOf(stay._id)
  ]);
  const today = indianToday();
  const now = new Date();
  res.json({
    stay: {
      _id: stay._id,
      name: stay.name,
      rooms: roomUnits(stay).map((u) => ({ id: u.id, name: u.name, whole: Boolean(u.whole), totalRooms: u.totalRooms })),
      availabilityUpdatedAt: stay.availabilityUpdatedAt || null,
      availabilityUpdatedBy: stay.availabilityUpdatedBy || null,
      owners: owners.map((o) => ({ _id: o._id, name: o.name }))
    },
    month: req.query.month,
    days: calendar.map(({ day, closed, units }) => ({ date: isoDay(day), past: day < today, closed, units })),
    bookings: bookings
      .filter((b) => b.status !== 'booked' || (b.requestExpiresAt && b.requestExpiresAt > now))
      .map((b) => ({
        _id: b._id,
        name: contactOf(b).name,
        status: b.status,
        checkInDate: b.checkInDate,
        checkOutDate: b.checkOutDate,
        rooms: roomsLabel(b),
        guests: b.numberOfPeople
      }))
  });
});

router.put('/stays/:id/availability', async (req, res) => {
  const stay = await stayOr404(req, res);
  if (!stay) return;
  const change = parseCalendarChange(stay, req.body);
  const updated = await applyCalendarChange(stay, change, 'admin');
  const clashes = await calendarClashes(updated, change);
  res.json({
    message: clashes.length ? 'Saved, but some of these nights have more confirmed rooms than are now open.' : 'Calendar saved',
    clashes
  });
});

router.post('/stays/:id/availability/confirm', async (req, res) => {
  const stay = await stayOr404(req, res);
  if (!stay) return;
  await confirmCalendar(stay, 'admin');
  res.json({ message: 'Marked as checked today' });
});

// ---------------------------------------------------------------------------------------
// Bike rental agencies, their logins and their vehicles' calendars (routes/adminAgencies.js).
// ---------------------------------------------------------------------------------------
router.use(agencyRoutes);

// ---------------------------------------------------------------------------------------
// Owner portal accounts. An owner signs in to keep their stays' calendars up to date and to
// answer requests. They never see guests' contact details or prices. Rental agencies sign in
// to the same portal, but are looked after in routes/adminAgencies.js.
// ---------------------------------------------------------------------------------------

const ownerJson = (user) => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  phone: user.phone || '',
  stays: (user.ownedStays || []).map((s) => (s && s.name ? { _id: s._id, name: s.name, location: s.location } : { _id: s })),
  // They have chosen a password (or signed in with Google) from the invitation.
  active: Boolean(user.password || user.googleId),
  createdAt: user.createdAt
});

const stayIdsFrom = async (value) => {
  const ids = [...new Set((Array.isArray(value) ? value : []).map(String))];
  if (!ids.length || ids.some((id) => !isId(id))) throw new BookingInputError('Choose the stays this owner manages.');
  const found = await Stay.countDocuments({ _id: { $in: ids } });
  if (found !== ids.length) throw new BookingInputError('One of the stays no longer exists.');
  return ids;
};

// Emails a link to choose a password (it works for a week). Resolves to whether it went out.
const inviteOwner = async (user) => {
  const link = await inviteLink(user);
  if (!link) return false;
  const stays = await Stay.find({ _id: { $in: user.ownedStays } }).select('name');
  return Boolean(await sendOwnerInvite(user, link, stays));
};

router.get('/owners', async (req, res) => {
  const owners = await User.find({ role: 'owner', 'ownedStays.0': { $exists: true } }).populate('ownedStays', 'name location').sort({ name: 1 });
  res.json(owners.map(ownerJson));
});

router.post('/owners', async (req, res) => {
  const name = String(req.body.name || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  const email = String(req.body.email || '').trim().toLowerCase();
  const phone = req.body.phone ? normalisePhone(req.body.phone) : undefined;
  if (!name) throw new BookingInputError("Enter the owner's name.");
  if (!EMAIL_PATTERN.test(email) || email.length > 120) throw new BookingInputError("Enter the owner's email address: the invitation goes there.");
  if (req.body.phone && !phone) throw new BookingInputError('That phone number does not look right.');
  const ownedStays = await stayIdsFrom(req.body.stays);

  let user = await User.findOne({ email });
  if (user && user.role === 'admin') throw new BookingInputError('That email belongs to an admin.');
  if (user && user.role === 'owner' && user.ownedStays.length) throw new BookingInputError('That owner already has an account. Edit it instead.');
  if (user) {
    // A customer account with this email becomes an owner account; its bookings stay. A rental
    // agency's account gets the stays as well.
    if (user.role !== 'owner') user.tokenVersion = (user.tokenVersion || 0) + 1;
    user.role = 'owner';
    user.ownedStays = ownedStays;
    if (phone && !user.phone) user.phone = phone;
  } else {
    user = new User({ name, email, phone, role: 'owner', ownedStays });
  }
  await user.save();
  const emailed = await inviteOwner(user);
  await user.populate('ownedStays', 'name location');
  res.status(201).json({
    message: emailed ? `Owner added. ${name} has been emailed a link to choose a password.` : 'Owner added, but the invitation email could not be sent. Try "Send invitation" again.',
    emailed,
    owner: ownerJson(user)
  });
});

router.put('/owners/:id', async (req, res) => {
  if (!isId(req.params.id)) return notFound(res, 'Owner');
  const user = await User.findOne({ _id: req.params.id, role: 'owner' });
  if (!user) return notFound(res, 'Owner');
  if ('name' in req.body) {
    const name = String(req.body.name || '').trim().replace(/\s+/g, ' ').slice(0, 80);
    if (!name) throw new BookingInputError("Enter the owner's name.");
    user.name = name;
  }
  if ('phone' in req.body) {
    const phone = req.body.phone ? normalisePhone(req.body.phone) : '';
    if (req.body.phone && !phone) throw new BookingInputError('That phone number does not look right.');
    user.phone = phone || undefined;
  }
  if ('stays' in req.body) user.ownedStays = await stayIdsFrom(req.body.stays);
  await user.save();
  await user.populate('ownedStays', 'name location');
  res.json({ message: 'Owner updated', owner: ownerJson(user) });
});

router.post('/owners/:id/invite',
  rateLimit({ name: 'owner-invite', windowMs: 15 * 60 * 1000, max: 10, key: (req) => String(req.user._id) }),
  async (req, res) => {
    if (!isId(req.params.id)) return notFound(res, 'Owner');
    const user = await User.findOne({ _id: req.params.id, role: 'owner' });
    if (!user) return notFound(res, 'Owner');
    const emailed = await inviteOwner(user);
    if (!emailed) return res.status(502).json({ message: 'The invitation could not be sent. Check the email settings in Admin → Settings.' });
    res.json({ message: `Invitation sent to ${user.email}. The link works for ${INVITE_DAYS} days.` });
  });

// Takes away portal access: the account becomes a normal customer account and is signed out.
router.delete('/owners/:id', async (req, res) => {
  if (!isId(req.params.id)) return notFound(res, 'Owner');
  const user = await User.findOne({ _id: req.params.id, role: 'owner' });
  if (!user) return notFound(res, 'Owner');
  user.ownedStays = [];
  // Someone who also runs a rental agency keeps that part of the portal.
  if (!user.ownedAgency) {
    user.role = 'user';
    user.tokenVersion = (user.tokenVersion || 0) + 1;
  }
  await user.save();
  res.json({ message: `${user.name} no longer has owner access.` });
});

// ---------------------------------------------------------------------------------------
// Guest reviews (only from completed trips). Hide one that names the property or shares
// contact details; reply in the business's name.
// ---------------------------------------------------------------------------------------
router.get('/reviews', async (req, res) => {
  const reviews = await Review.find().sort({ createdAt: -1 }).limit(500).lean();
  const stayIds = reviews.filter((r) => r.itemType === 'stay').map((r) => r.item);
  const activityIds = reviews.filter((r) => r.itemType === 'activity').map((r) => r.item);
  const [stays, activities] = await Promise.all([
    Stay.find({ _id: { $in: stayIds } }).select('name').lean(),
    Sightseeing.find({ _id: { $in: activityIds } }).select('name').lean()
  ]);
  const names = new Map([...stays, ...activities].map((doc) => [String(doc._id), doc.name]));
  res.json(reviews.map((review) => ({ ...review, itemName: names.get(String(review.item)) || 'Removed item' })));
});

router.put('/reviews/:id', async (req, res) => {
  if (!isId(req.params.id)) return notFound(res, 'Review');
  const review = await Review.findById(req.params.id);
  if (!review) return notFound(res, 'Review');
  if ('status' in req.body) {
    if (!['published', 'hidden'].includes(req.body.status)) throw new BookingInputError('Choose published or hidden.');
    review.status = req.body.status;
  }
  if ('reply' in req.body) {
    const reply = typeof req.body.reply === 'string' ? req.body.reply.trim().slice(0, 1000) : '';
    review.reply = reply || undefined;
    review.repliedAt = reply ? new Date() : undefined;
  }
  await review.save();
  res.json({ message: 'Review updated', review });
});

router.delete('/reviews/:id', async (req, res) => {
  if (!isId(req.params.id)) return notFound(res, 'Review');
  const review = await Review.findByIdAndDelete(req.params.id);
  if (!review) return notFound(res, 'Review');
  res.json({ message: 'Review deleted' });
});

module.exports = router;
