// Emails to our partners who use the owner portal (stay owners and bike rental agencies), and
// the team's alerts about their answers. Partners never see the guest's contact details or what
// the guest pays us: they see the dates, the rooms or vehicles, a first name and initial once
// confirmed, and what we pay them. A booking can have both kinds of partner (utils/partners.js),
// so each email is for one `kind`: 'stay' or 'vehicle'.
const Package = require('../models/Package');
const User = require('../models/User');
const { sendEmail } = require('./emailService');
const { getSettings } = require('./settings');
const { adminEmails } = require('./authConfig');
const { getClientUrl } = require('./clientUrl');
const {
  escapeHtml, formatDate, formatMoney, bookingRef, emailLayout
} = require('./emailTemplates');
const {
  roomsLabel, vehicleLabel, nights, plural, guestShortName, hideContacts
} = require('./bookingInfo');
const { PARTS, KINDS, PARTNER_FIELDS } = require('./partners');
const { ownerReplyToken } = require('./signedLinks');

const OWNER_POPULATE = [
  { path: 'stayId', select: 'name location +ownerName' },
  { path: 'transportationId', select: 'name type +agency', populate: { path: 'agency', select: 'name contactName' } }
];

const loadForOwner = (bookingId) => Package.findById(bookingId)
  .select(PARTNER_FIELDS)
  .populate(OWNER_POPULATE)
  .populate('userId', 'name');

// Owner portal accounts for a stay, or for a rental agency.
const ownersOf = (stayId) => User.find({ role: 'owner', ownedStays: stayId }).select('name email');
const agencyAccounts = (agencyId) => (agencyId ? User.find({ role: 'owner', ownedAgency: agencyId }).select('name email') : []);

// The accounts of the stay's owner or the rental agency of a loaded booking.
const accountsFor = async (booking, kind) => {
  if (kind === 'vehicle') return agencyAccounts(booking.transportationId?.agency?._id);
  return booking.stayId ? ownersOf(booking.stayId._id) : [];
};

const button = (href, label, color = '#000') => `<a href="${escapeHtml(href)}"
  style="display:inline-block;background:${color};color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold;margin:4px 8px 4px 0">${escapeHtml(label)}</a>`;

// Never throws: an email problem must not stop a booking or a payout from being saved.
const safely = (label, fn) => async (...args) => {
  try {
    return await fn(...args);
  } catch (error) {
    console.error(`[EMAIL] ${label} failed:`, error.message);
    return false;
  }
};

const sendToOwners = async (owners, subject, title, body) => {
  if (!owners.length) return false;
  const settings = await getSettings();
  const team = adminEmails();
  const result = await sendEmail(owners.map((o) => o.email).join(', '), subject, emailLayout({ title, body, settings }), {
    replyTo: settings.email || team[0] || undefined
  });
  return Boolean(result);
};

// What the booking is about for this partner: the stay, or "2 × Honda Activa".
const subjectOf = (booking, kind) => (kind === 'vehicle' ? vehicleLabel(booking) : booking.stayId.name);

