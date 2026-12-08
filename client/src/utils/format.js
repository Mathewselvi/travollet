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
