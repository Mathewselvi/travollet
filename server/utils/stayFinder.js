const { BookingInputError } = require('./pricing');
const { formatMoney } = require('./emailTemplates');

// "Find my stay": the guest gives a budget per night, how many are coming, their dates and what
// matters to them (pool, mountain view…). Stays that are free on those dates and fit the group
// are scored here with plain rules; an AI then picks the best three from the top of this list
// and says why (see utils/aiPicker.js). Prices and availability always come from here, never
// from the AI.

const MIN_BUDGET = 500;
const MAX_BUDGET = 500000;
// Stays a little over the budget are still shown (clearly marked), when they fit everything else.
const STRETCH = 0.2;
const SHORTLIST_SIZE = 12;
const PICKS = 3;

// What guests can tap, and how a stay is checked for each. The words are looked for in the
// stay's amenities, room features, view, description and our team's note.
const PREFERENCES = {
  pool: {
    label: 'Pool',
    has: (stay, text) => /\b(swimming|infinity|plunge)?\s*pool\b/.test(text)
  },
  mountain_view: {
    label: 'Mountain view',
    has: (stay, text) => /\b(mountain|valley|hill|hills|tea (estate|garden|plantation)s?|peak|misty|sunrise|sunset)\b/.test(`${(stay.view || '').toLowerCase()} ${text}`)
  },
  family: {
    label: 'Family',
    has: (stay, text) => largestRoom(stay) >= 4 || /\b(family|families|kids|children|child|play ?area)\b/.test(text)
  },
  couple: {
    label: 'Couple',
    has: (stay, text) => ['cottage', 'villa', 'treehouse', 'tent'].includes(stay.propertyType)
      || /\b(couples?|honeymoon|romantic|private|candle ?light)\b/.test(text)
  },
  quiet: {
    label: 'Quiet',
    has: (stay, text) => /\b(quiet|peaceful|secluded|calm|serene|silence|silent|away from (the )?(town|crowd)|nature|forest)\b/.test(text)
      || (typeof stay.distanceKm === 'number' && stay.distanceKm >= 10)
  }
};

const largestRoom = (stay) => Math.max(
  stay.maxOccupancy || 0,
  ...(stay.roomTypes || []).map((room) => room.maxOccupancy || 0)
);

const stayText = (stay) => [
  ...(stay.amenities || []),
  ...(stay.roomTypes || []).flatMap((room) => [room.name, ...(room.features || [])]),
  stay.view,
  stay.description,
  stay.teamNote
].filter(Boolean).join(' ').toLowerCase();

// The guest's search, checked. Dates are read by the caller (parseStayDates) so the same rules
// as everywhere else apply.
const readWishes = (body = {}) => {
  const budget = Math.round(Number(String(body.budget ?? '').replace(/[,\s₹]/g, '')));
  if (!Number.isFinite(budget) || budget < MIN_BUDGET || budget > MAX_BUDGET) {
    throw new BookingInputError(`Please enter a budget per night between ${formatMoney(MIN_BUDGET)} and ${formatMoney(MAX_BUDGET)}.`);
  }
  const wants = Array.isArray(body.wants) ? body.wants : [];
  const preferences = [...new Set(wants.map((key) => String(key)).filter((key) => PREFERENCES[key]))];
  return { budget, preferences };
};

// One stay that is free and fits the group (`item`, as the website shows it, and `nightly`, its
// price for the whole group per night), with what it has of what the guest asked for and a score.
const scoreStay = ({ item, nightly }, { budget, preferences }) => {
  const stay = item;
  const overBy = Math.max(0, nightly - budget);
  if (overBy > budget * STRETCH) return null;

  const text = stayText(stay);
  const matches = preferences.filter((key) => PREFERENCES[key].has(stay, text));
  const misses = preferences.filter((key) => !matches.includes(key));

  let score = 0;
  // Within budget first; a stay over budget loses points the further over it is.
  score += overBy ? Math.max(0, 40 - (overBy / budget) * 150) : 40;
  // Using the budget well: a stay at 60–100% of it is likely what the guest has in mind.
  if (!overBy) score += Math.min(10, (nightly / budget) * 12);
  // What the guest asked for.
  score += preferences.length ? 40 * (matches.length / preferences.length) : 20;
  // Guests' ratings and our own visits.
  if (item.reviewCount > 0 && typeof item.rating === 'number') score += Math.max(0, Math.min(10, (item.rating - 3) * 5));
  if (stay.teamNote || stay.lastVisitedOn) score += 4;

  return {
    item,
    nightly,
    overBy,
    matches,
    misses,
    score: Math.round(score * 10) / 10
  };
};

// The stays worth showing, best first, and the cheapest nightly price among all free stays
// (for an honest "nothing under your budget" message).
const rankStays = (candidates, wishes) => {
  const scored = candidates
    .map((candidate) => scoreStay(candidate, wishes))
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || a.nightly - b.nightly);
  const lowestNightly = candidates.length ? Math.min(...candidates.map(({ nightly }) => nightly)) : null;
  return { ranked: scored, shortlist: scored.slice(0, SHORTLIST_SIZE), lowestNightly };
};

const labelsOf = (keys) => keys.map((key) => PREFERENCES[key].label);

const joinWords = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`);

const joinOr = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} or ${words[words.length - 1]}`);

const HAS_WORDS = { pool: 'a pool', mountain_view: 'mountain views', family: 'room for a family', couple: 'a private, couple-friendly feel', quiet: 'a quiet setting' };

// The reason shown when no AI answer is used: plain facts from the stay.
const plainReason = (entry, { budget }, guests) => {
  const parts = [];
  if (entry.matches.length) parts.push(`Has ${joinWords(entry.matches.map((key) => HAS_WORDS[key]))}`);
  const rooms = entry.item.roomsNeeded || 1;
  parts.push(`${parts.length ? 'fits' : 'Fits'} ${guests} ${guests === 1 ? 'guest' : 'guests'}${rooms > 1 ? ` in ${rooms} rooms` : ''}`);
  const price = entry.overBy
    ? `${formatMoney(entry.nightly)} a night, ${formatMoney(entry.overBy)} over your budget`
    : `${formatMoney(entry.nightly)} a night, within your ${formatMoney(budget)} budget`;
  const MISSING = { pool: 'pool', mountain_view: 'mountain view', family: 'family rooms', couple: 'couple setting', quiet: 'quiet setting' };
  const missing = entry.misses.length ? ` No ${joinOr(entry.misses.map((key) => MISSING[key]))}.` : '';
  return `${parts.join(' and ')}. ${price}.${missing}`;
};

module.exports = {
  PREFERENCES,
  PICKS,
  SHORTLIST_SIZE,
  STRETCH,
  readWishes,
  scoreStay,
  rankStays,
  labelsOf,
  plainReason,
  stayText
};
