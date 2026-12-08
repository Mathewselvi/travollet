const mongoose = require('mongoose');

// Newsletter sign-ups from the footer box. One entry per email address.
const subscriberSchema = new mongoose.Schema({
  email: { type: String, required: true, trim: true, lowercase: true, maxlength: 120, unique: true }
}, {
  timestamps: true
});

module.exports = mongoose.model('Subscriber', subscriberSchema);
