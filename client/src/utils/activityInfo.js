import {
  Bike, Camera, Car, Clock, Coffee, Flame, Footprints, Landmark, Mountain, PawPrint, Sailboat, Sparkles, Sunrise,
  Tent, Trees, Users, UtensilsCrossed, Waves, Zap
} from 'lucide-react';
import { userAPI } from './api';
import { formatMoney, monthOf, plural, shiftMonth } from './format';
import { cleanList, splitIntro } from './itemText';

// What the sightseeing page says at a glance, all from what the team filled in.

const HIGHLIGHT_ICONS = [
  [/sunrise|sunset|dawn/i, Sunrise],
  [/museum|factory|temple|church|history|heritage|culture/i, Landmark],
  [/jeep|drive|off-?road|taxi|pickup/i, Car],
  [/boat|kayak|raft|sail/i, Sailboat],
  [/waterfall|falls|river|stream|lake|dam|swim/i, Waves],
  [/elephant|wildlife|animal|bird|tahr|safari/i, PawPrint],
  [/photo|camera/i, Camera],
  [/trek|hik|walk|trail/i, Footprints],
  [/bike|cycl/i, Bike],
  [/camp\b|camping|tent/i, Tent],
  [/fire/i, Flame],
  [/food|lunch|dinner|breakfast|meal|snack/i, UtensilsCrossed],
  [/\btea\b.*(tast|cup)|(tast|cup).*\btea\b|coffee/i, Coffee],
  [/tea|forest|garden|spice|plantation|estate|flower/i, Trees],
  [/view|peak|hill|valley|mountain|cloud|mist/i, Mountain],
  [/guide|local/i, Users],
  [/zip|rope|adventure|thrill/i, Zap]
];

export const activityHighlights = (activity) => [...new Set(cleanList(activity.highlights))]
  .map((name) => ({ name, icon: (HIGHLIGHT_ICONS.find(([pattern]) => pattern.test(name)) || [null, Sparkles])[1] }));

// The line under the name, and what is left to say in "About this Experience".
export const activityIntro = (activity) => splitIntro(activity.description, 'A handpicked experience in the hills of Munnar.');

const DIFFICULTY = { easy: 'Easy', moderate: 'Moderate', challenging: 'Challenging' };

// Three facts under the name: how long, how hard, and whether we pick guests up.
export const activityFacts = (activity) => [
  activity.duration && { key: 'duration', icon: Clock, label: activity.duration },
  activity.difficulty && { key: 'difficulty', icon: Mountain, label: DIFFICULTY[activity.difficulty] },
  activity.hotelPickup && { key: 'pickup', icon: Car, label: 'Pickup from Your Stay' },
  typeof activity.privatePrice === 'number' && { key: 'private', icon: Users, label: 'Private Trips' }
].filter(Boolean).slice(0, 3);

// The price of one place, or of a private trip: { amount, unit }.
export const activityPrice = (activity, isPrivate) => (isPrivate && typeof activity.privatePrice === 'number'
  ? { amount: formatMoney(activity.privatePrice), unit: activity.privateGroupSize ? `for up to ${activity.privateGroupSize}` : 'for your group' }
  : { amount: formatMoney(activity.pricePerPerson), unit: 'a person' });

// A month of places left: { days: [{ date, available, left, closed, slots }] }.
export const loadActivityMonth = ([id, month, guests, isPrivate]) => userAPI.getSightseeingCalendar(id, { month, guests, private: isPrivate ? 1 : undefined }).then((r) => r.data);

// Every day of a trip, first to last, with its places left.
export const loadActivityDays = ([id, from, to, guests, isPrivate]) => {
  const months = [];
  for (let month = monthOf(from); month <= monthOf(to); month = shiftMonth(month, 1)) months.push(month);
  return Promise.all(months.map((month) => loadActivityMonth([id, month, guests, isPrivate])))
    .then((parts) => parts.flatMap((part) => part.days).filter((day) => day.date >= from && day.date <= to));
};

// Whether a day (from that month) has room at the start time, in one line.
export const activityAvailability = (entry, time, guests, isPrivate) => {
  if (!entry) return null;
  if (entry.closed) return { ok: false, text: `Not running on this day${entry.closed !== 'Not running' ? ` (${entry.closed})` : ''}. Please choose another.` };
  const spot = entry.slots ? entry.slots.find((s) => s.time === time) || entry.slots[0] : entry;
  if (!spot.available) {
    const other = entry.slots?.some((s) => s.available);
    return { ok: false, text: other ? 'Full at this time, but another start time is free.' : `No room for ${plural(guests, 'person', 'people')} on this day. Try another day.` };
  }
  return { ok: true, text: `Available on your day${!isPrivate && spot.left <= 10 ? `: ${plural(spot.left, 'place')} left` : ''}` };
};
