const Package = require('../models/Package');
const Stay = require('../models/Stay');
const Transportation = require('../models/Transportation');
const Agency = require('../models/Agency');
const User = require('../models/User');
const JobRun = require('../models/JobRun');
const { deliverEmail, sendEmail } = require('./emailService');
const { adminEmails } = require('./authConfig');
const { getSettings } = require('./settings');
const { getClientUrl } = require('./clientUrl');
const { DAY_MS, dayToDate } = require('./availability');
const { formatPhone } = require('./phone');
const {
  escapeHtml, formatDate, formatDateTime, formatMoney, bookingRef, whatsappLink, emailLayout
} = require('./emailTemplates');
const {
  contactOf, tripName, vehicleLabel, plural
} = require('./bookingInfo');
const { PARTNER_FIELDS } = require('./partners');
const { calendarToken, agencyCalendarToken } = require('./signedLinks');
const { indianDay, amountPaid, balanceDue } = require('./payments');
const {
  BOOKING_EMAIL_POPULATE, datesLine, hasStay, sendTripReminderEmail, sendRequestExpiredEmail
} = require('./bookingEmails');

// The automatic emails sent once a day (Vercel runs GET /api/cron/daily every morning, see
// server/vercel.json and routes/cron.js). Each email is claimed on the booking before it is
// sent, so running the job twice never sends anything twice.

// Requests that expired within this time still get a "no longer on hold" email.
const EXPIRY_NOTICE_WINDOW_MS = 3 * DAY_MS;

const dayRange = (day) => ({ $gte: dayToDate(day), $lt: dayToDate(day + 1) });

// Bookings matching `filter` whose `flag` is not set yet and that have an email address.
const unsent = async (filter, flag) => {
  const bookings = await Package.find({ ...filter, [flag]: { $exists: false } })
    .select('customer userId')
    .populate('userId', 'email');
  return bookings.filter((booking) => contactOf(booking).email).map((booking) => booking._id);
};

// Sets the flag only if nobody else has, then sends. A failed email is released, so the next
// run tries again.
const claimAndSend = async (ids, filter, flag, now, send) => {
  const results = await Promise.all(ids.map(async (_id) => {
    const claimed = await Package.findOneAndUpdate(
      { _id, ...filter, [flag]: { $exists: false } },
      { $set: { [flag]: now } },
      { projection: { _id: 1 } }
    );
    if (!claimed) return false;
    const sent = await send(_id);
    if (!sent) await Package.updateOne({ _id }, { $unset: { [flag]: 1 } });
    return sent;
  }));
  return results.filter(Boolean).length;
};

// "Your trip starts tomorrow": confirmed trips starting today or tomorrow (Indian date).
const sendTripReminders = async (now) => {
  const today = indianDay(now);
  const filter = { status: 'confirmed', checkInDate: { $gte: dayToDate(today), $lt: dayToDate(today + 2) } };
  const ids = await unsent(filter, 'reminderSentAt');
  return claimAndSend(ids, filter, 'reminderSentAt', now, (id) => sendTripReminderEmail(id, today));
};

const expiredFilter = (now) => ({
  status: 'booked',
  requestExpiresAt: { $lte: now, $gt: new Date(now.getTime() - EXPIRY_NOTICE_WINDOW_MS) },
  checkInDate: { $gte: dayToDate(indianDay(now)) }
});

// "We could not confirm your request in time": requests whose hold ended recently, for trips
// that have not started.
const sendExpiryNotices = async (now) => {
  const filter = expiredFilter(now);
  const ids = await unsent(filter, 'expiryNoticeSentAt');
  return claimAndSend(ids, filter, 'expiryNoticeSentAt', now, (id) => sendRequestExpiredEmail(id));
};

// ---------------------------------------------------------------------------- owners

// How often an owner is reminded to check a calendar that nobody has updated. Bikes go out
// every day, so rental agencies are asked more often.
const CALENDAR_REMINDER_DAYS = 7;
const AGENCY_REMINDER_DAYS = 3;

