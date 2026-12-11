const mongoose = require('mongoose');

const DIFFICULTY = ['easy', 'moderate', 'challenging'];

// A start time ("05:00", "Sunrise") with its own number of places a day.
const slotSchema = new mongoose.Schema({
  time: { type: String, required: true, trim: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
  label: { type: String, trim: true, maxlength: 40 },
  capacity: { type: Number, required: true, min: 1 }
}, { _id: false });

// One stop of the experience, in order ("05:30 · Jeep leaves Suryanelli").
const stopSchema = new mongoose.Schema({
  time: { type: String, trim: true, maxlength: 20 },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  description: { type: String, trim: true, maxlength: 500 }
}, { _id: false });

// Closed every year between two days, e.g. Eravikulam for the Nilgiri tahr calving season
// ('02-01' to '03-31'). May run over the new year ('12-20' to '01-05').
const closedSeasonSchema = new mongoose.Schema({
  from: { type: String, required: true, match: /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/ },
  to: { type: String, required: true, match: /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/ },
  reason: { type: String, trim: true, maxlength: 120 }
}, { _id: false });

const sightseeingSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true
  },
  pricePerPerson: {
    type: Number,
    required: true,
    min: 0
  },
  // What the owner/operator charges us per person. Only admins see it (select: false).
  costPerPerson: {
    type: Number,
    min: 0,
    select: false
  },
  duration: {
    type: String,
    required: true,
    trim: true
  },
  durationHours: { type: Number, min: 0, max: 72 },
  description: {
    type: String,
    required: true,
    trim: true
  },
  // The area guests see. The exact meeting point is shared once the booking is confirmed.
  location: {
    type: String,
    required: true,
    trim: true
  },
  images: [{
    type: String,
    trim: true
  }],
  highlights: [{
    type: String,
    trim: true
  }],
  included: [{
    type: String,
    trim: true
  }],
  notIncluded: [{ type: String, trim: true }],
  isActive: {
    type: Boolean,
    default: true
  },
  // Places a day. With start times (`slots`), each time has its own places instead.
  maxSlotsPerDay: {
    type: Number,
    default: 50,
    min: 1
  },
  unavailableDates: [{
    type: Date
  }],

  slots: [slotSchema],
  // A private trip for one group (a jeep of their own): a price per group of up to
  // `privateGroupSize` people. `privateOnly` when it is never shared.
  privatePrice: { type: Number, min: 0 },
  privateCost: { type: Number, min: 0, select: false },
  privateGroupSize: { type: Number, min: 1, max: 100 },
  privateOnly: { type: Boolean, default: false },
  timeline: [stopSchema],
  difficulty: { type: String, enum: [...DIFFICULTY, ''], default: '' },
  minAge: { type: Number, min: 0, max: 99 },
  notSuitableFor: [{ type: String, trim: true }],
  whatToBring: [{ type: String, trim: true }],
  hotelPickup: { type: Boolean, default: false },
  pickupNote: { type: String, trim: true, maxlength: 300 },
  rainPlan: { type: String, trim: true, maxlength: 500 },
  bestTime: { type: String, trim: true, maxlength: 200 },
  closedSeasons: [closedSeasonSchema],

  teamNote: { type: String, trim: true, maxlength: 1000 },
  headsUp: [{ type: String, trim: true }],
  lastVisitedOn: { type: Date },

  // ---- Private: only admins see these; the meeting point goes to confirmed guests.
  meetingPoint: { type: String, trim: true, maxlength: 300, select: false },
  coordinates: {
    type: new mongoose.Schema({ lat: Number, lng: Number }, { _id: false }),
    select: false
  },
  operatorName: { type: String, trim: true, maxlength: 80, select: false },
  operatorPhone: { type: String, trim: true, maxlength: 20, select: false }
}, {
  timestamps: true
});


sightseeingSchema.index({ isActive: 1 });

sightseeingSchema.statics.DIFFICULTY = DIFFICULTY;

module.exports = mongoose.model('Sightseeing', sightseeingSchema);
