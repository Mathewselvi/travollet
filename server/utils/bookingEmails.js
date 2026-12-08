const Package = require('../models/Package');
const { sendEmail } = require('./emailService');
const { getSettings } = require('./settings');
const { adminEmails } = require('./authConfig');
const {
  escapeHtml, formatDate, formatDateTime, formatMoney, bookingRef, whatsappLink, emailLayout
} = require('./emailTemplates');
const { CHANNEL_LABELS } = require('./attribution');

const loadBooking = (packageId) => Package.findById(packageId)
  .populate('userId', 'name email phone')
  .populate('tourPackageId', 'title')
  .populate('stayId', 'name location')
  .populate('transportationId', 'name type')
  .populate('sightseeingIds', 'name')
  .populate('sightseeingSchedule.sightseeing', 'name');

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
// A stay is counted in nights; a vehicle on its own in days; experiences alone by their day.
const datesLine = (booking) => {
  if (booking.stayId || booking.tourPackageId) {
    return `${formatDate(booking.checkInDate)} – ${formatDate(booking.checkOutDate)} (${plural(nights(booking), 'night')})`;
  }
  if (booking.transportationId) {
    return `${formatDate(booking.checkInDate)} – ${formatDate(booking.checkOutDate)} (${plural(nights(booking), 'day')})`;
  }
  return formatDate(booking.checkInDate);
};
// Hours the request holds rooms, from the booking itself (guest requests hold for less).
const holdHours = (booking, settings) => (booking.requestExpiresAt && booking.createdAt
  ? Math.max(1, Math.round((new Date(booking.requestExpiresAt) - new Date(booking.createdAt)) / 3600000))
  : settings.requestHoldHours || 48);

const activitiesHtml = (booking) => {
  const list = scheduledActivities(booking).map((a) => `${escapeHtml(a.name)}${a.date ? ` (${formatDate(a.date)})` : ''}`);
  return list.length ? list.join(', ') : 'None';
};

const transferHtml = (booking) => {
  const t = booking.airportTransferDetails;
  if (!booking.airportPickup || !t?.vehicles?.length) return '';
  const leg = (label, point, ref, time) => (point || ref || time
    ? `<br><strong>${label}:</strong> ${escapeHtml(point || '')} ${ref ? `(${escapeHtml(ref)})` : ''} ${time ? formatDateTime(time) : ''}`
    : '');
  return `<p><strong>Pickup &amp; drop:</strong> ${t.vehicles.map((v) => `${v.count} × ${escapeHtml(v.vehicleType)}`).join(', ')}`
    + leg('Pickup', t.pickupPoint, t.arrivalFlight, t.arrivalTime)
    + leg('Drop', t.dropPoint, t.departureFlight, t.departureTime)
    + '</p>';
};

// Lines only for what was booked, so a scooter rental doesn't list "Stay: N/A".
const tripDetailsHtml = (booking) => {
  const hasStay = Boolean(booking.stayId);
  const parts = [];
  if (hasStay) {
    parts.push(`<strong>Stay:</strong> ${escapeHtml(booking.stayId.name)}${booking.stayId.location ? ` (${escapeHtml(booking.stayId.location)})` : ''}`);
  }
  if (booking.transportationId || hasStay) {
    parts.push(`<strong>Transport:</strong> ${booking.transportationId ? escapeHtml(vehicleLabel(booking)) : 'Not needed'}`);
  }
  if (scheduledActivities(booking).length || hasStay) {
    parts.push(`<strong>Experiences:</strong> ${activitiesHtml(booking)}`);
  }
  return `
  <p><strong>Trip:</strong> ${escapeHtml(tripName(booking))}<br>
  <strong>Dates:</strong> ${datesLine(booking)}<br>
  <strong>Travellers:</strong> ${booking.numberOfPeople}${hasStay ? ` · <strong>Rooms:</strong> ${booking.numberOfRooms || 1}` : ''}</p>
  ${parts.length ? `<p>${parts.join('<br>\n  ')}</p>` : ''}
  ${transferHtml(booking)}
  ${booking.specialRequests ? `<p><strong>Special requests:</strong> ${escapeHtml(booking.specialRequests)}</p>` : ''}`;
};

