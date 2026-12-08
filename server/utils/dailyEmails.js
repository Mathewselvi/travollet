const Package = require('../models/Package');
const JobRun = require('../models/JobRun');
const { deliverEmail } = require('./emailService');
const { adminEmails } = require('./authConfig');
const { getSettings } = require('./settings');
const { getClientUrl } = require('./clientUrl');
const { DAY_MS, dayToDate } = require('./availability');
const { formatPhone } = require('./phone');
const {
  escapeHtml, formatDate, formatDateTime, formatMoney, bookingRef, whatsappLink, emailLayout
} = require('./emailTemplates');
const { contactOf, tripName, plural } = require('./bookingInfo');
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

// ---------------------------------------------------------------------------- team summary

const LIST = 'margin:0 0 18px;padding-left:18px';
const ITEM = 'margin:0 0 10px';

const bookingLine = (booking, extra) => {
  const c = contactOf(booking);
  const wa = whatsappLink(c.phone, `Hi ${c.name}, this is about your booking #${bookingRef(booking._id)}.`);
  const phone = c.phone ? `${escapeHtml(formatPhone(c.phone))}${wa ? ` (<a href="${wa}">WhatsApp</a>)` : ''}` : 'No phone';
  const people = plural(booking.numberOfPeople || 1, 'guest');
  const rooms = booking.stayId ? ` · ${plural(booking.numberOfRooms || 1, 'room')}` : '';
  return `<li style="${ITEM}"><strong>${escapeHtml(c.name)}</strong>: ${escapeHtml(tripName(booking))}, ${datesLine(booking)}<br>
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

  const [startingToday, startingTomorrow, leavingToday, waiting, expired] = await Promise.all([
    find({ status: 'confirmed', checkInDate: dayRange(today) }),
    find({ status: 'confirmed', checkInDate: dayRange(today + 1) }),
    find({ status: 'confirmed', checkOutDate: dayRange(today) }).then((list) => list.filter(hasStay)),
    find({ status: 'booked', requestExpiresAt: { $gt: now } }, { requestExpiresAt: 1 }),
    find(expiredFilter(now), { requestExpiresAt: 1 })
  ]);
  if (![startingToday, startingTomorrow, leavingToday, waiting, expired].some((list) => list.length)) return 'nothing to report';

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
    expired.length && `${expired.length} expired`
  ].filter(Boolean);
  const body = `
    ${section('Trips starting today', '', startingToday, moneyNote)}
    ${section('Trips starting tomorrow', 'They get a reminder email this morning.', startingTomorrow, moneyNote)}
    ${section('Checking out today', 'Mark them completed after check-out: the guest gets your thank-you email.', leavingToday, moneyNote)}
    ${section('Requests waiting for you', 'Confirm or cancel them before their hold ends.', waiting, (b) => `Hold ends <strong>${formatDateTime(b.requestExpiresAt)}</strong>`)}
    ${section('Requests that expired', 'Their hold ended before they were confirmed, and guests with an email address were told. You can still confirm one if the rooms are free.', expired, (b) => `Expired ${formatDateTime(b.requestExpiresAt)}`)}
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
  const summary = await sendAdminSummary(now);
  const result = { reminders, expiryNotices, summary };
  await JobRun.updateOne({ key: 'daily' }, { $set: { ranAt: now, result } }, { upsert: true });
  return result;
};

const lastDailyRun = () => JobRun.findOne({ key: 'daily' }).lean();

module.exports = { runDailyJobs, lastDailyRun, sendTripReminders, sendExpiryNotices, sendAdminSummary };
