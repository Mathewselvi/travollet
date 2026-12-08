// Plain facts about a booking, shared by the emails and the invoice. The booking must be
// loaded with its stay, package, vehicle and experiences (see loadBooking in bookingEmails.js).

// Contact details for a booking: the snapshot taken at booking time, else the account.
const contactOf = (booking) => ({
  name: booking.customer?.name || booking.userId?.name || 'Guest',
  email: booking.customer?.email || booking.userId?.email || '',
  phone: booking.customer?.phone || booking.userId?.phone || ''
});

const scheduledActivities = (booking) => (booking.sightseeingSchedule?.length
  ? booking.sightseeingSchedule.filter((s) => s.sightseeing).map((s) => ({ name: s.sightseeing.name, date: s.date }))
  : (booking.sightseeingIds || []).filter((s) => s && s.name).map((s) => ({ name: s.name })));

const vehicleLabel = (booking) => (booking.transportationId
  ? `${(booking.vehicleCount || 1) > 1 ? `${booking.vehicleCount} × ` : ''}${booking.transportationId.name}`
  : '');

// What the booking is, for subjects and summaries: the package, the stay, or the single
// thing booked (a jeep safari, two scooters, a pickup).
const tripName = (booking) => {
  if (booking.tourPackageId?.title) return booking.tourPackageId.title;
  if (booking.stayId?.name) return booking.stayId.name;
  const activities = scheduledActivities(booking);
  if (activities.length) return activities.length > 1 ? `${activities[0].name} and ${activities.length - 1} more` : activities[0].name;
  if (booking.transportationId) return vehicleLabel(booking);
  if (booking.airportPickup) return 'Pickup and drop';
  return 'your trip';
};

const nights = (booking) => Math.round((new Date(booking.checkOutDate) - new Date(booking.checkInDate)) / 86400000);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

module.exports = { contactOf, scheduledActivities, vehicleLabel, tripName, nights, plural };
