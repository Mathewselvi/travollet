// Where a booking came from, so the owner can see which marketing brings customers.
//
// The website remembers the last link a visitor arrived on (utm_* tags, a Facebook or Google
// click id, or the site that linked to us) and sends it with the booking request. This turns
// it into one channel. Tag Meta ads with ?utm_source=meta&utm_medium=paid so they are told
// apart from ordinary Instagram and Facebook posts.

const CHANNELS = [
  'meta_ads', 'instagram', 'facebook', 'google_ads', 'google', 'whatsapp',
  'referral', 'repeat', 'walk_in', 'website', 'direct', 'other'
];

const CHANNEL_LABELS = {
  meta_ads: 'Meta ads (Facebook / Instagram)',
  instagram: 'Instagram',
  facebook: 'Facebook',
  google_ads: 'Google ads',
  google: 'Google search',
  whatsapp: 'WhatsApp',
  referral: 'Friend or referral',
  repeat: 'Returning customer',
  walk_in: 'Walk-in',
  website: 'Another website',
  direct: 'Direct / not known',
  other: 'Other'
};

const PAID_MEDIUMS = ['paid', 'cpc', 'ppc', 'ads', 'ad', 'paid_social', 'paidsocial', 'paid-social', 'display', 'sponsored'];
const META_SOURCES = ['meta', 'facebook', 'fb', 'instagram', 'ig', 'insta', 'an', 'msg'];

const clean = (value, max = 80) => {
  if (typeof value !== 'string') return undefined;
  const text = value.trim().toLowerCase().slice(0, max);
  return text || undefined;
};

// Only the host of the referring site is kept (never the full address).
const hostOf = (value) => {
  const text = clean(value, 300);
  if (!text) return undefined;
  try {
    return new URL(text.includes('://') ? text : `https://${text}`).hostname.replace(/^www\./, '').slice(0, 80) || undefined;
  } catch {
    return undefined;
  }
};

const matches = (host, domains) => Boolean(host) && domains.some((d) => host === d || host.endsWith(`.${d}`));

const channelOf = ({ source, medium, referrer, clickId }) => {
  const paid = PAID_MEDIUMS.includes(medium);
  if (source) {
    if (META_SOURCES.includes(source)) {
      if (paid) return 'meta_ads';
      return ['instagram', 'ig', 'insta'].includes(source) ? 'instagram' : 'facebook';
    }
    if (source === 'google') return paid ? 'google_ads' : 'google';
    if (['whatsapp', 'wa'].includes(source)) return 'whatsapp';
    if (['referral', 'friend'].includes(source)) return 'referral';
    return paid ? 'other' : 'website';
  }
  if (clickId === 'gclid') return 'google_ads';
  if (matches(referrer, ['instagram.com'])) return 'instagram';
  if (matches(referrer, ['facebook.com', 'fb.com', 'fb.me', 'messenger.com'])) return 'facebook';
  if (clickId === 'fbclid') return 'facebook'; // Facebook adds this to ordinary post links too
  if (referrer && /(^|\.)google\.[a-z.]+$/.test(referrer)) return 'google';
  if (matches(referrer, ['whatsapp.com', 'wa.me'])) return 'whatsapp';
  if (referrer) return 'website';
  return 'direct';
};

// Turns what the browser sent into { channel, attribution }. Anything unexpected is dropped.
const attributionFrom = (input) => {
  const raw = input && typeof input === 'object' ? input : {};
  const attribution = {
    source: clean(raw.source),
    medium: clean(raw.medium),
    campaign: clean(raw.campaign, 120),
    referrer: hostOf(raw.referrer),
    clickId: ['fbclid', 'gclid'].includes(raw.clickId) ? raw.clickId : undefined
  };
  const present = Object.fromEntries(Object.entries(attribution).filter(([, v]) => v !== undefined));
  return {
    channel: channelOf(attribution),
    attribution: Object.keys(present).length ? present : undefined
  };
};

// For bookings the team enters by hand: "How did they find you?"
const channelFrom = (value) => (CHANNELS.includes(value) ? value : 'direct');

module.exports = { CHANNELS, CHANNEL_LABELS, attributionFrom, channelFrom };