const bookingType = (booking) => {
  if (booking.tourPackageId) return `Tour package: ${escapeHtml(booking.tourPackageId.title)}`;
  const items = [booking.stayId, booking.transportationId, scheduledActivities(booking).length, booking.airportPickup].filter(Boolean).length;
  return items > 1 || booking.stayId ? 'Custom trip' : `Just ${escapeHtml(tripName(booking))}`;
};

const priceRow = (label, amount) => (amount ? `<tr><td>${label}</td><td style="text-align:right">${formatMoney(amount)}</td></tr>` : '');
const priceHtml = (pricing) => `
  <table style="width:100%;font-size:14px;border-collapse:collapse">
    ${priceRow('Stay', pricing.stayTotal)}
    ${priceRow('Transport', pricing.transportationTotal)}
    ${priceRow('Experiences', pricing.sightseeingTotal)}
    ${priceRow('Pickup &amp; drop', pricing.airportTransfer)}
    <tr><td style="border-top:1px solid #ddd;padding-top:6px"><strong>Total</strong></td><td style="border-top:1px solid #ddd;padding-top:6px;text-align:right"><strong>${formatMoney(pricing.grandTotal)}</strong></td></tr>
  </table>`;

// Emails must never make a booking fail.
const safely = (label, fn) => async (...args) => {
  try {
    await fn(...args);
  } catch (error) {
    console.error(`[EMAIL] ${label} failed:`, error.message);
  }
};

const sendToCustomer = async (booking, subject, title, body) => {
  const { email } = contactOf(booking);
  if (!email) return;
  const settings = await getSettings();
  await sendEmail(email, subject, emailLayout({ title, body, settings }));
};

// Pressing Reply on a team email answers the customer.
const sendToAdmin = async (booking, subject, title, body) => {
  const team = adminEmails();
  if (!team.length) return;
  const settings = await getSettings();
  await sendEmail(team.join(', '), subject, emailLayout({ title, body, settings: { businessName: settings.businessName } }), {
    replyTo: contactOf(booking).email || undefined
  });
};

const adminCustomerHtml = (booking) => {
  const c = contactOf(booking);
  const wa = whatsappLink(c.phone, `Hi ${c.name}, this is about your booking #${bookingRef(booking._id)}.`);
  return `<p><strong>Name:</strong> ${escapeHtml(c.name)}${booking.userId ? '' : ' (no account)'}<br>
    <strong>Email:</strong> ${escapeHtml(c.email || 'Not given')}<br>
    <strong>Phone:</strong> ${c.phone ? `${escapeHtml(c.phone)}${wa ? ` · <a href="${wa}">WhatsApp</a>` : ''}` : 'Not given'}<br>
    <strong>Found us via:</strong> ${escapeHtml(CHANNEL_LABELS[booking.channel] || CHANNEL_LABELS.direct)}${booking.attribution?.campaign ? ` (campaign: ${escapeHtml(booking.attribution.campaign)})` : ''}</p>`;
};

// New request from the website: tell the customer it is NOT confirmed yet, and tell the team.
const sendBookingRequestEmails = safely('booking request', async (packageId) => {
  const booking = await loadBooking(packageId);
  if (!booking) return;
  const ref = bookingRef(booking._id);
  const settings = await getSettings();
  const hours = holdHours(booking, settings);

  await sendToCustomer(booking, `Booking request received (#${ref})`, "We've received your booking request", `
    <p>Hi ${escapeHtml(contactOf(booking).name)}, thanks for planning your trip with us.</p>
    ${tripDetailsHtml(booking)}
    <p><strong>Estimated total:</strong> ${formatMoney(booking.pricing.grandTotal)}</p>
    <p>Your booking is <strong>not confirmed yet</strong>. We'll check availability and contact you within ${hours} hours to confirm. No payment has been taken online.</p>
    <p>Booking reference: <strong>#${ref}</strong></p>`);

  await sendToAdmin(booking, `New booking request #${ref} – action needed`, `New booking request #${ref}`, `
    <h2 style="font-size:16px">Customer</h2>${adminCustomerHtml(booking)}
    <h2 style="font-size:16px">Trip</h2>
    <p><strong>Type:</strong> ${bookingType(booking)}</p>
    ${tripDetailsHtml(booking)}
    <h2 style="font-size:16px">Price</h2>${priceHtml(booking.pricing)}
    <p>Check with the property or operator, contact the customer, then press <strong>Confirm</strong> in Admin → Bookings.
    The request holds ${booking.stayId ? 'the rooms' : 'the booking'} for ${hours} hours.</p>`);
});

