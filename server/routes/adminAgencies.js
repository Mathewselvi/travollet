const express = require('express');
const mongoose = require('mongoose');
const Agency = require('../models/Agency');
const Transportation = require('../models/Transportation');
const User = require('../models/User');
const { BookingInputError } = require('../utils/pricing');
const { addVehicleCalendarRoutes, vehicleBoard } = require('../utils/vehicleChanges');
const { vehicleCalendars } = require('../utils/availability');
const { indianToday } = require('../utils/dates');
const { normalisePhone } = require('../utils/phone');
const { EMAIL_PATTERN } = require('../utils/bookingRequest');
const { sendAgencyInvite } = require('../utils/ownerEmails');
const { inviteLink, INVITE_DAYS } = require('../utils/invites');
const { rateLimit } = require('../utils/rateLimit');

// Bike rental agencies (Admin → Bike Agencies): who they are, which of our vehicles come from
// them, their login to the owner portal, and the vehicles' calendars. Part of routes/admin.js,
// so everything here is for admins only.

const router = express.Router();

const isId = (value) => mongoose.isValidObjectId(String(value || ''));
const notFound = (res, label) => res.status(404).json({ message: `${label} not found` });
const text = (value, max) => String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, max);

const phoneFrom = (value, label) => {
  const raw = String(value || '').trim();
  if (!raw) return undefined;
  const phone = normalisePhone(raw);
  if (!phone) throw new BookingInputError(`${label} does not look right. Add the country code if outside India.`);
  return phone;
};

// The agency as the admin panel shows it: its vehicles (with how many are free today) and logins.
const agenciesJson = async (agencies) => {
  const ids = agencies.map((a) => a._id);
  const today = indianToday();
  const [vehicles, accounts] = await Promise.all([
    Transportation.find({ agency: { $in: ids } })
      .select('name type images totalQuantity isActive unavailableDates pricePerDay availabilityUpdatedAt availabilityUpdatedBy +costPerDay +agency').sort({ type: 1, name: 1 }).lean(),
    User.find({ role: 'owner', ownedAgency: { $in: ids } }).sort({ name: 1 })
  ]);
  const calendars = await vehicleCalendars(vehicles, today, today);
  return agencies.map((agency) => ({
    _id: agency._id,
    name: agency.name,
    contactName: agency.contactName || '',
    phone: agency.phone || '',
    whatsapp: agency.whatsapp || '',
    location: agency.location || '',
    payoutDetails: agency.payoutDetails || '',
    notes: agency.notes || '',
    vehicles: vehicles.filter((v) => String(v.agency) === String(agency._id)).map((v) => ({
      _id: v._id,
      name: v.name,
      type: v.type,
      image: v.images?.[0],
      isActive: v.isActive,
      total: v.totalQuantity || 1,
      freeToday: calendars[v._id][0].free,
      pricePerDay: v.pricePerDay,
      costPerDay: v.costPerDay,
      availabilityUpdatedAt: v.availabilityUpdatedAt || null,
      availabilityUpdatedBy: v.availabilityUpdatedBy || null
    })),
    accounts: accounts.filter((u) => String(u.ownedAgency) === String(agency._id)).map((u) => ({
      _id: u._id,
      name: u.name,
      email: u.email,
      // They have chosen a password (or signed in with Google) from the invitation.
      active: Boolean(u.password || u.googleId)
    }))
  }));
};

const agencyJson = async (agency) => (await agenciesJson([agency]))[0];

const agencyFields = (body) => {
  const name = text(body.name, 80);
  if (!name) throw new BookingInputError("Enter the agency's name.");
  return {
    name,
    contactName: text(body.contactName, 80) || undefined,
    phone: phoneFrom(body.phone, 'The phone number'),
    whatsapp: phoneFrom(body.whatsapp, 'The WhatsApp number'),
    location: text(body.location, 200) || undefined,
    payoutDetails: text(body.payoutDetails, 300) || undefined,
    notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 1000) || undefined : undefined
  };
};

// The vehicles ticked for the agency; undefined when the request doesn't say.
const vehicleIdsFrom = async (value) => {
  if (value === undefined) return undefined;
  const ids = [...new Set((Array.isArray(value) ? value : []).map(String))];
  if (ids.some((id) => !isId(id)) || await Transportation.countDocuments({ _id: { $in: ids } }) !== ids.length) {
    throw new BookingInputError('One of the vehicles no longer exists.');
  }
  return ids;
};

const assignVehicles = async (agency, ids) => {
  if (!ids) return;
  await Transportation.updateMany({ agency: agency._id, _id: { $nin: ids } }, { $unset: { agency: 1 } });
  await Transportation.updateMany({ _id: { $in: ids } }, { $set: { agency: agency._id } });
};

// Checks the login email before anything is saved. Resolves to { email, user }, or null when
// no login was asked for.
const loginFrom = async (body) => {
  const email = String(body.email || '').trim().toLowerCase();
  if (!email) return null;
  if (!EMAIL_PATTERN.test(email) || email.length > 120) throw new BookingInputError('That email address does not look right.');
  const user = await User.findOne({ email });
  if (user && user.role === 'admin') throw new BookingInputError('That email belongs to an admin.');
  if (user && user.ownedAgency) throw new BookingInputError('That email already signs in for an agency.');
  return { email, user };
};

// Gives someone the agency's panel and emails them a link to choose a password. A customer's
// account becomes a partner's account; a stay owner's account gets the agency as well.
// Resolves to whether the email went out.
const addLogin = async (agency, { email, user }) => {
  const account = user || new User({ name: agency.contactName || agency.name, email, phone: agency.phone });
  if (user && user.role !== 'owner') account.tokenVersion = (user.tokenVersion || 0) + 1;
  account.role = 'owner';
  account.ownedAgency = agency._id;
  await account.save();
  return invite(agency, account);
};

