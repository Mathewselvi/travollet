// End-to-end tests for the Travollet API against a throwaway in-memory MongoDB.
// Emails are captured, never sent; your real .env and database are never used.
// Run with: npm test   (the first run downloads a MongoDB binary, about 100 MB)
const path = require('path');
const assert = require('assert/strict');

const SERVER = path.resolve(__dirname, '..');

Object.assign(process.env, {
  JWT_SECRET: 'test-secret-only-for-this-run', PORT: '0', NODE_ENV: 'test',
  GOOGLE_CLIENT_ID: '  test-client-id.apps.googleusercontent.com\n', GOOGLE_CLIENT_SECRET: 'x',
  RAZORPAY_KEY_ID: '', RAZORPAY_KEY_SECRET: '',
  SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'noreply@test.invalid', SMTP_PASS: 'x',
  ADMIN_EMAIL: 'admin-inbox@test.invalid', CLIENT_URL: 'https://example-site.test',
  CLOUDINARY_CLOUD_NAME: 'democloud', CLOUDINARY_API_KEY: '123', CLOUDINARY_API_SECRET: 'abc'
});

const sent = [];
let emailRefused = false;
const emailPath = require.resolve(path.join(SERVER, 'utils/emailService.js'));
const record = async (to, subject, html, options = {}) => {
  sent.push({ to, subject, html, replyTo: options.replyTo, bcc: options.bcc || [], attachments: options.attachments || [] });
  return {};
};
require.cache[emailPath] = { id: emailPath, filename: emailPath, loaded: true, exports: {
  sendEmail: record,
  deliverEmail: async (...args) => {
    if (emailRefused) throw new Error('Invalid login: 535-5.7.8 Username and Password not accepted.');
    return record(...args);
  },
  emailStatus: () => ({ configured: true, from: 'noreply@test.invalid' })
} };
// Google's ID tokens are played by "test-google:<email>:<google id>[:unverified]". As with the
// real check, a token meant for another app (another audience) is refused.
require('google-auth-library').OAuth2Client.prototype.verifyIdToken = async ({ idToken, audience }) => {
  const [kind, email, sub, flag] = String(idToken).split(':');
  if (kind !== 'test-google' || audience !== 'test-client-id.apps.googleusercontent.com') throw new Error('Wrong recipient, payload audience != requiredAudience');
  return { getPayload: () => ({ email, sub, email_verified: flag !== 'unverified', name: email.split('@')[0] }) };
};
// Cloudinary deletes are recorded too, so the tests never call the real service.
const destroyed = [];
require('cloudinary').v2.uploader.destroy = async (publicId, options = {}) => { destroyed.push(options.resource_type === 'video' ? `video:${publicId}` : publicId); return { result: 'ok' }; };

const { MongoMemoryServer } = require('mongodb-memory-server');
const jwt = require('jsonwebtoken');

let passed = 0; let failed = 0;
const test = async (name, fn) => {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failed++; console.log(`  ✗ ${name}\n      ${e.message.split('\n').join('\n      ')}`); }
};
const linkFrom = (email, kind) => (email.html.match(new RegExp(`https://example-site\\.test/${kind}/([a-f0-9]{64})`)) || [])[1];
const DAY = 86400000;
const day = (n) => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); return new Date(d.getTime() + n * DAY).toISOString().slice(0, 10); };

