const mongoose = require('mongoose');

// Vehicles that are not ours to rent out on some days: out with the agency's own customers, or
// in for repair. Written down by the agency in its portal, or by the team. Both days count. Kept
// apart from the vehicle itself, so the notes (the agency's customers) can never reach guests.
const vehicleHoldSchema = new mongoose.Schema({
  vehicle: { type: mongoose.Schema.Types.ObjectId, ref: 'Transportation', required: true },
  from: { type: Date, required: true },
  to: { type: Date, required: true },
  count: { type: Number, required: true, min: 1 },
  note: { type: String, trim: true, maxlength: 100 },
  by: { type: String, enum: ['owner', 'admin'], required: true }
}, {
  timestamps: true
});

vehicleHoldSchema.index({ vehicle: 1, from: 1, to: 1 });

module.exports = mongoose.model('VehicleHold', vehicleHoldSchema);
