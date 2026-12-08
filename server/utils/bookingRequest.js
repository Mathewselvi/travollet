const Stay = require('../models/Stay');
const Transportation = require('../models/Transportation');
const Sightseeing = require('../models/Sightseeing');
const TourPackage = require('../models/TourPackage');
const User = require('../models/User');
const { BookingInputError, addCosts, costTimes } = require('./pricing');
const { normalisePhone } = require('./phone');
const { getSettings } = require('./settings');
const { rateLimit, clientIp } = require('./rateLimit');

const HOUR_MS = 60 * 60 * 1000;
// Requests sent without an account hold rooms for at most a day, so a stranger can't block
// the calendar for long. The team can still confirm them after that.
const GUEST_HOLD_HOURS = 24;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// When a request stops holding rooms, vehicles and places.
const requestExpiry = async ({ guest = false } = {}) => {
  const { requestHoldHours } = await getSettings();
  const hours = requestHoldHours || 48;
  return new Date(Date.now() + (guest ? Math.min(hours, GUEST_HOLD_HOURS) : hours) * HOUR_MS);
};

// Name, phone and email from someone booking without an account. The email is needed for
// the confirmation, the invoice and the trip reminder.
const guestContact = (input) => {
  const raw = input && typeof input === 'object' ? input : {};
  const name = String(raw.name || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  const phone = normalisePhone(raw.phone);
  const email = String(raw.email || '').trim().toLowerCase();
  if (!name) throw new BookingInputError('Please enter your name.');
  if (!phone) throw new BookingInputError('Please enter a valid phone or WhatsApp number (add the country code if outside India).');
  if (!email) throw new BookingInputError('Please enter your email address, so we can send your booking confirmation.');
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) throw new BookingInputError('That email address does not look right.');
  return { name, phone, email };
};

// The team needs a phone number to confirm. Uses the one sent with the request (and saves it
// to the profile) or the one already on the profile.
const accountContact = async (user, phoneInput) => {
  let phone = user.phone;
  if (phoneInput !== undefined && phoneInput !== null && String(phoneInput).trim() !== '') {
    phone = normalisePhone(phoneInput);
    if (!phone) throw new BookingInputError('Please enter a valid phone number (add the country code if outside India).');
    if (user.phone !== phone) await User.updateOne({ _id: user._id }, { phone });
  }
  if (!phone) throw new BookingInputError('Please add your phone number so we can confirm your booking.');
  return { name: user.name, email: user.email, phone };
};

// What a tour package costs us for this group: the package's own cost per person if set,
// otherwise the stay, vehicle and experiences added up. null when something has no cost.
const tourPackageCost = async (tourPackageId, plan, guests) => {
  const pkg = await TourPackage.findById(tourPackageId).select('+costPerPerson').lean();
  if (!pkg) return null;
  if (typeof pkg.costPerPerson === 'number') return pkg.costPerPerson * guests;

  const [stay, vehicle, activities] = await Promise.all([
    pkg.stayId ? Stay.findById(pkg.stayId).select('+costPerNight').lean() : null,
    pkg.transportationId ? Transportation.findById(pkg.transportationId).select('+costPerDay').lean() : null,
    Sightseeing.find({ _id: { $in: pkg.sightseeingIds || [] } }).select('+costPerPerson').lean()
  ]);
  if (pkg.stayId && !stay) return null;
  const byId = new Map(activities.map((a) => [String(a._id), a]));
  return addCosts([
    stay ? costTimes(stay.costPerNight, plan.nights, plan.rooms) : 0,
    vehicle ? costTimes(vehicle.costPerDay, plan.nights) : 0,
    ...plan.schedule.map((s) => costTimes(byId.get(String(s.sightseeing))?.costPerPerson, guests))
  ]);
};

// Bookings as customers may see them: never with our buying price or private notes.
const forCustomer = (booking) => {
  const data = typeof booking?.toJSON === 'function' ? booking.toJSON() : { ...booking };
  for (const field of ['costTotal', 'adminNotes', 'reminderSentAt', 'expiryNoticeSentAt']) delete data[field];
  return data;
};

// Requests without an account: at most 10 an hour from one connection and 5 a day for one
// phone number. Signed-in customers skip these (they have their own limit).
const guestRequestLimits = [
  rateLimit({
    name: 'guest-request',
    windowMs: HOUR_MS,
    max: 10,
    key: (req) => (req.user ? '' : clientIp(req)),
    message: 'Too many requests from this connection. Please try again in an hour, or call or WhatsApp us.'
  }),
  rateLimit({
    name: 'guest-request-phone',
    windowMs: 24 * HOUR_MS,
    max: 5,
    key: (req) => (req.user ? '' : normalisePhone(req.body?.customer?.phone) || ''),
    message: 'We already have several requests from this number today. Please call or WhatsApp us.'
  })
];

const cleanSpecialRequests = (value) => (typeof value === 'string' ? value.trim().slice(0, 1000) || undefined : undefined);

module.exports = {
  GUEST_HOLD_HOURS,
  EMAIL_PATTERN,
  requestExpiry,
  guestContact,
  accountContact,
  tourPackageCost,
  forCustomer,
  cleanSpecialRequests,
  guestRequestLimits
};
