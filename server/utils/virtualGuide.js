// The virtual guide on a stay page: what to see, where to eat and what to do near that stay.
//
// Places come only from our own lists: Guide Places (Admin → Guide Places), destinations with a
// map position, and our experiences with a map position. The AI never adds a place; it only
// writes a short note for each one we picked by distance, from the facts we give it. Without
// an AI key, or when the AI is slow or answers badly, each place shows its own description.
//
// Privacy: the stay's exact position stays on the server. Guests see distances rounded to the
// kilometre ("about 4 km"), which says no more than the rough area already shown on the map.

const crypto = require('crypto');
const Stay = require('../models/Stay');
const GuidePlace = require('../models/GuidePlace');
const Destination = require('../models/Destination');
const Sightseeing = require('../models/Sightseeing');
const { askAi } = require('./aiPicker');

const CATEGORY_LABEL = {
  viewpoint: 'Viewpoint',
  waterfall: 'Waterfall',
  lake_dam: 'Lake & dam',
  park: 'Park & garden',
  tea_estate: 'Tea estate',
  heritage: 'Museum & heritage',
  restaurant: 'Restaurant',
  cafe: 'Café',
  shop: 'Tea & spice shop',
  activity: 'Activity'
};
const SEE = new Set(['viewpoint', 'waterfall', 'lake_dam', 'park', 'tea_estate', 'heritage']);
const EAT = new Set(['restaurant', 'cafe', 'shop']);

// Every place within this road distance of the stay is listed (the guest taps "Show places
// near this stay"). MAX_PLACES keeps the AI prompt small on busy areas.
const MAX_KM = 20;
const MAX_PLACES = 30;

// Hill roads wind: a straight line of 10 km is about 14 km on the road.
const ROAD_FACTOR = 1.4;
// Munnar hill roads average about 25 km/h.
const KMH = 25;

const toRad = (deg) => (deg * Math.PI) / 180;
const straightKm = (a, b) => {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
};
const validPoint = (p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng);

const distanceText = (km) => (km < 1 ? 'Under 1 km' : `About ${Math.round(km)} km`);
const driveText = (km) => {
  const minutes = Math.max(5, Math.round(((km / KMH) * 60) / 5) * 5);
  if (minutes < 60) return `${minutes} min drive`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h} h${m ? ` ${m} min` : ''} drive`;
};

const clip = (text, length) => {
  const value = String(text || '').replace(/\s+/g, ' ').trim();
  return value.length > length ? `${value.slice(0, length - 1).replace(/[\s,.;:]+\S*$/, '')}…` : value;
};

// Rounded to about 100 m: a public place, precise enough for "Open in Maps".
const mapPoint = (p) => ({ lat: Math.round(p.lat * 1000) / 1000, lng: Math.round(p.lng * 1000) / 1000 });

const loadCandidates = async () => {
  const [places, destinations, experiences] = await Promise.all([
    GuidePlace.find({ isActive: true }).lean(),
    Destination.find({ isActive: { $ne: false }, 'coordinates.lat': { $exists: true } }).lean(),
    Sightseeing.find({ isActive: true }).select('+coordinates').lean()
  ]);
  const list = [];
  for (const p of places) {
    if (!validPoint(p.coordinates)) continue;
    list.push({
      key: `g${p._id}`,
      group: SEE.has(p.category) ? 'see' : EAT.has(p.category) ? 'eat' : 'do',
      name: p.name,
      label: CATEGORY_LABEL[p.category] || 'Place',
      description: p.description,
      tip: p.tip,
      extra: [p.foodType, p.priceLevel && { budget: 'budget-friendly', mid: 'mid-range', premium: 'premium' }[p.priceLevel], p.openHours && `open ${p.openHours}`].filter(Boolean).join(', '),
      image: p.image || null,
      point: p.coordinates,
      link: null,
      version: p.updatedAt
    });
  }
  for (const d of destinations) {
    if (!validPoint(d.coordinates)) continue;
    list.push({
      key: `d${d._id}`,
      group: 'see',
      name: d.name,
      label: d.type || 'Place to visit',
      description: d.description,
      tip: d.bestTimeToVisit ? `Best time: ${d.bestTimeToVisit}` : '',
      extra: '',
      image: d.images?.[0] || null,
      point: d.coordinates,
      link: `/destinations/${d._id}`,
      version: d.updatedAt || d.createdAt
    });
  }
  for (const a of experiences) {
    if (!validPoint(a.coordinates)) continue;
    list.push({
      key: `a${a._id}`,
      group: 'do',
      name: a.name,
      label: 'Travollet experience',
      description: a.description,
      tip: '',
      extra: a.pricePerPerson ? `from ₹${a.pricePerPerson} per person, bookable with us` : 'bookable with us',
      image: a.images?.[0] || null,
      point: a.coordinates,
      link: `/activity/${a._id}`,
      bookable: true,
      version: a.updatedAt
    });
  }
  return list;
};

// Every place within MAX_KM by estimated road distance, closest first, in its group.
const pickNearby = (origin, candidates) => {
  const near = candidates
    .map((c) => ({ ...c, km: straightKm(origin, c.point) * ROAD_FACTOR }))
    .filter((c) => c.km <= MAX_KM)
    .sort((a, b) => a.km - b.km)
    .slice(0, MAX_PLACES);
  const groups = { see: [], eat: [], do: [] };
  for (const c of near) groups[c.group].push(c);
  return groups;
};

const INSTRUCTIONS = `You are the local guide for Travollet, a travel company run by locals in Munnar, Kerala.
A guest is looking at one stay. We give you places near that stay, with the road distance and
the facts we know. Put the places in the order you would recommend them to a first-time visitor
staying here (best and most worthwhile first, weighing how good the place is against how far it
is). For each place write ONE short, warm note (max 22 words) telling the guest why it is worth
going or what to do there, speaking to them as "you". Also write a one-sentence intro (max 30
words) about what this stay is close to.

