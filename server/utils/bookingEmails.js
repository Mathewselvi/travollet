const Package = require('../models/Package');
const { sendEmail } = require('./emailService');
const { getSettings, advanceFor } = require('./settings');
const { adminEmails } = require('./authConfig');
const {
  escapeHtml, formatDate, formatDateTime, formatMoney, bookingRef, whatsappLink, emailLayout
} = require('./emailTemplates');
const { CHANNEL_LABELS } = require('./attribution');
const { dayNumber } = require('./availability');
const {
  contactOf, scheduledActivities, vehicleLabel, tripName, nights, plural, stayNameOf, roomsLabel, isRevealed, hideContacts, isWholeBooking
} = require('./bookingInfo');
const { extraBedsText } = require('./stayRates');
const { STAY_REVEAL_SELECT, VEHICLE_REVEAL_SELECT, mapLinkFor, phoneDue } = require('./catalog');
const { getClientUrl } = require('./clientUrl');
const { reviewToken, ownerReplyToken } = require('./signedLinks');
const {
  paymentsOf, amountPaid, balanceDue, METHOD_LABELS, ensureInvoiceNumber, invoiceFileName
} = require('./payments');
const { invoicePdf } = require('./invoice');

// Loads the stay's private details too: what a guest sees of them is decided per email
// (the address only once confirmed), and only the team's emails show the owner.
const BOOKING_EMAIL_POPULATE = [
  { path: 'userId', select: 'name email phone' },
  { path: 'tourPackageId', select: 'title duration' },
  { path: 'stayId', select: `name displayName location ${STAY_REVEAL_SELECT} +ownerName +ownerPhone +ownerWhatsapp` },
  { path: 'transportationId', select: `name type documents ${VEHICLE_REVEAL_SELECT} +agency`, populate: { path: 'agency', select: 'name contactName phone whatsapp' } },
  { path: 'sightseeingIds', select: 'name' },
  { path: 'sightseeingSchedule.sightseeing', select: 'name slots +meetingPoint +coordinates' }
];

const loadBooking = (packageId) => Package.findById(packageId).populate(BOOKING_EMAIL_POPULATE);

const hasStay = (booking) => Boolean(booking.stayId || booking.tourPackageId);