const invite = async (agency, account) => {
  const link = await inviteLink(account);
  return Boolean(link && await sendAgencyInvite(account, link, agency));
};

// Takes the agency's panel away from a login. Someone who also owns a stay keeps that part.
const removeLogin = async (user) => {
  user.ownedAgency = undefined;
  if (!user.ownedStays.length) {
    user.role = 'user';
    user.tokenVersion = (user.tokenVersion || 0) + 1;
  }
  await user.save();
};

const agencyOr404 = async (req, res) => {
  const agency = isId(req.params.id) ? await Agency.findById(req.params.id) : null;
  if (!agency) notFound(res, 'Agency');
  return agency;
};

const inviteLimit = rateLimit({ name: 'owner-invite', windowMs: 15 * 60 * 1000, max: 10, key: (req) => String(req.user._id) });

router.get('/agencies', async (req, res) => {
  res.json(await agenciesJson(await Agency.find().sort({ name: 1 })));
});

router.post('/agencies', async (req, res) => {
  const fields = agencyFields(req.body);
  const vehicles = await vehicleIdsFrom(req.body.vehicles);
  const login = await loginFrom(req.body);
  const agency = await Agency.create(fields);
  await assignVehicles(agency, vehicles);
  const emailed = login ? await addLogin(agency, login) : false;
  let message = 'Agency added.';
  if (login) message += emailed ? ` ${login.email} has been sent a link to choose a password.` : ' The invitation email could not be sent: try "Send Invitation" again.';
  res.status(201).json({ message, emailed, agency: await agencyJson(agency) });
});

router.put('/agencies/:id', async (req, res) => {
  const agency = await agencyOr404(req, res);
  if (!agency) return;
  const fields = agencyFields(req.body);
  const vehicles = await vehicleIdsFrom(req.body.vehicles);
  agency.set(fields);
  await agency.save();
  await assignVehicles(agency, vehicles);
  res.json({ message: 'Agency updated', agency: await agencyJson(agency) });
});

// Its vehicles stay on the website without an agency; its logins lose the panel.
router.delete('/agencies/:id', async (req, res) => {
  const agency = await agencyOr404(req, res);
  if (!agency) return;
  for (const user of await User.find({ ownedAgency: agency._id })) await removeLogin(user);
  await Transportation.updateMany({ agency: agency._id }, { $unset: { agency: 1 } });
  await agency.deleteOne();
  res.json({ message: `${agency.name} was removed. Its vehicles are still on the website: hide the ones you no longer have in Transport.` });
});

// A login for the agency's panel: { email }.
router.post('/agencies/:id/logins', inviteLimit, async (req, res) => {
  const agency = await agencyOr404(req, res);
  if (!agency) return;
  const login = await loginFrom(req.body);
  if (!login) throw new BookingInputError("Enter the agency's email address: the invitation goes there.");
  const emailed = await addLogin(agency, login);
  res.status(201).json({
    message: emailed ? `${login.email} has been sent a link to choose a password.` : 'Login added, but the invitation email could not be sent. Try "Send Invitation" again.',
    emailed,
    agency: await agencyJson(agency)
  });
});

const loginOr404 = async (req, res) => {
  const agency = await agencyOr404(req, res);
  if (!agency) return {};
  const user = isId(req.params.userId) ? await User.findOne({ _id: req.params.userId, role: 'owner', ownedAgency: agency._id }) : null;
  if (!user) {
    notFound(res, 'Login');
    return {};
  }
  return { agency, user };
};

router.post('/agencies/:id/logins/:userId/invite', inviteLimit, async (req, res) => {
  const { agency, user } = await loginOr404(req, res);
  if (!user) return;
  if (!await invite(agency, user)) return res.status(502).json({ message: 'The invitation could not be sent. Check the email settings in Admin → Settings.' });
  res.json({ message: `Invitation sent to ${user.email}. The link works for ${INVITE_DAYS} days.` });
});

router.delete('/agencies/:id/logins/:userId', async (req, res) => {
  const { user } = await loginOr404(req, res);
  if (!user) return;
  await removeLogin(user);
  res.json({ message: `${user.email} can no longer open the agency's panel.` });
});

// ---------------------------------------------------------------------------------------
// Vehicle calendars: how many are free each day, the agency's own bookings and ours.
// ---------------------------------------------------------------------------------------

// Two weeks of every vehicle side by side, with whose each one is: ?from=YYYY-MM-DD.
router.get('/vehicle-board', async (req, res) => {
  const vehicles = await Transportation.find({ isActive: true }).select('+agency').populate('agency', 'name whatsapp phone').sort({ type: 1, name: 1 }).lean();
  const board = await vehicleBoard(vehicles, req.query.from);
  const agencyOf = new Map(vehicles.map((v) => [String(v._id), v.agency]));
  res.json({
    ...board,
    vehicles: board.vehicles.map((v) => {
      const agency = agencyOf.get(String(v._id));
      return { ...v, agency: agency ? { _id: agency._id, name: agency.name, phone: agency.whatsapp || agency.phone || '' } : null };
    })
  });
});

addVehicleCalendarRoutes(router, '/transportation', {
  load: async (req, res) => {
    const vehicle = isId(req.params.id) ? await Transportation.findById(req.params.id).lean() : null;
    if (!vehicle) notFound(res, 'Vehicle');
    return vehicle;
  },
  by: 'admin'
});

module.exports = router;
