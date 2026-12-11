const jwt = require('jsonwebtoken');
const { getJwtSecret } = require('./jwtSecret');

// Links that work without signing in: an owner answering a request from WhatsApp, a guest
// rating their trip from the thank-you email. Each kind is signed with its own key made from
// the server's secret, so a login token can't be used as one and one kind can't pass as another.
const keyFor = (purpose) => `${getJwtSecret()}:${purpose}`;

const sign = (purpose, payload, expiresIn) => jwt.sign({ ...payload, p: purpose }, keyFor(purpose), { expiresIn });

const verify = (purpose, token) => {
  const text = String(token || '');
  if (!text || text.length > 1000) return null;
  try {
    const data = jwt.verify(text, keyFor(purpose));
    return data.p === purpose ? data : null;
  } catch (error) {
    if (error.message.includes('JWT_SECRET')) throw error;
    return null;
  }
};

const idOf = (value) => String(value && value._id ? value._id : value);

// For the stay's owner: answer whether they can host this request. Works for a week. With kind
// 'vehicle' it is for the rental agency: whether they can give the vehicles. Tied to the stay or
// vehicle, so it stops working when the team moves the booking to another one.
const ownerReplyToken = (booking, kind = 'stay') => sign('owner-reply', {
  b: idOf(booking._id),
  ...(kind === 'vehicle' ? { v: idOf(booking.transportationId) } : { s: idOf(booking.stayId) })
}, '7d');
const readOwnerReplyToken = (token) => verify('owner-reply', token);

// For the guest: rate the stay and experiences of a finished trip. Works for 90 days.
const reviewToken = (booking) => sign('review', { b: idOf(booking._id) }, '90d');
const readReviewToken = (token) => verify('review', token);

// For a stay's owner or a rental agency: "my calendar is up to date", from the weekly reminder.
// Works for 14 days.
const calendarToken = (stay) => sign('owner-calendar', { s: idOf(stay._id) }, '14d');
const agencyCalendarToken = (agency) => sign('owner-calendar', { a: idOf(agency._id) }, '14d');
const readCalendarToken = (token) => verify('owner-calendar', token);

module.exports = {
  ownerReplyToken, readOwnerReplyToken, reviewToken, readReviewToken, calendarToken, agencyCalendarToken, readCalendarToken
};
