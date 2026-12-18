// Plain facts about a booking, shared by the emails and the invoice. The booking must be
// loaded with its stay, package, vehicle and experiences (see loadBooking in bookingEmails.js).
const { MEAL_LABELS, WHOLE_NAME, roomsLabelOf, extraBedsText } = require('./stayRates');

// Contact details for a booking: the snapshot taken at booking time, else the account.
const contactOf = (booking) => ({
  name: booking.customer?.name || booking.userId?.name || 'Guest',
  email: booking.customer?.email || booking.userId?.email || '',
  phone: booking.customer?.phone || booking.userId?.phone || ''
});

// Guests learn the stay's real name (and address) once their booking is confirmed.
const isRevealed = (booking) => ['confirmed', 'completed'].includes(booking.status);

// The stay's name for an audience: the team and owners always see the real name; guests see
// the name it is listed under until their booking is confirmed.
const stayNameOf = (booking, audience = 'customer') => {
  const stay = booking.stayId;
  if (!stay || !stay.name) return '';
  if (audience === 'admin' || audience === 'owner' || isRevealed(booking)) return stay.name;
  return stay.displayName || stay.name;
};

const timeLabel = (activity, time) => {
  if (!time) return '';
  const slot = activity && Array.isArray(activity.slots) ? activity.slots.find((s) => s.time === time) : null;
  return slot && slot.label ? `${slot.label}, ${time}` : time;
};

const scheduledActivities = (booking) => (booking.sightseeingSchedule?.length
  ? booking.sightseeingSchedule.filter((s) => s.sightseeing).map((s) => ({
    name: s.sightseeing.name,
    date: s.date,
    time: timeLabel(s.sightseeing, s.time),
    private: Boolean(s.private),
    meetingPoint: s.sightseeing.meetingPoint
  }))
  : (booking.sightseeingIds || []).filter((s) => s && s.name).map((s) => ({ name: s.name })));

const vehicleLabel = (booking) => (booking.transportationId
  ? `${(booking.vehicleCount || 1) > 1 ? `${booking.vehicleCount} × ` : ''}${booking.transportationId.name}`
  : '');

const mealLabel = (plan) => MEAL_LABELS[plan] || '';

// "2 × Valley View Room · Breakfast & dinner", "Full Property", or "2 rooms" for stays without
// room types.
const roomsLabel = (booking) => {
  const base = roomsLabelOf(booking);
  return booking.mealPlan ? `${base} · ${mealLabel(booking.mealPlan)}` : base;
};

const isWholeBooking = (booking) => booking.roomTypeName === WHOLE_NAME;

// "2 rooms", "1 room + 1 extra bed", or "full property".
const roomCount = (booking) => (isWholeBooking(booking)
  ? 'full property'
  : `${plural(booking.numberOfRooms || 1, 'room')}${extraBedsText(booking)}`);

// What the booking is, for subjects and summaries: the package, the stay, or the single
// thing booked (a jeep safari, two scooters, a pickup).
const tripName = (booking, audience = 'customer') => {
  if (booking.tourPackageId?.title) return booking.tourPackageId.title;
  const stayName = stayNameOf(booking, audience);
  if (stayName) return stayName;
  const activities = scheduledActivities(booking);
  if (activities.length) return activities.length > 1 ? `${activities[0].name} and ${activities.length - 1} more` : activities[0].name;
  if (booking.transportationId) return vehicleLabel(booking);
  if (booking.airportPickup) return 'Pickup and drop';
  return 'your trip';
};

const nights = (booking) => Math.round((new Date(booking.checkOutDate) - new Date(booking.checkInDate)) / 86400000);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Guests sometimes put a phone number or an email address in their note. Owners get the note
// without them: guests stay our customers. Numbers with 9 or more digits count as phone numbers,
// so a date like 24-12-2026 stays.
const hideContacts = (text) => (text
  ? String(text)
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[contact hidden]')
    .replace(/\+?\d[\d\s().-]{6,}\d/g, (match) => (match.replace(/\D/g, '').length >= 9 ? '[contact hidden]' : match))
  : undefined);

// "Asha K.": how owners see a guest.
const guestShortName = (booking) => {
  const parts = String(contactOf(booking).name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Guest';
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.` : parts[0];
};

module.exports = {
  contactOf,
  isRevealed,
  stayNameOf,
  scheduledActivities,
  vehicleLabel,
  mealLabel,
  roomsLabel,
  roomCount,
  isWholeBooking,
  tripName,
  nights,
  plural,
  guestShortName,
  hideContacts
};
