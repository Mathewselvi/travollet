const mongoose = require('mongoose');

// Records of the daily automatic emails: 'daily' holds the last run (shown in Admin →
// Settings), and 'admin-summary:2026-12-08' marks that day's summary as sent, so it goes
// out once even if the job runs twice.
const jobRunSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  ranAt: { type: Date, default: Date.now },
  result: { type: mongoose.Schema.Types.Mixed }
}, {
  versionKey: false
});

module.exports = mongoose.model('JobRun', jobRunSchema);