const notSince = (field, date) => ({ $or: [{ [field]: { $exists: false } }, { [field]: { $lt: date } }] });

const confirmButton = (href) => `<p style="margin:20px 0"><a href="${escapeHtml(href)}" style="background:#15803d;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold">Yes, it is up to date</a></p>`;

// The same for rental agencies: one email for all their vehicles that nobody has updated.
const sendAgencyReminders = async (now) => {
  const clientUrl = getClientUrl();
  if (!clientUrl) return 0;
  const since = new Date(now.getTime() - AGENCY_REMINDER_DAYS * DAY_MS);
  const accounts = await User.find({ role: 'owner', ownedAgency: { $exists: true, $ne: null } }).select('name email ownedAgency');
  if (!accounts.length) return 0;
  const agencies = await Agency.find({ _id: { $in: accounts.map((a) => a.ownedAgency) }, ...notSince('availabilityReminderSentAt', since) }).select('name');
  const settings = await getSettings();

  let sent = 0;
  for (const agency of agencies) {
    const stale = await Transportation.find({ agency: agency._id, isActive: true, ...notSince('availabilityUpdatedAt', since) }).select('name availabilityUpdatedAt').sort({ name: 1 });
    if (!stale.length) continue;
    const claimed = await Agency.findOneAndUpdate(
      { _id: agency._id, ...notSince('availabilityReminderSentAt', since) },
      { $set: { availabilityReminderSentAt: now } },
      { projection: { _id: 1 } }
    );
    if (!claimed) continue;
    const to = accounts.filter((a) => String(a.ownedAgency) === String(agency._id)).map((a) => a.email);
    const result = await sendEmail(to.join(', '), 'Is your bike calendar up to date?', emailLayout({
      title: 'Is your bike calendar up to date?',
      body: `<p>Guests choose from what your calendar says is free, so please take a moment to check it:</p>
        <ul style="padding-left:18px">${stale.map((v) => `<li>${escapeHtml(v.name)}: ${v.availabilityUpdatedAt ? `last updated on ${formatDate(v.availabilityUpdatedAt)}` : 'not updated yet'}</li>`).join('')}</ul>
        ${confirmButton(`${clientUrl}/owner/check/${agencyCalendarToken(agency)}`)}
        <p>Any of them out with your own customers? <a href="${escapeHtml(`${clientUrl}/owner`)}">Add those bookings in your panel</a>.</p>`,
      settings
    }));
    if (result) sent += 1;
    else await Agency.updateOne({ _id: agency._id }, { $unset: { availabilityReminderSentAt: 1 } });
  }
  return sent;
};

// "Is your calendar up to date?": once a week per stay whose calendar nobody has touched for a
// week, to its owner portal accounts, with a one-tap "yes, it is" link. Fresh calendars mean we
// don't send guests to a full property, and guests see when it was last checked.
const sendCalendarReminders = async (now) => {
  const clientUrl = getClientUrl();
  if (!clientUrl) return 0;
  const weekAgo = new Date(now.getTime() - CALENDAR_REMINDER_DAYS * DAY_MS);
  const owners = await User.find({ role: 'owner', 'ownedStays.0': { $exists: true } }).select('name email ownedStays');
  if (!owners.length) return 0;
  const stayIds = [...new Set(owners.flatMap((o) => o.ownedStays.map(String)))];
  const stale = { $or: [{ availabilityUpdatedAt: { $exists: false } }, { availabilityUpdatedAt: { $lt: weekAgo } }] };
  const notRecentlyAsked = { $or: [{ availabilityReminderSentAt: { $exists: false } }, { availabilityReminderSentAt: { $lt: weekAgo } }] };
  const stays = await Stay.find({ _id: { $in: stayIds }, isActive: true, $and: [stale, notRecentlyAsked] }).select('name availabilityUpdatedAt');
  const settings = await getSettings();

  let sent = 0;
  for (const stay of stays) {
    // Claimed first, so two runs never send it twice.
    const claimed = await Stay.findOneAndUpdate(
      { _id: stay._id, $and: [notRecentlyAsked] },
      { $set: { availabilityReminderSentAt: now } },
      { projection: { _id: 1 } }
    );
    if (!claimed) continue;
    const to = owners.filter((o) => o.ownedStays.map(String).includes(String(stay._id))).map((o) => o.email);
    const check = `${clientUrl}/owner/check/${calendarToken(stay)}`;
    const result = await sendEmail(to.join(', '), `Is your calendar for ${stay.name} up to date?`, emailLayout({
      title: `Is ${stay.name}'s calendar up to date?`,
      body: `<p>Guests choose dates from your calendar on our website, so please take a moment to check it:
        ${stay.availabilityUpdatedAt ? `it was last updated on ${formatDate(stay.availabilityUpdatedAt)}.` : 'it has not been updated yet.'}</p>
        ${confirmButton(check)}
        <p>If some nights are full, or you have fewer rooms free, <a href="${escapeHtml(`${clientUrl}/owner`)}">update your calendar in the owner portal</a>.</p>`,
      settings
    }));
    if (result) sent += 1;
    else await Stay.updateOne({ _id: stay._id }, { $unset: { availabilityReminderSentAt: 1 } });
  }
  return sent;
};