const sendBookingConfirmedEmail = safely('booking confirmed', async (packageId) => {
  const booking = await loadBooking(packageId);
  if (!booking) return;
  const isPaid = booking.paymentStatus === 'paid';
  await sendToCustomer(booking, `Booking confirmed (#${bookingRef(booking._id)})`, 'Your booking is confirmed!', `
    <p>Hi ${escapeHtml(contactOf(booking).name)}, great news: your trip is confirmed.</p>
    ${tripDetailsHtml(booking)}
    <p><strong>${isPaid ? 'Total paid' : 'Amount payable'}:</strong> ${formatMoney(booking.pricing.grandTotal)}</p>
    ${isPaid ? '' : '<p>No online payment is needed. We will share how to pay (UPI or cash) when we contact you.</p>'}
    <p>Booking reference: <strong>#${bookingRef(booking._id)}</strong>. We look forward to hosting you!</p>`);
});

const sendBookingCancelledEmail = safely('booking cancelled', async (packageId) => {
  const booking = await loadBooking(packageId);
  if (!booking) return;
  await sendToCustomer(booking, `Booking cancelled (#${bookingRef(booking._id)})`, 'Your booking has been cancelled', `
    <p>Hi ${escapeHtml(contactOf(booking).name)}, your booking for <strong>${escapeHtml(tripName(booking))}</strong>
    (${datesLine(booking)}, reference #${bookingRef(booking._id)}) has been cancelled.</p>
    ${booking.paymentStatus === 'paid' ? '<p>As you had already paid, we will contact you about your refund.</p>' : ''}
    <p>If you think this is a mistake, please contact us.</p>`);
});

const sendTripCompletedEmail = safely('trip completed', async (packageId) => {
  const booking = await loadBooking(packageId);
  if (!booking) return;
  const settings = await getSettings();
  await sendToCustomer(booking, 'Thank you for travelling with us', 'Thank you for travelling with us', `
    <p>Hi ${escapeHtml(contactOf(booking).name)}, we hope you enjoyed ${escapeHtml(tripName(booking))}.</p>
    ${settings.googleReviewUrl
      ? `<p>Could you spare a minute to tell other travellers about it? <a href="${escapeHtml(settings.googleReviewUrl)}">Leave us a Google review</a>. It helps a small local business a lot.</p>`
      : '<p>We would love to hear how it went. Just reply to this email.</p>'}`);
});

const sendRefundEmail = safely('refund', async (packageId) => {
  const booking = await loadBooking(packageId);
  if (!booking) return;
  await sendToCustomer(booking, `Refund for booking #${bookingRef(booking._id)}`, 'Refund processed', `
    <p>Hi ${escapeHtml(contactOf(booking).name)}, we have refunded your payment for booking #${bookingRef(booking._id)}.</p>
    <p><strong>Amount refunded:</strong> ${formatMoney(booking.pricing.grandTotal)}</p>
    <p>If you have any questions, reply to this email or contact us.</p>`);
});

// Tells the team a customer cancelled, so they can release the room/driver.
const sendCustomerCancellationNotice = safely('cancellation notice', async (packageId) => {
  const booking = await loadBooking(packageId);
  if (!booking) return;
  const ref = bookingRef(booking._id);
  await sendToAdmin(booking, `Booking #${ref} cancelled by customer`, `Booking #${ref} was cancelled by the customer`, `
    ${adminCustomerHtml(booking)}
    ${tripDetailsHtml(booking)}
    <p><strong>Payment status:</strong> ${escapeHtml(booking.paymentStatus)}</p>
    <p>Release any rooms, vehicles or activities you reserved for this booking.</p>`);
});

module.exports = {
  loadBooking,
  contactOf,
  sendBookingRequestEmails,
  sendBookingConfirmedEmail,
  sendBookingCancelledEmail,
  sendTripCompletedEmail,
  sendRefundEmail,
  sendCustomerCancellationNotice
};