(async () => {
  const mongo = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongo.getUri('travollet_test');
  const app = require(path.join(SERVER, 'index.js'));
  const srv = require('http').createServer(app).listen(0);
  const base = `http://127.0.0.1:${srv.address().port}/api`;

  const call = async (method, url, body, token, raw) => {
    const res = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: raw !== undefined ? raw : (body === undefined ? undefined : JSON.stringify(body)),
    });
    let data = null; try { data = await res.json(); } catch { /* not json */ }
    return { status: res.status, data, headers: res.headers };
  };
  await call('GET', '/health');

  const M = (n) => require(path.join(SERVER, `models/${n}`));
  const [Stay, Transportation, Sightseeing, AirportTransfer, TourPackage, User, Package, Destination, Settings, Message] =
    ['Stay', 'Transportation', 'Sightseeing', 'AirportTransfer', 'TourPackage', 'User', 'Package', 'Destination', 'Settings', 'Message'].map(M);

  const stay = await Stay.create({ name: 'Tea Valley Homestay', category: 'premium', pricePerNight: 2500, maxOccupancy: 2, location: 'Chithirapuram', totalRooms: 3 });
  await Stay.create({ name: 'Budget Inn', category: 'basic', pricePerNight: 1200, maxOccupancy: 4, location: 'Munnar town', totalRooms: 2 });
  const cab = await Transportation.create({ type: 'cab_with_driver', name: 'Sedan with driver', pricePerDay: 3000, totalQuantity: 1 });
  const jeep = await Sightseeing.create({ name: 'Kolukkumalai Sunrise Jeep', pricePerPerson: 1200, duration: '4 hours', description: 'Sunrise', location: 'Kolukkumalai, Suryanelli', maxSlotsPerDay: 5 });
  const tea = await Sightseeing.create({ name: 'Tea Museum Visit', pricePerPerson: 200, duration: '2 hours', description: 'Tea', location: 'Munnar town' });
  await AirportTransfer.create({ vehicleType: 'Innova', price: 4500, maxPassengers: 7 });
  const tour = await TourPackage.create({ title: 'Munnar Couple Escape', description: 'x', price: 6000, image: 'https://x.test/a.jpg', stayId: stay._id, sightseeingIds: [tea._id], duration: { days: 3, nights: 2 }, suitableFor: ['couple'] });
  const familyTour = await TourPackage.create({ title: 'Family Tea Trails', description: 'x', price: 5000, image: 'https://x.test/b.jpg', stayId: stay._id, duration: { days: 2, nights: 1 }, suitableFor: ['family'] });
  const dest = await Destination.create({ name: 'Kolukkumalai', description: 'Highest tea estate', location: 'Suryanelli', images: ['https://x.test/k.jpg'] });
  await User.create({ name: 'Owner', email: 'owner@test.invalid', password: 'owner-password-123', role: 'admin', emailVerified: true });

  console.log('\nAccounts');
  let asha; let ashaToken;
  await test('register: ignores role, normalises phone, sends a confirmation email', async () => {
    sent.length = 0;
    const r = await call('POST', '/auth/register', { name: ' Asha  K ', email: 'Asha@Test.invalid', password: 'secret123', phone: '098470 12345', role: 'admin' });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.equal(r.data.user.role, 'user');
    assert.equal(r.data.user.name, 'Asha K');
    assert.equal(r.data.user.phone, '+919847012345');
    assert.equal(r.data.user.emailVerified, false);
    assert.ok(linkFrom(sent[0], 'verify-email'), 'verification link');
    asha = r.data.user; ashaToken = r.data.token;
  });
  await test('register: rejects short password, bad email, bad phone, duplicate', async () => {
    assert.equal((await call('POST', '/auth/register', { name: 'x', email: 'x@test.invalid', password: 'short' })).status, 400);
    assert.equal((await call('POST', '/auth/register', { name: 'x', email: 'not-an-email', password: 'longenough1' })).status, 400);
    assert.equal((await call('POST', '/auth/register', { name: 'x', email: 'y@test.invalid', password: 'longenough1', phone: '123' })).status, 400);
    assert.equal((await call('POST', '/auth/register', { name: 'x', email: 'asha@test.invalid', password: 'longenough1' })).status, 400);
  });
  await test('verify email link confirms the address', async () => {
    const r = await call('POST', '/auth/verify-email', { token: linkFrom(sent[0], 'verify-email') });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal((await User.findOne({ email: 'asha@test.invalid' })).emailVerified, true);
    assert.equal((await call('POST', '/auth/verify-email', { token: 'f'.repeat(64) })).status, 400);
  });
  await test('login: any email casing works; wrong password and operator objects fail', async () => {
    assert.equal((await call('POST', '/auth/login', { email: ' ASHA@test.invalid ', password: 'secret123' })).status, 200);
    assert.equal((await call('POST', '/auth/login', { email: 'asha@test.invalid', password: 'nope' })).status, 400);
    assert.equal((await call('POST', '/auth/login', { email: { $gt: '' }, password: 'owner-password-123' })).status, 400);
  });
  await test('login is rate limited per email (11th attempt in 15 min → 429)', async () => {
    let last;
    for (let i = 0; i < 11; i++) last = await call('POST', '/auth/login', { email: 'victim@test.invalid', password: `guess${i}` });
    assert.equal(last.status, 429);
    assert.ok(last.headers.get('retry-after'));
  });
  await test('forgot password: same answer for unknown emails; reset link logs in and signs out old sessions', async () => {
    sent.length = 0;
    const unknown = await call('POST', '/auth/forgot-password', { email: 'nobody@test.invalid' });
    const known = await call('POST', '/auth/forgot-password', { email: 'asha@test.invalid' });
    assert.equal(unknown.status, 200); assert.equal(known.status, 200);
    assert.equal(unknown.data.message, known.data.message);
    assert.equal(sent.length, 1);
    const token = linkFrom(sent[0], 'reset-password');
    assert.ok(token);
    const reset = await call('POST', '/auth/reset-password', { token, password: 'brand-new-pass' });
    assert.equal(reset.status, 200, JSON.stringify(reset.data));
    assert.equal((await call('GET', '/auth/profile', undefined, ashaToken)).status, 401, 'old session revoked');
    assert.equal((await call('POST', '/auth/reset-password', { token, password: 'another-pass-1' })).status, 400, 'link is single-use');
    ashaToken = reset.data.token;
    assert.equal((await call('GET', '/auth/profile', undefined, ashaToken)).status, 200);
  });
  await test('change password needs the current one and returns a fresh session', async () => {
    assert.equal((await call('PUT', '/auth/password', { currentPassword: 'wrong', newPassword: 'newer-pass-123' }, ashaToken)).status, 400);
    const r = await call('PUT', '/auth/password', { currentPassword: 'brand-new-pass', newPassword: 'newer-pass-123' }, ashaToken);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal((await call('GET', '/auth/profile', undefined, ashaToken)).status, 401);
    ashaToken = r.data.token;
  });
  await test('profile: phone validated and normalised', async () => {
    assert.equal((await call('PUT', '/auth/profile', { phone: '12' }, ashaToken)).status, 400);
    const r = await call('PUT', '/auth/profile', { phone: '+44 7700 900123', name: 'Asha Kumar' }, ashaToken);
    assert.equal(r.data.user.phone, '+447700900123');
    await call('PUT', '/auth/profile', { phone: '' }, ashaToken);
  });
  await test('google: tokens that are not our ID tokens are rejected', async () => {
    assert.equal((await call('POST', '/auth/google', { credential: 'ya29.some-access-token' })).status, 400);
    assert.equal((await call('POST', '/auth/google', { token: 'whatever' })).status, 400);
  });
  await test('the website gets the Google client ID from the API, without stray spaces', async () => {
    assert.equal((await call('GET', '/settings')).data.googleClientId, 'test-client-id.apps.googleusercontent.com');
  });
  await test('google: a new Google account becomes a confirmed customer and can sign in again', async () => {
    const first = await call('POST', '/auth/google', { credential: 'test-google:meena@test.invalid:g-meena' });
    assert.equal(first.status, 200, JSON.stringify(first.data));
    assert.deepEqual([first.data.user.role, first.data.user.emailVerified, first.data.user.hasPassword, first.data.user.adminInvite], ['user', true, false, false]);
    const again = await call('POST', '/auth/google', { credential: 'test-google:Meena@Test.invalid:g-meena' });
    assert.equal(again.data.user.id, first.data.user.id);
    assert.equal((await call('POST', '/auth/google', { credential: 'test-google:meena@test.invalid:g-someone-else' })).status, 400, 'another Google account with the same email');
    assert.equal((await call('POST', '/auth/google', { credential: 'test-google:new@test.invalid:g-new:unverified' })).status, 400, 'unconfirmed Google email');
  });
  await test('google: a Google-only account adds a password without a current one, then signs in with it', async () => {
    const g = await call('POST', '/auth/google', { credential: 'test-google:meena@test.invalid:g-meena' });
    assert.equal((await call('POST', '/auth/login', { email: 'meena@test.invalid', password: 'anything-at-all' })).status, 400);
    const r = await call('PUT', '/auth/password', { newPassword: 'meena-pass-123' }, g.data.token);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.user.hasPassword, true);
    assert.equal((await call('POST', '/auth/login', { email: 'meena@test.invalid', password: 'meena-pass-123' })).status, 200);
  });

  console.log('\nAdmin email address (ADMIN_EMAIL)');
  await M('RateLimit').deleteMany({});
  const adminInbox = process.env.ADMIN_EMAIL;
  process.env.ADMIN_EMAIL = `${adminInbox}, Boss@Test.invalid,team@test.invalid `;
  let strangerToken;
  await test('signing up with an admin address does not open the admin panel, even once the address is confirmed', async () => {
    sent.length = 0;
    const r = await call('POST', '/auth/register', { name: 'Stranger', email: 'boss@test.invalid', password: 'stranger-pass-1' });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.deepEqual([r.data.user.role, r.data.user.adminInvite], ['user', true]);
    // The real owner clicks the confirmation link that the stranger's sign-up sent them.
    assert.equal((await call('POST', '/auth/verify-email', { token: linkFrom(sent[0], 'verify-email') })).status, 200);
    const login = await call('POST', '/auth/login', { email: 'boss@test.invalid', password: 'stranger-pass-1' });
    assert.equal(login.data.user.role, 'user');
    assert.equal((await call('GET', '/admin/dashboard', undefined, login.data.token)).status, 403);
    strangerToken = login.data.token;
  });
  await test('the owner signs in with Google: admin, and the stranger\'s password and session stop working', async () => {
    const g = await call('POST', '/auth/google', { credential: 'test-google:boss@test.invalid:g-boss' });
    assert.equal(g.status, 200, JSON.stringify(g.data));
    assert.deepEqual([g.data.user.role, g.data.user.hasPassword, g.data.user.adminInvite], ['admin', false, false]);
    assert.equal((await call('GET', '/admin/dashboard', undefined, g.data.token)).status, 200);
    assert.equal((await call('GET', '/auth/profile', undefined, strangerToken)).status, 401);
    assert.equal((await call('POST', '/auth/login', { email: 'boss@test.invalid', password: 'stranger-pass-1' })).status, 400);
    const added = await call('PUT', '/auth/password', { newPassword: 'owner-chosen-pass' }, g.data.token);
    assert.equal(added.data.user.role, 'admin');
    assert.equal((await call('POST', '/auth/login', { email: 'boss@test.invalid', password: 'owner-chosen-pass' })).data.user.role, 'admin');
  });
  await test('a first Google sign-in with an admin address opens the admin panel straight away', async () => {
    const g = await call('POST', '/auth/google', { credential: `test-google:${adminInbox}:g-inbox` });
    assert.equal(g.data.user.role, 'admin');
    assert.equal(g.data.user.email, adminInbox);
  });
  await test('a password reset link makes an admin address an admin; signing in with the password alone does not', async () => {
    sent.length = 0;
    const r = await call('POST', '/auth/register', { name: 'Team', email: 'team@test.invalid', password: 'team-pass-123' });
    await call('POST', '/auth/verify-email', { token: linkFrom(sent[0], 'verify-email') });
    assert.equal((await call('POST', '/auth/login', { email: 'team@test.invalid', password: 'team-pass-123' })).data.user.role, 'user');
    sent.length = 0;
    await call('POST', '/auth/forgot-password', { email: 'team@test.invalid' });
    const reset = await call('POST', '/auth/reset-password', { token: linkFrom(sent[0], 'reset-password'), password: 'team-pass-456' });
    assert.equal(reset.data.user.role, 'admin');
    assert.equal((await call('GET', '/auth/profile', undefined, r.data.token)).status, 401, 'sessions from before the reset end');
    assert.equal((await call('POST', '/auth/login', { email: 'team@test.invalid', password: 'team-pass-456' })).data.user.role, 'admin');
  });
  await test('Google sign-ins with addresses not in ADMIN_EMAIL stay customers', async () => {
    assert.equal((await call('POST', '/auth/google', { credential: 'test-google:boss@test.invalid.evil:g-evil' })).data.user.role, 'user');
  });
  process.env.ADMIN_EMAIL = adminInbox;
  await test('tokens signed with the old public secret are rejected', async () => {
    const owner = await User.findOne({ role: 'admin' });
    assert.equal((await call('GET', '/admin/packages', undefined, jwt.sign({ userId: owner._id, role: 'admin' }, 'travollet_secret_key'))).status, 401);
  });
  const ravi = await call('POST', '/auth/register', { name: 'Ravi', email: 'ravi@test.invalid', password: 'secret123', phone: '9447000000' });
  const raviToken = ravi.data.token;
  const adminToken = (await call('POST', '/auth/login', { email: 'owner@test.invalid', password: 'owner-password-123' })).data.token;

  console.log('\nCatalog');
  await test('stay categories give honest "from" prices', async () => {
    const r = await call('GET', '/user/stay-categories');
    assert.deepEqual(r.data.map((c) => [c.category, c.count, c.minPrice]), [['basic', 1, 1200], ['premium', 1, 2500], ['luxury', 0, null]]);
  });
  await test('stays list knows rooms needed for a group of 5', async () => {
    const r = await call('GET', `/user/stays/all?checkIn=${day(10)}&checkOut=${day(12)}&guests=5`);
    const tv = r.data.find((s) => s.name === 'Tea Valley Homestay');
    assert.equal(tv.roomsNeeded, 3); assert.equal(tv.freeRooms, 3);
  });
  await test('experiences list shows days with room left', async () => {
    const r = await call('GET', `/user/sightseeing?checkIn=${day(10)}&checkOut=${day(12)}&guests=2`);
    assert.deepEqual(r.data.find((a) => a.name.startsWith('Kolukkumalai')).availableDays, [day(10), day(11), day(12)]);
  });
  await test('destination page lists experiences that happen there', async () => {
    const r = await call('GET', `/user/destinations/${dest._id}`);
    assert.equal(r.status, 200);
    assert.deepEqual(r.data.experiences.map((e) => e.name), ['Kolukkumalai Sunrise Jeep']);
    assert.equal((await call('GET', '/user/destinations/not-an-id')).status, 404);
  });
  await test('price preview: rooms worked out from group size; too few rooms rejected', async () => {
    const r = await call('POST', '/user/calculate-price', { stayId: stay._id, numberOfPeople: 3, checkInDate: day(10), checkOutDate: day(12) });
    assert.equal(r.data.numberOfRooms, 2);
    assert.equal(r.data.pricing.stayTotal, 2500 * 2 * 2);
    assert.equal((await call('POST', '/user/calculate-price', { stayId: stay._id, numberOfPeople: 3, numberOfRooms: 1, checkInDate: day(10), checkOutDate: day(12) })).status, 400);
  });

  console.log('\nCustom trip');
  let draftId;
  await test('create: needs pickup/drop time when a transfer is chosen', async () => {
    const r = await call('POST', '/packages/create', { stayId: stay._id, numberOfPeople: 2, checkInDate: day(10), checkOutDate: day(12), airportPickup: true, airportTransferDetails: { vehicles: [{ vehicleType: 'Innova', count: 1 }] } }, raviToken);
    assert.equal(r.status, 400);
    assert.match(r.data.message, /pickup or drop time/);
  });
  await test('create: activity day kept, prices from the database', async () => {
    const r = await call('POST', '/packages/create', {
      stayId: stay._id, transportationId: cab._id, numberOfPeople: 2, checkInDate: day(10), checkOutDate: day(12),
      sightseeingSchedule: [{ sightseeing: jeep._id, date: day(11) }],
      airportPickup: true, airportTransferDetails: { vehicles: [{ vehicleType: 'Innova', count: 1, price: 1 }], pickupPoint: 'Kochi Airport', arrivalTime: `${day(10)}T09:30:00.000Z` },
      pricing: { grandTotal: 1 }, status: 'confirmed'
    }, raviToken);
    assert.equal(r.status, 201, JSON.stringify(r.data));
    const p = r.data.package;
    draftId = p._id;
    assert.equal(p.status, 'draft');
    assert.equal(p.sightseeingSchedule[0].date.slice(0, 10), day(11));
    assert.equal(p.pricing.grandTotal, 5000 + 6000 + 2400 + 4500);
    assert.equal(p.airportTransferDetails.pickupPoint, 'Kochi Airport');
  });
  await test('sending the request needs a phone; it then holds rooms for 48h and emails both sides', async () => {
    await User.updateOne({ email: 'ravi@test.invalid' }, { $unset: { phone: 1 } });
    const noPhone = await call('PUT', `/packages/${draftId}/book`, {}, raviToken);
    assert.equal(noPhone.status, 400); assert.match(noPhone.data.message, /phone/);
    sent.length = 0;
    const r = await call('PUT', `/packages/${draftId}/book`, { phone: '9447000000' }, raviToken);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const saved = await Package.findById(draftId);
    assert.equal(saved.status, 'booked');
    assert.equal(saved.customer.phone, '+919447000000');
    const hours = (saved.requestExpiresAt - Date.now()) / 3600000;
    assert.ok(hours > 47 && hours <= 48, `hold ${hours}h`);
    assert.equal((await User.findOne({ email: 'ravi@test.invalid' })).phone, '+919447000000');
    assert.equal(sent.length, 2);
    assert.match(sent[1].html, /wa\.me\/919447000000/);
    assert.match(sent[1].html, /Kolukkumalai Sunrise Jeep \(/);
  });
  await test('activity capacity is per day (5 places: 2 taken, 4 more refused on that day only)', async () => {
    const sameDay = await call('POST', '/packages/create', { stayId: stay._id, numberOfPeople: 4, checkInDate: day(10), checkOutDate: day(12), sightseeingSchedule: [{ sightseeing: jeep._id, date: day(11) }] }, ashaToken);
    assert.equal(sameDay.status, 400); assert.match(sameDay.data.message, /only 3 places left/);
    const otherDay = await call('POST', '/packages/create', { stayId: stay._id, numberOfPeople: 4, checkInDate: day(10), checkOutDate: day(12), sightseeingSchedule: [{ sightseeing: jeep._id, date: day(12) }] }, ashaToken);
    assert.equal(otherDay.status, 201, JSON.stringify(otherDay.data));
  });
  await test('rooms are counted per night across overlapping requests', async () => {
    // Ravi's request holds 1 room (day 10-12) and Asha's draft holds none. 3 rooms total.
    const a = await call('POST', '/packages/create', { stayId: stay._id, numberOfPeople: 4, checkInDate: day(11), checkOutDate: day(13) }, ashaToken);
    assert.equal(a.status, 201, JSON.stringify(a.data));
    assert.equal((await call('PUT', `/packages/${a.data.package._id}/book`, { phone: '9847012345' }, ashaToken)).status, 200);
    const b = await call('POST', '/packages/create', { stayId: stay._id, numberOfPeople: 4, checkInDate: day(10), checkOutDate: day(12) }, ashaToken);
    assert.equal(b.status, 400); assert.match(b.data.message, /No rooms available/);
    const c = await call('POST', '/packages/create', { stayId: stay._id, numberOfPeople: 4, checkInDate: day(13), checkOutDate: day(14) }, ashaToken);
    assert.equal(c.status, 201, 'the night after is free');
  });
  await test('an expired request stops holding rooms; confirming it later re-checks', async () => {
    // Night 11 has Asha's 2-room request + Ravi's 1-room request = all 3 rooms.
    const blocked = await call('POST', '/packages/create', { stayId: stay._id, numberOfPeople: 2, checkInDate: day(11), checkOutDate: day(12) }, ashaToken);
    assert.equal(blocked.status, 400, 'full while the request is active');
    await Package.updateOne({ _id: draftId }, { requestExpiresAt: new Date(Date.now() - 1000) });
    const taker = await call('POST', '/packages/create', { stayId: stay._id, numberOfPeople: 2, checkInDate: day(11), checkOutDate: day(12) }, ashaToken);
    assert.equal(taker.status, 201, JSON.stringify(taker.data));
    assert.equal((await call('PUT', `/packages/${taker.data.package._id}/book`, {}, ashaToken)).status, 200);
    const confirm = await call('PUT', `/admin/packages/${draftId}/status`, { status: 'confirmed' }, adminToken);
    assert.equal(confirm.status, 409, JSON.stringify(confirm.data)); assert.equal(confirm.data.canForce, true);
    const forced = await call('PUT', `/admin/packages/${draftId}/status`, { status: 'confirmed', force: true }, adminToken);
    assert.equal(forced.status, 200);
    assert.equal(forced.data.package.requestExpiresAt, undefined);
  });
  await test('requests from the old website (no hold time) count as expired, hold no rooms and can still be confirmed', async () => {
    const before = (await call('GET', '/admin/dashboard', undefined, adminToken)).data;
    const raviId = (await User.findOne({ email: 'ravi@test.invalid' }))._id;
    const longAgo = new Date(Date.now() - 300 * DAY);
    // Shaped like the old site saved them: no hold time, no customer snapshot, Razorpay fields.
    const oldRequest = (checkIn, checkOut) => ({
      userId: raviId, stayId: stay._id, sightseeingIds: [], numberOfPeople: 2, numberOfDays: 1,
      checkInDate: new Date(checkIn), checkOutDate: new Date(checkOut),
      pricing: { stayTotal: 2500, transportationTotal: 0, sightseeingTotal: 0, airportTransfer: 0, grandTotal: 2500 },
      status: 'booked', paymentStatus: 'pending', razorpayOrderId: 'order_old', createdAt: longAgo, updatedAt: longAgo
    });
    // Three upcoming requests that would fill all 3 rooms, and one for a trip long past.
    const { insertedIds } = await Package.collection.insertMany([
      oldRequest(day(45), day(46)), oldRequest(day(45), day(46)), oldRequest(day(45), day(46)), oldRequest(day(-300), day(-299))
    ]);
    const after = (await call('GET', '/admin/dashboard', undefined, adminToken)).data;
    assert.equal(after.pendingRequests, before.pendingRequests, 'not counted as new requests');
    assert.equal(after.expiredRequests, before.expiredRequests + 3, 'only the upcoming ones need attention');
    const group = await call('POST', '/packages/create', { stayId: stay._id, numberOfPeople: 6, checkInDate: day(45), checkOutDate: day(46) }, ashaToken);
    assert.equal(group.status, 201, `all 3 rooms are free: ${JSON.stringify(group.data)}`);
    assert.equal((await call('DELETE', `/packages/${group.data.package._id}`, undefined, ashaToken)).status, 200);
    sent.length = 0;
    const confirm = await call('PUT', `/admin/packages/${insertedIds[0]}/status`, { status: 'confirmed' }, adminToken);
    assert.equal(confirm.status, 200, JSON.stringify(confirm.data));
    assert.ok(sent.some((e) => e.to === 'ravi@test.invalid'), 'customer gets the confirmation email');
  });
  await test('status rules: completed bookings cannot be re-confirmed', async () => {
    assert.equal((await call('PUT', `/admin/packages/${draftId}/status`, { status: 'completed' }, adminToken)).status, 200);
    assert.equal((await call('PUT', `/admin/packages/${draftId}/status`, { status: 'confirmed' }, adminToken)).status, 400);
  });
  await test('customers can remove only unsent or cancelled bookings', async () => {
    assert.equal((await call('DELETE', `/packages/${draftId}`, undefined, raviToken)).status, 400);
    const d = await call('POST', '/packages/create', { stayId: stay._id, numberOfPeople: 1, checkInDate: day(20), checkOutDate: day(21) }, raviToken);
    assert.equal((await call('DELETE', `/packages/${d.data.package._id}`, undefined, raviToken)).status, 200);
  });

  console.log('\nTour packages');
  await test('planner list: totals, availability and group matches first', async () => {
    const r = await call('GET', `/tour-packages?checkIn=${day(30)}&guests=2&for=family`);
    assert.equal(r.data[0].title, 'Family Tea Trails');
    assert.equal(r.data[0].totalPrice, 10000);
    assert.equal(r.data[0].availability.available, true);
  });
  await test('availability endpoint and booking (rooms from group size, 2 nights for 3D/2N)', async () => {
    const a = await call('GET', `/tour-packages/${tour._id}/availability?checkIn=${day(30)}&guests=4`);
    assert.equal(a.data.rooms, 2); assert.equal(a.data.totalPrice, 24000);
    sent.length = 0;
    const r = await call('POST', `/tour-packages/${tour._id}/book`, { checkInDate: day(30), numberOfPeople: 4, phone: '9847012345' }, ashaToken);
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.equal(r.data.numberOfRooms, 2);
    assert.equal((new Date(r.data.checkOutDate) - new Date(r.data.checkInDate)) / DAY, 2);
    assert.equal(r.data.sightseeingSchedule[0].date.slice(0, 10), day(31));
    assert.equal(sent.length, 2);
  });
  await test('tour package booking rejects bad input', async () => {
    assert.equal((await call('POST', `/tour-packages/${tour._id}/book`, { checkInDate: day(30), numberOfPeople: 'abc', phone: '9847012345' }, ashaToken)).status, 400);
    assert.equal((await call('POST', `/tour-packages/${tour._id}/book`, { checkInDate: day(-3), numberOfPeople: 2, phone: '9847012345' }, ashaToken)).status, 400);
    assert.equal((await call('GET', '/tour-packages/not-an-id')).status, 404);
  });

  console.log('\nAdmin');
  await test('catalog CRUD ignores unknown fields and validates values', async () => {
    const r = await call('POST', '/admin/stays', { name: 'Hill View', category: 'luxury', pricePerNight: 6000, maxOccupancy: 2, location: 'Pothamedu', role: 'x', _id: '000000000000000000000000' }, adminToken);
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.notEqual(r.data.item._id, '000000000000000000000000');
    assert.equal((await call('PUT', `/admin/stays/${r.data.item._id}`, { category: 'gold' }, adminToken)).status, 400);
    assert.equal((await call('DELETE', `/admin/stays/${r.data.item._id}`, undefined, adminToken)).data.message, 'Stay deleted');
  });
  await test('deleting a stay that bookings use hides it instead', async () => {
    const r = await call('DELETE', `/admin/stays/${stay._id}`, undefined, adminToken);
    assert.equal(r.data.softDeleted, true);
    assert.equal((await Stay.findById(stay._id)).isActive, false);
    await Stay.updateOne({ _id: stay._id }, { isActive: true });
  });
  await test('customers cannot use admin routes', async () => {
    assert.equal((await call('GET', '/admin/packages', undefined, ashaToken)).status, 403);
  });
  await test('mark paid records the date; dashboard counts it', async () => {
    const r = await call('PUT', `/admin/packages/${draftId}/payment-status`, { paymentStatus: 'paid' }, adminToken);
    assert.ok(r.data.package.paidAt);
    const d = await call('GET', '/admin/dashboard', undefined, adminToken);
    assert.equal(d.data.paidThisMonth, 17900);
    assert.equal(d.data.settingsComplete, false);
  });
  await test('manual booking: no account needed; 409 when full; force saves it', async () => {
    const body = { customer: { name: 'Walk-in Guest', phone: '9876543210' }, stayId: stay._id, numberOfPeople: 6, checkInDate: day(10), checkOutDate: day(11), status: 'confirmed' };
    const full = await call('POST', '/admin/packages', body, adminToken);
    assert.equal(full.status, 409, JSON.stringify(full.data));
    const forced = await call('POST', '/admin/packages', { ...body, force: true }, adminToken);
    assert.equal(forced.status, 201, JSON.stringify(forced.data));
    assert.equal(forced.data.package.userId, undefined);
    assert.equal(forced.data.package.source, 'admin');
  });
  await test('manual booking with an email links when that customer confirms the email', async () => {
    const r = await call('POST', '/admin/packages', { customer: { name: 'Ravi', phone: '9447000000', email: 'ravi@test.invalid' }, tourPackageId: familyTour._id, numberOfPeople: 2, checkInDate: day(40) }, adminToken);
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.equal(r.data.package.userId, undefined, 'not linked while email unconfirmed');
    sent.length = 0;
    await call('POST', '/auth/resend-verification', {}, raviToken);
    await call('POST', '/auth/verify-email', { token: linkFrom(sent[0], 'verify-email') });
    const mine = await call('GET', '/packages/my-packages', undefined, raviToken);
    assert.ok(mine.data.some((p) => p._id === r.data.package._id), 'linked after confirmation');
  });
  await test('customers cannot cancel a trip that has started', async () => {
    const r = await call('POST', '/admin/packages', { customer: { name: 'Asha', phone: '9847012345', email: 'asha@test.invalid' }, stayId: stay._id, numberOfPeople: 1, checkInDate: day(0), checkOutDate: day(2), status: 'confirmed', force: true }, adminToken);
    assert.equal(r.status, 201);
    const cancel = await call('PUT', `/packages/${r.data.package._id}/cancel`, {}, ashaToken);
    assert.equal(cancel.status, 400); assert.match(cancel.data.message, /already started/);
  });
  await test('early checkout must fall inside the stay', async () => {
    const b = await Package.findOne({ status: 'confirmed', 'customer.name': 'Asha' });
    assert.equal((await call('PUT', `/admin/packages/${b._id}/early-checkout`, { checkOutDate: day(5) }, adminToken)).status, 400);
    const ok = await call('PUT', `/admin/packages/${b._id}/early-checkout`, { checkOutDate: day(1) }, adminToken);
    assert.equal(ok.data.package.status, 'completed');
  });
  await test('upload signature for direct Cloudinary uploads', async () => {
    const r = await call('GET', '/admin/upload-signature', undefined, adminToken);
    assert.equal(r.data.cloudName, 'democloud'); assert.equal(r.data.signature.length, 40);
    assert.equal(r.data.folder, 'travollet_uploads');
  });
  await test('settings: validated, normalised and public', async () => {
    assert.equal((await call('PUT', '/admin/settings', { whatsappNumber: '12' }, adminToken)).status, 400);
    assert.equal((await call('PUT', '/admin/settings', { instagramUrl: 'javascript:alert(1)' }, adminToken)).status, 400);
    const r = await call('PUT', '/admin/settings', { phone: '9447 123 456', whatsappNumber: '9447123456', email: 'Hello@Example.com', requestHoldHours: 24, businessName: '' }, adminToken);
    assert.equal(r.data.settings.whatsappNumber, '+919447123456');
    const pub = await call('GET', '/settings');
    assert.equal(pub.data.email, 'hello@example.com'); assert.equal(pub.data.businessName, 'Travollet'); assert.equal(pub.data.requestHoldHours, 24);
    assert.equal((await call('GET', '/admin/dashboard', undefined, adminToken)).data.settingsComplete, true);
  });
  await test('setup status shows what the server is set up for, without secrets; admins only', async () => {
    const r = await call('GET', '/admin/setup-status', undefined, adminToken);
    assert.deepEqual(r.data, {
      googleSignIn: true, email: true, emailFrom: 'noreply@test.invalid', adminEmails: ['admin-inbox@test.invalid'], websiteUrl: 'https://example-site.test',
      dailyEmails: { secretSet: false, lastRunAt: null, lastResult: null }
    });
    assert.equal((await call('GET', '/admin/setup-status', undefined, raviToken)).status, 403);
    assert.equal((await call('GET', '/admin/dashboard', undefined, adminToken)).data.emailReady, true);
  });
  await test('test email goes to the admin address; a refused Gmail sign-in is explained', async () => {
    sent.length = 0;
    const ok = await call('POST', '/admin/test-email', {}, adminToken);
    assert.equal(ok.status, 200, JSON.stringify(ok.data));
    assert.equal(sent[0].to, 'admin-inbox@test.invalid');
    emailRefused = true;
    const refused = await call('POST', '/admin/test-email', {}, adminToken);
    emailRefused = false;
    assert.equal(refused.status, 502);
    assert.match(refused.data.message, /app password/);
    assert.equal((await call('POST', '/admin/test-email', {}, raviToken)).status, 403);
  });
  await test('new requests use the hold time from settings', async () => {
    const r = await call('POST', `/tour-packages/${familyTour._id}/book`, { checkInDate: day(50), numberOfPeople: 2 }, ashaToken);
    const hours = (new Date(r.data.requestExpiresAt) - Date.now()) / 3600000;
    assert.ok(hours > 23 && hours <= 24, `hold ${hours}h`);
  });
  await test('contact enquiries: public, emailed, managed by admin, rate limited', async () => {
    sent.length = 0;
    const r = await call('POST', '/enquiries', { name: 'Meera', phone: '9000000001', email: 'meera@test.invalid', message: 'Planning a family trip in May', guests: 5 });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.equal(sent[0].to, 'admin-inbox@test.invalid');
    assert.equal(sent[0].replyTo, 'meera@test.invalid', 'Reply answers the customer');
    assert.equal((await call('POST', '/enquiries', { name: 'X', phone: '1', message: 'hello there' })).status, 400);
    const list = await call('GET', '/admin/enquiries', undefined, adminToken);
    assert.equal((await call('PUT', `/admin/enquiries/${list.data[0]._id}`, { status: 'contacted' }, adminToken)).data.enquiry.status, 'contacted');
    let last;
    for (let i = 0; i < 5; i++) last = await call('POST', '/enquiries', { name: 'Spam', phone: '9000000002', message: `hello ${i} there` });
    assert.equal(last.status, 429);
  });
  await test('newsletter: public sign-up without duplicates; admin lists and removes', async () => {
    assert.equal((await call('POST', '/subscribers', { email: 'not-an-email' })).status, 400);
    assert.equal((await call('POST', '/subscribers', { email: ' Reader@Test.invalid ' })).status, 201);
    assert.equal((await call('POST', '/subscribers', { email: 'reader@test.invalid' })).status, 201, 'same answer for a repeat');
    assert.equal((await call('GET', '/admin/subscribers', undefined, ashaToken)).status, 403);
    const list = await call('GET', '/admin/subscribers', undefined, adminToken);
    assert.deepEqual(list.data.map((s) => s.email), ['reader@test.invalid']);
    const removed = await call('DELETE', `/admin/subscribers/${list.data[0]._id}`, undefined, adminToken);
    assert.equal(removed.status, 200); assert.ok(removed.data.message);
    assert.equal((await call('GET', '/admin/subscribers', undefined, adminToken)).data.length, 0);
    assert.equal((await call('DELETE', `/admin/subscribers/${list.data[0]._id}`, undefined, adminToken)).status, 404);
  });
  await test('gallery and site images take uploaded URLs', async () => {
    const g = await call('POST', '/gallery', { images: [{ imageUrl: 'https://res.cloudinary.com/democloud/image/upload/a.jpg', publicId: 'a' }, { imageUrl: 'javascript:x' }], caption: 'Tea' }, adminToken);
    assert.equal(g.status, 201); assert.equal(g.data.images.length, 1);
    assert.equal((await call('DELETE', `/gallery/${g.data.images[0]._id}`, undefined, adminToken)).status, 200);
    assert.deepEqual(destroyed, ['a'], 'photo removed from Cloudinary too');
    assert.equal((await call('POST', '/content/initialize', {}, adminToken)).status, 200);
    assert.equal((await call('PUT', '/content/home_hero_bg', { imageUrl: 'not a url' }, adminToken)).status, 400);
    assert.equal((await call('PUT', '/content/home_hero_bg', { imageUrl: 'https://res.cloudinary.com/democloud/image/upload/h.jpg' }, adminToken)).status, 200);
    assert.equal((await call('POST', '/content/initialize')).status, 401);
  });
  await test('home page video: Cloudinary videos only, replaced and removed (and deleted from Cloudinary)', async () => {
    const sig = await call('GET', '/admin/upload-signature?kind=video', undefined, adminToken);
    assert.equal(sig.data.allowed_formats, 'mp4,mov,webm,m4v');
    assert.equal(sig.data.eager, 'ac_none,c_limit,q_auto,vc_auto,w_1920/mp4|ac_none,c_limit,q_auto,vc_auto,w_1280/mp4', 'the sizes the website plays');
    assert.equal(sig.data.eager_async, true, 'made in the background: the free plan cannot convert big videos on request');
    const { signature, apiKey, cloudName, ...signed } = sig.data;
    assert.equal(signature, require('cloudinary').v2.utils.api_sign_request(signed, 'abc'), 'every setting the browser sends is signed');
    assert.ok(apiKey && cloudName);
    assert.equal((await call('GET', '/admin/upload-signature?kind=video', undefined, ashaToken)).status, 403);

    const clip = (id) => `https://res.cloudinary.com/democloud/video/upload/v17/travollet_uploads/${id}.mp4`;
    const put = (imageUrl, token = adminToken) => call('PUT', '/content/home_hero_video', { imageUrl }, token);
    const stored = async () => (await call('GET', '/content')).data.find((c) => c.key === 'home_hero_video');
    assert.equal((await put('https://res.cloudinary.com/democloud/image/upload/h.jpg')).status, 400, 'a photo is not a video');
    assert.equal((await put('https://example.com/clip.mp4')).status, 400, 'videos only play from Cloudinary');
    assert.equal((await put(clip('first'), ashaToken)).status, 403);
    destroyed.length = 0;
    const first = await put(clip('first'));
    assert.equal(first.status, 200); assert.equal(first.data.section, 'Home Page');
    assert.equal((await stored()).imageUrl, clip('first'));
    assert.equal((await put(clip('second'))).status, 200);
    assert.deepEqual(destroyed, ['video:travollet_uploads/first'], 'the replaced video is deleted from Cloudinary');
    assert.equal((await put(clip('second'))).status, 200);
    assert.equal(destroyed.length, 1, 'saving the same video again deletes nothing');

    assert.equal((await call('DELETE', '/content/home_hero_bg', undefined, adminToken)).status, 400, 'photos are replaced, not removed');
    assert.equal((await call('DELETE', '/content/home_hero_video', undefined, ashaToken)).status, 403);
    const removed = await call('DELETE', '/content/home_hero_video', undefined, adminToken);
    assert.equal(removed.status, 200); assert.ok(removed.data.message);
    assert.deepEqual(destroyed, ['video:travollet_uploads/first', 'video:travollet_uploads/second']);
    assert.equal(await stored(), undefined, 'the home page shows its photo again');
    assert.equal((await call('DELETE', '/content/home_hero_video', undefined, adminToken)).status, 404);

    await put('https://res.cloudinary.com/othercloud/video/upload/v1/travollet_uploads/theirs.mp4');
    await call('DELETE', '/content/home_hero_video', undefined, adminToken);
    assert.equal(destroyed.length, 2, 'never deletes a video from another Cloudinary account');
    assert.equal((await call('POST', '/content/initialize', {}, adminToken)).status, 200);
    assert.equal(await stored(), undefined, '"Add Missing Image Slots" does not add a video');
  });

  console.log('\nSingle items, guests, profit and source');
  const scooter = await Transportation.create({ type: 'scooter_rental', name: 'Activa scooter', pricePerDay: 500, costPerDay: 350, totalQuantity: 3 });
  const dbCost = async (id) => (await Package.findById(id).select('+costTotal').lean()).costTotal;
  let scooterBookingId;
  await test('just a vehicle: 2 scooters for 3 days, no stay needed; buying price never sent to the customer', async () => {
    sent.length = 0;
    const r = await call('POST', '/packages/request', {
      transportationId: scooter._id, vehicleCount: 2, numberOfPeople: 4, checkInDate: day(50), checkOutDate: day(53),
      phone: '9847012345', attribution: { referrer: 'https://l.instagram.com/' }
    }, ashaToken);
    assert.equal(r.status, 201, JSON.stringify(r.data));
    const p = r.data.package;
    scooterBookingId = p._id;
    assert.equal(p.status, 'booked');
    assert.equal(p.stayId, undefined);
    assert.equal(p.numberOfRooms, 0);
    assert.equal(p.vehicleCount, 2);
    assert.equal(p.pricing.transportationTotal, 500 * 3 * 2);
    assert.equal(p.pricing.grandTotal, 3000);
    assert.equal(p.channel, 'instagram');
    assert.equal('costTotal' in p, false, 'cost hidden from the customer');
    assert.equal(p.transportationId.costPerDay, undefined, 'vehicle cost hidden from the customer');
    assert.equal(await dbCost(p._id), 350 * 3 * 2);
    const own = await call('GET', `/packages/${p._id}`, undefined, ashaToken);
    assert.equal('costTotal' in own.data, false);
    assert.equal(sent.length, 2);
    const adminMail = sent.find((e) => e.to === 'admin-inbox@test.invalid');
    assert.match(adminMail.subject, /New booking request/);
    assert.match(adminMail.html, /2 × Activa scooter/);
    assert.match(adminMail.html, /3 days/);
    assert.doesNotMatch(adminMail.html, /<strong>Stay:/);
    assert.match(adminMail.html, /Found us via:<\/strong> Instagram/);
  });
  await test('vehicles are counted by quantity (3 scooters: 2 held, 2 more refused)', async () => {
    const r = await call('POST', '/packages/request', { transportationId: scooter._id, vehicleCount: 2, numberOfPeople: 2, checkInDate: day(52), checkOutDate: day(54), phone: '9847012345' }, ashaToken);
    assert.equal(r.status, 400); assert.match(r.data.message, /Only 1 × Activa scooter left/);
    const tooMany = await call('POST', '/user/calculate-price', { transportationId: scooter._id, vehicleCount: 4, numberOfPeople: 2, checkInDate: day(60), checkOutDate: day(61) });
    assert.equal(tooMany.status, 400); assert.match(tooMany.data.message, /only 3/);
    const list = await call('GET', `/user/transportation?checkIn=${day(51)}&checkOut=${day(52)}`);
    assert.equal(list.data.find((v) => v.name === 'Activa scooter').freeCount, 1);
    assert.equal(list.data[0].costPerDay, undefined);
  });
  await test('a request needs at least one thing; the price preview works without a stay', async () => {
    const none = await call('POST', '/user/calculate-price', { numberOfPeople: 2, checkInDate: day(60), checkOutDate: day(61) });
    assert.equal(none.status, 400); assert.match(none.data.message, /choose something to book/);
    const jeepOnly = await call('POST', '/user/calculate-price', { numberOfPeople: 3, checkInDate: day(60), checkOutDate: day(61), sightseeingSchedule: [{ sightseeing: jeep._id, date: day(60) }] });
    assert.equal(jeepOnly.status, 200, JSON.stringify(jeepOnly.data));
    assert.equal(jeepOnly.data.pricing.grandTotal, 1200 * 3);
    assert.equal(jeepOnly.data.numberOfRooms, 0);
  });
  let guestBookingId;
  await test('guest: a jeep safari without an account, held for at most 24 hours, source from the ad link', async () => {
    sent.length = 0;
    const r = await call('POST', '/packages/request', {
      customer: { name: ' Meera  Nair ', phone: '98950 11111', email: 'Meera@Test.invalid' },
      numberOfPeople: 2, checkInDate: day(60), checkOutDate: day(61), sightseeingSchedule: [{ sightseeing: jeep._id, date: day(60) }],
      attribution: { source: 'meta', medium: 'paid', campaign: 'Dec-Munnar', clickId: 'fbclid' },
      specialRequests: 'Pickup from Munnar town please', userId: asha.id, status: 'confirmed', costTotal: 1
    });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    const p = r.data.package;
    guestBookingId = p._id;
    assert.equal(p.userId, undefined);
    assert.equal(p.status, 'booked');
    assert.deepEqual(p.customer, { name: 'Meera Nair', phone: '+919895011111', email: 'meera@test.invalid' });
    assert.equal(p.sightseeingSchedule[0].sightseeing.name, 'Kolukkumalai Sunrise Jeep');
    const hours = (new Date(p.requestExpiresAt) - Date.now()) / 3600000;
    assert.ok(hours > 23 && hours <= 24, `hold ${hours}h`);
    assert.equal(p.channel, 'meta_ads');
    assert.equal(p.attribution.campaign, 'dec-munnar');
    assert.equal(await dbCost(p._id), undefined, 'jeep has no cost yet, so the cost is unknown');
    assert.equal(sent.length, 2);
    const customerMail = sent.find((e) => e.to === 'meera@test.invalid');
    assert.match(customerMail.html, /within 24 hours/);
    const adminMail = sent.find((e) => e.to === 'admin-inbox@test.invalid');
    assert.match(adminMail.html, /\(no account\)/);
    assert.match(adminMail.html, /Just Kolukkumalai Sunrise Jeep/);
    assert.match(adminMail.html, /Meta ads \(Facebook \/ Instagram\) \(campaign: dec-munnar\)/);
  });
  await test('guest: name, a valid phone and an email are required; an expired session is not treated as a guest', async () => {
    const trip = { numberOfPeople: 1, checkInDate: day(61), checkOutDate: day(62), sightseeingSchedule: [{ sightseeing: tea._id, date: day(61) }] };
    const noName = await call('POST', '/packages/request', { ...trip, customer: { phone: '9895022222', email: 'x@test.invalid' } });
    assert.equal(noName.status, 400); assert.match(noName.data.message, /your name/);
    const badPhone = await call('POST', '/packages/request', { ...trip, customer: { name: 'X', phone: '12', email: 'x@test.invalid' } });
    assert.equal(badPhone.status, 400); assert.match(badPhone.data.message, /phone/);
    const noEmail = await call('POST', '/packages/request', { ...trip, customer: { name: 'X', phone: '9895022222' } });
    assert.equal(noEmail.status, 400); assert.match(noEmail.data.message, /email address/);
    const badEmail = await call('POST', '/packages/request', { ...trip, customer: { name: 'X', phone: '9895022222', email: 'not-an-email' } });
    assert.equal(badEmail.status, 400); assert.match(badEmail.data.message, /does not look right/);
    const expired = await call('POST', '/packages/request', { ...trip, customer: { name: 'X', phone: '9895022222', email: 'x@test.invalid' } }, 'not-a-valid-token');
    assert.equal(expired.status, 401);
  });
  await test('guest: a tour package without an account', async () => {
    sent.length = 0;
    const noEmail = await call('POST', `/tour-packages/${familyTour._id}/book`, { checkInDate: day(65), numberOfPeople: 2, customer: { name: 'Joseph', phone: '+971 50 123 4567' } });
    assert.equal(noEmail.status, 400);
    const r = await call('POST', `/tour-packages/${familyTour._id}/book`, { checkInDate: day(65), numberOfPeople: 2, customer: { name: 'Joseph', phone: '+971 50 123 4567', email: 'joseph@test.invalid' } });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.equal(r.data.userId, undefined);
    assert.equal(r.data.customer.phone, '+971501234567');
    assert.equal(r.data.tourPackageId.title, 'Family Tea Trails');
    assert.equal('costTotal' in r.data, false);
    assert.equal(sent.length, 2, 'the guest and the team are emailed');
    assert.deepEqual(sent.find((e) => e.to === 'joseph@test.invalid').bcc, [], 'the team gets its own alert, not a copy');
    assert.equal((await call('POST', `/tour-packages/${familyTour._id}/book`, { checkInDate: day(65), numberOfPeople: 2 })).status, 400);
  });
  await test('buying prices: only admins see them', async () => {
    const r = await call('PUT', `/admin/stays/${stay._id}`, { costPerNight: 1800 }, adminToken);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.item.costPerNight, 1800);
    assert.equal((await call('GET', '/admin/stays', undefined, adminToken)).data.find((s) => s.name === 'Tea Valley Homestay').costPerNight, 1800);
    assert.equal((await call('PUT', `/admin/stays/${stay._id}`, { costPerNight: -5 }, adminToken)).status, 400);
    const publicLists = [
      (await call('GET', '/user/stays/all')).data.find((s) => s.name === 'Tea Valley Homestay'),
      (await call('GET', `/user/stays/details/${stay._id}`)).data,
      (await call('GET', '/tour-packages')).data.find((p) => p.title === 'Munnar Couple Escape').stayId,
      (await call('GET', `/tour-packages/${tour._id}`)).data.stayId
    ];
    for (const item of publicLists) assert.equal(item.costPerNight, undefined, JSON.stringify(item));
    const tp = await call('PUT', `/admin/tour-packages/${familyTour._id}`, { costPerPerson: 4000 }, adminToken);
    assert.equal(tp.data.item.costPerPerson, 4000);
    assert.equal((await call('GET', `/tour-packages/${familyTour._id}`)).data.costPerPerson, undefined);
    assert.equal((await call('PUT', `/admin/sightseeing/${tea._id}`, { costPerPerson: 100 }, adminToken)).status, 200);
    assert.equal((await call('PUT', `/admin/airport-transfers/${(await AirportTransfer.findOne())._id}`, { cost: 3800 }, adminToken)).data.item.cost, 3800);
  });
  await test('booking cost comes from the catalogue: stay + transfer for a custom trip, per person or added up for packages', async () => {
    const custom = await call('POST', '/packages/request', {
      stayId: stay._id, numberOfPeople: 2, checkInDate: day(70), checkOutDate: day(72), phone: '9847012345',
      airportPickup: true, airportTransferDetails: { vehicles: [{ vehicleType: 'Innova', count: 1 }], pickupPoint: 'Kochi Airport', arrivalTime: `${day(70)}T09:30:00.000Z` }
    }, ashaToken);
    assert.equal(custom.status, 201, JSON.stringify(custom.data));
    assert.equal(custom.data.package.pricing.grandTotal, 5000 + 4500);
    assert.equal(await dbCost(custom.data.package._id), 1800 * 2 + 3800);
    assert.equal(custom.data.package.airportTransferDetails.vehicles[0].cost, undefined);
    const perPerson = await call('POST', '/admin/packages', { customer: { name: 'Anil', phone: '9895033333' }, tourPackageId: familyTour._id, numberOfPeople: 2, checkInDate: day(80) }, adminToken);
    assert.equal(perPerson.data.package.costTotal, 8000);
    const addedUp = await call('POST', '/admin/packages', { customer: { name: 'Anil', phone: '9895033333' }, tourPackageId: tour._id, numberOfPeople: 2, checkInDate: day(82) }, adminToken);
    assert.equal(addedUp.data.package.costTotal, 1800 * 2 + 100 * 2, '2 nights in 1 room + tea museum for 2');
    const typed = await call('POST', '/admin/packages', { customer: { name: 'Anil', phone: '9895033333' }, transportationId: scooter._id, numberOfPeople: 1, checkInDate: day(90), checkOutDate: day(91), costTotal: '300', channel: 'walk_in' }, adminToken);
    assert.equal(typed.status, 201, JSON.stringify(typed.data));
    assert.equal(typed.data.package.costTotal, 300);
    assert.equal(typed.data.package.channel, 'walk_in');
    assert.equal(typed.data.package.stayId, undefined);
  });
  await test('profit this month: from paid bookings with a cost; the team can type or clear the cost', async () => {
    const before = (await call('GET', '/admin/dashboard', undefined, adminToken)).data;
    await call('PUT', `/admin/packages/${scooterBookingId}/status`, { status: 'confirmed' }, adminToken);
    const paid = await call('PUT', `/admin/packages/${scooterBookingId}/payment-status`, { paymentStatus: 'paid' }, adminToken);
    assert.equal(paid.data.package.costTotal, 2100, 'admin responses include the cost');
    let d = (await call('GET', '/admin/dashboard', undefined, adminToken)).data;
    assert.equal(d.profitThisMonth, before.profitThisMonth + 900);
    const edited = await call('PUT', `/admin/packages/${scooterBookingId}/cost`, { costTotal: 2500 }, adminToken);
    assert.equal(edited.data.package.costTotal, 2500);
    d = (await call('GET', '/admin/dashboard', undefined, adminToken)).data;
    assert.equal(d.profitThisMonth, before.profitThisMonth + 500);
    assert.equal((await call('PUT', `/admin/packages/${scooterBookingId}/cost`, { costTotal: 'abc' }, adminToken)).status, 400);
    await call('PUT', `/admin/packages/${scooterBookingId}/cost`, { costTotal: '' }, adminToken);
    d = (await call('GET', '/admin/dashboard', undefined, adminToken)).data;
    assert.equal(d.profitThisMonth, before.profitThisMonth);
    assert.equal(d.paidMissingCost, before.paidMissingCost + 1);
    assert.equal((await call('GET', '/admin/packages', undefined, adminToken)).data.find((p) => p._id === scooterBookingId).costTotal, undefined);
    await call('PUT', `/admin/packages/${scooterBookingId}/cost`, { costTotal: 2100 }, adminToken);
  });
  await test('sources this month: requests, confirmed, value and profit per channel; the team can correct a source', async () => {
    const d = (await call('GET', '/admin/dashboard', undefined, adminToken)).data;
    const row = (channel) => d.sourcesThisMonth.find((r) => r.channel === channel);
    assert.deepEqual(
      (({ requests, confirmed, value, profit }) => ({ requests, confirmed, value, profit }))(row('instagram')),
      { requests: 1, confirmed: 1, value: 3000, profit: 900 }
    );
    assert.equal(row('meta_ads').requests, 1);
    assert.equal(row('walk_in').requests, 1);
    assert.ok(row('direct').requests >= 1, 'older bookings without a source count as direct');
    const fixed = await call('PUT', `/admin/packages/${guestBookingId}/channel`, { channel: 'referral' }, adminToken);
    assert.equal(fixed.data.package.channel, 'referral');
    assert.equal((await call('PUT', `/admin/packages/${guestBookingId}/channel`, { channel: 'tiktok' }, adminToken)).status, 400);
  });
  await test('channel rules for links people arrive on', async () => {
    const { attributionFrom } = require(path.join(SERVER, 'utils/attribution.js'));
    const channel = (input) => attributionFrom(input).channel;
    assert.equal(channel({ source: 'fb', medium: 'paid' }), 'meta_ads');
    assert.equal(channel({ source: 'instagram', medium: 'social' }), 'instagram');
    assert.equal(channel({ source: 'google', medium: 'cpc' }), 'google_ads');
    assert.equal(channel({ clickId: 'gclid' }), 'google_ads');
    assert.equal(channel({ clickId: 'fbclid' }), 'facebook');
    assert.equal(channel({ referrer: 'https://www.google.co.in/' }), 'google');
    assert.equal(channel({ referrer: 'https://m.facebook.com/' }), 'facebook');
    assert.equal(channel({ referrer: 'https://some-blog.example/post' }), 'website');
    assert.equal(channel({}), 'direct');
    assert.equal(channel({ source: { $gt: '' }, referrer: 'not a url at all %%' }), 'direct');
    assert.equal(attributionFrom({ referrer: 'https://www.tripadvisor.in/Attraction?x=1' }).attribution.referrer, 'tripadvisor.in');
  });
  await test('guest requests are rate limited per connection', async () => {
    let last; let tries = 0;
    do {
      last = await call('POST', '/packages/request', { customer: { name: 'Spam', phone: `98950${String(40000 + tries)}` }, numberOfPeople: 1 });
      tries += 1;
    } while (last.status !== 429 && tries < 12);
    assert.equal(last.status, 429, `still ${last.status} after ${tries} tries`);
    assert.ok(tries <= 11);
    const signedIn = await call('POST', '/user/calculate-price', { stayId: stay._id, numberOfPeople: 1, checkInDate: day(95), checkOutDate: day(96) });
    assert.equal(signedIn.status, 200, 'other endpoints are not affected');
  });

  console.log('\nMessages');
  await test('customers write only in their own thread; admin alerted once per burst', async () => {
    assert.equal((await call('POST', `/chat/conversations/${ravi.data.user.id}/messages`, { content: 'hi' }, ashaToken)).status, 403);
    sent.length = 0;
    assert.equal((await call('POST', `/chat/conversations/${asha.id}/messages`, { content: 'Is it misty in December?' }, ashaToken)).status, 201);
    assert.equal((await call('POST', `/chat/conversations/${asha.id}/messages`, { content: 'Also, any snow?' }, ashaToken)).status, 201);
    assert.equal(sent.length, 1);
  });
  await test('unread counts and read receipts', async () => {
    await call('POST', `/chat/conversations/${asha.id}/messages`, { content: 'Yes, lovely mist!' }, adminToken);
    assert.equal((await call('GET', '/chat/unread-count', undefined, ashaToken)).data.count, 1);
    await call('PUT', `/chat/conversations/${asha.id}/read`, {}, ashaToken);
    assert.equal((await call('GET', '/chat/unread-count', undefined, ashaToken)).data.count, 0);
    const convs = await call('GET', '/chat/conversations', undefined, adminToken);
    assert.equal(convs.data[0].unreadCount, 2);
    await call('PUT', `/chat/conversations/${asha.id}/read`, {}, adminToken);
    assert.equal(await Message.countDocuments({ isAdmin: false, isRead: false }), 0);
  });


  console.log('\nPayments, invoices and daily emails');
  const getFile = async (url, token) => {
    const res = await fetch(base + url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    return { status: res.status, type: res.headers.get('content-type'), disposition: res.headers.get('content-disposition'), body: Buffer.from(await res.arrayBuffer()) };
  };
  const { rupeesInWords } = require(path.join(SERVER, 'utils/invoice'));
  const { financialYear, indianDay } = require(path.join(SERVER, 'utils/payments'));
  const { dayToDate } = require(path.join(SERVER, 'utils/availability'));
  let paidBookingId;
  await test('amounts in words use lakhs and crores; invoices are numbered per Indian financial year', async () => {
    assert.equal(rupeesInWords(3000), 'Rupees Three Thousand Only');
    assert.equal(rupeesInWords(1500), 'Rupees One Thousand Five Hundred Only');
    assert.equal(rupeesInWords(125000), 'Rupees One Lakh Twenty Five Thousand Only');
    assert.equal(rupeesInWords(120000000), 'Rupees Twelve Crore Only');
    assert.equal(rupeesInWords(1234.5), 'Rupees One Thousand Two Hundred Thirty Four and Fifty Paise Only');
    assert.equal(financialYear(new Date('2027-03-31T18:29:00Z')), '26-27', '11:59 pm on 31 March in India');
    assert.equal(financialYear(new Date('2027-03-31T18:31:00Z')), '27-28', 'just after midnight, 1 April in India');
  });
  await test('payments: an advance, then the balance; receipts carry the invoice and go to the team too', async () => {
    await User.updateOne({ email: 'asha@test.invalid' }, { emailVerified: true });
    sent.length = 0;
    const created = await call('POST', '/admin/packages', {
      customer: { name: 'Asha', phone: '9847012345', email: 'asha@test.invalid' }, stayId: stay._id, numberOfPeople: 2,
      checkInDate: day(120), checkOutDate: day(122), status: 'confirmed', channel: 'instagram', adminNotes: 'Room 4, driver Biju'
    }, adminToken);
    assert.equal(created.status, 201, JSON.stringify(created.data));
    paidBookingId = created.data.package._id;
    assert.equal(created.data.package.pricing.grandTotal, 5000);
    assert.equal(sent.length, 0, 'no email unless asked');

    const advance = await call('POST', `/admin/packages/${paidBookingId}/payments`, { amount: 1500, method: 'upi', reference: 'UPI 4521' }, adminToken);
    assert.equal(advance.status, 201, JSON.stringify(advance.data));
    assert.equal(advance.data.package.paymentStatus, 'pending');
    assert.equal(advance.data.package.payments.length, 1);
    assert.match(advance.data.package.invoiceNumber, /^TRV\/\d\d-\d\d\/\d{3}$/);
    assert.match(advance.data.message, /emailed to asha@test\.invalid/);
    const receipt = sent.find((e) => e.to === 'asha@test.invalid');
    assert.match(receipt.subject, /Payment received: ₹1,500/);
    assert.deepEqual(receipt.bcc, ['admin-inbox@test.invalid']);
    assert.match(receipt.html, /Balance due/); assert.match(receipt.html, /₹3,500/);
    assert.equal(receipt.attachments[0].contentType, 'application/pdf');
    assert.equal(receipt.attachments[0].content.subarray(0, 5).toString(), '%PDF-');
    assert.equal(receipt.attachments[0].filename, `Travollet-Invoice-${advance.data.package.invoiceNumber.replace(/\//g, '-')}.pdf`);

    assert.equal((await call('POST', `/admin/packages/${paidBookingId}/payments`, { amount: 9999 }, adminToken)).status, 400, 'more than the balance');
    assert.equal((await call('POST', `/admin/packages/${paidBookingId}/payments`, { amount: 0 }, adminToken)).status, 400);
    assert.equal((await call('POST', `/admin/packages/${paidBookingId}/payments`, { amount: 100, paidOn: day(5) }, adminToken)).status, 400, 'not in the future');
    assert.equal((await call('POST', `/admin/packages/${paidBookingId}/payments`, { amount: 100 }, ashaToken)).status, 403);

    sent.length = 0;
    const rest = await call('POST', `/admin/packages/${paidBookingId}/payments`, { amount: 3500, method: 'cash', notifyCustomer: false }, adminToken);
    assert.equal(rest.status, 201, JSON.stringify(rest.data));
    assert.equal(rest.data.package.paymentStatus, 'paid');
    assert.ok(rest.data.package.paidAt);
    assert.equal(rest.data.package.invoiceNumber, advance.data.package.invoiceNumber, 'one booking, one invoice number');
    assert.equal(sent.length, 0, 'no email when the team says so');
    assert.equal((await call('POST', `/admin/packages/${paidBookingId}/payments`, { amount: 1 }, adminToken)).status, 400, 'already paid in full');
  });
  await test('invoice PDF: admins and the booking\'s own customer; nobody else', async () => {
    const admin = await getFile(`/admin/packages/${paidBookingId}/invoice`, adminToken);
    assert.equal(admin.status, 200);
    assert.equal(admin.type, 'application/pdf');
    assert.match(admin.disposition, /attachment; filename="Travollet-Invoice-TRV-\d\d-\d\d-\d{3}\.pdf"/);
    assert.equal(admin.body.subarray(0, 5).toString(), '%PDF-');
    const own = await getFile(`/packages/${paidBookingId}/invoice`, ashaToken);
    assert.equal(own.status, 200); assert.equal(own.body.subarray(0, 5).toString(), '%PDF-');
    assert.equal((await getFile(`/packages/${paidBookingId}/invoice`, raviToken)).status, 404);
    assert.equal((await getFile(`/packages/${paidBookingId}/invoice`)).status, 401);
    assert.equal((await call('GET', `/admin/packages/${guestBookingId}/invoice`, undefined, adminToken)).status, 400, 'nothing paid yet');
  });
  await test('private notes stay private: customers never get them', async () => {
    const mine = await call('GET', `/packages/${paidBookingId}`, undefined, ashaToken);
    assert.equal(mine.status, 200);
    assert.equal(mine.data.adminNotes, undefined);
    assert.equal(mine.data.costTotal, undefined);
    assert.ok(!(await call('GET', '/packages/my-packages', undefined, ashaToken)).data.some((b) => 'adminNotes' in b));
    assert.equal((await call('GET', `/admin/packages/${paidBookingId}`, undefined, adminToken)).data.adminNotes, 'Room 4, driver Biju');
    const listed = (await call('GET', '/admin/packages', undefined, adminToken)).data.find((b) => b._id === paidBookingId);
    assert.equal(listed.adminNotes, 'Room 4, driver Biju');
  });
  await test('dashboard: money received counts each payment; still to collect is what is left', async () => {
    const d = (await call('GET', '/admin/dashboard', undefined, adminToken)).data;
    const before = d.paidThisMonth;
    const payments = (await call('GET', `/admin/packages/${paidBookingId}`, undefined, adminToken)).data.payments;
    const removed = await call('DELETE', `/admin/packages/${paidBookingId}/payments/${payments[1]._id}`, undefined, adminToken);
    assert.equal(removed.status, 200, JSON.stringify(removed.data));
    assert.equal(removed.data.package.paymentStatus, 'pending');
    assert.equal(removed.data.package.paidAt, undefined);
    const after = (await call('GET', '/admin/dashboard', undefined, adminToken)).data;
    assert.equal(after.paidThisMonth, before - 3500);
    assert.equal(after.unpaidAmount, d.unpaidAmount + 3500);
    assert.equal((await call('DELETE', `/admin/packages/${paidBookingId}/payments/${payments[1]._id}`, undefined, adminToken)).status, 404);
  });
  await test('refund: the amount paid goes back; payments are then locked', async () => {
    sent.length = 0;
    const r = await call('PUT', `/admin/packages/${paidBookingId}/refund`, {}, adminToken);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.package.paymentStatus, 'refunded');
    assert.ok(r.data.package.refundedAt);
    const email = sent.find((e) => e.to === 'asha@test.invalid');
    assert.match(email.html, /Amount refunded:<\/strong> ₹1,500/);
    assert.deepEqual(email.bcc, ['admin-inbox@test.invalid']);
    assert.equal((await call('POST', `/admin/packages/${paidBookingId}/payments`, { amount: 100 }, adminToken)).status, 400);
    assert.equal((await call('PUT', `/admin/packages/${paidBookingId}/refund`, {}, adminToken)).status, 400);
    const pdf = await getFile(`/admin/packages/${paidBookingId}/invoice`, adminToken);
    assert.equal(pdf.status, 200, 'a refunded booking keeps its invoice');
  });
  await test('phone booking paid on the spot: the confirmation carries the invoice', async () => {
    sent.length = 0;
    const r = await call('POST', '/admin/packages', {
      customer: { name: 'Divya', phone: '9847055555', email: 'divya@test.invalid' }, transportationId: cab._id, numberOfPeople: 2,
      checkInDate: day(130), checkOutDate: day(132), status: 'confirmed', channel: 'whatsapp', notifyCustomer: true,
      payment: { amount: 2000, method: 'cash' }
    }, adminToken);
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.equal(r.data.package.payments[0].amount, 2000);
    assert.equal(r.data.package.paymentStatus, 'pending');
    assert.match(r.data.package.invoiceNumber, /^TRV\//);
    const email = sent.find((e) => e.to === 'divya@test.invalid');
    assert.match(email.subject, /Booking confirmed/);
    assert.match(email.html, /The balance of <strong>₹4,000<\/strong> is payable on or before/);
    assert.equal(email.attachments.length, 1);
    assert.deepEqual(email.bcc, ['admin-inbox@test.invalid']);
    const tooMuch = await call('POST', '/admin/packages', {
      customer: { name: 'Divya', phone: '9847055555' }, transportationId: cab._id, numberOfPeople: 2,
      checkInDate: day(140), checkOutDate: day(141), status: 'confirmed', channel: 'whatsapp', payment: { amount: 99999 }
    }, adminToken);
    assert.equal(tooMuch.status, 400);
  });
  await test('daily job: needs CRON_SECRET; reminders, expiry notices and the team summary go out once', async () => {
    assert.equal((await call('GET', '/cron/daily')).status, 503);
    process.env.CRON_SECRET = 'cron-secret-for-tests';
    assert.equal((await call('GET', '/cron/daily')).status, 401);
    assert.equal((await call('GET', '/cron/daily', undefined, 'wrong-secret')).status, 401);

    const today = indianDay(new Date());
    const base = { numberOfPeople: 2, numberOfRooms: 1, numberOfDays: 2, stayId: stay._id, pricing: { stayTotal: 5000, grandTotal: 5000 } };
    await Package.create({ ...base, customer: { name: 'Kiran', phone: '+919847066666', email: 'kiran@test.invalid' }, status: 'confirmed', checkInDate: dayToDate(today + 1), checkOutDate: dayToDate(today + 3), payments: [{ amount: 1000, paidOn: dayToDate(today) }] });
    await Package.create({ ...base, customer: { name: 'Later', phone: '+919847077777', email: 'later@test.invalid' }, status: 'confirmed', checkInDate: dayToDate(today + 5), checkOutDate: dayToDate(today + 6) });
    await Package.create({ ...base, customer: { name: 'Nisha', phone: '+919847088888', email: 'nisha@test.invalid' }, status: 'booked', requestExpiresAt: new Date(Date.now() - 3600000), checkInDate: dayToDate(today + 20), checkOutDate: dayToDate(today + 21) });
    await Package.create({ ...base, customer: { name: 'Old', phone: '+919847099999', email: 'old@test.invalid' }, status: 'booked', requestExpiresAt: new Date(Date.now() - 10 * DAY), checkInDate: dayToDate(today + 20), checkOutDate: dayToDate(today + 21) });

    sent.length = 0;
    const run = await call('GET', '/cron/daily', undefined, 'cron-secret-for-tests');
    assert.equal(run.status, 200, JSON.stringify(run.data));
    assert.ok(run.data.reminders >= 1);
    assert.equal(run.data.summary, 'sent');
    const reminder = sent.find((e) => e.to === 'kiran@test.invalid');
    assert.match(reminder.subject, /Your trip starts tomorrow/);
    assert.match(reminder.html, /Balance to pay:<\/strong> ₹4,000/);
    assert.deepEqual(reminder.bcc, ['admin-inbox@test.invalid']);
    assert.ok(!sent.some((e) => e.to === 'later@test.invalid'), 'trips further away wait');
    const expiry = sent.find((e) => e.to === 'nisha@test.invalid');
    assert.match(expiry.subject, /no longer on hold/);
    assert.ok(!sent.some((e) => e.to === 'old@test.invalid'), 'requests that expired long ago are left alone');
    const summary = sent.find((e) => e.to === 'admin-inbox@test.invalid');
    assert.match(summary.subject, /^Daily summary .*tomorrow/);
    assert.match(summary.html, /Kiran/); assert.match(summary.html, /Collect ₹4,000/); assert.match(summary.html, /Nisha/);

    sent.length = 0;
    const again = await call('GET', '/cron/daily', undefined, 'cron-secret-for-tests');
    assert.deepEqual(again.data, { ok: true, reminders: 0, expiryNotices: 0, summary: 'already sent' });
    assert.equal(sent.length, 0, 'nothing is sent twice');
    const status = (await call('GET', '/admin/setup-status', undefined, adminToken)).data.dailyEmails;
    assert.equal(status.secretSet, true);
    assert.ok(status.lastRunAt);
    delete process.env.CRON_SECRET;
  });

  console.log('\nEmail sending');
  await test('emails come from SMTP_USER; customers\' replies go to the admin address; team emails reply to the customer', async () => {
    const stand_in = require.cache[emailPath];
    delete require.cache[emailPath];
    const nodemailer = require('nodemailer');
    const createTransport = nodemailer.createTransport;
    const outbox = [];
    nodemailer.createTransport = () => ({ sendMail: async (message) => { outbox.push(message); return {}; } });
    try {
      const real = require(emailPath);
      await real.sendEmail('guest@test.invalid', 'Booking confirmed', '<p>x</p>');
      await real.sendEmail('admin-inbox@test.invalid', 'New request', '<p>x</p>', { replyTo: 'guest@test.invalid' });
      assert.equal(outbox[0].from, '"Travollet" <noreply@test.invalid>');
      assert.equal(outbox[0].replyTo, 'admin-inbox@test.invalid');
      assert.equal(outbox[1].replyTo, 'guest@test.invalid');
      assert.deepEqual(real.emailStatus(), { configured: true, from: 'noreply@test.invalid' });
      await real.sendEmail('guest@test.invalid', 'Receipt', '<p>x</p>', { bcc: ['Admin-Inbox@test.invalid', 'GUEST@test.invalid'], attachments: [{ filename: 'a.pdf', content: Buffer.from('%PDF') }] });
      assert.deepEqual(outbox[2].bcc, ['admin-inbox@test.invalid'], 'the team gets a hidden copy; the guest is not copied twice');
      assert.equal(outbox[2].attachments[0].filename, 'a.pdf');
      assert.equal(outbox[0].bcc, undefined, 'no copies unless asked');
      outbox.length = 2;
      process.env.ADMIN_EMAIL = 'NoReply@test.invalid';
      await real.sendEmail('guest@test.invalid', 'Same account', '<p>x</p>');
      assert.equal(outbox[2].replyTo, undefined, 'no reply-to when the admin address is the sending account');
    } finally {
      process.env.ADMIN_EMAIL = 'admin-inbox@test.invalid';
      nodemailer.createTransport = createTransport;
      require.cache[emailPath] = stand_in;
    }
  });

  console.log('\nErrors');
  await test('bad JSON → 400, unknown API route → 404 JSON', async () => {
    assert.equal((await call('POST', '/auth/login', undefined, undefined, '{bad json')).status, 400);
    const r = await call('GET', '/does-not-exist');
    assert.equal(r.status, 404); assert.equal(r.data.message, 'Not found');
  });
  await test('removed endpoints stay gone', async () => {
    for (const [m, u] of [['PUT', `/packages/${draftId}/pay`], ['POST', `/packages/${draftId}/verify-payment`], ['POST', '/admin/upload']]) {
      assert.equal((await call(m, u, {}, adminToken)).status, 404, `${m} ${u}`);
    }
  });

  console.log(`\n${passed} passed, ${failed} failed`);
  srv.close();
  await require('mongoose').disconnect();
  await mongo.stop();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