Rules:
- Use only the facts given. Never invent opening hours, prices, dishes, views or distances.
- You may give general advice that is always true in Munnar hills (go early for mist-free views,
  carry a jacket, roads are winding), but nothing specific you were not told.
- Plain, friendly English. No emojis, no exclamation marks. Do not repeat the place name at the start.
- Reply with JSON only: {"intro":"...","order":["P3","P1","P2"],"notes":{"P1":"...","P2":"...","P3":"..."}}`;

const promptFor = (stay, items) => {
  const lines = items.map((item, index) => {
    const facts = [
      item.label,
      `${distanceText(item.km).toLowerCase()} by road`,
      item.extra,
      item.description ? `about: ${clip(item.description, 240)}` : '',
      item.tip ? `our tip: ${clip(item.tip, 140)}` : ''
    ].filter(Boolean);
    return `P${index + 1}: ${item.name} | ${facts.join(' | ')}`;
  });
  return [
    `Stay: a ${stay.propertyType || 'stay'} in ${clip(stay.location || 'Munnar', 60)}${stay.view ? `, view: ${clip(stay.view, 60)}` : ''}.`,
    '',
    ...lines
  ].join('\n');
};

const readNotes = (text, size) => {
  const raw = String(text || '').replace(/^```(?:json)?/i, '').replace(/```\s*$/, '').trim();
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end < start) return null;
  let parsed;
  try {
    parsed = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
  const clean = (value, length) => clip(String(value || '').replace(/[<>]/g, ''), length);
  const notes = {};
  for (const [label, note] of Object.entries(parsed?.notes || {})) {
    const match = /^P(\d{1,2})$/i.exec(String(label).trim());
    const index = match ? Number(match[1]) - 1 : -1;
    const value = clean(note, 180);
    if (index >= 0 && index < size && value.length >= 8) notes[index] = value;
  }
  if (!Object.keys(notes).length) return null;
  const intro = clean(parsed.intro, 220);
  // The recommended order: labels we gave, each once. Places it left out keep their distance order.
  const order = [];
  for (const label of Array.isArray(parsed.order) ? parsed.order : []) {
    const match = /^P(\d{1,2})$/i.exec(String(label).trim());
    const index = match ? Number(match[1]) - 1 : -1;
    if (index >= 0 && index < size && !order.includes(index)) order.push(index);
  }
  return { intro: intro.length >= 12 ? intro : '', notes, order };
};

// One AI answer per stay and set of places, kept for a week (or until a place or the stay changes).
const CACHE_MS = 7 * 24 * 60 * 60 * 1000;
const cache = new Map();

const guideFor = async (stayId) => {
  const stay = await Stay.findOne({ _id: stayId, isActive: true }).select('+coordinates propertyType location view updatedAt').lean();
  if (!stay) return null;
  if (!validPoint(stay.coordinates)) return { available: false, groups: [] };

  const nearby = pickNearby(stay.coordinates, await loadCandidates());
  const items = [...nearby.see, ...nearby.eat, ...nearby.do];
  if (!items.length) return { available: false, groups: [] };

  const fingerprint = crypto.createHash('sha1')
    .update([String(stay.updatedAt), ...items.map((i) => `${i.key}:${i.version}`)].join('|'))
    .digest('hex');
  const cacheKey = `${stayId}:${fingerprint}`;
  let written = cache.get(cacheKey);
  if (!written || Date.now() - written.at > CACHE_MS) {
    const answer = await askAi({ system: INSTRUCTIONS, prompt: promptFor(stay, items), maxTokens: 2500, label: 'VIRTUAL GUIDE' });
    const notes = answer ? readNotes(answer, items.length) : null;
    written = { at: Date.now(), ai: Boolean(notes), intro: notes?.intro || '', notes: notes?.notes || {}, order: notes?.order || [] };
    // Only keep good AI answers; without one, try again on the next visit.
    if (notes) {
      if (cache.size > 500) cache.delete(cache.keys().next().value);
      cache.set(cacheKey, written);
    }
  }

  // Rank within each group: the AI's recommended order first, then the rest by distance.
  const rank = (index) => {
    const at = written.order.indexOf(index);
    return at < 0 ? 1000 + index : at;
  };
  const shown = (item, index) => ({
    name: item.name,
    label: item.label,
    distance: distanceText(item.km),
    drive: driveText(item.km),
    note: written.notes[index] || clip(item.tip || item.description, 160),
    image: item.image,
    link: item.link,
    bookable: Boolean(item.bookable),
    map: mapPoint(item.point)
  });
  let index = 0;
  const groups = [
    { id: 'see', title: 'See', places: nearby.see },
    { id: 'eat', title: 'Eat', places: nearby.eat },
    { id: 'do', title: 'Do', places: nearby.do }
  ].map((group) => ({
    id: group.id,
    title: group.title,
    places: group.places
      .map((item) => ({ item, index: index++ }))
      .sort((a, b) => rank(a.index) - rank(b.index))
      .map(({ item, index: i }) => shown(item, i))
  })).filter((group) => group.places.length);

  return { available: true, ai: written.ai, intro: written.intro, radiusKm: MAX_KM, count: items.length, groups };
};

module.exports = { guideFor, pickNearby, readNotes, straightKm, distanceText, driveText, CATEGORY_LABEL, MAX_KM };
