const RateLimit = require('../models/RateLimit');

// With app.set('trust proxy', 1), req.ip is the address Vercel's proxy saw, which the client can't fake.
const clientIp = (req) => String(req.ip || 'unknown');

// Fixed-window rate limiter backed by MongoDB, so it works across serverless instances.
//   rateLimit({ name: 'login', windowMs: 15 * 60e3, max: 20 })
//   rateLimit({ name: 'login-email', windowMs: 15 * 60e3, max: 8, key: (req) => req.body.email })
// If the counter can't be updated (database hiccup) the request is allowed through.
const rateLimit = ({ name, windowMs, max, key = clientIp, message }) => async (req, res, next) => {
  try {
    const identity = String(key(req) || '').trim().toLowerCase();
    if (!identity) return next();

    const now = Date.now();
    const windowStart = Math.floor(now / windowMs) * windowMs;
    const bucketKey = `${name}:${identity}:${windowStart}`;

    const bump = () => RateLimit.findOneAndUpdate(
      { key: bucketKey },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(windowStart + windowMs) } },
      { upsert: true, returnDocument: 'after' }
    );

    let counter;
    try {
      counter = await bump();
    } catch (error) {
      if (error.code !== 11000) throw error;
      counter = await bump(); // two first requests raced to create the window
    }

    if (counter.count > max) {
      const retryAfter = Math.max(1, Math.ceil((windowStart + windowMs - now) / 1000));
      res.set('Retry-After', String(retryAfter));
      return res.status(429).json({
        message: message || `Too many attempts. Please try again in ${Math.ceil(retryAfter / 60)} minute(s).`
      });
    }
    return next();
  } catch (error) {
    console.error('[RATE LIMIT]', error.message);
    return next();
  }
};

module.exports = { rateLimit, clientIp };
