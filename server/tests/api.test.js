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
  CLOUDINARY_CLOUD_NAME: 'democloud', CLOUDINARY_API_KEY: '123', CLOUDINARY_API_SECRET: 'abc',
  // Set here so a CRON_SECRET in server/.env (dotenv never overrides) can't change the tests.
  CRON_SECRET: ''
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
// Short Google Maps links are answered here, so the tests never call Google: the first forwards
// to a place (pin 10.0348154, 77.0388941; middle of the map 10.0316446, 77.013301), via the
// consent page as Google does in some countries; the others go nowhere or somewhere else.
const SHORT_MAP_LINKS = {
  'https://maps.app.goo.gl/PlaceLink1': 'https://consent.google.com/m?continue=' + encodeURIComponent('https://www.google.com/maps/place/Serene+Biovalley/@10.0316446,77.013301,11150m/data=!3m1!1e3!4m9!3m8!1s0x3b07:0xdd3f!8m2!3d10.0348154!4d77.0388941!16s%2Fg%2F11xl?entry=tts'),
  'https://maps.app.goo.gl/Elsewhere1': 'https://example.com/maps/@10.5,77.5,15z'
};
const realFetch = globalThis.fetch;
// The AI services for "Find my stay" are answered here too: aiAnswer(url, request) decides the reply.
const aiCalls = [];
let aiAnswer = () => new Response('{}', { status: 500 });
globalThis.fetch = async (address, options) => {
  const href = String(address);
  if (href.startsWith('https://generativelanguage.googleapis.com/') || href.startsWith('https://api.anthropic.com/')) {
    aiCalls.push({ href, headers: options.headers, body: JSON.parse(options.body) });
    return aiAnswer(href, options);
  }
  if (!href.startsWith('https://maps.app.goo.gl/')) return realFetch(address, options);
  const next = SHORT_MAP_LINKS[href];
  return next ? new Response(null, { status: 302, headers: { location: next } }) : new Response('Not found', { status: 404 });
};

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
  await test('catalog-counts returns active item counts per section', async () => {
    const r = await call('GET', '/user/catalog-counts');
    assert.equal(r.status, 200);
    assert.ok(typeof r.data.stays === 'object', 'stays should be an object');
    assert.ok(typeof r.data.stays.basic === 'number', 'stays.basic should be a number');
    assert.ok(typeof r.data.stays.premium === 'number');
    assert.ok(typeof r.data.stays.luxury === 'number');
    assert.ok(typeof r.data.experiences === 'number');
    assert.ok(typeof r.data.vehicles === 'number');
    assert.ok(typeof r.data.packages === 'number');
    assert.ok(typeof r.data.destinations === 'number');
    assert.ok(typeof r.data.gallery === 'number');
    // Matches what was seeded: 2 budget stays, 2 experiences, 1 destination
    assert.equal(r.data.stays.basic, 2);
    assert.equal(r.data.stays.premium, 0);
    assert.equal(r.data.experiences, 2);
    assert.equal(r.data.destinations, 1);
  });
  await test('stays are grouped by price (Budget under ₹3,000, Comfort to ₹6,999, Luxury from ₹7,000)', async () => {
    const r = await call('GET', '/user/stay-categories');
    assert.deepEqual(r.data.map((c) => [c.category, c.count, c.minPrice]), [['basic', 2, 1200], ['premium', 0, null], ['luxury', 0, null]]);
    assert.deepEqual((await call('GET', '/user/stays/basic')).data.map((s) => s.category).sort(), ['basic', 'basic']);
    assert.equal((await call('GET', '/user/stays/premium')).data.length, 0);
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
    assert.equal(r.data.item.category, 'premium', 'the price decides the group, not what is sent');
    assert.equal((await call('PUT', `/admin/stays/${r.data.item._id}`, { category: 'gold' }, adminToken)).status, 200);
    assert.equal((await Stay.findById(r.data.item._id)).category, 'premium');
    assert.equal((await call('PUT', `/admin/stays/${r.data.item._id}`, { pricePerNight: 9000 }, adminToken)).status, 200);
    assert.equal((await Stay.findById(r.data.item._id)).category, 'luxury', 'a new price moves it to its group');
    assert.equal((await call('PUT', `/admin/stays/${r.data.item._id}`, { maxOccupancy: 'many' }, adminToken)).status, 400);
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
    assert.deepEqual(again.data, { ok: true, reminders: 0, expiryNotices: 0, calendarReminders: 0, summary: 'already sent' });
    assert.equal(sent.length, 0, 'nothing is sent twice');
    const status = (await call('GET', '/admin/setup-status', undefined, adminToken)).data.dailyEmails;
    assert.equal(status.secretSet, true);
    assert.ok(status.lastRunAt);
    delete process.env.CRON_SECRET;
  });

  console.log('\nRoom types, seasons, owners and reviews');
  await M('RateLimit').deleteMany({});
  const weekend = (iso) => [5, 6].includes(new Date(iso).getUTCDay());
  const sum = (list) => list.reduce((a, b) => a + b, 0);
  let villaId; let valleyId; let cottageId; let villaRequestId; let villaStayCost;
  await test('admin adds a stay with room types, meals, seasons and private details; the "from" price follows the rooms', async () => {
    const r = await call('POST', '/admin/stays', {
      name: 'Misty Ridge Bungalow', displayName: 'Hilltop bungalow near Pothamedu', category: 'luxury', propertyType: 'bungalow',
      pricePerNight: 1, maxOccupancy: 1, location: 'Pothamedu, Munnar', description: 'Above the clouds',
      roomTypes: [
        { name: 'Valley Room', pricePerNight: 4000, costPerNight: 3000, maxOccupancy: 2, totalRooms: 2, features: ['Balcony'] },
        { name: 'Family Suite', pricePerNight: 7000, costPerNight: 5200, maxOccupancy: 4, totalRooms: 1 }
      ],
      mealPlans: [{ plan: 'half_board', pricePerPerson: 700, costPerPerson: 450 }],
      weekendPercent: 25,
      seasons: [{ label: 'Christmas', from: day(220), to: day(222), percent: 50 }],
      address: '12/400 Pothamedu View Road', mapLink: 'https://www.google.com/maps/place/x/@10.07654,77.06321,17z',
      arrivalNote: 'Ask for Joseph at the gate', frontDeskPhone: '9447011111', ownerName: 'Joseph', ownerPhone: '9447022222',
      ownerWhatsapp: '9447033333', payoutDetails: 'joseph@okaxis', heater: 'in_room', roadAccess: 'short_walk',
      teamNote: 'Best sunrise view we know', headsUp: ['Last 200 m is a footpath']
    }, adminToken);
    assert.equal(r.status, 201, JSON.stringify(r.data));
    const villa = r.data.item;
    villaId = villa._id; valleyId = villa.roomTypes[0]._id; cottageId = villa.roomTypes[1]._id;
    assert.equal(villa.pricePerNight, 4000); assert.equal(villa.totalRooms, 3); assert.equal(villa.maxOccupancy, 4);
    assert.equal(villa.costPerNight, 3000, 'the cheapest room\'s cost');
    assert.deepEqual(villa.coordinates, { lat: 10.07654, lng: 77.06321 }, 'taken from the map link');
    assert.equal(villa.ownerWhatsapp, '+919447033333');
    assert.equal(villa.roomTypes[0].costPerNight, 3000, 'admins see room costs');
    const bad = await call('POST', '/admin/stays', { name: 'X', category: 'basic', pricePerNight: 100, maxOccupancy: 2, location: 'x', coordinates: 'somewhere nice' }, adminToken);
    assert.equal(bad.status, 400); assert.match(bad.data.message, /latitude, longitude/);
  });
  await test('short Google Maps links work, and a place link gives its pin, not the middle of the map', async () => {
    const PIN = { lat: 10.0348154, lng: 77.0388941 };
    const base = { name: 'Map test', category: 'basic', pricePerNight: 100, maxOccupancy: 2, location: 'x' };
    const short = await call('POST', '/admin/stays', { ...base, coordinates: 'https://maps.app.goo.gl/PlaceLink1' }, adminToken);
    assert.equal(short.status, 201, JSON.stringify(short.data));
    assert.deepEqual(short.data.item.coordinates, PIN, 'a short link pasted as the position');
    const id = short.data.item._id;
    const fromMapLink = await call('PUT', `/admin/stays/${id}`, { coordinates: '', mapLink: 'https://maps.app.goo.gl/PlaceLink1' }, adminToken);
    assert.equal(fromMapLink.status, 200, JSON.stringify(fromMapLink.data));
    assert.deepEqual(fromMapLink.data.item.coordinates, PIN, 'taken from a short map link');
    assert.equal(fromMapLink.data.item.mapLink, 'https://maps.app.goo.gl/PlaceLink1', 'the link is kept as pasted');
    const full = await call('PUT', `/admin/stays/${id}`, { coordinates: 'https://www.google.com/maps/place/X/@10.0316446,77.013301,11150m/data=!3m1!1e3!4m9!3m8!8m2!3d10.0348154!4d77.0388941' }, adminToken);
    assert.deepEqual(full.data.item.coordinates, PIN, 'a full place link');
    for (const [link, what] of [['https://maps.app.goo.gl/Gone1', 'a link Google does not know'], ['https://maps.app.goo.gl/Elsewhere1', 'a link leaving Google']]) {
      const r = await call('PUT', `/admin/stays/${id}`, { coordinates: link }, adminToken);
      assert.equal(r.status, 400, what); assert.match(r.data.message, /short map link/, what);
    }
    assert.equal((await call('DELETE', `/admin/stays/${id}`, undefined, adminToken)).status, 200);
  });
  await test('guests never see the real name, address, pin, owner or buying prices before booking', async () => {
    const details = (await call('GET', `/user/stays/details/${villaId}`)).data;
    assert.equal(details.name, 'Hilltop bungalow near Pothamedu');
    for (const field of ['address', 'mapLink', 'coordinates', 'arrivalNote', 'frontDeskPhone', 'ownerName', 'ownerPhone', 'ownerWhatsapp', 'payoutDetails', 'costPerNight', 'displayName']) {
      assert.equal(field in details, false, field);
    }
    assert.equal(details.roomTypes[0].costPerNight, undefined);
    assert.equal(details.mealPlans[0].costPerPerson, undefined);
    assert.deepEqual(details.area, { lat: 10.08, lng: 77.06 }, 'only the area, about a kilometre');
    assert.equal(details.teamNote, 'Best sunrise view we know');
    const list = (await call('GET', '/user/stays/all')).data;
    assert.equal(list.find((s) => s._id === villaId).name, 'Hilltop bungalow near Pothamedu');
    assert.doesNotMatch(JSON.stringify(list), /Misty Ridge|Pothamedu View Road|Joseph|9447/);
  });
  await test('room options and the price calendar show each night\'s price, with seasons and weekends', async () => {
    const r = await call('GET', `/user/stays/details/${villaId}/rooms?checkIn=${day(219)}&checkOut=${day(222)}&guests=3`);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const valley = r.data.options.find((o) => o.name === 'Valley Room');
    assert.equal(valley.roomsNeeded, 2); assert.equal(valley.freeRooms, 2); assert.equal(valley.available, true);
    const first = weekend(day(219)) ? 5000 : 4000;
    assert.deepEqual(valley.nights.map((n) => n.price), [first, 6000, 6000], 'Christmas is 50% more; it replaces the weekend change');
    assert.equal(valley.nights[1].label, 'Christmas');
    assert.equal(valley.total, (first + 12000) * 2);
    assert.equal(r.data.options.find((o) => o.name === 'Family Suite').roomsNeeded, 1);
    const cal = await call('GET', `/user/stays/details/${villaId}/calendar?month=${day(220).slice(0, 7)}&guests=2`);
    assert.equal(cal.status, 200, JSON.stringify(cal.data));
    const night = cal.data.days.find((d) => d.date === day(220));
    assert.equal(night.price, 6000); assert.equal(night.label, 'Christmas'); assert.equal(night.available, true);
    assert.equal((await call('GET', `/user/stays/details/${villaId}/calendar?month=1999-01`)).status, 400);
  });
  await test('price preview: room type, meals and the advance (a share of the total, rounded up to ₹100)', async () => {
    const r = await call('POST', '/user/calculate-price', { stayId: villaId, roomTypeId: cottageId, mealPlan: 'half_board', numberOfPeople: 3, checkInDate: day(230), checkOutDate: day(232) });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const rooms = sum([day(230), day(231)].map((d) => (weekend(d) ? 8750 : 7000)));
    assert.equal(r.data.pricing.stayTotal, rooms);
    assert.equal(r.data.pricing.mealsTotal, 700 * 3 * 2);
    assert.equal(r.data.pricing.grandTotal, rooms + 4200);
    assert.equal(r.data.advance, Math.ceil(((rooms + 4200) * 0.3) / 100) * 100);
    assert.equal(r.data.roomTypeName, 'Family Suite');
    assert.doesNotMatch(JSON.stringify(r.data), /5200|costTotal|stayCost/, 'no buying price');
    const wrongMeal = await call('POST', '/user/calculate-price', { stayId: villaId, mealPlan: 'full_board', numberOfPeople: 2, checkInDate: day(230), checkOutDate: day(231) });
    assert.equal(wrongMeal.status, 400); assert.match(wrongMeal.data.message, /All meals is not offered/);
    const tooMany = await call('POST', '/user/calculate-price', { stayId: villaId, roomTypeId: cottageId, numberOfPeople: 5, checkInDate: day(230), checkOutDate: day(231) });
    assert.equal(tooMany.status, 400); assert.match(tooMany.data.message, /Family Suite at Hilltop bungalow near Pothamedu has only 1 room/);
  });
  await test('request a room type with meals: saved with its name and the owner\'s share; guest emails use the listed name', async () => {
    sent.length = 0;
    const r = await call('POST', '/packages/request', {
      stayId: villaId, roomTypeId: valleyId, mealPlan: 'half_board', numberOfPeople: 4, checkInDate: day(240), checkOutDate: day(242),
      phone: '9847012345', specialRequests: 'Honeymoon! Call me on 98470 12345 or write to asha@test.invalid'
    }, ashaToken);
    assert.equal(r.status, 201, JSON.stringify(r.data));
    const p = r.data.package; villaRequestId = p._id;
    assert.equal(p.roomTypeName, 'Valley Room'); assert.equal(p.numberOfRooms, 2); assert.equal(p.mealPlan, 'half_board');
    assert.equal(p.stayId.name, 'Hilltop bungalow near Pothamedu');
    assert.equal(p.stayId.address, undefined, 'no address before confirmation');
    for (const field of ['stayCost', 'costTotal', 'ownerAskedAt', 'ownerReply', 'ownerPayout']) assert.equal(field in p, false, field);
    const saved = await Package.findById(p._id).select('+stayCost +costTotal').lean();
    villaStayCost = sum([day(240), day(241)].map((d) => (weekend(d) ? 3750 : 3000))) * 2 + 450 * 4 * 2;
    assert.equal(saved.stayCost, villaStayCost);
    assert.equal(saved.costTotal, villaStayCost);
    const guestMail = sent.find((e) => e.to !== 'admin-inbox@test.invalid');
    assert.match(guestMail.html, /Hilltop bungalow near Pothamedu/);
    assert.match(guestMail.html, /2 × Valley Room · Breakfast &amp; dinner/);
    assert.doesNotMatch(guestMail.html, /Misty Ridge|Pothamedu View Road|Joseph/);
    const adminMail = sent.find((e) => e.to === 'admin-inbox@test.invalid');
    assert.match(adminMail.html, /Misty Ridge Bungalow/); assert.match(adminMail.html, /listed as/);
    assert.match(adminMail.html, /wa\.me\/919447033333\?text=/); assert.match(adminMail.html, /Ask on WhatsApp/);
  });
  await test('rooms are counted per room type; the list quotes the cheapest room that is free', async () => {
    const r = await call('GET', `/user/stays/details/${villaId}/rooms?checkIn=${day(240)}&checkOut=${day(241)}&guests=2`);
    const valley = r.data.options.find((o) => o.name === 'Valley Room');
    assert.equal(valley.freeRooms, 0); assert.equal(valley.available, false);
    assert.equal(r.data.options.find((o) => o.name === 'Family Suite').available, true);
    const listed = (await call('GET', `/user/stays/all?checkIn=${day(240)}&checkOut=${day(241)}&guests=2`)).data.find((s) => s._id === villaId);
    assert.equal(listed.available, true); assert.equal(listed.quote.roomTypeName, 'Family Suite');
    const again = await call('POST', '/packages/request', { stayId: villaId, roomTypeId: valleyId, numberOfPeople: 2, checkInDate: day(240), checkOutDate: day(241), phone: '9847012345' }, ashaToken);
    assert.equal(again.status, 400); assert.match(again.data.message, /No rooms available in Valley Room at Hilltop bungalow near Pothamedu/);
  });

  let ownerToken; let ownerId;
  await test('admin adds an owner: invitation to choose a password, then a portal for their stays only', async () => {
    sent.length = 0;
    const r = await call('POST', '/admin/owners', { name: 'Joseph Mathew', email: 'Joseph@Test.invalid', phone: '9447022222', stays: [villaId] }, adminToken);
    assert.equal(r.status, 201, JSON.stringify(r.data));
    ownerId = r.data.owner._id;
    assert.equal(r.data.owner.active, false);
    const invite = sent.find((e) => e.to === 'joseph@test.invalid');
    assert.match(invite.subject, /owner portal/); assert.match(invite.html, /\?welcome=owner/);
    const reset = await call('POST', '/auth/reset-password', { token: linkFrom(invite, 'reset-password'), password: 'owner-portal-pass' });
    assert.equal(reset.status, 200, JSON.stringify(reset.data)); assert.equal(reset.data.user.role, 'owner');
    ownerToken = reset.data.token;
    const me = await call('GET', '/owner/me', undefined, ownerToken);
    assert.equal(me.status, 200, JSON.stringify(me.data));
    assert.equal(me.data.stays.length, 1); assert.equal(me.data.stays[0].name, 'Misty Ridge Bungalow');
    assert.deepEqual(me.data.stays[0].rooms.map((u) => u.name), ['Valley Room', 'Family Suite']);
    assert.equal(me.data.stays[0].waitingRequests, 1);
    assert.equal((await call('GET', `/owner/stays/${stay._id}/calendar?month=${day(240).slice(0, 7)}`, undefined, ownerToken)).status, 404, 'not their stay');
    assert.equal((await call('GET', '/admin/packages', undefined, ownerToken)).status, 403);
    assert.equal((await call('GET', '/owner/me', undefined, ashaToken)).status, 403);
    assert.equal((await call('GET', '/owner/me')).status, 401);
    assert.equal((await call('POST', '/admin/owners', { name: 'X', email: 'owner@test.invalid', stays: [villaId] }, adminToken)).status, 400, 'an admin can\'t become an owner');
    assert.equal((await call('GET', '/admin/owners', undefined, adminToken)).data[0].active, true);
  });
  await test('owners see requests without the guest\'s contact details or price, and answer them', async () => {
    sent.length = 0;
    const list = await call('GET', '/owner/requests', undefined, ownerToken);
    assert.equal(list.status, 200, JSON.stringify(list.data));
    const request = list.data.find((x) => x._id === villaRequestId);
    assert.equal(request.roomsLabel, '2 × Valley Room · Breakfast & dinner');
    assert.equal(request.guests, 4); assert.equal(request.guestName, undefined);
    assert.equal(request.payout, villaStayCost);
    assert.equal(request.note, 'Honeymoon! Call me on [contact hidden] or write to [contact hidden]');
    assert.doesNotMatch(JSON.stringify(list.data), /98470|asha@|Asha|grandTotal|pricing|customer/);
    const answer = await call('POST', `/owner/requests/${villaRequestId}/reply`, { answer: 'no', note: 'Checking with family' }, ownerToken);
    assert.equal(answer.status, 200, JSON.stringify(answer.data));
    assert.match(sent.find((e) => e.to === 'admin-inbox@test.invalid').subject, /NO, cannot host/);
    assert.equal((await call('POST', `/owner/requests/${villaRequestId}/reply`, { answer: 'maybe' }, ownerToken)).status, 400);
  });
  await test('ask the owner on WhatsApp: the link answers without signing in; just opening it changes nothing', async () => {
    sent.length = 0;
    const info = await call('GET', `/admin/packages/${villaRequestId}/owner`, undefined, adminToken);
    assert.equal(info.status, 200, JSON.stringify(info.data));
    assert.equal(info.data.ownerName, 'Joseph'); assert.equal(info.data.reply.answer, 'no');
    assert.equal(info.data.accounts[0].email, 'joseph@test.invalid');
    assert.match(info.data.whatsappLink, /^https:\/\/wa\.me\/919447033333\?text=/);
    const text = decodeURIComponent(info.data.whatsappLink.split('?text=')[1]);
    assert.match(text, /Misty Ridge Bungalow/); assert.match(text, /2 × Valley Room/); assert.doesNotMatch(text, /Asha|98470/);
    assert.equal(typeof info.data.advanceCoversMargin, 'boolean');
    const token = info.data.replyLink.split('/owner/reply/')[1];
    const view = await call('GET', `/owner/reply/${token}`);
    assert.equal(view.status, 200, JSON.stringify(view.data)); assert.equal(view.data.open, true);
    assert.equal(view.data.request.stay.name, 'Misty Ridge Bungalow');
    assert.equal((await Package.findById(villaRequestId).select('+ownerReply').lean()).ownerReply.answer, 'no', 'opening the link changed nothing');
    const yes = await call('POST', `/owner/reply/${token}`, { answer: 'yes' });
    assert.equal(yes.status, 200, JSON.stringify(yes.data));
    assert.equal((await Package.findById(villaRequestId).select('+ownerReply').lean()).ownerReply.answer, 'yes');
    assert.equal((await call('GET', `/owner/reply/${token}x`)).status, 404);
    assert.equal((await call('GET', `/owner/reply/${adminToken}`)).status, 404, 'a login token is not a reply link');
    const asked = await call('POST', `/admin/packages/${villaRequestId}/ask-owner`, { channel: 'email' }, adminToken);
    assert.equal(asked.status, 200, JSON.stringify(asked.data));
    const ask = sent.find((e) => e.to === 'joseph@test.invalid');
    assert.match(ask.html, /owner\/reply\/[\w.-]+\?answer=yes/); assert.doesNotMatch(ask.html, /Asha|98470|asha@/);
  });
  await test('confirmed: the guest gets the real name, address and arrival note; the owner gets the guest\'s first name', async () => {
    sent.length = 0;
    const r = await call('PUT', `/admin/packages/${villaRequestId}/status`, { status: 'confirmed' }, adminToken);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const guestMail = sent.find((e) => /Booking confirmed/.test(e.subject) && e.to !== 'joseph@test.invalid');
    assert.match(guestMail.html, /Misty Ridge Bungalow/); assert.match(guestMail.html, /Pothamedu View Road/);
    assert.match(guestMail.html, /Ask for Joseph at the gate/); assert.match(guestMail.html, /advance of <strong>₹/);
    // Nothing is paid online: the email never asks the guest to pay on the website.
    assert.match(guestMail.html, /No online payment is needed/); assert.doesNotMatch(guestMail.html, /upi:\/\/|booking page<\/a>/);
    assert.doesNotMatch(guestMail.html, /9447011111|\+919447011111/, 'the front desk number comes the day before');
    const ownerMail = sent.find((e) => e.to === 'joseph@test.invalid');
    assert.match(ownerMail.subject, /Booking confirmed/); assert.match(ownerMail.html, /Asha K\./);
    assert.doesNotMatch(ownerMail.html, /98470|asha@test/);
    const own = (await call('GET', `/packages/${villaRequestId}`, undefined, ashaToken)).data;
    assert.equal(own.stayId.name, 'Misty Ridge Bungalow'); assert.equal(own.stayId.address, '12/400 Pothamedu View Road');
    assert.equal(own.stayId.listedAs, 'Hilltop bungalow near Pothamedu');
    assert.ok(own.stayId.mapLink); assert.equal(own.stayId.frontDeskPhone, undefined); assert.equal(own.stayId.ownerPhone, undefined);
    const bookings = await call('GET', '/owner/bookings', undefined, ownerToken);
    assert.equal(bookings.data[0].guestName, 'Asha K.');
  });
  await test('owner calendar: fewer rooms stops new bookings; closing nights with confirmed guests warns the team', async () => {
    sent.length = 0;
    const month = day(250).slice(0, 7);
    const cal = await call('GET', `/owner/stays/${villaId}/calendar?month=${month}`, undefined, ownerToken);
    assert.equal(cal.status, 200, JSON.stringify(cal.data));
    assert.equal(cal.data.days[0].units.length, 2);
    const set = await call('PUT', `/owner/stays/${villaId}/availability`, { from: day(250), to: day(251), roomType: cottageId, rooms: 0 }, ownerToken);
    assert.equal(set.status, 200, JSON.stringify(set.data)); assert.deepEqual(set.data.clashes, []);
    const blocked = await call('POST', '/packages/request', { stayId: villaId, roomTypeId: cottageId, numberOfPeople: 2, checkInDate: day(251), checkOutDate: day(252), phone: '9847012345' }, ashaToken);
    assert.equal(blocked.status, 400); assert.match(blocked.data.message, /No rooms available in Family Suite/);
    assert.equal((await call('PUT', `/owner/stays/${villaId}/availability`, { from: day(250), to: day(251), roomType: cottageId, rooms: 3 }, ownerToken)).status, 400, 'no more rooms than the room type has');
    await call('PUT', `/owner/stays/${villaId}/availability`, { from: day(250), to: day(251), roomType: cottageId, rooms: null }, ownerToken);
    const free = await call('GET', `/user/stays/details/${villaId}/rooms?checkIn=${day(251)}&checkOut=${day(252)}&guests=2`);
    assert.equal(free.data.options.find((o) => o.name === 'Family Suite').available, true, 'back to normal');
    const close = await call('PUT', `/owner/stays/${villaId}/availability`, { from: day(240), to: day(240), close: true }, ownerToken);
    assert.equal(close.status, 200);
    assert.equal(close.data.clashes.length, 1); assert.equal(close.data.clashes[0].booked, 2);
    assert.match(sent.find((e) => e.to === 'admin-inbox@test.invalid').subject, /owner closed nights that have bookings/);
    await call('PUT', `/owner/stays/${villaId}/availability`, { from: day(240), to: day(240), close: false }, ownerToken);
    assert.equal((await call('PUT', `/owner/stays/${villaId}/availability`, { from: day(-5), to: day(-3), close: true }, ownerToken)).status, 400, 'the past stays as it was');
    const fresh = (await call('GET', `/user/stays/details/${villaId}`)).data;
    assert.ok(fresh.availabilityUpdatedAt, 'guests see when the calendar was last updated');
    const admin = await call('GET', `/admin/stays/${villaId}/calendar?month=${day(240).slice(0, 7)}`, undefined, adminToken);
    assert.equal(admin.status, 200, JSON.stringify(admin.data));
    assert.equal(admin.data.stay.availabilityUpdatedBy, 'owner');
    assert.ok(admin.data.bookings.some((b) => b._id === villaRequestId && b.status === 'confirmed' && b.rooms === '2 × Valley Room · Breakfast & dinner'), JSON.stringify(admin.data.bookings));
  });
  await test('owner payout: recorded by the team, emailed to the owner, shown in the portal', async () => {
    sent.length = 0;
    const r = await call('PUT', `/admin/packages/${villaRequestId}/owner-payout`, { amount: 15000, paidOn: day(0), method: 'upi', reference: 'UPI123' }, adminToken);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.ok(sent.some((e) => e.to === 'joseph@test.invalid' && /Payment sent: ₹15,000/.test(e.subject)));
    const bookings = await call('GET', '/owner/bookings', undefined, ownerToken);
    assert.equal(bookings.data[0].paid.amount, 15000); assert.equal(bookings.data[0].paid.reference, 'UPI123');
    assert.equal((await call('PUT', `/admin/packages/${villaRequestId}/owner-payout`, { amount: -5 }, adminToken)).status, 400);
    const dash = (await call('GET', '/admin/dashboard', undefined, adminToken)).data;
    for (const field of ['ownerRepliesWaiting', 'ownerPayoutsDue', 'staleCalendars', 'newReviews']) assert.equal(typeof dash[field], 'number', field);
  });
  await test('tour packages with a room-type stay use its first room type and show only the listed name', async () => {
    const pkg = await TourPackage.create({ title: 'Clouds Weekend', description: 'x', price: 9000, image: 'https://x.test/c.jpg', stayId: villaId, duration: { days: 2, nights: 1 } });
    const pub = (await call('GET', `/tour-packages/${pkg._id}`)).data;
    assert.equal(pub.stayId.name, 'Hilltop bungalow near Pothamedu');
    assert.doesNotMatch(JSON.stringify(pub), /Misty Ridge|Pothamedu View Road|9447|costPerPerson/);
    const availability = (await call('GET', `/tour-packages/${pkg._id}/availability?checkIn=${day(280)}&guests=4`)).data;
    assert.equal(availability.available, true, JSON.stringify(availability)); assert.equal(availability.rooms, 2);
    const listed = (await call('GET', `/tour-packages?checkIn=${day(280)}&guests=2`)).data.find((p) => p.title === 'Clouds Weekend');
    assert.equal(listed.stayId.name, 'Hilltop bungalow near Pothamedu');
  });

  let trekId;
  await test('experiences: start times with their own places, private trips priced per group, yearly closed seasons', async () => {
    const r = await call('POST', '/admin/sightseeing', {
      name: 'Meesapulimala Trek', pricePerPerson: 2500, costPerPerson: 1800, duration: 'Full day', description: 'x', location: 'Meesapulimala',
      slots: [{ time: '09:00', capacity: 4 }, { time: '05:30', label: 'Sunrise', capacity: 6 }],
      privatePrice: 9000, privateCost: 7000, privateGroupSize: 4,
      closedSeasons: [{ from: day(300).slice(5), to: day(302).slice(5), reason: 'Forest closed' }],
      meetingPoint: 'KFDC office, Suryanelli', coordinates: '10.0123, 77.1456', operatorName: 'KFDC', operatorPhone: '9447044444',
      difficulty: 'challenging', rainPlan: 'Moved to the next day for free'
    }, adminToken);
    assert.equal(r.status, 201, JSON.stringify(r.data));
    trekId = r.data.item._id;
    assert.deepEqual(r.data.item.slots.map((s) => s.time), ['05:30', '09:00'], 'start times are kept in order');
    const pub = (await call('GET', `/user/sightseeing/details/${trekId}`)).data;
    for (const field of ['meetingPoint', 'operatorName', 'operatorPhone', 'costPerPerson', 'privateCost', 'coordinates']) assert.equal(field in pub, false, field);
    assert.equal(pub.privatePrice, 9000); assert.deepEqual(pub.area, { lat: 10.01, lng: 77.15 });
    const price = await call('POST', '/user/calculate-price', { numberOfPeople: 5, checkInDate: day(260), checkOutDate: day(261), sightseeingSchedule: [{ sightseeing: trekId, date: day(260), time: '05:30', private: true }] });
    assert.equal(price.status, 200, JSON.stringify(price.data));
    assert.equal(price.data.pricing.sightseeingTotal, 18000, 'two private groups of up to 4');
    assert.equal(price.data.breakdown.activities[0].groups, 2);
    const badTime = await call('POST', '/user/calculate-price', { numberOfPeople: 2, checkInDate: day(260), checkOutDate: day(261), sightseeingSchedule: [{ sightseeing: trekId, date: day(260), time: '07:00' }] });
    assert.equal(badTime.status, 400); assert.match(badTime.data.message, /start times/);
    const first = await call('POST', '/packages/request', { numberOfPeople: 3, checkInDate: day(260), checkOutDate: day(261), sightseeingSchedule: [{ sightseeing: trekId, date: day(260), time: '09:00' }], phone: '9847012345' }, ashaToken);
    assert.equal(first.status, 201, JSON.stringify(first.data));
    assert.equal(first.data.package.sightseeingSchedule[0].time, '09:00');
    const full = await call('POST', '/packages/request', { numberOfPeople: 2, checkInDate: day(260), checkOutDate: day(261), sightseeingSchedule: [{ sightseeing: trekId, date: day(260), time: '09:00' }], phone: '9847012345' }, ashaToken);
    assert.equal(full.status, 400); assert.match(full.data.message, /only 1 place left on .* at 09:00/);
    const cal = (await call('GET', `/user/sightseeing/details/${trekId}/calendar?month=${day(260).slice(0, 7)}&guests=2`)).data;
    const d260 = cal.days.find((d) => d.date === day(260));
    assert.deepEqual(d260.slots.map((s) => [s.time, s.left, s.available]), [['05:30', 6, true], ['09:00', 1, false]]);
    const closed = await call('POST', '/packages/request', { numberOfPeople: 1, checkInDate: day(301), checkOutDate: day(302), sightseeingSchedule: [{ sightseeing: trekId, date: day(301) }], phone: '9847012345' }, ashaToken);
    assert.equal(closed.status, 400); assert.match(closed.data.message, /Forest closed/);
    const listed = (await call('GET', `/user/sightseeing?checkIn=${day(301)}&checkOut=${day(302)}&guests=1&includeFull=1`)).data.find((a) => a._id === trekId);
    assert.equal(listed.available, false);
    const confirmed = await call('PUT', `/admin/packages/${first.data.package._id}/status`, { status: 'confirmed' }, adminToken);
    assert.equal(confirmed.status, 200);
    const own = (await call('GET', `/packages/${first.data.package._id}`, undefined, ashaToken)).data;
    assert.equal(own.sightseeingSchedule[0].sightseeing.meetingPoint, 'KFDC office, Suryanelli', 'confirmed guests get the meeting point');
    assert.equal(own.sightseeingSchedule[0].sightseeing.operatorPhone, undefined);
  });
  await test('experiences: private-only activity requires no pricePerPerson', async () => {
    const r = await call('POST', '/admin/sightseeing', {
      name: 'Ponmudi Jeep Package', duration: '3 hours', description: 'Jeep', location: 'Ponmudi',
      privateOnly: true, privatePrice: 3000, privateGroupSize: 6
    }, adminToken);
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.equal(r.data.item.pricePerPerson, 0);
    assert.equal(r.data.item.privateOnly, true);
    assert.equal(r.data.item.privatePrice, 3000);
  });

  await test('settings: advance and Google rating are public; asking owners automatically is not', async () => {
    assert.equal((await call('PUT', '/admin/settings', { advancePercent: 120 }, adminToken)).status, 400);
    assert.equal((await call('PUT', '/admin/settings', { googleRating: 7 }, adminToken)).status, 400);
    const ok = await call('PUT', '/admin/settings', { advancePercent: 40, googleRating: 4.8, googleReviewCount: 212, autoAskOwners: true }, adminToken);
    assert.equal(ok.status, 200, JSON.stringify(ok.data));
    const pub = (await call('GET', '/settings')).data;
    assert.equal(pub.advancePercent, 40); assert.equal(pub.googleRating, 4.8); assert.equal(pub.googleReviewCount, 212);
    assert.equal('autoAskOwners' in pub, false);
  });
  await test('with "ask owners automatically" on, a new request emails the owner straight away with yes/no buttons', async () => {
    sent.length = 0;
    const r = await call('POST', '/packages/request', { stayId: villaId, roomTypeId: cottageId, numberOfPeople: 2, checkInDate: day(270), checkOutDate: day(271), phone: '9847012345' }, ashaToken);
    assert.equal(r.status, 201, JSON.stringify(r.data));
    const ask = sent.find((e) => e.to === 'joseph@test.invalid');
    assert.match(ask.subject, /Can you host/); assert.match(ask.html, /owner\/reply\/[\w.-]+\?answer=no/);
    assert.doesNotMatch(ask.html, /Asha|98470|asha@/);
    assert.ok((await Package.findById(r.data.package._id).select('+ownerAskedAt').lean()).ownerAskedAt);
    await Package.updateOne({ _id: r.data.package._id }, { ownerAskedAt: new Date(Date.now() - 7 * 3600000) });
    await M('JobRun').deleteMany({ key: /^admin-summary/ });
    const { sendAdminSummary } = require(path.join(SERVER, 'utils/dailyEmails.js'));
    sent.length = 0;
    assert.equal(await sendAdminSummary(new Date()), 'sent');
    const summary = sent.find((e) => e.to === 'admin-inbox@test.invalid');
    assert.match(summary.html, /Owners who have not answered/); assert.match(summary.subject, /owner to chase/);
    await call('PUT', '/admin/settings', { autoAskOwners: false, advancePercent: 30 }, adminToken);
  });
  await test('a room type with upcoming bookings can\'t be removed; edits keep room ids and costs', async () => {
    const admin = (await call('GET', `/admin/stays/${villaId}`, undefined, adminToken)).data;
    const removed = await call('PUT', `/admin/stays/${villaId}`, { roomTypes: admin.roomTypes.filter((t) => t.name !== 'Family Suite') }, adminToken);
    assert.equal(removed.status, 400); assert.match(removed.data.message, /Family Suite.*upcoming bookings/);
    const edited = admin.roomTypes.map((t) => (t.name === 'Valley Room' ? { ...t, pricePerNight: 4200 } : t));
    const ok = await call('PUT', `/admin/stays/${villaId}`, { roomTypes: edited }, adminToken);
    assert.equal(ok.status, 200, JSON.stringify(ok.data));
    assert.equal(ok.data.item.pricePerNight, 4200); assert.equal(ok.data.item.roomTypes[0].costPerNight, 3000);
    assert.equal(ok.data.item.roomTypes[1]._id, cottageId, 'room types keep their ids');
  });
  await test('owners get a weekly "is your calendar up to date?" email; one tap confirms it', async () => {
    sent.length = 0;
    await Stay.updateOne({ _id: villaId }, { $set: { availabilityUpdatedAt: new Date(Date.now() - 10 * DAY) }, $unset: { availabilityReminderSentAt: 1 } });
    const { sendCalendarReminders } = require(path.join(SERVER, 'utils/dailyEmails.js'));
    assert.equal(await sendCalendarReminders(new Date()), 1);
    assert.equal(await sendCalendarReminders(new Date()), 0, 'once a week');
    const mail = sent.find((e) => e.to === 'joseph@test.invalid');
    const token = (mail.html.match(/owner\/check\/([\w.-]+)/) || [])[1];
    const view = await call('GET', `/owner/calendar-check/${token}`);
    assert.equal(view.status, 200, JSON.stringify(view.data)); assert.equal(view.data.stay.name, 'Misty Ridge Bungalow');
    assert.equal((await call('POST', `/owner/calendar-check/${token}`)).status, 200);
    const fresh = await Stay.findById(villaId).lean();
    assert.ok(Date.now() - new Date(fresh.availabilityUpdatedAt) < 60000); assert.equal(fresh.availabilityUpdatedBy, 'owner');
    assert.equal((await call('POST', `/owner/calendar-check/${token.slice(0, -2)}`)).status, 404);
  });
  await test('reviews: only from completed trips, through the link in the thank-you email', async () => {
    sent.length = 0;
    const done = await call('PUT', `/admin/packages/${villaRequestId}/status`, { status: 'completed' }, adminToken);
    assert.equal(done.status, 200, JSON.stringify(done.data));
    const mail = sent.find((e) => /Thank you for travelling/.test(e.subject));
    const token = (mail.html.match(/https:\/\/example-site\.test\/review\/([\w.-]+)/) || [])[1];
    assert.ok(token, 'review link in the thank-you email');
    const page = await call('GET', `/reviews/booking/${token}`);
    assert.equal(page.status, 200, JSON.stringify(page.data));
    assert.equal(page.data.name, 'Asha K.'); assert.deepEqual(page.data.items.map((i) => i.itemType), ['stay']);
    const post = await call('POST', `/reviews/booking/${token}`, { reviews: [{ itemType: 'stay', item: villaId, rating: 5, text: 'Woke up above the clouds', travellerType: 'couple' }] });
    assert.equal(post.status, 200, JSON.stringify(post.data));
    let pub = (await call('GET', `/reviews?type=stay&item=${villaId}`)).data;
    assert.equal(pub.count, 1); assert.equal(pub.average, 5); assert.equal(pub.reviews[0].name, 'Asha K.');
    assert.equal(pub.reviews[0].booking, undefined); assert.equal(pub.distribution[5], 1);
    const listed = (await call('GET', '/user/stays/all')).data.find((s) => s._id === villaId);
    assert.equal(listed.rating, 5); assert.equal(listed.reviewCount, 1);
    await call('POST', `/reviews/booking/${token}`, { reviews: [{ itemType: 'stay', item: villaId, rating: 4 }] });
    pub = (await call('GET', `/reviews?type=stay&item=${villaId}`)).data;
    assert.equal(pub.count, 1, 'sending again changes the review'); assert.equal(pub.average, 4);
    assert.equal((await call('POST', `/reviews/booking/${token}`, { reviews: [{ itemType: 'stay', item: stay._id, rating: 1 }] })).status, 400, 'only this trip');
    assert.equal((await call('POST', `/reviews/booking/${token}`, { reviews: [{ itemType: 'stay', item: villaId, rating: 9 }] })).status, 400);
    assert.ok((await call('GET', `/packages/${villaRequestId}`, undefined, ashaToken)).data.reviewToken, 'the booking page has the link too');
    const all = await call('GET', '/admin/reviews', undefined, adminToken);
    const review = all.data.find((rv) => rv.itemName === 'Misty Ridge Bungalow');
    await call('PUT', `/admin/reviews/${review._id}`, { reply: 'Thank you Asha!' }, adminToken);
    assert.equal((await call('GET', `/reviews?type=stay&item=${villaId}`)).data.reviews[0].reply, 'Thank you Asha!');
    await call('PUT', `/admin/reviews/${review._id}`, { status: 'hidden' }, adminToken);
    assert.equal((await call('GET', `/reviews?type=stay&item=${villaId}`)).data.count, 0, 'hidden reviews are not shown');
    assert.equal((await call('GET', '/reviews/booking/not-a-token')).status, 404);
    const unfinished = await Package.findOne({ status: 'booked' });
    const { reviewToken } = require(path.join(SERVER, 'utils/signedLinks.js'));
    assert.equal((await call('GET', `/reviews/booking/${reviewToken(unfinished)}`)).status, 400, 'not before the trip is complete');
  });
  await test('removing an owner signs them out and takes the portal away', async () => {
    const r = await call('DELETE', `/admin/owners/${ownerId}`, undefined, adminToken);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal((await call('GET', '/owner/me', undefined, ownerToken)).status, 401);
    assert.equal((await User.findById(ownerId)).role, 'user');
  });

  console.log('\nFull property and rooms');
  let estateId; let deluxeId; let wholeId; let estateGuestToken;
  await test('a stay sells rooms (one card per kind) and the full property; guests never see our costs', async () => {
    const reg = await call('POST', '/auth/register', { name: 'Meera Das', email: 'meera.estate@test.invalid', password: 'secret123', phone: '9847066666' });
    assert.equal(reg.status, 201, JSON.stringify(reg.data)); estateGuestToken = reg.data.token;
    const empty = await call('POST', '/admin/stays', { name: 'Nothing to sell', category: 'basic', location: 'x', roomTypes: [] }, adminToken);
    assert.equal(empty.status, 400); assert.match(empty.data.message, /full property price, or at least one room/);
    const badWhole = await call('POST', '/admin/stays', { name: 'X', category: 'basic', location: 'x', wholeProperty: { pricePerNight: 9000 } }, adminToken);
    assert.equal(badWhole.status, 400); assert.match(badWhole.data.message, /most guests/);
    const r = await call('POST', '/admin/stays', {
      name: 'Green Estate', category: 'premium', location: 'Pallivasal', images: ['https://x.test/estate.jpg'],
      roomTypes: [
        { name: 'Deluxe Room', pricePerNight: 4000, costPerNight: 3000, maxOccupancy: 2, totalRooms: 2 },
        { name: 'Superior Room', pricePerNight: 3000, costPerNight: 2200, maxOccupancy: 3, totalRooms: 1 }
      ],
      wholeProperty: { pricePerNight: 12000, costPerNight: 9000, maxGuests: 10 }
    }, adminToken);
    assert.equal(r.status, 201, JSON.stringify(r.data));
    const estate = r.data.item;
    estateId = estate._id; deluxeId = estate.roomTypes[0]._id; wholeId = estate.wholeProperty._id;
    assert.equal(estate.pricePerNight, 3000, 'the cheapest room'); assert.equal(estate.totalRooms, 3); assert.equal(estate.maxOccupancy, 3);
    assert.equal(estate.wholeProperty.costPerNight, 9000, 'admins see the full property cost');
    const pub = (await call('GET', `/user/stays/details/${estateId}`)).data;
    assert.deepEqual(pub.roomTypes.map((t) => t.name), ['Deluxe Room', 'Superior Room', 'Full Property']);
    const whole = pub.roomTypes[2];
    assert.equal(whole.whole, true); assert.equal(whole._id, wholeId); assert.equal(whole.pricePerNight, 12000);
    assert.equal(whole.maxOccupancy, 10); assert.equal(whole.rooms, 3, 'how many rooms it has');
    assert.doesNotMatch(JSON.stringify(pub), /costPerNight|9000|wholeProperty/);
  });
  await test('a group too big for the rooms gets the full property: one price, any number up to its limit', async () => {
    const r = await call('GET', `/user/stays/details/${estateId}/rooms?checkIn=${day(330)}&checkOut=${day(332)}&guests=8`);
    const whole = r.data.options.find((o) => o.name === 'Full Property');
    assert.equal(whole.available, true); assert.equal(whole.roomsNeeded, 1); assert.equal(whole.total, 24000);
    assert.equal(r.data.options.find((o) => o.name === 'Deluxe Room').fits, false, '8 guests need 4 Deluxe rooms; there are 2');
    const listed = (await call('GET', `/user/stays/premium?checkIn=${day(330)}&checkOut=${day(332)}&guests=8`)).data.find((s) => s._id === estateId);
    assert.ok(listed, 'listed for the group'); assert.equal(listed.quote.roomTypeName, 'Full Property'); assert.equal(listed.quote.total, 24000);
    const price = await call('POST', '/user/calculate-price', { stayId: estateId, roomTypeId: wholeId, numberOfRooms: 3, numberOfPeople: 8, checkInDate: day(330), checkOutDate: day(332) });
    assert.equal(price.status, 200, JSON.stringify(price.data));
    assert.equal(price.data.pricing.stayTotal, 24000); assert.equal(price.data.numberOfRooms, 1); assert.equal(price.data.roomTypeName, 'Full Property');
    const tooMany = await call('POST', '/user/calculate-price', { stayId: estateId, roomTypeId: wholeId, numberOfPeople: 11, checkInDate: day(330), checkOutDate: day(332) });
    assert.equal(tooMany.status, 400); assert.match(tooMany.data.message, /full property takes up to 10 guests/);
  });
  await test('booking the full property takes every room; a booked or closed room stops the full property', async () => {
    sent.length = 0;
    const booked = await call('POST', '/packages/request', { stayId: estateId, roomTypeId: wholeId, numberOfPeople: 8, checkInDate: day(330), checkOutDate: day(332), phone: '9847066666' }, estateGuestToken);
    assert.equal(booked.status, 201, JSON.stringify(booked.data));
    const team = sent.find((e) => e.to === 'admin-inbox@test.invalid');
    assert.match(team.html, /Full Property/); assert.match(team.html, /Rooms:<\/strong> Full property/);
    const during = await call('GET', `/user/stays/details/${estateId}/rooms?checkIn=${day(331)}&checkOut=${day(333)}&guests=2`);
    for (const option of during.data.options) assert.equal(option.available, false, option.name);
    const room = await call('POST', '/packages/request', { stayId: estateId, roomTypeId: deluxeId, numberOfPeople: 2, checkInDate: day(331), checkOutDate: day(332), phone: '9847066666' }, estateGuestToken);
    assert.equal(room.status, 400); assert.match(room.data.message, /No rooms available in Deluxe Room/);
    assert.equal((await call('GET', `/user/stays/premium?checkIn=${day(331)}&checkOut=${day(332)}&guests=2`)).data.some((s) => s._id === estateId), false, 'not listed while it is taken');
    const after = await call('GET', `/user/stays/details/${estateId}/rooms?checkIn=${day(332)}&checkOut=${day(333)}&guests=2`);
    assert.ok(after.data.options.every((o) => o.available), 'free again on the check-out night');

    const oneRoom = await call('POST', '/packages/request', { stayId: estateId, roomTypeId: deluxeId, numberOfPeople: 2, checkInDate: day(340), checkOutDate: day(341), phone: '9847066666' }, estateGuestToken);
    assert.equal(oneRoom.status, 201, JSON.stringify(oneRoom.data));
    const whole = await call('POST', '/packages/request', { stayId: estateId, roomTypeId: wholeId, numberOfPeople: 6, checkInDate: day(340), checkOutDate: day(342), phone: '9847066666' }, estateGuestToken);
    assert.equal(whole.status, 400); assert.match(whole.data.message, /can't be booked as a full property for these dates/);
    const others = await call('GET', `/user/stays/details/${estateId}/rooms?checkIn=${day(340)}&checkOut=${day(341)}&guests=2`);
    assert.equal(others.data.options.find((o) => o.name === 'Deluxe Room').freeRooms, 1, 'the other Deluxe room is still free');

    const closeRoom = await call('PUT', `/admin/stays/${estateId}/availability`, { from: day(345), to: day(345), roomType: deluxeId, rooms: 1 }, adminToken);
    assert.equal(closeRoom.status, 200, JSON.stringify(closeRoom.data));
    const fewer = await call('GET', `/user/stays/details/${estateId}/rooms?checkIn=${day(345)}&checkOut=${day(346)}&guests=2`);
    assert.equal(fewer.data.options.find((o) => o.name === 'Full Property').available, false, 'a room closed by the owner');
    const closeWhole = await call('PUT', `/admin/stays/${estateId}/availability`, { from: day(346), to: day(346), roomType: wholeId, rooms: 0 }, adminToken);
    assert.equal(closeWhole.status, 200, JSON.stringify(closeWhole.data));
    const roomsOnly = await call('GET', `/user/stays/details/${estateId}/rooms?checkIn=${day(346)}&checkOut=${day(347)}&guests=2`);
    assert.equal(roomsOnly.data.options.find((o) => o.name === 'Full Property').available, false);
    assert.equal(roomsOnly.data.options.find((o) => o.name === 'Deluxe Room').available, true, 'rooms still sell');

    const confirmed = await call('PUT', `/admin/packages/${booked.data.package._id}/status`, { status: 'confirmed' }, adminToken);
    assert.equal(confirmed.status, 200, JSON.stringify(confirmed.data));
    const fewerRooms = await call('PUT', `/admin/stays/${estateId}/availability`, { from: day(331), to: day(331), roomType: deluxeId, rooms: 1 }, adminToken);
    assert.equal(fewerRooms.status, 200, JSON.stringify(fewerRooms.data));
    assert.deepEqual(fewerRooms.data.clashes.map((c) => [c.roomType, c.booked, c.open]), [['Deluxe Room', 2, 1]], 'the group has every room');
    await call('PUT', `/admin/stays/${estateId}/availability`, { from: day(331), to: day(331), roomType: deluxeId, rooms: null }, adminToken);

    const cal = await call('GET', `/admin/stays/${estateId}/calendar?month=${day(330).slice(0, 7)}`, undefined, adminToken);
    assert.equal(cal.status, 200, JSON.stringify(cal.data));
    assert.ok(cal.data.stay.rooms.some((u) => u.whole && u.name === 'Full Property'));
    const night = cal.data.days.find((d) => d.date === day(330));
    assert.equal(night.units.find((u) => u.whole).booked, 1);
    assert.ok(night.units.filter((u) => !u.whole).every((u) => u.free === 0 && u.wholeBooked));
    assert.ok(cal.data.bookings.some((b) => b.rooms === 'Full Property'), JSON.stringify(cal.data.bookings));
  });
  await test('the full property can\'t be turned off while it has upcoming guests; a stay can sell only the full property', async () => {
    const admin = (await call('GET', `/admin/stays/${estateId}`, undefined, adminToken)).data;
    const off = await call('PUT', `/admin/stays/${estateId}`, { roomTypes: admin.roomTypes, wholeProperty: null }, adminToken);
    assert.equal(off.status, 400); assert.match(off.data.message, /full property has upcoming bookings/);
    const kept = await call('PUT', `/admin/stays/${estateId}`, { wholeProperty: { ...admin.wholeProperty, pricePerNight: 13000 } }, adminToken);
    assert.equal(kept.status, 200, JSON.stringify(kept.data));
    assert.equal(kept.data.item.wholeProperty._id, wholeId, 'the same full property, so its bookings stay with it');
    assert.equal(kept.data.item.wholeProperty.pricePerNight, 13000);

    const villa = await call('POST', '/admin/stays', { name: 'Cloud Villa', category: 'luxury', location: 'Anachal', roomTypes: [], wholeProperty: { pricePerNight: 8000, maxGuests: 12 } }, adminToken);
    assert.equal(villa.status, 201, JSON.stringify(villa.data));
    assert.equal(villa.data.item.pricePerNight, 8000); assert.equal(villa.data.item.maxOccupancy, 12); assert.equal(villa.data.item.totalRooms, 1);
    const listed = (await call('GET', `/user/stays/all?checkIn=${day(335)}&checkOut=${day(336)}&guests=12`)).data.find((s) => s._id === villa.data.item._id);
    assert.ok(listed); assert.equal(listed.quote.roomTypeName, 'Full Property'); assert.equal(listed.quote.total, 8000);
    const cal = await call('GET', `/admin/stays/${villa.data.item._id}/calendar?month=${day(335).slice(0, 7)}`, undefined, adminToken);
    assert.deepEqual(cal.data.stay.rooms.map((u) => u.name), ['Full Property']);
    assert.equal((await call('DELETE', `/admin/stays/${villa.data.item._id}`, undefined, adminToken)).status, 200);
  });
  await test('extra beds: a price, our cost and how many fit; a bigger group gets them before a second room', async () => {
    const room = { name: 'Double Room', pricePerNight: 3000, costPerNight: 2200, maxOccupancy: 2, totalRooms: 2 };
    const add = (extra) => call('POST', '/admin/stays', { name: 'Pine Rooms', location: 'Pothamedu', roomTypes: [{ ...room, ...extra }] }, adminToken);
    const noPrice = await add({ maxExtraBeds: 1 });
    assert.equal(noPrice.status, 400); assert.match(noPrice.data.message, /Double Room: add the extra bed price/);
    assert.equal((await add({ extraBedPrice: 800, maxExtraBeds: 9 })).status, 400);
    const made = await add({ extraBedPrice: 800, extraBedCost: 550 });
    assert.equal(made.status, 201, JSON.stringify(made.data));
    const id = made.data.item._id; const saved = made.data.item.roomTypes[0];
    assert.equal(saved.maxExtraBeds, 1, 'one bed when the number is left empty'); assert.equal(saved.extraBedCost, 550, 'admins see the cost');
    const pub = (await call('GET', `/user/stays/details/${id}`)).data;
    assert.equal(pub.roomTypes[0].extraBedPrice, 800); assert.equal(pub.roomTypes[0].maxExtraBeds, 1);
    assert.doesNotMatch(JSON.stringify(pub), /extraBedCost|550/);

    const optionFor = async (guests) => (await call('GET', `/user/stays/details/${id}/rooms?checkIn=${day(300)}&checkOut=${day(302)}&guests=${guests}`)).data.options[0];
    const pick = ({ roomsNeeded, extraBeds, total, fits }) => ({ roomsNeeded, extraBeds, total, fits });
    assert.deepEqual(pick(await optionFor(2)), { roomsNeeded: 1, extraBeds: 0, total: 6000, fits: true });
    assert.deepEqual(pick(await optionFor(3)), { roomsNeeded: 1, extraBeds: 1, total: 7600, fits: true });
    assert.deepEqual(pick(await optionFor(6)), { roomsNeeded: 2, extraBeds: 2, total: 15200, fits: true });
    assert.equal((await optionFor(7)).fits, false);
    const listed = (await call('GET', `/user/stays/all?checkIn=${day(300)}&checkOut=${day(302)}&guests=3`)).data.find((s) => s._id === id);
    assert.equal(listed.roomsNeeded, 1); assert.equal(listed.quote.extraBeds, 1); assert.equal(listed.quote.total, 7600);

    const trip = { stayId: id, roomTypeId: saved._id, numberOfPeople: 3, checkInDate: day(300), checkOutDate: day(302) };
    const price = await call('POST', '/user/calculate-price', trip);
    assert.equal(price.data.pricing.stayTotal, 7600); assert.equal(price.data.breakdown.bedsTotal, 1600); assert.equal(price.data.extraBeds, 1);
    const twoRooms = await call('POST', '/user/calculate-price', { ...trip, numberOfRooms: 2 });
    assert.equal(twoRooms.data.pricing.stayTotal, 12000, 'a second room instead of the bed'); assert.equal(twoRooms.data.extraBeds, 0);
    const tooFew = await call('POST', '/user/calculate-price', { ...trip, numberOfPeople: 4, numberOfRooms: 1 });
    assert.equal(tooFew.status, 400); assert.match(tooFew.data.message, /2 per room \(3 with extra beds\)/);

    sent.length = 0;
    const asked = await call('POST', '/packages/request', { ...trip, phone: '9847066666' }, estateGuestToken);
    assert.equal(asked.status, 201, JSON.stringify(asked.data));
    assert.match(sent.find((e) => e.to === 'admin-inbox@test.invalid').html, /1 × Double Room \+ 1 extra bed/);
    const booking = await M('Package').findById(asked.data.package._id).select('+stayCost +costTotal').lean();
    assert.equal(booking.extraBeds, 1); assert.equal(booking.stayCost, 2 * 2200 + 2 * 550, 'the bed is in what we pay the owner');

    const off = await call('PUT', `/admin/stays/${id}`, { roomTypes: [{ ...room, _id: saved._id }] }, adminToken);
    assert.equal(off.status, 200, JSON.stringify(off.data));
    assert.equal((await optionFor(3)).roomsNeeded, 2, 'no extra beds any more');
  });
  await test('an old stay with its own price keeps working, and its calendar moves to its first room when rooms are added', async () => {
    const old = await call('POST', '/admin/stays', { name: 'Old Homestay', category: 'basic', location: 'x', pricePerNight: 1500, maxOccupancy: 2, totalRooms: 3 }, adminToken);
    assert.equal(old.status, 201, JSON.stringify(old.data));
    const id = old.data.item._id;
    assert.equal((await call('PUT', `/admin/stays/${id}/availability`, { from: day(350), to: day(350), rooms: 1 }, adminToken)).status, 200);
    const rooms = await call('PUT', `/admin/stays/${id}`, { roomTypes: [{ name: 'Standard Room', pricePerNight: 1500, maxOccupancy: 2, totalRooms: 3 }] }, adminToken);
    assert.equal(rooms.status, 200, JSON.stringify(rooms.data));
    const free = await call('GET', `/user/stays/details/${id}/rooms?checkIn=${day(350)}&checkOut=${day(351)}&guests=2`);
    assert.equal(free.data.options[0].name, 'Standard Room'); assert.equal(free.data.options[0].freeRooms, 1, 'the closed rooms stay closed');
    assert.equal((await call('PUT', `/admin/stays/${id}`, { roomTypes: [] }, adminToken)).status, 400, 'something must be for sale');
    assert.equal((await call('DELETE', `/admin/stays/${id}`, undefined, adminToken)).status, 200);
  });

  console.log('\nBike rental agencies');
  const Agency = M('Agency'); const VehicleHold = M('VehicleHold');
  const activa = await Transportation.create({ type: 'scooter_rental', name: 'Honda Activa', pricePerDay: 500, costPerDay: 350, totalQuantity: 4, deposit: 2000, helmets: 2, documents: ['Driving licence'], handoverNote: 'We bring it to your stay at 9 AM' });
  const bullet = await Transportation.create({ type: 'bike_rental', name: 'Classic 350', pricePerDay: 1200, costPerDay: 900, totalQuantity: 2 });
  const otherActiva = await Transportation.create({ type: 'scooter_rental', name: 'Activa 125', pricePerDay: 500, costPerDay: 400, totalQuantity: 3 });
  let agencyId; let rentals; let rentalsLogin; let rentalsToken;
  const freeOn = async (id, from, to) => (await call('GET', `/user/transportation?checkIn=${from}&checkOut=${to}&includeFull=1`)).data.find((v) => v._id === String(id));
  const rent = (body, token = ashaToken) => call('POST', '/packages/request', { numberOfPeople: 2, phone: '9847012345', ...body }, token);

  await test('admin adds an agency with its bikes and a login: the invitation opens a panel with those bikes only', async () => {
    sent.length = 0;
    const r = await call('POST', '/admin/agencies', { name: 'Hill Wheels', contactName: 'Biju', phone: '9447088888', whatsapp: '9447099999', payoutDetails: 'biju@okaxis', email: 'Biju@Test.invalid', vehicles: [activa._id, bullet._id] }, adminToken);
    assert.equal(r.status, 201, JSON.stringify(r.data));
    rentals = r.data.agency; agencyId = rentals._id; rentalsLogin = rentals.accounts[0];
    assert.deepEqual(rentals.vehicles.map((v) => v.name).sort(), ['Classic 350', 'Honda Activa']);
    assert.equal(rentals.whatsapp, '+919447099999'); assert.equal(rentalsLogin.active, false);
    const mail = sent.find((e) => e.to === 'biju@test.invalid');
    assert.match(mail.subject, /rental panel/);
    const reset = await call('POST', '/auth/reset-password', { token: linkFrom(mail, 'reset-password'), password: 'hill-wheels-pass' });
    assert.equal(reset.data.user.role, 'owner'); rentalsToken = reset.data.token;
    const me = await call('GET', '/owner/me', undefined, rentalsToken);
    assert.equal(me.status, 200, JSON.stringify(me.data));
    assert.equal(me.data.agency.name, 'Hill Wheels'); assert.equal(me.data.stays.length, 0);
    assert.deepEqual(me.data.vehicles.map((v) => [v.name, v.total, v.freeToday]).sort(), [['Classic 350', 2, 2], ['Honda Activa', 4, 4]]);
    const raw = JSON.stringify(me.data);
    assert.doesNotMatch(raw, /pricePerDay|500|1200/, 'what guests pay is not shown to the agency');
    const month = day(200).slice(0, 7);
    assert.equal((await call('GET', `/owner/vehicles/${otherActiva._id}/calendar?month=${month}`, undefined, rentalsToken)).status, 404, 'not their bike');
    assert.equal((await call('POST', `/owner/vehicles/${otherActiva._id}/holds`, { from: day(200), to: day(200) }, rentalsToken)).status, 404);
    assert.equal((await call('GET', '/admin/agencies', undefined, rentalsToken)).status, 403);
    assert.equal((await call('GET', '/admin/owners', undefined, adminToken)).data.some((o) => o.email === 'biju@test.invalid'), false, 'agencies are not listed with the stay owners');
    assert.equal((await call('POST', '/admin/agencies', { name: 'Copy', email: 'biju@test.invalid' }, adminToken)).status, 400);
    assert.equal((await call('POST', '/admin/agencies', { name: '' }, adminToken)).status, 400);
  });

  await test('guests never see the agency, our cost or the handover note before booking', async () => {
    const detail = (await call('GET', `/user/transportation/details/${activa._id}`)).data;
    assert.equal(detail.deposit, 2000); assert.deepEqual(detail.documents, ['Driving licence']);
    for (const field of ['agency', 'costPerDay', 'handoverNote', 'unavailableDates']) assert.equal(field in detail, false, field);
    const list = JSON.stringify((await call('GET', '/user/transportation')).data);
    assert.doesNotMatch(list, /Hill Wheels|costPerDay|handoverNote|"agency"/);
  });

  await test('the agency writes down its own bookings: overlapping ones add up, and guests see what is left', async () => {
    const add = (body) => call('POST', `/owner/vehicles/${activa._id}/holds`, body, rentalsToken);
    const first = await add({ from: day(200), to: day(202), count: 2, note: 'Ramesh, 98470 99999' });
    assert.equal(first.status, 201, JSON.stringify(first.data));
    assert.equal((await add({ from: day(202), to: day(203), count: 1 })).status, 201);
    assert.equal((await add({ from: day(202), to: day(203), count: 5 })).status, 400, 'no more than there are');
    assert.equal((await add({ from: day(203), to: day(202) })).status, 400);
    assert.equal((await add({ from: day(-9), to: day(-8) })).status, 400, 'not in the past');
    assert.equal((await freeOn(activa._id, day(200), day(201))).freeCount, 2);
    assert.equal((await freeOn(activa._id, day(202), day(203))).freeCount, 1, '2 + 1 out on that day');
    assert.equal((await freeOn(activa._id, day(203), day(204))).freeCount, 3);
    assert.equal((await freeOn(activa._id, day(199), day(206))).freeCount, 1, 'the fewest on any day');
    assert.equal((await freeOn(activa._id, day(200), day(203))).quote.total, 1500);
    const cal = (await call('GET', `/owner/vehicles/${activa._id}/calendar?month=${day(202).slice(0, 7)}`, undefined, rentalsToken)).data;
    assert.deepEqual(cal.days.find((d) => d.date === day(202)), { date: day(202), past: false, closed: false, total: 4, out: 3, booked: 0, held: 0, free: 1 });
    const guestDays = (await call('GET', `/user/transportation/details/${activa._id}/calendar?month=${day(202).slice(0, 7)}&count=2`)).data;
    assert.deepEqual(guestDays.days.find((d) => d.date === day(202)), { date: day(202), available: false, free: 1 });
    assert.doesNotMatch(JSON.stringify(guestDays), /Ramesh/);
    const tooMany = await rent({ transportationId: activa._id, vehicleCount: 2, checkInDate: day(202), checkOutDate: day(203) });
    assert.equal(tooMany.status, 400); assert.match(tooMany.data.message, /Only 1 × Honda Activa left/);
    const hold = cal.holds.find((h) => h.from === day(202));
    assert.equal((await call('DELETE', `/owner/vehicles/${activa._id}/holds/${hold._id}`, undefined, rentalsToken)).status, 200);
    assert.equal((await call('DELETE', `/owner/vehicles/${activa._id}/holds/${hold._id}`, undefined, rentalsToken)).status, 404);
    assert.equal((await freeOn(activa._id, day(202), day(203))).freeCount, 2);
  });

  await test('closing days takes them off the website and opening them brings them back; a full bike is shown as full', async () => {
    const shut = await call('PUT', `/owner/vehicles/${bullet._id}/availability`, { from: day(210), to: day(211), close: true }, rentalsToken);
    assert.equal(shut.status, 200, JSON.stringify(shut.data));
    const full = await freeOn(bullet._id, day(211), day(213));
    assert.equal(full.available, false); assert.equal(full.freeCount, 0);
    assert.equal((await call('GET', `/user/transportation?checkIn=${day(211)}&checkOut=${day(213)}`)).data.some((v) => v._id === String(bullet._id)), false);
    const refused = await rent({ transportationId: bullet._id, checkInDate: day(210), checkOutDate: day(211) });
    assert.equal(refused.status, 400); assert.match(refused.data.message, /not available/);
    await call('PUT', `/owner/vehicles/${bullet._id}/availability`, { from: day(210), to: day(211), close: false }, rentalsToken);
    assert.equal((await freeOn(bullet._id, day(211), day(213))).freeCount, 2);
    const stored = await Transportation.findById(bullet._id).lean();
    assert.equal(stored.availabilityUpdatedBy, 'owner'); assert.ok(stored.availabilityUpdatedAt);
    const board = (await call('GET', `/owner/vehicles/board?from=${day(199)}`, undefined, rentalsToken)).data;
    assert.equal(board.days.length, 14); assert.equal(board.vehicles.length, 2);
    assert.equal(board.vehicles.find((v) => v.name === 'Honda Activa').days.find((d) => d.date === day(200)).free, 2);
    const adminBoard = (await call('GET', '/admin/vehicle-board', undefined, adminToken)).data;
    assert.equal(adminBoard.vehicles.find((v) => v.name === 'Honda Activa').agency.name, 'Hill Wheels');
    assert.equal((await call('GET', '/admin/vehicle-board', undefined, rentalsToken)).status, 403);
  });

  let rentId;
  await test('a guest rents 2 scooters: the agency sees the days and its money, never the guest\'s contact or price', async () => {
    sent.length = 0;
    const r = await rent({ transportationId: activa._id, vehicleCount: 2, checkInDate: day(220), checkOutDate: day(223), specialRequests: 'Call me on 98470 12345 please' });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    rentId = r.data.package._id;
    assert.equal(r.data.package.pricing.grandTotal, 3000);
    for (const field of ['vehicleCost', 'vehicleAskedAt', 'vehicleReply', 'vehiclePayout']) assert.equal(field in r.data.package, false, field);
    assert.doesNotMatch(JSON.stringify(r.data.package), /Hill Wheels|handoverNote/);
    const team = sent.find((e) => e.to === 'admin-inbox@test.invalid');
    assert.match(team.html, /Bike agency:<\/strong> Hill Wheels, Biju/); assert.match(team.html, /wa\.me\/919447099999/);
    assert.doesNotMatch(sent.find((e) => e.to === 'asha@test.invalid').html, /Hill Wheels|Biju/);
    const [req] = (await call('GET', '/owner/requests', undefined, rentalsToken)).data;
    assert.equal(req.kind, 'vehicle'); assert.equal(req.label, '2 × Honda Activa'); assert.equal(req.nights, 3);
    assert.equal(req.payout, 350 * 2 * 3); assert.equal(req.guestName, undefined);
    assert.doesNotMatch(JSON.stringify(req), /3000|98470|Asha|asha@/);
    assert.equal((await freeOn(activa._id, day(221), day(222))).freeCount, 2, 'held for the request');
  });

  await test('ask the agency on WhatsApp: the link answers without signing in, and the team is told', async () => {
    sent.length = 0;
    const info = (await call('GET', `/admin/packages/${rentId}/owner?part=vehicle`, undefined, adminToken)).data;
    assert.equal(info.agencyName, 'Hill Wheels'); assert.equal(info.ownerName, 'Biju'); assert.equal(info.stayCost, 2100); assert.equal(info.payoutDetails, 'biju@okaxis');
    const message = decodeURIComponent(info.whatsappLink);
    assert.match(message, /2 × Honda Activa/); assert.doesNotMatch(message, /Asha|98470|3,000/);
    assert.equal((await call('GET', `/admin/packages/${rentId}/owner`, undefined, adminToken)).status, 400, 'no stay in this booking');
    const asked = await call('POST', `/admin/packages/${rentId}/ask-owner`, { part: 'vehicle', channel: 'email' }, adminToken);
    assert.equal(asked.status, 200, JSON.stringify(asked.data));
    const ask = sent.find((e) => e.to === 'biju@test.invalid');
    assert.match(ask.subject, /Is it free\? Request #.* for 2 × Honda Activa/); assert.doesNotMatch(ask.html, /Asha|98470/); assert.match(ask.html, /2,100/);
    const token = info.replyLink.split('/owner/reply/')[1];
    const view = await call('GET', `/owner/reply/${token}`);
    assert.equal(view.data.request.kind, 'vehicle'); assert.equal(view.data.open, true);
    assert.equal((await call('POST', `/owner/reply/${token}`, { answer: 'no', note: 'All out that week' })).status, 200);
    assert.match(sent.find((e) => e.to === 'admin-inbox@test.invalid').subject, /Hill Wheels: NO, not free/);
    const saved = await Package.findById(rentId).select('+vehicleReply +ownerReply').lean();
    assert.equal(saved.vehicleReply.answer, 'no'); assert.equal(saved.ownerReply, undefined);
  });

  await test('the agency said no: the team moves the booking to another agency\'s bike, the guest\'s price stays', async () => {
    const other = (await call('POST', '/admin/agencies', { name: 'Tea County Bikes', phone: '9447077777', email: 'tea@test.invalid', vehicles: [otherActiva._id] }, adminToken)).data.agency;
    assert.equal(other.vehicles[0].name, 'Activa 125');
    const options = (await call('GET', `/admin/packages/${rentId}/vehicles`, undefined, adminToken)).data;
    const option = options.find((v) => v.name === 'Activa 125');
    assert.deepEqual([option.free, option.enough, option.cost, option.agency], [3, true, 2400, 'Tea County Bikes']);
    assert.equal(options.find((v) => v.current).name, 'Honda Activa');
    sent.length = 0;
    const oldLink = (await call('GET', `/admin/packages/${rentId}/owner?part=vehicle`, undefined, adminToken)).data.replyLink.split('/owner/reply/')[1];
    const moved = await call('PUT', `/admin/packages/${rentId}/vehicle`, { transportationId: otherActiva._id }, adminToken);
    assert.equal(moved.status, 200, JSON.stringify(moved.data));
    const p = moved.data.package;
    assert.equal(p.transportationId.name, 'Activa 125'); assert.equal(p.pricing.grandTotal, 3000);
    assert.equal(p.vehicleCost, 2400); assert.equal(p.costTotal, 2400); assert.equal(p.vehicleReply, undefined); assert.equal(p.vehicleAskedAt, undefined);
    assert.equal((await call('GET', `/owner/reply/${oldLink}`)).status, 404, 'the old agency\'s link stops working');
    assert.match(sent.find((e) => e.to === 'biju@test.invalid').subject, /Booking cancelled/);
    assert.equal((await freeOn(activa._id, day(221), day(222))).freeCount, 4, 'free again at the first agency');
    assert.equal((await freeOn(otherActiva._id, day(221), day(222))).freeCount, 1);
    await call('POST', `/admin/transportation/${activa._id}/holds`, { from: day(220), to: day(222), count: 3 }, adminToken);
    const back = await call('PUT', `/admin/packages/${rentId}/vehicle`, { transportationId: activa._id }, adminToken);
    assert.equal(back.status, 409); assert.equal(back.data.canForce, true);
    assert.equal((await call('PUT', `/admin/packages/${rentId}/vehicle`, { transportationId: activa._id, force: true }, adminToken)).status, 200);
    const [hold] = await VehicleHold.find({ vehicle: activa._id, from: new Date(day(220)) });
    assert.equal(hold.by, 'admin');
    await call('DELETE', `/admin/transportation/${activa._id}/holds/${hold._id}`, undefined, adminToken);
    const deleted = await call('DELETE', `/admin/agencies/${other._id}`, undefined, adminToken);
    assert.equal(deleted.status, 200); assert.equal((await Transportation.findById(otherActiva._id).select('+agency').lean()).agency, undefined);
    assert.equal((await User.findOne({ email: 'tea@test.invalid' })).role, 'user');
  });

  await test('confirmed: the guest gets the handover note, the agency the first name; an own booking on top warns the team', async () => {
    sent.length = 0;
    const r = await call('PUT', `/admin/packages/${rentId}/status`, { status: 'confirmed' }, adminToken);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const guestMail = sent.find((e) => e.to === 'asha@test.invalid');
    assert.match(guestMail.html, /We bring it to your stay at 9 AM/); assert.match(guestMail.html, /Driving licence/); assert.doesNotMatch(guestMail.html, /Hill Wheels|Biju/);
    const agencyMail = sent.find((e) => e.to === 'biju@test.invalid');
    assert.match(agencyMail.subject, /Booking confirmed/); assert.match(agencyMail.html, /Asha K\./); assert.doesNotMatch(agencyMail.html, /98470|asha@|3,000/);
    const own = (await call('GET', `/packages/${rentId}`, undefined, ashaToken)).data;
    assert.equal(own.transportationId.handoverNote, 'We bring it to your stay at 9 AM'); assert.equal('agency' in own.transportationId, false);
    const [upcoming] = (await call('GET', '/owner/bookings', undefined, rentalsToken)).data;
    assert.equal(upcoming.guestName, 'Asha K.'); assert.equal(upcoming.payout, 2100);
    sent.length = 0;
    const over = await call('POST', `/owner/vehicles/${activa._id}/holds`, { from: day(221), to: day(221), count: 3 }, rentalsToken);
    assert.equal(over.status, 201); assert.deepEqual(over.data.clashes.map((c) => [c.booked, c.open]), [[2, 1]]);
    assert.match(sent.find((e) => e.to === 'admin-inbox@test.invalid').subject, /Honda Activa: agency needs vehicles that are booked/);
    const month = (await call('GET', `/admin/transportation/${activa._id}/calendar?month=${day(221).slice(0, 7)}`, undefined, adminToken)).data;
    assert.equal(month.days.find((d) => d.date === day(221)).free, 0); assert.equal(month.bookings.find((b) => b._id === rentId).name, 'Asha Kumar');
  });

  await test('what we paid the agency: recorded, emailed and shown in its panel; the dashboard counts it', async () => {
    sent.length = 0;
    const r = await call('PUT', `/admin/packages/${rentId}/owner-payout`, { part: 'vehicle', amount: 2100, paidOn: day(0), method: 'cash' }, adminToken);
    assert.equal(r.status, 200, JSON.stringify(r.data)); assert.match(r.data.message, /Agency payment of ₹2,100 saved/);
    assert.match(sent.find((e) => e.to === 'biju@test.invalid').subject, /Payment sent: ₹2,100/);
    assert.equal((await call('GET', '/owner/bookings', undefined, rentalsToken)).data[0].paid.amount, 2100);
    const dash = (await call('GET', '/admin/dashboard', undefined, adminToken)).data;
    for (const field of ['agencyRepliesWaiting', 'agencyPayoutsDue', 'vehiclesOut', 'staleVehicles']) assert.equal(typeof dash[field], 'number', field);
  });

  await test('the agency is asked to check its calendar; one tap confirms all its bikes', async () => {
    sent.length = 0;
    await Transportation.updateMany({ agency: agencyId }, { $set: { availabilityUpdatedAt: new Date(Date.now() - 5 * DAY) } });
    const { sendAgencyReminders } = require(path.join(SERVER, 'utils/dailyEmails.js'));
    assert.equal(await sendAgencyReminders(new Date()), 1);
    assert.equal(await sendAgencyReminders(new Date()), 0, 'not twice');
    const mail = sent.find((e) => e.to === 'biju@test.invalid');
    assert.match(mail.html, /Honda Activa/); assert.match(mail.html, /Classic 350/);
    const token = (mail.html.match(/owner\/check\/([\w.-]+)/) || [])[1];
    assert.equal((await call('GET', `/owner/calendar-check/${token}`)).data.stay.name, 'Hill Wheels');
    assert.equal((await call('POST', `/owner/calendar-check/${token}`)).status, 200);
    for (const v of await Transportation.find({ agency: agencyId }).lean()) assert.ok(Date.now() - new Date(v.availabilityUpdatedAt) < 60000);
    assert.equal((await call('POST', '/owner/vehicles/confirm', {}, rentalsToken)).status, 200);
  });

  await test('admin edits a bike: its facts and agency are saved; one person can run an agency and own a stay', async () => {
    const edit = await call('PUT', `/admin/transportation/${bullet._id}`, { engineCc: 350, gear: 'manual', helmets: 2, kmPerDay: '', agency: agencyId, handover: 'both' }, adminToken);
    assert.equal(edit.status, 200, JSON.stringify(edit.data));
    const item = (await call('GET', `/admin/transportation/${bullet._id}`, undefined, adminToken)).data;
    assert.equal(item.engineCc, 350); assert.equal(item.gear, 'manual'); assert.equal(String(item.agency._id || item.agency), agencyId);
    assert.equal((await call('PUT', `/admin/transportation/${bullet._id}`, { agency: String(stay._id) }, adminToken)).status, 400, 'not an agency');
    const both = await call('POST', '/admin/owners', { name: 'Biju', email: 'biju@test.invalid', stays: [stay._id] }, adminToken);
    assert.equal(both.status, 201, JSON.stringify(both.data));
    const me = (await call('GET', '/owner/me', undefined, rentalsToken)).data;
    assert.equal(me.stays.length, 1); assert.equal(me.vehicles.length, 2);
    await call('DELETE', `/admin/owners/${rentalsLogin._id}`, undefined, adminToken);
    const after = (await call('GET', '/owner/me', undefined, rentalsToken)).data;
    assert.equal(after.stays.length, 0); assert.equal(after.vehicles.length, 2, 'still runs the agency');
    assert.equal((await call('DELETE', `/admin/agencies/${agencyId}/logins/${rentalsLogin._id}`, undefined, adminToken)).status, 200);
    assert.equal((await call('GET', '/owner/me', undefined, rentalsToken)).status, 401);
    assert.equal(await Agency.countDocuments({ _id: agencyId }), 1);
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

  console.log('\nFind my stay');
  {
    const extra = await Stay.create([
      { name: 'Infinity Pool Resort', category: 'premium', propertyType: 'resort', pricePerNight: 4000, maxOccupancy: 2, totalRooms: 4, location: 'Pothamedu', amenities: ['Infinity pool', 'Wifi'], view: 'Mountain and valley view', description: 'Peaceful rooms above the tea estates.', address: 'SECRET ADDRESS 42' },
      { name: 'Family Villa', category: 'premium', propertyType: 'villa', pricePerNight: 5000, maxOccupancy: 6, totalRooms: 1, location: 'Chinnakanal', amenities: ['Kids play area', 'Bonfire'] },
      { name: 'Luxury Palace', category: 'luxury', pricePerNight: 20000, maxOccupancy: 2, totalRooms: 2, location: 'Munnar', amenities: ['Pool'] },
      { name: 'Closed Cottage', category: 'basic', propertyType: 'cottage', pricePerNight: 3000, maxOccupancy: 2, totalRooms: 1, location: 'Devikulam', amenities: ['Pool'], unavailableDates: [new Date(`${day(20)}T00:00:00Z`)] }
    ]);
    const find = (body) => call('POST', '/user/find-my-stay', body);
    const search = { budget: 5000, guests: 2, checkIn: day(20), checkOut: day(22), wants: ['pool', 'mountain_view', 'not-a-wish'] };
    const keys = ['AI_PROVIDER', 'GEMINI_API_KEY', 'ANTHROPIC_API_KEY', 'AI_MODEL'];
    const before = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
    const setAi = (values) => { for (const k of keys) delete process.env[k]; Object.assign(process.env, values); };
    try {
      await test('without an AI key: free stays that fit, near the budget, best match first, plain reasons', async () => {
        setAi({});
        aiCalls.length = 0;
        const r = await find(search);
        assert.equal(r.status, 200, JSON.stringify(r.data));
        assert.equal(aiCalls.length, 0, 'no AI call without a key');
        assert.equal(r.data.byAi, false);
        assert.deepEqual(r.data.wants, ['pool', 'mountain_view'], 'unknown wishes are dropped');
        assert.equal(r.data.picks.length, 3);
        assert.equal(r.data.picks[0].name, 'Infinity Pool Resort');
        assert.deepEqual(r.data.picks[0].matches, ['pool', 'mountain_view']);
        assert.equal(r.data.picks[0].nightlyForGroup, 4000);
        assert.equal(r.data.picks[0].quote.total, 8000);
        assert.match(r.data.picks[0].reason, /pool/);
        const all = [...r.data.picks, ...r.data.more].map((s) => s.name);
        assert.ok(!all.includes('Luxury Palace'), 'far over budget is left out');
        assert.ok(!all.includes('Closed Cottage'), 'not free on the dates is left out');
        assert.ok(!JSON.stringify(r.data).includes('SECRET ADDRESS'), 'private details stay private');
      });
      await test('a group of 5: only stays with enough rooms within budget', async () => {
        const r = await find({ ...search, guests: 5, wants: ['family'] });
        const names = [...r.data.picks, ...r.data.more].map((s) => s.name);
        assert.equal(r.data.picks[0].name, 'Family Villa');
        assert.ok(names.includes('Budget Inn'), '2 rooms of 4 at ₹2,400 a night');
        assert.ok(!names.includes('Tea Valley Homestay'), '3 rooms at ₹7,500 is too far over ₹5,000');
        assert.equal(r.data.picks.find((s) => s.name === 'Budget Inn').roomsNeeded, 2);
      });
      await test('with Gemini: its picks and reasons, checked; only public facts are sent; key in a header', async () => {
        setAi({ GEMINI_API_KEY: 'test-gemini-key' });
        aiCalls.length = 0;
        aiAnswer = () => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ picks: [
          { id: 'S2', reason: 'Room to spread out and well within your budget.' },
          { id: 'S99', reason: 'Not a stay we offered at all.' },
          { id: 'S2', reason: 'Same stay twice should be ignored.' },
          { id: 'S1', reason: 'Infinity pool and mountain views, inside your budget.' }
        ] }) }] } }] });
        const r = await find(search);
        assert.equal(r.status, 200);
        assert.equal(r.data.byAi, true);
        assert.equal(aiCalls.length, 1);
        const sent = aiCalls[0];
        assert.ok(sent.href.includes('/models/gemini-3.5-flash-lite:generateContent'));
        assert.ok(!sent.href.includes('test-gemini-key'), 'the key is not in the address');
        assert.equal(sent.headers['x-goog-api-key'], 'test-gemini-key');
        const prompt = JSON.stringify(sent.body);
        assert.ok(!prompt.includes('SECRET ADDRESS') && !prompt.includes('Infinity Pool Resort'), 'no private details or names');
        assert.ok(prompt.includes('budget ₹5000'));
        assert.equal(r.data.picks[1].name, 'Infinity Pool Resort');
        assert.equal(r.data.picks[1].reason, 'Infinity pool and mountain views, inside your budget.');
        assert.equal(r.data.picks[0].reason, 'Room to spread out and well within your budget.');
        assert.equal(r.data.picks.length, 3, 'made up to three from our own order');
      });
      await test('AI down or answering nonsense: still three picks with plain reasons', async () => {
        aiAnswer = () => new Response('quota exceeded', { status: 429 });
        let r = await find(search);
        assert.equal(r.status, 200); assert.equal(r.data.byAi, false); assert.equal(r.data.picks[0].name, 'Infinity Pool Resort');
        aiAnswer = () => Response.json({ candidates: [{ content: { parts: [{ text: 'I think S1 is nice' }] } }] });
        r = await find(search);
        assert.equal(r.data.byAi, false); assert.equal(r.data.picks.length, 3);
      });
      await test('with Claude chosen: its answer is used, code fences and all', async () => {
        setAi({ AI_PROVIDER: 'claude', ANTHROPIC_API_KEY: 'test-claude-key', GEMINI_API_KEY: 'test-gemini-key' });
        aiCalls.length = 0;
        aiAnswer = () => Response.json({ content: [{ type: 'text', text: '```json\n{"picks":[{"id":"S1","reason":"The pool and the views you asked for."}]}\n```' }] });
        const r = await find(search);
        assert.equal(r.data.byAi, true);
        assert.ok(aiCalls[0].href.startsWith('https://api.anthropic.com/v1/messages'));
        assert.equal(aiCalls[0].body.model, 'claude-haiku-5-5');
        assert.equal(aiCalls[0].headers['x-api-key'], 'test-claude-key');
        assert.equal(r.data.picks[0].reason, 'The pool and the views you asked for.');
        setAi({ AI_PROVIDER: 'off', GEMINI_API_KEY: 'test-gemini-key' });
        aiCalls.length = 0;
        assert.equal((await find(search)).data.byAi, false);
        assert.equal(aiCalls.length, 0, 'AI_PROVIDER=off turns it off');
      });
      await test('without dates: usual prices, nothing marked as booked', async () => {
        const r = await find({ budget: 4500, guests: 2, wants: ['quiet'] });
        assert.equal(r.status, 200);
        assert.equal(r.data.dated, false);
        assert.ok(r.data.picks.length >= 1);
        assert.ok(r.data.picks.every((s) => s.quote === undefined));
      });
      await test('bad searches get a clear message', async () => {
        assert.equal((await find({ ...search, budget: 100 })).status, 400);
        assert.match((await find({ ...search, budget: 'abc' })).data.message, /budget/);
        assert.equal((await find({ ...search, guests: 0 })).status, 400);
        assert.equal((await find({ ...search, checkIn: day(22), checkOut: day(20) })).status, 400);
        const none = await find({ ...search, budget: 500 });
        assert.equal(none.status, 200); assert.equal(none.data.picks.length, 0); assert.equal(none.data.lowestNightly, 1200);
      });
    } finally {
      setAi(Object.fromEntries(Object.entries(before).filter(([, v]) => v !== undefined)));
      await Stay.deleteMany({ _id: { $in: extra.map((s) => s._id) } });
    }
  }

  console.log('\nVirtual guide');
  await test('virtual guide: places near a stay, rounded distances, private position kept', async () => {
    const noPin = await call('POST', '/admin/guide-places', { name: 'Nowhere Cafe', category: 'cafe', description: 'Coffee and snacks in town.' }, adminToken);
    assert.equal(noPin.status, 400, 'a guide place needs a map position');
    const cafe = await call('POST', '/admin/guide-places', {
      name: 'Hill View Cafe', category: 'cafe', area: 'Pothamedu', description: 'Coffee and snacks with a valley view.',
      tip: 'Sit on the terrace for the sunset.', foodType: 'Snacks & coffee', priceLevel: 'budget',
      coordinates: 'https://www.google.com/maps/place/x/@10.0700,77.0650,17z'
    }, adminToken);
    assert.equal(cafe.status, 201, JSON.stringify(cafe.data));
    assert.deepEqual(cafe.data.item.coordinates, { lat: 10.07, lng: 77.065 }, 'position read from the map link');
    await call('POST', '/admin/guide-places', { name: 'Far Diner', category: 'restaurant', description: 'Meals far away.', coordinates: '10.5, 77.5' }, adminToken);
    await call('POST', '/admin/guide-places', { name: 'Top Station', category: 'viewpoint', description: 'Views over Tamil Nadu.', coordinates: '10.1183, 77.2447' }, adminToken);
    await call('POST', '/admin/guide-places', { name: 'Hidden Falls', category: 'waterfall', description: 'Not shown.', coordinates: '10.06, 77.06', isActive: false }, adminToken);
    const place = await call('POST', '/admin/destinations', { name: 'Tea Museum', description: 'History of tea.', location: 'Nallathanni', images: ['https://res.cloudinary.com/democloud/image/upload/v1/t.jpg'], coordinates: '10.0942, 77.0507' }, adminToken);
    assert.equal(place.status, 201, JSON.stringify(place.data));

    const r = await call('GET', `/user/stays/details/${villaId}/guide`);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.available, true);
    const text = JSON.stringify(r.data);
    assert.ok(!text.includes('10.07654') && !text.includes('77.06321'), 'the stay position is never sent');
    const see = r.data.groups.find((g) => g.id === 'see');
    const eat = r.data.groups.find((g) => g.id === 'eat');
    assert.ok(eat && eat.places.some((p) => p.name === 'Hill View Cafe'), 'nearby cafe suggested');
    assert.ok(!text.includes('Far Diner'), 'a restaurant 60 km away is left out');
    assert.ok(!text.includes('Hidden Falls'), 'hidden places are left out');
    const names = see.places.map((p) => p.name);
    assert.ok(names.includes('Tea Museum'), JSON.stringify(names));
    assert.ok(!names.includes('Top Station'), 'about 28 km by road: outside the 20 km guide');
    assert.equal(r.data.radiusKm, 20);
    const museum = see.places.find((p) => p.name === 'Tea Museum');
    assert.equal(museum.link, `/destinations/${place.data.item._id}`);
    const hill = eat.places.find((p) => p.name === 'Hill View Cafe');
    assert.match(hill.distance, /^(Under 1 km|About \d+ km)$/);
    assert.match(hill.drive, /min drive$/);
    assert.equal(hill.note, 'Sit on the terrace for the sunset.', 'without AI the team tip is shown');
    assert.equal(r.data.ai, false);

    const plain = await call('GET', `/user/stays/details/${stay._id}/guide`);
    assert.equal(plain.status, 200);
    assert.equal(plain.data.available, false, 'a stay without a map position has no guide');
    assert.equal((await call('GET', '/user/stays/details/not-an-id/guide')).status, 404);
  });

  await test('virtual guide: AI notes are checked before use', async () => {
    const { readNotes } = require(path.join(SERVER, 'utils/virtualGuide.js'));
    assert.equal(readNotes('not json', 3), null);
    const good = readNotes('```json\n{"intro":"You are close to lakes and tea estates.","order":["P2","P9","P2","P1"],"notes":{"P1":"Go early for the clearest views.","P9":"made up","P2":"ok"}}\n```', 2);
    assert.equal(good.notes[0], 'Go early for the clearest views.');
    assert.deepEqual(good.order, [1, 0], 'order keeps only our labels, each once');
    assert.equal(good.notes[1], undefined, 'too short notes are dropped');
    assert.equal(Object.keys(good.notes).length, 1, 'labels we did not give are ignored');
  });

  console.log('\nMeta preview (social link previews)');
  await test('meta-preview: bot gets HTML with OG tags; human gets redirect', async () => {
    const baseUrl = `http://127.0.0.1:${srv.address().port}`;
    const botFetch = (path) => fetch(`${baseUrl}/api/meta-preview?url=${encodeURIComponent(path)}`, {
      headers: { 'User-Agent': 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)' },
      redirect: 'manual'
    });
    const humanFetch = (path) => fetch(`${baseUrl}/api/meta-preview?url=${encodeURIComponent(path)}`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0)' },
      redirect: 'manual'
    });
    // Human should be redirected (3xx), not served HTML.
    const human = await humanFetch('/stays/does-not-matter');
    assert.ok(human.status >= 300 && human.status < 400, 'human should get a redirect');
    // Bot gets meta HTML.
    const r = await botFetch('/stays/unknown-id');
    const html = await r.text();
    assert.equal(r.status, 200);
    assert.ok(html.includes('og:title'), 'should have og:title');
    // Stay preview with a known stay.
    const preview = await botFetch(`/stays/${stay._id}`);
    const previewHtml = await preview.text();
    assert.equal(preview.status, 200);
    assert.ok(previewHtml.includes('Tea Valley Homestay'), 'should include the stay name');
    assert.ok(previewHtml.includes('travollet.in'), 'og:url should point back to travollet.in');
    // Category page.
    const cat = await botFetch('/category/basic');
    const catHtml = await cat.text();
    assert.equal(cat.status, 200);
    assert.ok(catHtml.includes('Budget'), 'category preview should include Budget');
  });

  console.log('\nSitemap');
  await test('sitemap returns XML with static and dynamic URLs', async () => {
    const baseUrl = `http://127.0.0.1:${srv.address().port}`;
    const res = await fetch(`${baseUrl}/api/sitemap`);
    assert.equal(res.status, 200);
    assert.ok(res.headers.get('content-type')?.includes('xml'), 'content-type should be XML');
    const xml = await res.text();
    assert.ok(xml.includes('<urlset'), 'should be a sitemap urlset');
    assert.ok(xml.includes('travollet.in/stays<'), 'should include /stays (always present)');
    assert.ok(xml.includes('travollet.in/faq<'), 'should include /faq');
    assert.ok(xml.includes('travollet.in/cancellation-policy<'), 'should include /cancellation-policy');
    assert.ok(xml.includes(`travollet.in/stays/${stay._id}<`), 'should include the test stay');
  });
  await test('sitemap: /faq and /cancellation-policy always present; sections present when items exist', async () => {
    const baseUrl = `http://127.0.0.1:${srv.address().port}`;
    const xml = await (await fetch(`${baseUrl}/api/sitemap`)).text();
    // Always-present pages regardless of catalog state.
    assert.ok(xml.includes('travollet.in/faq<'), '/faq always present');
    assert.ok(xml.includes('travollet.in/cancellation-policy<'), '/cancellation-policy always present');
    // Dynamic section pages: destination, experience and vehicle were created before tests.
    assert.ok(xml.includes('travollet.in/destinations<'), '/destinations present — destination exists');
    assert.ok(xml.includes('travollet.in/experiences<'), '/experiences present — activity exists');
    assert.ok(xml.includes('travollet.in/vehicles<'), '/vehicles present — vehicle exists');
    // Individual dynamic URLs from initial test data.
    assert.ok(xml.includes(`travollet.in/destinations/${dest._id}<`), 'initial destination in sitemap');
    assert.ok(xml.includes(`travollet.in/activity/${jeep._id}<`), 'initial experience in sitemap');
    // /category/basic must be present — both initial stays have pricePerNight < 3000.
    assert.ok(xml.includes('travollet.in/category/basic<'), '/category/basic present for basic-priced stays');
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
