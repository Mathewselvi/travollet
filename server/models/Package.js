const mongoose = require('mongoose');
const { CHANNELS } = require('../utils/attribution');

const PAYMENT_METHODS = ['upi', 'cash', 'bank', 'card', 'other'];

// A partner's answer to "can you take this booking?" (from their portal, the link we sent them,
// or typed in by the team after a call).
const partnerReplySchema = () => new mongoose.Schema({
  answer: { type: String, enum: ['yes', 'no'], required: true },
  note: { type: String, trim: true, maxlength: 500 },
  at: { type: Date, default: Date.now },
  by: { type: String, enum: ['owner', 'admin'], default: 'owner' }
}, { _id: false });

// Money we paid a partner for a booking.
const partnerPayoutSchema = () => new mongoose.Schema({
  amount: { type: Number, required: true, min: 0 },
  paidOn: { type: Date, required: true },
  method: { type: String, enum: PAYMENT_METHODS, default: 'upi' },
  reference: { type: String, trim: true, maxlength: 100 }
}, { _id: false });

// A booking (custom trip or tour package). Customers never pay online: a request is
// confirmed by the team, and payment is collected offline (UPI / cash) and recorded by an admin.
const packageSchema = new mongoose.Schema({
  // Optional: bookings an admin enters for phone/WhatsApp customers may have no account.
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  // Contact details at the time of booking (also used when there is no account).
  customer: {
    name: { type: String, trim: true },
    email: { type: String, trim: true, lowercase: true },
    phone: { type: String, trim: true }
  },
  // Who entered it: the customer on the website, or the team in the admin panel.
  source: {
    type: String,
    enum: ['website', 'admin'],
    default: 'website'
  },
  // How the customer found us (Meta ads, Instagram, Google, a friend…). Worked out from the
  // link they arrived on for website requests; chosen by the team for phone bookings.
  channel: {
    type: String,
    enum: CHANNELS,
    default: 'direct'
  },
  // The raw marketing tags behind `channel`, for checking campaigns.
  attribution: {
    source: { type: String, trim: true },
    medium: { type: String, trim: true },
    campaign: { type: String, trim: true },
    referrer: { type: String, trim: true },
    clickId: { type: String, enum: ['fbclid', 'gclid'] }
  },
  // Optional: a booking can be just a vehicle, just an experience or just a pickup.
  stayId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Stay'
  },
  tourPackageId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'TourPackage'
  },
  transportationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Transportation'
  },
  // How many of that vehicle (for example 2 scooters).
  vehicleCount: {
    type: Number,
    default: 1,
    min: 1
  },
  sightseeingIds: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Sightseeing'
  }],
  // Which day each activity happens, so capacity is counted per day.
  sightseeingSchedule: [{
    _id: false,
    sightseeing: { type: mongoose.Schema.Types.ObjectId, ref: 'Sightseeing', required: true },
    date: { type: Date, required: true },
    // Start time ('05:00') when the experience has set times; places are counted per time.
    time: { type: String, trim: true },
    // A private trip for this group instead of a shared one.
    private: { type: Boolean, default: false }
  }],
  numberOfPeople: {
    type: Number,
    required: true,
    min: 1
  },
  // The kind of room, for stays with room types, and its name at booking time.
  roomTypeId: {
    type: mongoose.Schema.Types.ObjectId
  },
  roomTypeName: {
    type: String,
    trim: true
  },
  // Meals added to the rooms: breakfast, half_board (breakfast and dinner) or full_board.
  mealPlan: {
    type: String,
    enum: ['breakfast', 'half_board', 'full_board']
  },
  // 0 when the booking has no stay.
  numberOfRooms: {
    type: Number,
    default: 1,
    min: 0
  },
  // Extra beds in those rooms, for guests beyond what the rooms sleep.
  extraBeds: {
    type: Number,
    default: 0,
    min: 0
  },
  // Nights for custom trips, days for tour packages (kept for older bookings).
  // Pages show nights worked out from the dates instead.
  numberOfDays: {
    type: Number,
    required: true,
    min: 1
  },
  checkInDate: {
    type: Date,
    required: true
  },
  checkOutDate: {
    type: Date,
    required: true
  },
  pricing: {
    stayTotal: {
      type: Number,
      required: true
    },
    transportationTotal: {
      type: Number,
      default: 0
    },
    sightseeingTotal: {
      type: Number,
      default: 0
    },
    // Meals added to the stay (breakfast, half board…).
    mealsTotal: {
      type: Number,
      default: 0
    },
    airportTransfer: {
      type: Number,
      default: 0
    },
    grandTotal: {
      type: Number,
      required: true
    }
  },
  // What the stay/driver/operator charges us for this booking (the owner's buying price).
  // Profit = grandTotal - costTotal. Empty when an item has no cost set; the team can type it in.
  // Never sent to customers.
  costTotal: {
    type: Number,
    min: 0,
    select: false
  },
  // The part of the cost that goes to the stay's owner (rooms and meals): what we pay them.
  stayCost: {
    type: Number,
    min: 0,
    select: false
  },
  // When we asked the stay's owner whether they can host this request, their answer, and what we
  // paid them.
  ownerAskedAt: {
    type: Date,
    select: false
  },
  ownerReply: {
    type: partnerReplySchema(),
    select: false
  },
  ownerPayout: {
    type: partnerPayoutSchema(),
    select: false
  },
  // The same for the vehicle's rental agency: the part of the cost that goes to them, when we
  // asked them, their answer, and what we paid them (see utils/partners.js).
  vehicleCost: {
    type: Number,
    min: 0,
    select: false
  },
  vehicleAskedAt: {
    type: Date,
    select: false
  },
  vehicleReply: {
    type: partnerReplySchema(),
    select: false
  },
  vehiclePayout: {
    type: partnerPayoutSchema(),
    select: false
  },
  // draft = saved, not sent · booked = request sent, awaiting confirmation · confirmed · completed · cancelled
  status: {
    type: String,
    enum: ['draft', 'booked', 'confirmed', 'completed', 'cancelled'],
    default: 'draft'
  },
  // A request stops holding rooms after this time unless the team confirms it.
  requestExpiresAt: {
    type: Date
  },
  // No online payments: 'pending' until the payments the team records (UPI, cash, bank
  // transfer) add up to the total, then 'paid'. An advance alone keeps it 'pending'.
  paymentStatus: {
    type: String,
    enum: ['pending', 'paid', 'failed', 'refunded'],
    default: 'pending'
  },
  // When it became paid in full (the day the last payment came in).
  paidAt: {
    type: Date
  },
  // Money received, entered by the team: usually an advance, then the balance.
  payments: [{
    amount: { type: Number, required: true, min: 0.01 },
    method: { type: String, enum: PAYMENT_METHODS, default: 'upi' },
    // UPI or bank reference, receipt number…
    reference: { type: String, trim: true, maxlength: 100 },
    // The day the money came in (a calendar date at UTC midnight, like trip dates).
    paidOn: { type: Date, required: true },
    recordedAt: { type: Date, default: Date.now }
  }],
  // Given with the first payment: TRV/26-27/001, counted per Indian financial year.
  invoiceNumber: {
    type: String,
    trim: true
  },
  invoiceDate: {
    type: Date
  },
  refundedAt: {
    type: Date
  },
  specialRequests: {
    type: String,
    trim: true,
    maxlength: 1000
  },
  // Only admins see these (room numbers, driver name…), so they are never sent to customers.
  adminNotes: {
    type: String,
    trim: true,
    maxlength: 2000,
    select: false
  },
  cancelledBy: {
    type: String,
    enum: ['customer', 'admin']
  },
  cancelledAt: {
    type: Date
  },
  airportPickup: {
    type: Boolean,
    default: false
  },
  airportTransferDetails: {
    vehicles: [{
      vehicleType: { type: String, trim: true },
      count: { type: Number, default: 1 },
      price: { type: Number, default: 0 },
      image: { type: String }
    }],
    pickupPoint: { type: String, trim: true },
    arrivalFlight: { type: String, trim: true },
    arrivalTime: { type: Date },
    dropPoint: { type: String, trim: true },
    departureFlight: { type: String, trim: true },
    departureTime: { type: Date }
  },
  // Automatic emails already sent (see utils/dailyEmails.js), so none goes out twice.
  reminderSentAt: {
    type: Date,
    select: false
  },
  expiryNoticeSentAt: {
    type: Date,
    select: false
  }
}, {
  timestamps: true
});


packageSchema.index({ userId: 1, status: 1 });
packageSchema.index({ stayId: 1, checkInDate: 1, checkOutDate: 1 });
packageSchema.index({ status: 1, checkInDate: 1 });
packageSchema.index({ transportationId: 1, checkInDate: 1, checkOutDate: 1 });
packageSchema.index({ createdAt: -1 });
packageSchema.index({ invoiceNumber: 1 }, { unique: true, partialFilterExpression: { invoiceNumber: { $type: 'string' } } });
packageSchema.index({ 'payments.paidOn': 1 });
packageSchema.index({ 'sightseeingSchedule.sightseeing': 1, 'sightseeingSchedule.date': 1 });

packageSchema.statics.PAYMENT_METHODS = PAYMENT_METHODS;

module.exports = mongoose.model('Package', packageSchema);
