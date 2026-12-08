import { paymentState } from './payments';

// Customer-facing wording for bookings. Internally 'booked' means "request sent, the team has
// not confirmed it yet", so it must never look final. A request past its hold time is "expired".
const DAY_MS = 24 * 60 * 60 * 1000;

const STATUS = {
  draft: { label: 'Not sent', color: 'bg-gray-200 text-gray-700' },
  booked: { label: 'Awaiting confirmation', color: 'bg-amber-100 text-amber-800' },
  expired: { label: 'Request expired', color: 'bg-gray-200 text-gray-700' },
  confirmed: { label: 'Confirmed', color: 'bg-green-100 text-green-800' },
  completed: { label: 'Completed', color: 'bg-blue-100 text-blue-800' },
  cancelled: { label: 'Cancelled', color: 'bg-red-100 text-red-800' }
};

// Requests sent from the old website never had a hold time, so they count as expired too.
export const isExpiredRequest = (booking) => booking?.status === 'booked'
  && !(booking.requestExpiresAt && new Date(booking.requestExpiresAt) > new Date());

// The trip's first day is today or later (same calendar-day rule as the server).
export const hasNotStarted = (booking) => Math.floor(new Date(booking.checkInDate).getTime() / DAY_MS)
  >= Math.floor(Date.now() / DAY_MS);

export const bookingState = (booking) => (isExpiredRequest(booking) ? 'expired' : booking?.status);

const resolve = (bookingOrStatus) => (typeof bookingOrStatus === 'string' ? bookingOrStatus : bookingState(bookingOrStatus));

export const getStatusLabel = (bookingOrStatus) => STATUS[resolve(bookingOrStatus)]?.label || resolve(bookingOrStatus);
export const getStatusColor = (bookingOrStatus) => STATUS[resolve(bookingOrStatus)]?.color || 'bg-gray-200 text-gray-700';

// Experiences of a booking, with their day when known.
export const bookingActivities = (booking) => (booking?.sightseeingSchedule?.length
  ? booking.sightseeingSchedule.filter((s) => s.sightseeing?.name).map((s) => ({ ...s.sightseeing, date: s.date }))
  : (booking?.sightseeingIds || []).filter((s) => s?.name));

export const vehicleLabel = (booking) => (booking?.transportationId?.name
  ? `${(booking.vehicleCount || 1) > 1 ? `${booking.vehicleCount} × ` : ''}${booking.transportationId.name}`
  : '');

// What the booking is: the package, the stay, or the single thing booked
// ("Kolukkumalai Sunrise Jeep", "2 × Activa scooter", "Pickup & drop").
export const bookingTitle = (booking, fallback = 'Your trip') => {
  if (booking?.tourPackageId?.title) return booking.tourPackageId.title;
  if (booking?.stayId?.name) return booking.stayId.name;
  const activities = bookingActivities(booking);
  if (activities.length) return activities.length > 1 ? `${activities[0].name} + ${activities.length - 1} more` : activities[0].name;
  if (booking?.transportationId?.name) return vehicleLabel(booking);
  if (booking?.airportPickup) return 'Pickup & drop';
  return fallback;
};

// Bookings without a stay: what kind of single booking it is, or null.
export const singleItemKind = (booking) => {
  if (!booking || booking.tourPackageId || booking.stayId) return null;
  const hasActivities = bookingActivities(booking).length > 0 || (booking.sightseeingIds || []).length > 0;
  const parts = [hasActivities, Boolean(booking.transportationId), Boolean(booking.airportPickup)].filter(Boolean).length;
  if (parts !== 1) return parts ? 'Custom Trip' : null;
  if (hasActivities) return 'Experience';
  if (booking.transportationId) return booking.transportationId.type === 'cab_with_driver' ? 'Cab with driver' : 'Vehicle rental';
  return 'Pickup & drop';
};

// What the customer has paid: 'Paid', 'Advance paid', 'Refunded' or 'Pay later'.
export const getPaymentLabel = (booking) => ({
  paid: 'Paid',
  advance: 'Advance paid',
  refunded: 'Refunded'
}[paymentState(booking)] || 'Pay later');

// Same rule as the server: requests any time, confirmed trips until the check-in day.
export const canCustomerCancel = (booking) => {
  if (['draft', 'booked'].includes(booking?.status)) return true;
  if (booking?.status !== 'confirmed') return false;
  return Math.floor(Date.now() / DAY_MS) < Math.floor(new Date(booking.checkInDate).getTime() / DAY_MS);
};

// Finished, cancelled, or check-out day already gone.
export const isPastBooking = (booking) => booking.status === 'cancelled'
  || booking.status === 'completed'
  || Math.floor(new Date(booking.checkOutDate).getTime() / DAY_MS) < Math.floor(Date.now() / DAY_MS);
