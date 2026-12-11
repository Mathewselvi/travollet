const mongoose = require('mongoose');

const TRAVELLER_TYPES = ['couple', 'family', 'friends', 'solo', 'business'];

// A guest's rating of a stay or an experience. Only guests whose trip we marked completed can
// write one (from the link in their thank-you email or their booking page), once per item.
const reviewSchema = new mongoose.Schema({
  booking: { type: mongoose.Schema.Types.ObjectId, ref: 'Package', required: true },
  itemType: { type: String, enum: ['stay', 'activity'], required: true },
  item: { type: mongoose.Schema.Types.ObjectId, required: true },
  rating: { type: Number, required: true, min: 1, max: 5 },
  text: { type: String, trim: true, maxlength: 1000 },
  travellerType: { type: String, enum: [...TRAVELLER_TYPES, ''], default: '' },
  // Shown as written by "Asha K." in "Dec 2026".
  name: { type: String, trim: true, maxlength: 40 },
  tripDate: { type: Date },
  // Published straight away. The team can hide a review (abuse, personal details) and reply.
  status: { type: String, enum: ['published', 'hidden'], default: 'published' },
  reply: { type: String, trim: true, maxlength: 1000 },
  repliedAt: { type: Date }
}, {
  timestamps: true
});

reviewSchema.index({ booking: 1, itemType: 1, item: 1 }, { unique: true });
reviewSchema.index({ itemType: 1, item: 1, status: 1, createdAt: -1 });

reviewSchema.statics.TRAVELLER_TYPES = TRAVELLER_TYPES;

module.exports = mongoose.model('Review', reviewSchema);