// A stay is counted in nights; a vehicle on its own in days; experiences alone by their day.
const datesLine = (booking) => {
  if (hasStay(booking)) {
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

// When the rest of the money is expected.
const balanceWhen = (booking) => (hasStay(booking)
  ? `at check-in on ${formatDate(booking.checkInDate)}`
  : `on or before ${formatDate(booking.checkInDate)}`);

const activitiesHtml = (booking) => {
  const list = scheduledActivities(booking).map((a) => {
    const when = [a.date && formatDate(a.date), a.time, a.private && 'private'].filter(Boolean).join(', ');
    return `${escapeHtml(a.name)}${when ? ` (${escapeHtml(when)})` : ''}`;
  });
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

// Lines only for what was booked, so a scooter rental doesn't list "Stay: N/A". Guests see
// the stay's listed name until their booking is confirmed; the team sees both names.
const tripDetailsHtml = (booking, audience = 'customer') => {
  const withStay = Boolean(booking.stayId);
  const parts = [];
  if (withStay) {
    const listedAs = audience === 'admin' && booking.stayId.displayName && booking.stayId.displayName !== booking.stayId.name
      ? ` · listed as "${escapeHtml(booking.stayId.displayName)}"`
      : '';
    parts.push(`<strong>Stay:</strong> ${escapeHtml(stayNameOf(booking, audience))}${booking.stayId.location ? ` (${escapeHtml(booking.stayId.location)})` : ''}${listedAs}`);
    if (booking.roomTypeName || booking.mealPlan) parts.push(`<strong>Room:</strong> ${escapeHtml(roomsLabel(booking))}`);
  }
  if (booking.transportationId || withStay) {
    parts.push(`<strong>Transport:</strong> ${booking.transportationId ? escapeHtml(vehicleLabel(booking)) : 'Not needed'}`);
  }
  if (scheduledActivities(booking).length || withStay) {
    parts.push(`<strong>Experiences:</strong> ${activitiesHtml(booking)}`);
  }
  return `
  <p><strong>Trip:</strong> ${escapeHtml(tripName(booking, audience))}<br>
  <strong>Dates:</strong> ${datesLine(booking)}<br>
  <strong>Travellers:</strong> ${booking.numberOfPeople}${withStay ? ` · <strong>Rooms:</strong> ${isWholeBooking(booking) ? 'Full property' : `${booking.numberOfRooms || 1}${extraBedsText(booking)}`}` : ''}</p>
  ${parts.length ? `<p>${parts.join('<br>\n  ')}</p>` : ''}
  ${transferHtml(booking)}
  ${booking.specialRequests ? `<p><strong>Special requests:</strong> ${escapeHtml(booking.specialRequests)}</p>` : ''}`;
};

// Where to go, for a confirmed guest: the stay's address, map and arrival note, the front
// desk's number from the day before check-in, where they get the vehicle and what to bring, and
// each experience's meeting point.
const arrivalHtml = (booking) => {
  if (!isRevealed(booking)) return '';
  const lines = [];
  const stay = booking.stayId;
  if (stay) {
    const map = stay.mapLink || mapLinkFor(stay.coordinates);
    if (stay.address || map) {
      lines.push(`<strong>Address:</strong> ${escapeHtml(stay.address || stay.location || '')}${map ? ` · <a href="${escapeHtml(map)}">Open in Maps</a>` : ''}`);
    }
    if (stay.arrivalNote) lines.push(`<strong>Getting there:</strong> ${escapeHtml(stay.arrivalNote)}`);
    if (stay.frontDeskPhone && phoneDue(booking)) lines.push(`<strong>Property phone:</strong> ${escapeHtml(stay.frontDeskPhone)}`);
  }
  const vehicle = booking.transportationId;
  if (vehicle && vehicle.handoverNote) lines.push(`<strong>${escapeHtml(vehicle.name)}:</strong> ${escapeHtml(vehicle.handoverNote)}`);
  if (vehicle && vehicle.documents?.length) lines.push(`<strong>Bring for the ${escapeHtml(vehicle.name)}:</strong> ${vehicle.documents.map(escapeHtml).join(', ')}`);
  for (const activity of scheduledActivities(booking)) {
    if (activity.meetingPoint) lines.push(`<strong>${escapeHtml(activity.name)}, meet at:</strong> ${escapeHtml(activity.meetingPoint)}`);
  }
  return lines.length ? `<h2 style="font-size:16px;margin:18px 0 6px">Where to go</h2><p>${lines.join('<br>')}</p>` : '';
};

const bookingType = (booking) => {
  if (booking.tourPackageId) return `Tour package: ${escapeHtml(booking.tourPackageId.title)}`;
  const items = [booking.stayId, booking.transportationId, scheduledActivities(booking).length, booking.airportPickup].filter(Boolean).length;
  return items > 1 || booking.stayId ? 'Custom trip' : `Just ${escapeHtml(tripName(booking, 'admin'))}`;
};

const priceRow = (label, amount) => (amount ? `<tr><td>${label}</td><td style="text-align:right">${formatMoney(amount)}</td></tr>` : '');
const priceHtml = (pricing) => `
  <table style="width:100%;font-size:14px;border-collapse:collapse">
    ${priceRow('Stay', pricing.stayTotal)}
    ${priceRow('Meals', pricing.mealsTotal)}
    ${priceRow('Transport', pricing.transportationTotal)}
    ${priceRow('Experiences', pricing.sightseeingTotal)}
    ${priceRow('Pickup &amp; drop', pricing.airportTransfer)}
    <tr><td style="border-top:1px solid #ddd;padding-top:6px"><strong>Total</strong></td><td style="border-top:1px solid #ddd;padding-top:6px;text-align:right"><strong>${formatMoney(pricing.grandTotal)}</strong></td></tr>
  </table>`;

// Total, what has been paid and what is left.
const paymentSummaryHtml = (booking) => {
  const paid = amountPaid(booking);
  const balance = balanceDue(booking);
  const line = 'border-top:1px solid #ddd;padding-top:6px';
  return `
  <table style="width:100%;font-size:14px;border-collapse:collapse;margin:4px 0 12px">
    <tr><td style="padding:3px 0">Total</td><td style="padding:3px 0;text-align:right">${formatMoney(booking.pricing?.grandTotal)}</td></tr>
    ${paid > 0 ? `<tr><td style="padding:3px 0">Paid so far</td><td style="padding:3px 0;text-align:right">${formatMoney(paid)}</td></tr>` : ''}
    <tr><td style="${line}"><strong>Balance due</strong></td><td style="${line};text-align:right"><strong>${balance > 0 ? formatMoney(balance) : 'Nil, paid in full'}</strong></td></tr>
  </table>`;
};

// Emails must never make a booking fail. Resolves to what the email function returned
// (true when the customer's email went out), or false if something broke.
const safely = (label, fn) => async (...args) => {
  try {
    return await fn(...args);
  } catch (error) {
    console.error(`[EMAIL] ${label} failed:`, error.message);
    return false;
  }
};

// The team gets a hidden copy of every booking email a customer gets, except the "request
// received" one (they get their own alert with more detail). Account and password emails are
// never copied. Resolves to true when the email went out.
const sendToCustomer = async (booking, subject, title, body, { copyTeam = true, attachments = [] } = {}) => {
  const { email } = contactOf(booking);
  if (!email) return false;
  const settings = await getSettings();
  const result = await sendEmail(email, subject, emailLayout({ title, body, settings }), {
    bcc: copyTeam ? adminEmails() : [],
    attachments
  });
  return Boolean(result);
};

// Pressing Reply on a team email answers the customer.
const sendToAdmin = async (booking, subject, title, body) => {
  const team = adminEmails();
  if (!team.length) return false;
  const settings = await getSettings();
  const result = await sendEmail(team.join(', '), subject, emailLayout({ title, body, settings: { businessName: settings.businessName } }), {
    replyTo: contactOf(booking).email || undefined
  });
  return Boolean(result);
};

const adminCustomerHtml = (booking) => {
  const c = contactOf(booking);
  const wa = whatsappLink(c.phone, `Hi ${c.name}, this is about your booking #${bookingRef(booking._id)}.`);
  return `<p><strong>Name:</strong> ${escapeHtml(c.name)}${booking.userId ? '' : ' (no account)'}<br>
    <strong>Email:</strong> ${escapeHtml(c.email || 'Not given')}<br>
    <strong>Phone:</strong> ${c.phone ? `${escapeHtml(c.phone)}${wa ? ` · <a href="${wa}">WhatsApp</a>` : ''}` : 'Not given'}<br>
    <strong>Found us via:</strong> ${escapeHtml(CHANNEL_LABELS[booking.channel] || CHANNEL_LABELS.direct)}${booking.attribution?.campaign ? ` (campaign: ${escapeHtml(booking.attribution.campaign)})` : ''}</p>`;
};

// The invoice PDF as an email attachment, once something has been paid. Gives the booking
// its invoice number the first time.
const invoiceAttachments = async (booking) => {
  if (amountPaid(booking) <= 0) return [];
  await ensureInvoiceNumber(booking);
  const content = await invoicePdf(booking, await getSettings());
  return [{ filename: invoiceFileName(booking), content, contentType: 'application/pdf' }];
};

// The message the team sends a partner on WhatsApp (the stay's owner, or with kind 'vehicle' the
// rental agency): the request without the guest's contact details or our price, and a link to
// answer yes or no without signing in.
const ownerAskText = (booking, kind = 'stay') => {
  const clientUrl = getClientUrl();
  const vehicle = kind === 'vehicle';
  const name = vehicle ? booking.transportationId.agency?.contactName : booking.stayId.ownerName;
  const lines = [
    `Hi${name ? ` ${name}` : ''}, new Travollet request #${bookingRef(booking._id)} for ${vehicle ? vehicleLabel(booking) : booking.stayId.name}:`,
    ...(vehicle
      ? [`Pickup ${formatDate(booking.checkInDate)}, return ${formatDate(booking.checkOutDate)} (${plural(nights(booking), 'day')})`]
      : [
        `${formatDate(booking.checkInDate)} to ${formatDate(booking.checkOutDate)} (${plural(nights(booking), 'night')})`,
        `${roomsLabel(booking)}, ${plural(booking.numberOfPeople, 'guest')}`
      ])
  ];
  if (booking.specialRequests) lines.push(`Guest's note: ${hideContacts(booking.specialRequests)}`);
  const ask = vehicle ? 'Is it free?' : 'Can you host them?';
  lines.push(clientUrl ? `${ask} Tap to answer: ${clientUrl}/owner/reply/${ownerReplyToken(booking, kind)}` : ask);
  return lines.join('\n');
};

const askPartnerHtml = (booking, kind, label, name, phone) => {
  if (!phone) return '';
  const wa = whatsappLink(phone, ownerAskText(booking, kind));
  return `<p><strong>${label}:</strong> ${escapeHtml(name || 'Not named')} · ${escapeHtml(phone)}${wa ? ` · <a href="${wa}">Ask on WhatsApp</a> (the message has a link they can answer with)` : ''}</p>`;
};

// Who the team has to ask: the stay's owner, and the agency the vehicle comes from.
const askOwnerHtml = (booking) => {
  const stay = booking.stayId;
  const agency = booking.transportationId?.agency;
  return (stay ? askPartnerHtml(booking, 'stay', 'Owner', stay.ownerName, stay.ownerWhatsapp || stay.ownerPhone) : '')
    + (agency ? askPartnerHtml(booking, 'vehicle', 'Bike agency', [agency.name, agency.contactName].filter(Boolean).join(', '), agency.whatsapp || agency.phone) : '');
};

// New request from the website: tell the customer it is NOT confirmed yet, and tell the team.
const sendBookingRequestEmails = safely('booking request', async (packageId) => {
  const booking = await loadBooking(packageId);
  if (!booking) return false;
  const ref = bookingRef(booking._id);
  const settings = await getSettings();
  const hours = holdHours(booking, settings);

  await sendToCustomer(booking, `Booking request received (#${ref})`, "We've received your booking request", `
    <p>Hi ${escapeHtml(contactOf(booking).name)}, thanks for planning your trip with us.</p>
    ${tripDetailsHtml(booking)}
    <p><strong>Estimated total:</strong> ${formatMoney(booking.pricing.grandTotal)}</p>
    <p>Your booking is <strong>not confirmed yet</strong>. We'll check availability and contact you within ${hours} hours to confirm. No payment has been taken online.</p>
    <p>Booking reference: <strong>#${ref}</strong></p>`, { copyTeam: false });

  return sendToAdmin(booking, `New booking request #${ref} – action needed`, `New booking request #${ref}`, `
    <h2 style="font-size:16px">Customer</h2>${adminCustomerHtml(booking)}
    <h2 style="font-size:16px">Trip</h2>
    <p><strong>Type:</strong> ${bookingType(booking)}</p>
    ${tripDetailsHtml(booking, 'admin')}
    <h2 style="font-size:16px">Price</h2>${priceHtml(booking.pricing)}
    ${askOwnerHtml(booking)}
    <p>Check with the property or operator, contact the customer, then press <strong>Confirm</strong> in Admin → Bookings.
    The request holds ${booking.stayId ? 'the rooms' : 'the booking'} for ${hours} hours.</p>`);
});

const sendBookingConfirmedEmail = safely('booking confirmed', async (packageId) => {
  const booking = await loadBooking(packageId);
  if (!booking) return false;
  const paid = amountPaid(booking);
  const balance = balanceDue(booking);
  const attachments = await invoiceAttachments(booking);
  const settings = await getSettings();
  const advance = advanceFor(booking.pricing?.grandTotal, settings);
  let paymentNote = '<p>No online payment is needed. We will share how to pay (UPI or cash) when we contact you.</p>';
  if (paid <= 0 && advance > 0) {
    paymentNote = `<p>No online payment is needed. To secure your booking we ask for an advance of <strong>${formatMoney(advance)}</strong>, paid directly to us
    (UPI or cash): we will share how when we contact you. The balance of ${formatMoney(Math.max(0, balance - advance))} is payable ${balanceWhen(booking)}.</p>`;
  }
  if (paid > 0) paymentNote = balance > 0 ? `<p>The balance of <strong>${formatMoney(balance)}</strong> is payable ${balanceWhen(booking)}.</p>` : '';
  return sendToCustomer(booking, `Booking confirmed (#${bookingRef(booking._id)})`, 'Your booking is confirmed!', `
    <p>Hi ${escapeHtml(contactOf(booking).name)}, great news: your trip is confirmed.</p>
    ${tripDetailsHtml(booking)}
    ${arrivalHtml(booking)}
    ${paymentSummaryHtml(booking)}
    ${paymentNote}
    ${attachments.length ? `<p>Your invoice <strong>${escapeHtml(booking.invoiceNumber)}</strong> is attached.</p>` : ''}
    <p>Booking reference: <strong>#${bookingRef(booking._id)}</strong>. We look forward to hosting you!</p>`, { attachments });
});

// After the team records a payment: a receipt with the updated invoice attached.
const sendPaymentReceivedEmail = safely('payment received', async (packageId, paymentId) => {
  const booking = await loadBooking(packageId);
  if (!booking) return false;
  const payment = (paymentId && booking.payments.id(paymentId)) || paymentsOf(booking).at(-1);
  if (!payment) return false;
  const ref = bookingRef(booking._id);
  const balance = balanceDue(booking);
  const method = payment.method && payment.method !== 'other' ? ` by ${METHOD_LABELS[payment.method]}` : '';
  const attachments = await invoiceAttachments(booking);
  return sendToCustomer(booking, `Payment received: ${formatMoney(payment.amount)} for booking #${ref}`, 'Thank you, we have received your payment', `
    <p>Hi ${escapeHtml(contactOf(booking).name)}, we have received <strong>${formatMoney(payment.amount)}</strong>${method} on ${formatDate(payment.paidOn)}
    for ${escapeHtml(tripName(booking))} (${datesLine(booking)}).</p>
    ${paymentSummaryHtml(booking)}
    <p>${balance > 0
    ? `The balance of <strong>${formatMoney(balance)}</strong> is payable ${balanceWhen(booking)}.`
    : 'Your booking is now <strong>paid in full</strong>. Thank you!'}</p>
    <p>Your invoice <strong>${escapeHtml(booking.invoiceNumber)}</strong> is attached. Booking reference: <strong>#${ref}</strong>.</p>`, { attachments });
});

const sendBookingCancelledEmail = safely('booking cancelled', async (packageId) => {
  const booking = await loadBooking(packageId);
  if (!booking) return false;
  const paid = booking.paymentStatus === 'refunded' ? 0 : amountPaid(booking);
  return sendToCustomer(booking, `Booking cancelled (#${bookingRef(booking._id)})`, 'Your booking has been cancelled', `
    <p>Hi ${escapeHtml(contactOf(booking).name)}, your booking for <strong>${escapeHtml(tripName(booking))}</strong>
    (${datesLine(booking)}, reference #${bookingRef(booking._id)}) has been cancelled.</p>
    ${paid > 0 ? `<p>As you had already paid ${formatMoney(paid)}, we will contact you about your refund.</p>` : ''}
    <p>If you think this is a mistake, please contact us.</p>`);
});

const sendTripCompletedEmail = safely('trip completed', async (packageId) => {
  const booking = await loadBooking(packageId);
  if (!booking) return false;
  const settings = await getSettings();
  const clientUrl = getClientUrl();
  const rateable = Boolean(booking.stayId || scheduledActivities(booking).length);
  const rateLink = clientUrl && rateable ? `${clientUrl}/review/${reviewToken(booking)}` : '';
  const google = settings.googleReviewUrl
    ? `<a href="${escapeHtml(settings.googleReviewUrl)}">Leave us a Google review</a>. It helps a small local business a lot.`
    : '';
  let ask = '<p>We would love to hear how it went. Just reply to this email.</p>';
  if (rateLink) {
    ask = `<p>How was it? Rate your ${booking.stayId ? 'stay' : 'experience'} in a minute: your review helps the next travellers choose,
      and the places you stayed and visited see what you loved.</p>
      <p style="margin:20px 0"><a href="${escapeHtml(rateLink)}" style="background:#000;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold">Rate your trip</a></p>
      ${google ? `<p>And if you have one more minute: ${google}</p>` : ''}`;
  } else if (google) {
    ask = `<p>Could you spare a minute to tell other travellers about it? ${google}</p>`;
  }
  return sendToCustomer(booking, 'Thank you for travelling with us', 'Thank you for travelling with us', `
    <p>Hi ${escapeHtml(contactOf(booking).name)}, we hope you enjoyed ${escapeHtml(tripName(booking))}.</p>
    ${ask}`);
});

const sendRefundEmail = safely('refund', async (packageId) => {
  const booking = await loadBooking(packageId);
  if (!booking) return false;
  return sendToCustomer(booking, `Refund for booking #${bookingRef(booking._id)}`, 'Refund processed', `
    <p>Hi ${escapeHtml(contactOf(booking).name)}, we have refunded your payment for booking #${bookingRef(booking._id)}.</p>
    <p><strong>Amount refunded:</strong> ${formatMoney(amountPaid(booking))}</p>
    <p>If you have any questions, reply to this email or contact us.</p>`);
});

// The day before (or the morning of) a confirmed trip. Sent by the daily job.
const sendTripReminderEmail = safely('trip reminder', async (packageId, today) => {
  const booking = await loadBooking(packageId);
  if (!booking) return false;
  const when = dayNumber(booking.checkInDate) <= today ? 'today' : 'tomorrow';
  const ref = bookingRef(booking._id);
  const balance = balanceDue(booking);
  return sendToCustomer(booking, `Your trip starts ${when} (#${ref})`, `See you ${when}!`, `
    <p>Hi ${escapeHtml(contactOf(booking).name)}, a quick reminder that your trip starts ${when}, ${formatDate(booking.checkInDate)}.</p>
    ${tripDetailsHtml(booking)}
    ${arrivalHtml(booking)}
    <p>${balance > 0
    ? `<strong>Balance to pay:</strong> ${formatMoney(balance)}, ${balanceWhen(booking)} (UPI or cash).`
    : 'Your booking is paid in full.'}</p>
    ${hasStay(booking) ? '<p>Please carry a valid photo ID for every guest.</p>' : ''}
    ${['bike_rental', 'scooter_rental'].includes(booking.transportationId?.type) ? '<p>The rider needs to carry the original driving licence.</p>' : ''}
    <p>If your plans change or you need directions, reply to this email or message us on WhatsApp.</p>
    <p>Booking reference: <strong>#${ref}</strong>. Have a wonderful trip!</p>`);
});

// A request passed its hold time before the team confirmed it. Sent by the daily job.
const sendRequestExpiredEmail = safely('request expired', async (packageId) => {
  const booking = await loadBooking(packageId);
  if (!booking) return false;
  const ref = bookingRef(booking._id);
  const settings = await getSettings();
  return sendToCustomer(booking, `Your booking request #${ref} is no longer on hold`, 'We could not confirm your request in time', `
    <p>Hi ${escapeHtml(contactOf(booking).name)}, we are sorry: we could not confirm your request for
    <strong>${escapeHtml(tripName(booking))}</strong> (${datesLine(booking)}) within ${holdHours(booking, settings)} hours,
    so ${booking.stayId ? 'the rooms are' : 'it is'} no longer held for you.</p>
    <p>If you still want this trip, reply to this email or message us on WhatsApp and we will check availability again.</p>
    <p>Booking reference: <strong>#${ref}</strong></p>`);
});

// Tells the team a customer cancelled, so they can release the room/driver.
const sendCustomerCancellationNotice = safely('cancellation notice', async (packageId) => {
  const booking = await loadBooking(packageId);
  if (!booking) return false;
  const ref = bookingRef(booking._id);
  const paid = amountPaid(booking);
  return sendToAdmin(booking, `Booking #${ref} cancelled by customer`, `Booking #${ref} was cancelled by the customer`, `
    ${adminCustomerHtml(booking)}
    ${tripDetailsHtml(booking, 'admin')}
    <p><strong>Paid so far:</strong> ${paid > 0 ? `${formatMoney(paid)}. Record the refund in Admin → Bookings once you have sent it back.` : 'Nothing'}</p>
    <p>Release any rooms, vehicles or activities you reserved for this booking.</p>`);
});

module.exports = {
  BOOKING_EMAIL_POPULATE,
  loadBooking,
  ownerAskText,
  sendToAdmin,
  safely,
  contactOf,
  datesLine,
  hasStay,
  sendBookingRequestEmails,
  sendBookingConfirmedEmail,
  sendPaymentReceivedEmail,
  sendBookingCancelledEmail,
  sendTripCompletedEmail,
  sendRefundEmail,
  sendTripReminderEmail,
  sendRequestExpiredEmail,
  sendCustomerCancellationNotice
};