// The booking as this partner sees it.
const ownerBookingHtml = (booking, kind, { guestName = false, payout = true } = {}) => {
  const cost = booking[PARTS[kind].cost];
  const guest = guestName ? escapeHtml(guestShortName(booking)) : '';
  const lines = kind === 'vehicle'
    ? `<strong>Vehicle:</strong> ${escapeHtml(vehicleLabel(booking))}<br>
  <strong>Pickup:</strong> ${formatDate(booking.checkInDate)} · <strong>Return:</strong> ${formatDate(booking.checkOutDate)} (${plural(nights(booking), 'day')})${guest ? `<br>
  <strong>Guest:</strong> ${guest}` : ''}`
    : `<strong>Stay:</strong> ${escapeHtml(booking.stayId.name)}<br>
  <strong>Dates:</strong> ${formatDate(booking.checkInDate)} – ${formatDate(booking.checkOutDate)} (${plural(nights(booking), 'night')})<br>
  <strong>Rooms:</strong> ${escapeHtml(roomsLabel(booking))}<br>
  <strong>Guests:</strong> ${booking.numberOfPeople}${guest ? ` · ${guest}` : ''}`;
  return `
  <p>${lines}</p>
  ${booking.specialRequests ? `<p><strong>Guest's note:</strong> ${escapeHtml(hideContacts(booking.specialRequests))}</p>` : ''}
  ${payout && typeof cost === 'number' ? `<p><strong>You receive:</strong> ${formatMoney(cost)}</p>` : ''}`;
};

const portalLink = () => {
  const clientUrl = getClientUrl();
  return clientUrl ? `${clientUrl}/owner` : '';
};

const hasPart = (booking, kind) => Boolean(booking && booking[PARTS[kind].ref]);

// "Can you take this booking?" with yes / no buttons that work without signing in.
const sendOwnerRequestEmail = safely('owner request', async (bookingId, kind = 'stay') => {
  const booking = await loadForOwner(bookingId);
  if (!hasPart(booking, kind) || booking.status !== 'booked') return false;
  const owners = await accountsFor(booking, kind);
  const clientUrl = getClientUrl();
  if (!owners.length || !clientUrl) return false;
  const link = `${clientUrl}/owner/reply/${ownerReplyToken(booking, kind)}`;
  const ref = bookingRef(booking._id);
  const what = subjectOf(booking, kind);
  const words = kind === 'vehicle' ? {
    subject: `Is it free? Request #${ref} for ${what}`,
    title: `Can you give ${what}?`,
    intro: `We have a new request for ${escapeHtml(what)}. Please let us know if you can give it.`,
    yes: 'Yes, we can',
    no: "No, we can't",
    keep: 'keep your bike calendar up to date'
  } : {
    subject: `Can you host? Request #${ref} for ${what}`,
    title: 'Can you host this guest?',
    intro: `We have a new request for ${escapeHtml(what)}. Please let us know if you can host them.`,
    yes: 'Yes, I can host',
    no: "No, I can't",
    keep: 'keep your calendar up to date'
  };
  const sent = await sendToOwners(owners, words.subject, words.title, `
    <p>${words.intro}</p>
    ${ownerBookingHtml(booking, kind)}
    <p style="margin:20px 0">${button(`${link}?answer=yes`, words.yes, '#15803d')}${button(`${link}?answer=no`, words.no, '#b91c1c')}</p>
    <p style="font-size:13px;color:#555">The guest is waiting for our answer, so a quick reply helps. The link works for 7 days, without signing in.
    ${portalLink() ? `You can also answer, and ${words.keep}, in <a href="${escapeHtml(portalLink())}">your owner portal</a>.` : ''}</p>`);
  if (sent) await Package.updateOne({ _id: booking._id }, { [PARTS[kind].askedAt]: new Date() });
  return sent;
});

// Asks the stay's owner and the rental agency straight away when the team has switched that on
// in Settings.
const autoAskOwner = safely('auto ask owner', async (bookingId) => {
  const settings = await getSettings();
  if (!settings.autoAskOwners) return false;
  const sent = [];
  for (const kind of KINDS) sent.push(await sendOwnerRequestEmail(bookingId, kind));
  return sent.some(Boolean);
});

const sendConfirmed = safely('owner booking confirmed', async (bookingId, kind) => {
  const booking = await loadForOwner(bookingId);
  if (!hasPart(booking, kind)) return false;
  const what = subjectOf(booking, kind);
  return sendToOwners(
    await accountsFor(booking, kind),
    `Booking confirmed: ${formatDate(booking.checkInDate)} ${kind === 'vehicle' ? '·' : 'at'} ${what}`,
    'A booking is confirmed',
    `
    <p>This booking for ${escapeHtml(what)} is confirmed. ${kind === 'vehicle' ? 'Please keep it ready for our guest.' : 'Please keep the rooms for these guests.'}</p>
    ${ownerBookingHtml(booking, kind, { guestName: true })}
    <p>Booking reference: <strong>#${bookingRef(booking._id)}</strong>. ${kind === 'vehicle' ? 'We will tell you where and when to hand it over.' : 'We will share anything else you need before they arrive.'}</p>`
  );
});

