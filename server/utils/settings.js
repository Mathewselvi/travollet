const Settings = require('../models/Settings');

const DEFAULTS = {
  businessName: 'Travollet',
  requestHoldHours: 48,
  advancePercent: 30,
  autoAskOwners: false
};

let cache = null;
let cachedAt = 0;
const CACHE_MS = 60 * 1000;

// Business settings with a short per-instance cache (they change rarely).
const getSettings = async () => {
  if (cache && Date.now() - cachedAt < CACHE_MS) return cache;
  const doc = await Settings.findOne({ key: 'business' }).lean();
  cache = { ...DEFAULTS, ...(doc || {}) };
  cachedAt = Date.now();
  return cache;
};

const clearSettingsCache = () => {
  cache = null;
  cachedAt = 0;
};

// Fields that are safe to show on the public website.
const PUBLIC_FIELDS = [
  'businessName', 'phone', 'whatsappNumber', 'email', 'address', 'mapUrl',
  'instagramUrl', 'facebookUrl', 'googleReviewUrl', 'aboutText', 'requestHoldHours',
  'advancePercent', 'googleRating', 'googleReviewCount'
];
const NUMBER_FIELDS = { requestHoldHours: DEFAULTS.requestHoldHours, advancePercent: DEFAULTS.advancePercent, googleRating: null, googleReviewCount: null };

const publicSettings = (settings) => Object.fromEntries(
  PUBLIC_FIELDS.map((field) => [field, settings[field] ?? (field in NUMBER_FIELDS ? NUMBER_FIELDS[field] : '')])
);

// The advance a guest pays to secure a booking: a share of the total, rounded up to the next
// ₹100 and never more than the total.
const advanceFor = (total, settings) => {
  const percent = Number(settings?.advancePercent ?? DEFAULTS.advancePercent);
  if (!(total > 0) || !(percent > 0)) return 0;
  return Math.min(total, Math.ceil((total * percent) / 100 / 100) * 100);
};

module.exports = { getSettings, clearSettingsCache, publicSettings, advanceFor, PUBLIC_FIELDS };
