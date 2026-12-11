import { addDaysInput, shiftMonth } from './format';

// Every date of a month ("2026-12"), as YYYY-MM-DD.
export const datesOf = (month) => {
  const end = `${shiftMonth(month, 1)}-01`;
  const days = [];
  for (let d = `${month}-01`; d < end; d = addDaysInput(d, 1)) days.push(d);
  return days;
};

// How many days after Monday a date falls.
export const leadingDays = (date) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;

// Every day a guest has seen in the calendars in this visit, so a trip is checked against full
// days even in a month that is no longer on screen. `forCount` is what it was loaded for (the
// guests, or how many bikes).
const seen = new Map();
const seenKey = (id, forCount, date) => `${id}|${forCount}|${date}`;
export const rememberDays = (id, forCount, days = []) => days.forEach((day) => seen.set(seenKey(id, forCount, day.date), day));
export const seenDay = (id, forCount, date) => seen.get(seenKey(id, forCount, date));