const sendCancelled = safely('owner booking cancelled', async (bookingId, kind, wasConfirmed) => {
  const booking = await loadForOwner(bookingId);
  if (!hasPart(booking, kind)) return false;
  // They hear about it if it was confirmed, or if they were asked about it.
  if (!wasConfirmed && !booking[PARTS[kind].askedAt] && !booking[PARTS[kind].reply]) return false;
  const what = subjectOf(booking, kind);
  return sendToOwners(
    await accountsFor(booking, kind),
    `Booking cancelled: ${formatDate(booking.checkInDate)} ${kind === 'vehicle' ? '·' : 'at'} ${what}`,
    'A booking was cancelled',
    `
    <p>The booking #${bookingRef(booking._id)} for ${escapeHtml(what)}
    (${formatDate(booking.checkInDate)} – ${formatDate(booking.checkOutDate)}${kind === 'vehicle' ? '' : `, ${escapeHtml(roomsLabel(booking))}`}) was cancelled.
    ${kind === 'vehicle' ? 'You can rent it out again on those days.' : 'Those rooms are free again.'}</p>`
  );
});

// Both partners of a booking hear that it is confirmed, or cancelled.
const sendPartnersConfirmed = async (bookingId) => {
  for (const kind of KINDS) await sendConfirmed(bookingId, kind);
};
const sendPartnersCancelled = async (bookingId, { wasConfirmed = false } = {}) => {
  for (const kind of KINDS) await sendCancelled(bookingId, kind, wasConfirmed);
};
// The team moved a booking's vehicles to another agency: the one that had it is told it is off.
const sendVehicleReleased = (bookingId, { wasConfirmed = false } = {}) => sendCancelled(bookingId, 'vehicle', wasConfirmed);
const sendVehicleConfirmed = (bookingId) => sendConfirmed(bookingId, 'vehicle');

const sendOwnerPayoutEmail = safely('owner payout', async (bookingId, kind = 'stay') => {
  const booking = await loadForOwner(bookingId);
  if (!hasPart(booking, kind)) return false;
  const payout = booking[PARTS[kind].payout];
  if (!payout) return false;
  return sendToOwners(await accountsFor(booking, kind), `Payment sent: ${formatMoney(payout.amount)} for booking #${bookingRef(booking._id)}`, 'We have sent your payment', `
    <p>We paid <strong>${formatMoney(payout.amount)}</strong> on ${formatDate(payout.paidOn)}${payout.reference ? ` (reference ${escapeHtml(payout.reference)})` : ''}
    for this booking${kind === 'vehicle' ? '' : ` at ${escapeHtml(booking.stayId.name)}`}:</p>
    ${ownerBookingHtml(booking, kind, { payout: false })}
    <p>${kind === 'vehicle' ? 'Thank you for looking after our guests.' : 'Thank you for hosting our guests.'}</p>`);
});

const INVITE_LINK_NOTE = '<p style="font-size:13px;color:#555">The link works for 7 days. After that, use "Forgot password" on the login page with this email address.</p>';

// Owner portal invitation: a link to choose a password (it works for 7 days).
const sendOwnerInvite = safely('owner invite', async (user, link, stays) => {
  const settings = await getSettings();
  const names = stays.map((s) => s.name).join(', ');
  return sendEmail(user.email, `Your owner portal at ${settings.businessName || 'Travollet'}`, emailLayout({
    title: 'Welcome to your owner portal',
    body: `<p>Hi ${escapeHtml(user.name)}, we have made you an owner portal for ${escapeHtml(names || 'your property')}.</p>
      <p>In it you can:</p>
      <ul style="padding-left:18px">
        <li>close dates, or set how many rooms we may sell each night, so we never send guests when you are full;</li>
        <li>answer our booking requests with one tap;</li>
        <li>see your upcoming guests and what we pay you for each booking.</li>
      </ul>
      <p style="margin:22px 0">${button(link, 'Choose my password')}</p>
      ${INVITE_LINK_NOTE}`,
    settings
  }));
});

