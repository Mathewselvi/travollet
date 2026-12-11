import { nightsBetween, todayInput } from './format';
import { savedTripDates } from './tripDraft';

// The dates and group a visitor has given once, so that no other page asks for them again. The
// list pages put them in the address of every card, and they are kept for this browser tab.
const KEY = 'guestDates';
const FORGOTTEN = 'none';
const MAX_NIGHTS = 30;
const MAX_GUESTS = 50;

// { checkIn, checkOut, guests } when they can still be booked, otherwise null.
export const usableDates = (dates) => {
  const { checkIn, checkOut } = dates || {};
  if (!checkIn || !checkOut || !(checkIn >= todayInput())) return null;
  const nights = nightsBetween(checkIn, checkOut);
  if (!(nights >= 1 && nights <= MAX_NIGHTS)) return null;
  return { checkIn, checkOut, guests: Math.min(MAX_GUESTS, Math.max(1, Math.floor(Number(dates.guests)) || 2)) };
};

export const sameDates = (a, b) => Boolean(a && b) && a.checkIn === b.checkIn && a.checkOut === b.checkOut && a.guests === b.guests;

// "?checkIn=2026-12-20&checkOut=2026-12-22&guests=2", or '' without dates.
export const datesQuery = (dates) => (dates
  ? `?${new URLSearchParams({ checkIn: dates.checkIn, checkOut: dates.checkOut, guests: String(dates.guests) })}`
  : '');

// The dates in the address of a page, so a list or a stay can be shared with its prices.
export const datesInAddress = (params) => usableDates({
  checkIn: params.get('checkIn'), checkOut: params.get('checkOut'), guests: params.get('guests')
});

let saved; // JSON or FORGOTTEN; undefined until read from this tab's storage

const read = () => {
  if (saved === undefined) {
    try {
      saved = sessionStorage.getItem(KEY);
    } catch {
      saved = null;
    }
  }
  return saved;
};

const write = (value) => {
  saved = value;
  try {
    sessionStorage.setItem(KEY, value);
  } catch {
    // storage blocked: remembered until the page is reloaded
  }
};

export const rememberDates = (dates) => {
  const usable = usableDates(dates);
  if (usable) write(JSON.stringify(usable));
};

// After "Clear dates": the dates of a trip in progress don't come back on their own either.
export const forgetDates = () => write(FORGOTTEN);

// What the visitor chose last: on a list page, in the search, on a stay's page or for the trip.
export const knownDates = (trip) => {
  const value = read();
  if (value === FORGOTTEN) return null;
  try {
    const dates = usableDates(JSON.parse(value));
    if (dates) return dates;
  } catch {
    // not ours: use the trip's dates
  }
  return usableDates(savedTripDates(trip));
};
