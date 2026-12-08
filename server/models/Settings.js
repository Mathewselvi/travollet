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
  requestHoldHours: { type: Number, default: 48, min: 1, max: 336 }
}, {
  timestamps: true
});

module.exports = mongoose.model('Settings', settingsSchema);