// ---------------------------------------------------------------------------- team summary

const LIST = 'margin:0 0 18px;padding-left:18px';
const ITEM = 'margin:0 0 10px';

const bookingLine = (booking, extra) => {
  const c = contactOf(booking);
  const wa = whatsappLink(c.phone, `Hi ${c.name}, this is about your booking #${bookingRef(booking._id)}.`);
  const phone = c.phone ? `${escapeHtml(formatPhone(c.phone))}${wa ? ` (<a href="${wa}">WhatsApp</a>)` : ''}` : 'No phone';
  const people = plural(booking.numberOfPeople || 1, 'guest');
  const rooms = booking.stayId ? ` · ${plural(booking.numberOfRooms || 1, 'room')}` : '';
  return `<li style="${ITEM}"><strong>${escapeHtml(c.name)}</strong>: ${escapeHtml(tripName(booking, 'admin'))}, ${datesLine(booking)}<br>
    <span style="color:#555">${people}${rooms} · ${phone} · #${bookingRef(booking._id)}</span>${extra ? `<br>${extra}` : ''}</li>`;
};

const moneyNote = (booking) => {
  const balance = balanceDue(booking);
  if (balance <= 0) return '<span style="color:#026242">Paid in full</span>';
  const paid = amountPaid(booking);
  return `<strong style="color:#92400e">Collect ${formatMoney(balance)}</strong>${paid > 0 ? ` (advance ${formatMoney(paid)} received)` : ' (nothing paid yet)'}`;
};

const section = (title, intro, bookings, extra) => (bookings.length
  ? `<h2 style="font-size:16px;margin:20px 0 6px">${title} (${bookings.length})</h2>
    ${intro ? `<p style="margin:0 0 8px;color:#555;font-size:14px">${intro}</p>` : ''}
    <ul style="${LIST}">${bookings.map((b) => bookingLine(b, extra(b))).join('')}</ul>`
  : '');

const summaryKey = (now) => `admin-summary:${dayToDate(indianDay(now)).toISOString().slice(0, 10)}`;

