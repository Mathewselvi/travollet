const mongoose = require('mongoose');

const GEARS = ['automatic', 'manual'];
const HANDOVER = ['to_stay', 'collect', 'both'];

const optionalEnum = (values) => ({ type: String, enum: [...values, ''], default: '' });

const transportationSchema = new mongoose.Schema({
  type: {
    type: String,
    required: true,
    enum: ['bike_rental', 'scooter_rental', 'cab_with_driver']
  },
  name: {
    type: String,
    required: true,
    trim: true
  },
  pricePerDay: {
    type: Number,
    required: true,
    min: 0
  },
  // What the owner/operator charges us per vehicle per day. Only admins see it (select: false).
  costPerDay: {
    type: Number,
    min: 0,
    select: false
  },
  description: {
    type: String,
    trim: true
  },
  features: [{
    type: String,
    trim: true
  }],
  images: [{
    type: String,
    trim: true
  }],
  isActive: {
    type: Boolean,
    default: true
  },
  // How many of this vehicle there are. How many are free on a day is worked out from this, the
  // days it is closed, the agency's own bookings (models/VehicleHold.js) and ours (see
  // utils/availability.js).
  totalQuantity: {
    type: Number,
    default: 1,
    min: 1
  },
  // Days none of them can be rented.
  unavailableDates: [{
    type: Date
  }],
  availabilityUpdatedAt: { type: Date },
  availabilityUpdatedBy: { type: String, enum: ['admin', 'owner'] },

  // What riders ask before renting. Empty ones are simply not shown.
  engineCc: { type: Number, min: 0, max: 3000 },
  gear: optionalEnum(GEARS),
  seats: { type: Number, min: 1, max: 60 },
  helmets: { type: Number, min: 0, max: 10 },
  kmPerDay: { type: Number, min: 0, max: 2000 },
  extraKmPrice: { type: Number, min: 0 },
  // Refundable, paid in person when the vehicle is handed over.
  deposit: { type: Number, min: 0 },
  fuelNote: { type: String, trim: true, maxlength: 200 },
  // What "one day" means: "24 hours", "9 AM to 7 PM".
  rentalDay: { type: String, trim: true, maxlength: 80 },
  handover: optionalEnum(HANDOVER),
  minAge: { type: Number, min: 0, max: 99 },
  documents: [{ type: String, trim: true }],
  teamNote: { type: String, trim: true, maxlength: 1000 },
  headsUp: [{ type: String, trim: true }],
  lastVisitedOn: { type: Date },

  // ---- Private: only admins see these.
  // The rental agency it comes from (models/Agency.js).
  agency: { type: mongoose.Schema.Types.ObjectId, ref: 'Agency', select: false },
  // For confirmed guests: where and when they get the keys. Sent with the confirmation.
  handoverNote: { type: String, trim: true, maxlength: 1000, select: false }
}, {
  timestamps: true
});


transportationSchema.index({ type: 1, isActive: 1 });
transportationSchema.index({ agency: 1 });

module.exports = mongoose.model('Transportation', transportationSchema);
