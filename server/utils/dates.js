const DAY_MS = 24 * 60 * 60 * 1000;

// Calendar dates are stored as UTC midnight ('2026-12-10' → 2026-12-10T00:00:00Z), so all
// whole-day maths uses UTC day numbers. This keeps results the same on a UTC server (Vercel)
// and on a laptop in India.
const dayNumber = (date) => Math.floor(new Date(date).getTime() / DAY_MS);
const dayToDate = (day) => new Date(day * DAY_MS);
const isoDay = (day) => dayToDate(day).toISOString().slice(0, 10);
const formatDay = (day) => dayToDate(day).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
// 0 = Sunday … 6 = Saturday. Day 0 (1 Jan 1970) was a Thursday.
const weekdayOf = (day) => (day + 4) % 7;
// 'MM-DD' of a day, for things that repeat every year.
const monthDayOf = (day) => isoDay(day).slice(5);

// The nights a stay covers: check-in night up to, not including, check-out.
const nightsOf = (checkIn, checkOut) => {
  const nights = [];
  for (let d = dayNumber(checkIn); d < dayNumber(checkOut); d += 1) nights.push(d);
  return nights;
};

// 'YYYY-MM' → { first, last } day numbers of that month, or null.
const monthDays = (value) => {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(String(value || ''));
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  if (year < 2000 || year > 2100) return null;
  return {
    first: dayNumber(Date.UTC(year, month, 1)),
    last: dayNumber(Date.UTC(year, month + 1, 1)) - 1
  };
};

// Today in India, as a day number: the business runs on Indian dates.
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const indianToday = (now = new Date()) => dayNumber(now.getTime() + IST_OFFSET_MS);

module.exports = {
  DAY_MS, dayNumber, dayToDate, isoDay, formatDay, weekdayOf, monthDayOf, nightsOf, monthDays, indianToday
};
