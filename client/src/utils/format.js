// Trip dates are calendar dates stored as UTC midnight, so they are always shown in UTC
// (otherwise a visitor in the USA would see the day before). Times are shown in Indian time.
const DAY_MS = 24 * 60 * 60 * 1000;

export const formatDate = (value, options = {}) => {
  if (!value) return '';
  return new Date(value).toLocaleDateString('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC', ...options
  });
};

export const formatShortDate = (value) => formatDate(value, { year: undefined, weekday: 'short' });

export const formatDateRange = (start, end) => {
  if (!start || !end) return '';
  const sameYear = new Date(start).getUTCFullYear() === new Date(end).getUTCFullYear();
  return `${formatDate(start, sameYear ? { year: undefined } : {})} – ${formatDate(end)}`;
};

export const formatDateTime = (value) => {
  if (!value) return '';
  return new Date(value).toLocaleString('en-IN', {
    day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata'
  });
};

export const formatMoney = (amount) => `₹${Math.round(Number(amount) || 0).toLocaleString('en-IN')}`;

export const plural = (count, word, pluralWord = `${word}s`) => `${count} ${count === 1 ? word : pluralWord}`;

export const nightsBetween = (start, end) => {
  if (!start || !end) return 0;
  return Math.round((new Date(end).getTime() - new Date(start).getTime()) / DAY_MS);
};

// "3 days · 2 nights" for tour packages, "3 nights" for stays, "3 days" for a vehicle on its
// own, "1 day" for experiences or a pickup on their own.
export const stayLength = (booking) => {
  const nights = nightsBetween(booking.checkInDate, booking.checkOutDate);
  const days = booking.tourPackageId?.duration?.days;
  if (days) return `${plural(days, 'day')} · ${plural(nights, 'night')}`;
  if (booking.stayId) return plural(nights, 'night');
  if (booking.transportationId) return plural(nights, 'day');
  return '1 day';
};

// The dates of a booking: a range, or one day for experiences or a pickup on their own.
export const bookingDates = (booking) => (booking.stayId || booking.tourPackageId || booking.transportationId
  ? formatDateRange(booking.checkInDate, booking.checkOutDate)
  : formatDate(booking.checkInDate));

// 'YYYY-MM-DD' for <input type="date">, in the visitor's own calendar.
export const toDateInput = (date) => {
  const d = new Date(date);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

export const todayInput = () => toDateInput(new Date());

export const addDaysInput = (dateInput, days) => {
  const d = new Date(`${dateInput}T00:00:00Z`);
  return new Date(d.getTime() + days * DAY_MS).toISOString().slice(0, 10);
};

// Every 'YYYY-MM-DD' from start to end inclusive.
export const daysInRange = (startInput, endInput) => {
  const days = [];
  if (!startInput || !endInput) return days;
  for (let d = startInput; d <= endInput; d = addDaysInput(d, 1)) days.push(d);
  return days;
};

// 'YYYY-MM-DDTHH:mm' for <input type="datetime-local">, in the visitor's local time.
export const toDateTimeInput = (value) => {
  if (!value) return '';
  const d = new Date(value);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

// datetime-local values have no time zone; turn them into a real moment before sending.
export const fromDateTimeInput = (value) => (value ? new Date(value).toISOString() : undefined);

export const bookingRef = (id) => `#${String(id || '').slice(-8).toUpperCase()}`;

export const vehicleTypeLabel = (type) => ({
  bike_rental: 'Bike rental',
  scooter_rental: 'Scooter rental',
  cab_with_driver: 'Cab with driver'
}[type] || String(type || '').replace(/_/g, ' '));

// Months as 'YYYY-MM', as the calendars send them.
export const monthOf = (dateInput) => String(dateInput || '').slice(0, 7);

export const shiftMonth = (month, by) => {
  const [year, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(year, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

export const monthLabel = (month) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });

// "today", "yesterday", "3 days ago", "2 weeks ago", "5 months ago".
export const timeAgo = (value) => {
  if (!value) return '';
  const days = Math.floor((Date.now() - new Date(value).getTime()) / DAY_MS);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.floor(days / 7)} weeks ago`;
  return `${Math.floor(days / 30)} months ago`;
};

export const daysSince = (value) => (value ? Math.floor((Date.now() - new Date(value).getTime()) / DAY_MS) : Infinity);

export const MEAL_LABELS = { breakfast: 'Breakfast', half_board: 'Breakfast & dinner', full_board: 'All meals' };
export const mealLabel = (plan) => MEAL_LABELS[plan] || '';

// "05:30" → "5:30 AM".
export const timeLabel = (time) => {
  const match = /^(\d{2}):(\d{2})$/.exec(time || '');
  if (!match) return time || '';
  const hour = Number(match[1]);
  return `${hour % 12 || 12}:${match[2]} ${hour < 12 ? 'AM' : 'PM'}`;
};

export const TRAVELLER_LABELS = { couple: 'Couple', family: 'Family', friends: 'Friends', solo: 'Solo traveller', business: 'Work trip' };

// "5:30 AM · Sunrise" for an experience's start time.
export const slotText = (slot) => `${timeLabel(slot.time)}${slot.label ? ` · ${slot.label}` : ''}`;

// What an experience costs the group: per person when shared; a private trip is priced per
// group of `privateGroupSize` (one price for everyone when no size is set). Same rule as the server.
export const activityTotal = (activity, guests, isPrivate = Boolean(activity.privateOnly)) => {
  if (isPrivate && typeof activity.privatePrice === 'number') {
    return activity.privatePrice * (activity.privateGroupSize ? Math.ceil(guests / activity.privateGroupSize) : 1);
  }
  return (activity.pricePerPerson || 0) * guests;
};