// One email to the team each morning: who arrives today and tomorrow (with money to collect),
// who checks out, which requests are waiting and which expired. Nothing to report, no email.
const sendAdminSummary = async (now) => {
  const team = adminEmails();
  if (!team.length) return 'no admin email';
  const today = indianDay(now);
  const find = (filter, sort = { checkInDate: 1, createdAt: 1 }) => Package.find(filter).populate(BOOKING_EMAIL_POPULATE).sort(sort);

  // Owners and agencies we asked more than 6 hours ago who have not answered.
  const silent = (askedAt, reply) => Package.find({
    status: 'booked',
    requestExpiresAt: { $gt: now },
    [askedAt]: { $lt: new Date(now.getTime() - 6 * 60 * 60 * 1000) },
    [reply]: { $exists: false }
  }).select(PARTNER_FIELDS).populate(BOOKING_EMAIL_POPULATE).sort({ requestExpiresAt: 1 });
  // Owners and agencies to pay: trips that have started, not paid out yet.
  const unpaid = (cost, payout, extra = {}) => Package.find({
    status: { $in: ['confirmed', 'completed'] },
    checkInDate: { $lte: dayToDate(today) },
    [payout]: { $exists: false },
    [cost]: { $gt: 0 },
    ...extra
  }).select(PARTNER_FIELDS).populate(BOOKING_EMAIL_POPULATE).sort({ checkInDate: 1 }).limit(30);
  const agencyVehicles = await Transportation.find({ agency: { $exists: true, $ne: null } }).select('name isActive availabilityUpdatedAt').lean();

  const [startingToday, startingTomorrow, leavingToday, waiting, expired, ownersSilent, agenciesSilent, toPay, agenciesToPay, staleStays] = await Promise.all([
    find({ status: 'confirmed', checkInDate: dayRange(today) }),
    find({ status: 'confirmed', checkInDate: dayRange(today + 1) }),
    find({ status: 'confirmed', checkOutDate: dayRange(today) }).then((list) => list.filter(hasStay)),
    find({ status: 'booked', requestExpiresAt: { $gt: now } }, { requestExpiresAt: 1 }),
    find(expiredFilter(now), { requestExpiresAt: 1 }),
    silent('ownerAskedAt', 'ownerReply'),
    silent('vehicleAskedAt', 'vehicleReply'),
    unpaid('stayCost', 'ownerPayout'),
    unpaid('vehicleCost', 'vehiclePayout', { transportationId: { $in: agencyVehicles.map((v) => v._id) } }),
    Stay.find({
      isActive: true,
      $or: [{ availabilityUpdatedAt: { $exists: false } }, { availabilityUpdatedAt: { $lt: new Date(now.getTime() - 14 * DAY_MS) } }]
    }).select('name availabilityUpdatedAt').sort({ availabilityUpdatedAt: 1 }).limit(30)
  ]);
  const weekAgo = new Date(now.getTime() - 7 * DAY_MS);
  const staleVehicles = agencyVehicles.filter((v) => v.isActive && !(v.availabilityUpdatedAt && v.availabilityUpdatedAt >= weekAgo)).slice(0, 30);
  // Partners to pay and old calendars are worth a line, but not an email of their own.
  if (![startingToday, startingTomorrow, leavingToday, waiting, expired, ownersSilent, agenciesSilent].some((list) => list.length)) return 'nothing to report';

  // Once a day, even if the job runs twice.
  const key = summaryKey(now);
  try {
    await JobRun.create({ key, ranAt: now });
  } catch (error) {
    if (error.code === 11000) return 'already sent';
    throw error;
  }

  const settings = await getSettings();
  const site = getClientUrl();
  const counts = [
    startingToday.length && `${startingToday.length} starting today`,
    startingTomorrow.length && `${startingTomorrow.length} tomorrow`,
    leavingToday.length && `${leavingToday.length} checking out`,
    waiting.length && `${plural(waiting.length, 'request')} waiting`,
    expired.length && `${expired.length} expired`,
    ownersSilent.length && `${plural(ownersSilent.length, 'owner')} to chase`,
    agenciesSilent.length && `${agenciesSilent.length} bike ${agenciesSilent.length === 1 ? 'agency' : 'agencies'} to chase`
  ].filter(Boolean);
  const payoutTotal = toPay.reduce((sum, b) => sum + (b.stayCost || 0), 0);
  const agencyTotal = agenciesToPay.reduce((sum, b) => sum + (b.vehicleCost || 0), 0);
  const staleList = (title, intro, items) => (items.length
    ? `<h2 style="font-size:16px;margin:20px 0 6px">${title} (${items.length})</h2>
      <p style="margin:0 0 8px;color:#555;font-size:14px">${intro}</p>
      <ul style="${LIST}">${items.map((item) => `<li style="${ITEM}">${escapeHtml(item.name)}: ${item.availabilityUpdatedAt ? `last updated ${formatDate(item.availabilityUpdatedAt)}` : 'never updated'}</li>`).join('')}</ul>`
    : '');
  const agencyContact = (b) => {
    const agency = b.transportationId?.agency;
    const phone = agency && (agency.whatsapp || agency.phone);
    return agency ? ` · ${escapeHtml(agency.name)}${phone ? ` ${escapeHtml(formatPhone(phone))}` : ''}` : '';
  };
  const body = `
    ${section('Trips starting today', '', startingToday, moneyNote)}
    ${section('Trips starting tomorrow', 'They get a reminder email this morning.', startingTomorrow, moneyNote)}
    ${section('Checking out today', 'Mark them completed after check-out: the guest gets your thank-you email.', leavingToday, moneyNote)}
    ${section('Requests waiting for you', 'Confirm or cancel them before their hold ends.', waiting, (b) => `Hold ends <strong>${formatDateTime(b.requestExpiresAt)}</strong>`)}
    ${section('Requests that expired', 'Their hold ended before they were confirmed, and guests with an email address were told. You can still confirm one if the rooms are free.', expired, (b) => `Expired ${formatDateTime(b.requestExpiresAt)}`)}
    ${section('Owners who have not answered', 'Call or message them: the guest is waiting.', ownersSilent, (b) => `Asked ${formatDateTime(b.ownerAskedAt)}${b.stayId?.ownerPhone ? ` · owner ${escapeHtml(formatPhone(b.stayId.ownerPhone))}` : ''}`)}
    ${section('Bike agencies who have not answered', 'Call or message them: the guest is waiting.', agenciesSilent, (b) => `${escapeHtml(vehicleLabel(b))}, asked ${formatDateTime(b.vehicleAskedAt)}${agencyContact(b)}`)}
    ${section(`Owners to pay: ${formatMoney(payoutTotal)}`, 'Their guests have arrived. Record each payment in the booking.', toPay, (b) => `Pay the owner <strong>${formatMoney(b.stayCost)}</strong>`)}
    ${section(`Bike agencies to pay: ${formatMoney(agencyTotal)}`, 'Their vehicles have gone out. Record each payment in the booking.', agenciesToPay, (b) => `Pay the agency <strong>${formatMoney(b.vehicleCost)}</strong>${agencyContact(b)}`)}
    ${staleList('Calendars to check', 'Not updated for two weeks: guests may see rooms that are gone. Update them in Admin → Stays, or ask the owner.', staleStays)}
    ${staleList('Bike calendars to check', 'Not updated for a week: guests may see bikes that are out. Update them in Admin → Bike Agencies, or ask the agency.', staleVehicles)}
    ${site ? `<p><a href="${escapeHtml(site)}/admin">Open the admin panel</a></p>` : ''}`;

  try {
    await deliverEmail(
      team.join(', '),
      `Daily summary ${formatDate(dayToDate(today))}: ${counts.join(', ')}`,
      emailLayout({ title: `Your day: ${formatDate(dayToDate(today))}`, body, settings: { businessName: settings.businessName } })
    );
    return 'sent';
  } catch (error) {
    await JobRun.deleteOne({ key });
    console.error('[EMAIL] Daily summary failed:', error.message);
    return 'failed';
  }
};

// Everything the morning job does. Resolves to what was sent, which is also kept for
// Admin → Settings.
const runDailyJobs = async (now = new Date()) => {
  const reminders = await sendTripReminders(now);
  const expiryNotices = await sendExpiryNotices(now);
  const calendarReminders = await sendCalendarReminders(now) + await sendAgencyReminders(now);
  const summary = await sendAdminSummary(now);
  const result = { reminders, expiryNotices, calendarReminders, summary };
  await JobRun.updateOne({ key: 'daily' }, { $set: { ranAt: now, result } }, { upsert: true });
  return result;
};

const lastDailyRun = () => JobRun.findOne({ key: 'daily' }).lean();

module.exports = {
  runDailyJobs, lastDailyRun, sendTripReminders, sendExpiryNotices, sendCalendarReminders, sendAgencyReminders, sendAdminSummary
};
