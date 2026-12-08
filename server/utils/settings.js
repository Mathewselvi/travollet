const Settings = require('../models/Settings');

const DEFAULTS = {
  businessName: 'Travollet',
  requestHoldHours: 48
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
  'instagramUrl', 'facebookUrl', 'googleReviewUrl', 'aboutText', 'requestHoldHours'
];

const publicSettings = (settings) => Object.fromEntries(
  PUBLIC_FIELDS.map((field) => [field, settings[field] ?? (field === 'requestHoldHours' ? DEFAULTS.requestHoldHours : '')])
);

module.exports = { getSettings, clearSettingsCache, publicSettings, PUBLIC_FIELDS };
