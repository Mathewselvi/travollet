const mongoose = require('mongoose');

// Request counters for rate limiting. Stored in MongoDB (not memory) so limits hold
// across Vercel's serverless instances. MongoDB deletes each window when it expires.
const rateLimitSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  count: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true }
});

rateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('RateLimit', rateLimitSchema);
