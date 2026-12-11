const mongoose = require('mongoose');

// Business details the owner edits in Admin → Settings (one document).
// Shown on the website (header, footer, contact page, WhatsApp button) and in emails.
const settingsSchema = new mongoose.Schema({
  key: { type: String, default: 'business', unique: true },
  businessName: { type: String, trim: true, default: 'Travollet', maxlength: 80 },
  phone: { type: String, trim: true, maxlength: 20 },
  whatsappNumber: { type: String, trim: true, maxlength: 20 },
  email: { type: String, trim: true, lowercase: true, maxlength: 120 },
  address: { type: String, trim: true, maxlength: 300 },
  mapUrl: { type: String, trim: true, maxlength: 500 },
  instagramUrl: { type: String, trim: true, maxlength: 300 },
  facebookUrl: { type: String, trim: true, maxlength: 300 },
  googleReviewUrl: { type: String, trim: true, maxlength: 500 },
  aboutText: { type: String, trim: true, maxlength: 3000 },
  // How long an unconfirmed booking request holds rooms and vehicles.
  requestHoldHours: { type: Number, default: 48, min: 1, max: 336 },
  // Share of the total a guest pays to secure a confirmed booking. Set it at or above your
  // margin, so your commission is in hand even if a guest pays the rest at the property.
  advancePercent: { type: Number, default: 30, min: 0, max: 100 },
  // The business's Google rating, typed in by the team (shown on stays and experiences).
  googleRating: { type: Number, min: 0, max: 5 },
  googleReviewCount: { type: Number, min: 0 },
  // Email the stay's owner (if they have an owner portal account) as soon as a request comes in.
  autoAskOwners: { type: Boolean, default: false }
}, {
  timestamps: true
});

module.exports = mongoose.model('Settings', settingsSchema);
