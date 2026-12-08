// Where a booking came from. Same list as server/utils/attribution.js.
export const CHANNELS = [
  ['meta_ads', 'Meta ads (Facebook / Instagram)'],
  ['instagram', 'Instagram'],
  ['facebook', 'Facebook'],
  ['google_ads', 'Google ads'],
  ['google', 'Google search'],
  ['whatsapp', 'WhatsApp'],
  ['referral', 'Friend or referral'],
  ['repeat', 'Returning customer'],
  ['walk_in', 'Walk-in'],
  ['website', 'Another website'],
  ['direct', 'Direct / not known'],
  ['other', 'Other']
];

const LABELS = Object.fromEntries(CHANNELS);

export const channelLabel = (channel) => LABELS[channel] || LABELS.direct;

// Profit on a booking, or null when its cost has not been set.
export const profitOf = (booking) => (typeof booking?.costTotal === 'number'
  ? (booking.pricing?.grandTotal || 0) - booking.costTotal
  : null);