// The same for a rental agency.
const sendAgencyInvite = safely('agency invite', async (user, link, agency) => {
  const settings = await getSettings();
  return sendEmail(user.email, `Your rental panel at ${settings.businessName || 'Travollet'}`, emailLayout({
    title: 'Welcome to your rental panel',
    body: `<p>Hi ${escapeHtml(user.name)}, we have made you a panel for ${escapeHtml(agency.name)}.</p>
      <p>In it you can:</p>
      <ul style="padding-left:18px">
        <li>write down your own bookings, so we never promise a guest a bike that is already out;</li>
        <li>close days, for a service or a holiday;</li>
        <li>answer our requests with one tap, and see your upcoming bookings and what we pay you for each.</li>
      </ul>
      <p style="margin:22px 0">${button(link, 'Choose my password')}</p>
      ${INVITE_LINK_NOTE}`,
    settings
  }));
});

// The team hears about every answer from a partner.
const sendOwnerReplyAlert = safely('owner reply alert', async (bookingId, kind = 'stay') => {
  const team = adminEmails();
  const booking = await loadForOwner(bookingId);
  if (!team.length || !hasPart(booking, kind) || !booking[PARTS[kind].reply]) return false;
  const reply = booking[PARTS[kind].reply];
  const ref = bookingRef(booking._id);
  const yes = reply.answer === 'yes';
  const settings = await getSettings();
  const vehicle = kind === 'vehicle';
  const who = vehicle ? booking.transportationId.agency?.name || vehicleLabel(booking) : booking.stayId.name;
  const no = vehicle
    ? 'Move the booking to a bike from another agency, or cancel the request, in Admin → Bookings → View Details.'
    : 'Offer the guest another stay, or cancel the request, in Admin → Bookings.';
  return sendEmail(team.join(', '), `${who}: ${vehicle ? (yes ? 'YES, it is free for' : 'NO, not free for') : (yes ? 'YES, can host' : 'NO, cannot host')} request #${ref}`, emailLayout({
    title: vehicle ? `${who} ${yes ? 'can' : "can't"} give ${vehicleLabel(booking)} (#${ref})` : `${who} ${yes ? 'can' : "can't"} host request #${ref}`,
    body: `<p>${vehicle ? 'The agency' : 'The owner'} answered <strong>${yes ? 'Yes' : 'No'}</strong>${reply.note ? `: "${escapeHtml(reply.note)}"` : ''}.</p>
      ${ownerBookingHtml(booking, kind)}
      <p>${yes ? 'You can confirm the booking in Admin → Bookings.' : no}</p>`,
    settings: { businessName: settings.businessName }
  }));
});

// A partner took nights or days away that already have confirmed guests: the team must sort it
// out. `place` is the stay or the vehicle.
const sendOwnerClashAlert = safely('owner clash alert', async (place, clashes, kind = 'stay') => {
  const team = adminEmails();
  if (!team.length || !clashes.length) return false;
  const settings = await getSettings();
  const vehicle = kind === 'vehicle';
  const unit = vehicle ? 'booked' : 'room(s) booked';
  return sendEmail(team.join(', '), `${place.name}: ${vehicle ? 'agency needs vehicles that are booked' : 'owner closed nights that have bookings'}`, emailLayout({
    title: vehicle ? `${place.name}: more booked than the agency has left` : `${place.name} closed nights that have bookings`,
    body: `<p>${vehicle ? 'The agency changed its calendar, but on these days our confirmed guests need more than it has left. The bookings are still on: please call the agency.' : 'The owner changed their calendar, but these nights already have confirmed guests. The bookings are still on: please call the owner.'}</p>
      <ul style="padding-left:18px">${clashes.map((c) => `<li>${formatDate(c.date)}: ${c.booked} ${unit}, ${c.open} ${vehicle ? 'left' : 'open'}</li>`).join('')}</ul>`,
    settings: { businessName: settings.businessName }
  }));
});

module.exports = {
  ownersOf,
  agencyAccounts,
  sendOwnerRequestEmail,
  autoAskOwner,
  sendPartnersConfirmed,
  sendPartnersCancelled,
  sendVehicleReleased,
  sendVehicleConfirmed,
  sendOwnerPayoutEmail,
  sendOwnerInvite,
  sendAgencyInvite,
  sendOwnerReplyAlert,
  sendOwnerClashAlert
};
