const mongoose = require('mongoose');

// A bike or scooter rental (or taxi) business that gives us its vehicles. Private: only the team
// sees agencies. Guests rent from us and never learn who the vehicle comes from, and agencies
// never see guests' contact details or what guests pay. Vehicles point to it
// (Transportation.agency); the agency's own people sign in to the owner portal
// (User.ownedAgency).
const agencySchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  contactName: { type: String, trim: true, maxlength: 80 },
  phone: { type: String, trim: true, maxlength: 20 },
  whatsapp: { type: String, trim: true, maxlength: 20 },
  // Where its shop is, for the team.
  location: { type: String, trim: true, maxlength: 200 },
  payoutDetails: { type: String, trim: true, maxlength: 300 },
  notes: { type: String, trim: true, maxlength: 1000 },
  // When it was last asked to check its calendar (see utils/dailyEmails.js).
  availabilityReminderSentAt: { type: Date, select: false }
}, {
  timestamps: true
});

module.exports = mongoose.model('Agency', agencySchema);
