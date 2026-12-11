const mongoose = require('mongoose');

const PROPERTY_TYPES = ['homestay', 'resort', 'hotel', 'cottage', 'villa', 'tent', 'treehouse', 'bungalow'];
const MEAL_PLANS = ['breakfast', 'half_board', 'full_board'];
const HEATER = ['in_room', 'on_request', 'none'];
const HOT_WATER = ['always', 'fixed_hours', 'none'];
const ROAD_ACCESS = ['car_to_door', 'short_walk', 'jeep_only'];
const SIGNAL = ['good', 'patchy', 'none'];

const optionalEnum = (values) => ({ type: String, enum: [...values, ''], default: '' });

// A kind of room in a stay ("Valley View Room", "Family Cottage"), each with its own price,
// buying price, size and number of rooms. A stay without room types sells one kind of room
// using the stay's own price, guests per room and number of rooms.
const roomTypeSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  pricePerNight: { type: Number, required: true, min: 0 },
  // What the owner charges us per room per night. Only admins see it.
  costPerNight: { type: Number, min: 0, select: false },
  maxOccupancy: { type: Number, required: true, min: 1 },
  totalRooms: { type: Number, required: true, min: 1, default: 1 },
  bed: { type: String, trim: true, maxlength: 80 },
  features: [{ type: String, trim: true }],
  images: [{ type: String, trim: true }]
});

// Optional meals added to a room: priced per guest per night.
const mealPlanSchema = new mongoose.Schema({
  plan: { type: String, enum: MEAL_PLANS, required: true },
  pricePerPerson: { type: Number, required: true, min: 0 },
  costPerPerson: { type: Number, min: 0, select: false }
}, { _id: false });

// Dates when rooms cost more (Christmas, Onam, summer holidays), as a percentage on top of the
// normal price and of our buying price.
const seasonSchema = new mongoose.Schema({
  label: { type: String, trim: true, maxlength: 60 },
  from: { type: Date, required: true },
  to: { type: Date, required: true },
  percent: { type: Number, required: true, min: -90, max: 500 }
}, { _id: false });

// How many rooms we may sell on one night, when that is fewer than usual (the owner's own
// guests, repairs): set by the team or by the owner from the owner portal. `roomType` is empty
// for stays without room types.
const roomsOpenSchema = new mongoose.Schema({
  date: { type: Date, required: true },
  roomType: { type: mongoose.Schema.Types.ObjectId },
  rooms: { type: Number, required: true, min: 0 }
}, { _id: false });

const staySchema = new mongoose.Schema({
  // The property's real name. Guests see `displayName` instead when it is set, until their
  // booking is confirmed, so they can't look the owner up and book around us.
  name: {
    type: String,
    required: true,
    trim: true
  },
  displayName: {
    type: String,
    trim: true,
    maxlength: 100
  },
  category: {
    type: String,
    required: true,
    enum: ['basic', 'premium', 'luxury']
  },
  propertyType: optionalEnum(PROPERTY_TYPES),
  pricePerNight: {
    type: Number,
    required: true,
    min: 0
  },
  // What the owner/operator charges us per room per night. Only admins see it (select: false).
  costPerNight: {
    type: Number,
    min: 0,
    select: false
  },
  maxOccupancy: {
    type: Number,
    required: true,
    min: 1
  },
  amenities: [{
    type: String,
    trim: true
  }],
  images: [{
    type: String,
    trim: true
  }],
  // The area guests see ("Chithirapuram, Munnar"). The exact address is private (`address`).
  location: {
    type: String,
    required: true,
    trim: true
  },
  distanceKm: { type: Number, min: 0, max: 500 },
  driveMinutes: { type: Number, min: 0, max: 1440 },
  description: {
    type: String,
    trim: true
  },
  isActive: {
    type: Boolean,
    default: true
  },
  totalRooms: {
    type: Number,
    default: 1,
    min: 1
  },
  unavailableDates: [{
    type: Date
  }],

  roomTypes: [roomTypeSchema],
  mealPlans: [mealPlanSchema],
  breakfastIncluded: { type: Boolean, default: false },
  weekendPercent: { type: Number, min: 0, max: 500, default: 0 },
  seasons: [seasonSchema],
  roomsOpen: [roomsOpenSchema],
  availabilityUpdatedAt: { type: Date },
  availabilityUpdatedBy: { type: String, enum: ['admin', 'owner'] },
  // When the owner was last asked to check their calendar (see utils/dailyEmails.js).
  availabilityReminderSentAt: { type: Date, select: false },

  // Hill-station facts guests ask about before booking.
  checkInTime: { type: String, trim: true, maxlength: 30 },
  checkOutTime: { type: String, trim: true, maxlength: 30 },
  view: { type: String, trim: true, maxlength: 80 },
  heater: optionalEnum(HEATER),
  hotWater: optionalEnum(HOT_WATER),
  roadAccess: optionalEnum(ROAD_ACCESS),
  mobileSignal: optionalEnum(SIGNAL),
  wifi: optionalEnum(SIGNAL),
  houseRules: [{ type: String, trim: true }],
  childPolicy: { type: String, trim: true, maxlength: 500 },

  // Our own, honest word on the place: what we love, what to know before booking, and when
  // someone from the team last stayed or visited.
  teamNote: { type: String, trim: true, maxlength: 1000 },
  headsUp: [{ type: String, trim: true }],
  lastVisitedOn: { type: Date },

  // ---- Private: only admins see these; guests get some of them once their booking is confirmed.
  address: { type: String, trim: true, maxlength: 300, select: false },
  mapLink: { type: String, trim: true, maxlength: 500, select: false },
  // Exact position. Guests only ever see it rounded to the area (about a kilometre).
  coordinates: {
    type: new mongoose.Schema({ lat: Number, lng: Number }, { _id: false }),
    select: false
  },
  // For confirmed guests: how to get there, who to ask for. Sent with the confirmation.
  arrivalNote: { type: String, trim: true, maxlength: 1000, select: false },
  // The property's phone for guests: shared only from the day before check-in.
  frontDeskPhone: { type: String, trim: true, maxlength: 20, select: false },
  ownerName: { type: String, trim: true, maxlength: 80, select: false },
  ownerPhone: { type: String, trim: true, maxlength: 20, select: false },
  ownerWhatsapp: { type: String, trim: true, maxlength: 20, select: false },
  payoutDetails: { type: String, trim: true, maxlength: 300, select: false }
}, {
  timestamps: true
});

// With room types, the stay's own price, guests per room and number of rooms are worked out
// from them, so lists, "from" prices and packages keep working.
staySchema.pre('validate', function syncFromRoomTypes() {
  if (!this.roomTypes || !this.roomTypes.length) return;
  this.pricePerNight = Math.min(...this.roomTypes.map((r) => r.pricePerNight));
  this.maxOccupancy = Math.max(...this.roomTypes.map((r) => r.maxOccupancy));
  this.totalRooms = this.roomTypes.reduce((sum, r) => sum + (r.totalRooms || 1), 0);
  const cheapest = this.roomTypes.find((r) => r.pricePerNight === this.pricePerNight);
  if (cheapest && typeof cheapest.costPerNight === 'number') this.costPerNight = cheapest.costPerNight;
});

staySchema.index({ category: 1, isActive: 1 });

staySchema.statics.PROPERTY_TYPES = PROPERTY_TYPES;
staySchema.statics.MEAL_PLANS = MEAL_PLANS;

module.exports = mongoose.model('Stay', staySchema);
