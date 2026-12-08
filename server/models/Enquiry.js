const mongoose = require('mongoose');

// Sent from the Contact page. Works without an account.
const enquirySchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  phone: { type: String, required: true, trim: true, maxlength: 20 },
  email: { type: String, trim: true, lowercase: true, maxlength: 120 },
  message: { type: String, required: true, trim: true, maxlength: 2000 },
  travelDate: { type: Date },
  guests: { type: Number, min: 1, max: 100 },
  status: { type: String, enum: ['new', 'contacted', 'closed'], default: 'new' }
}, {
  timestamps: true
});

enquirySchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('Enquiry', enquirySchema);
