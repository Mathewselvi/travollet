// Starts the real API against a throwaway in-memory MongoDB with sample data.
// Emails are written to .output/emails.json instead of being sent, and Google sign-in tokens are
// played by "e2e-google:<email>:<name>" (the browser test serves a stand-in Google button).
// Started by run.js.
const path = require('path');
const fs = require('fs');

const SERVER = path.resolve(__dirname, '..', 'server');
const OUTPUT = path.join(__dirname, '.output');
const EMAILS = path.join(OUTPUT, 'emails.json');
const API_PORT = Number(process.env.E2E_API_PORT || 5055);
const CLIENT_URL = process.env.E2E_CLIENT_URL || 'http://localhost:5175';
fs.mkdirSync(OUTPUT, { recursive: true });

Object.assign(process.env, {
  JWT_SECRET: 'browser-test-secret', PORT: String(API_PORT), NODE_ENV: 'development',
  GOOGLE_CLIENT_ID: 'e2e-client.apps.googleusercontent.com', SMTP_HOST: 'x', SMTP_PORT: '1', SMTP_USER: 'noreply@test.invalid', SMTP_PASS: 'x',
  ADMIN_EMAIL: 'admin-inbox@test.invalid', CLIENT_URL,
  CLOUDINARY_CLOUD_NAME: 'democloud', CLOUDINARY_API_KEY: '123', CLOUDINARY_API_SECRET: 'abc',
  RAZORPAY_KEY_ID: '', RAZORPAY_KEY_SECRET: '', GOOGLE_CLIENT_SECRET: ''
});

fs.writeFileSync(EMAILS, '[]');
const emailPath = require.resolve(path.join(SERVER, 'utils/emailService.js'));
const record = async (to, subject, html, options = {}) => {
  const list = JSON.parse(fs.readFileSync(EMAILS, 'utf8'));
  list.push({
    to, subject, html, replyTo: options.replyTo, bcc: options.bcc || [],
    attachments: (options.attachments || []).map((file) => file.filename)
  });
  fs.writeFileSync(EMAILS, JSON.stringify(list));
  return {};
};
require.cache[emailPath] = {
  id: emailPath, filename: emailPath, loaded: true,
  exports: { sendEmail: record, deliverEmail: record, emailStatus: () => ({ configured: true, from: 'noreply@test.invalid' }) }
};

// A replaced or removed home page video would be deleted from Cloudinary: never sent from a test.
require(path.join(SERVER, 'node_modules/cloudinary')).v2.uploader.destroy = async () => ({ result: 'ok' });

require(path.join(SERVER, 'node_modules/google-auth-library')).OAuth2Client.prototype.verifyIdToken = async ({ idToken, audience }) => {
  const [kind, email, name] = String(idToken).split(':');
  if (kind !== 'e2e-google' || audience !== process.env.GOOGLE_CLIENT_ID) throw new Error('Wrong recipient');
  return { getPayload: () => ({ email, name, sub: `google-${email}`, email_verified: true }) };
};

const { MongoMemoryServer } = require('mongodb-memory-server');

(async () => {
  const mongo = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongo.getUri('travollet_browser');
  const app = require(path.join(SERVER, 'index.js'));
  const mongoose = require(path.join(SERVER, 'node_modules/mongoose'));
  await mongoose.connect(process.env.MONGODB_URI);

  const M = (n) => require(path.join(SERVER, `models/${n}`));
  const img = '/images/about.jpg';
  const [homestay, resort] = await M('Stay').create([
    { name: 'Tea Valley Homestay', category: 'basic', pricePerNight: 1800, costPerNight: 1400, maxOccupancy: 3, location: 'Chithirapuram', totalRooms: 4, images: [img], amenities: ['Hot water', 'Breakfast', 'Parking'], description: 'A family-run homestay among tea gardens.' },
    { name: 'Misty Peaks Resort', category: 'premium', pricePerNight: 4200, costPerNight: 3300, maxOccupancy: 2, location: 'Pothamedu', totalRooms: 6, images: [img], amenities: ['Valley view', 'Restaurant'], description: 'Rooms with balconies over the valley.' },
    { name: 'Cloud Nine Villa', category: 'luxury', pricePerNight: 9500, maxOccupancy: 4, location: 'Chinnakanal', totalRooms: 2, images: [img], amenities: ['Private pool'], description: 'A private villa.' }
  ]);
  const cab = await M('Transportation').create({ type: 'cab_with_driver', name: 'Sedan with driver', pricePerDay: 2800, costPerDay: 2200, totalQuantity: 3, images: [img], features: ['AC', 'Local driver'] });
  await M('Transportation').create({ type: 'scooter_rental', name: 'Activa scooter', pricePerDay: 600, costPerDay: 400, totalQuantity: 5, images: [img] });
  const [jeep, museum] = await M('Sightseeing').create([
    { name: 'Kolukkumalai Sunrise Jeep', pricePerPerson: 1500, costPerPerson: 1100, duration: '5 hours', description: 'Jeep ride to the highest tea estate for sunrise.', location: 'Kolukkumalai, Suryanelli', maxSlotsPerDay: 12, images: [img], highlights: ['Sunrise', 'Tea factory'] },
    { name: 'Tea Museum Visit', pricePerPerson: 250, costPerPerson: 200, duration: '2 hours', description: 'Learn how tea is made.', location: 'Nallathanni, Munnar', maxSlotsPerDay: 40, images: [img] }
  ]);
  await M('AirportTransfer').create({ vehicleType: 'Innova (7 seats)', price: 4800, cost: 3800, maxPassengers: 7, images: [img] });
  await M('TourPackage').create([
    { title: 'Munnar Couple Escape', description: 'Two relaxed nights in the tea hills.', price: 7500, image: img, stayId: resort._id, transportationId: cab._id, sightseeingIds: [jeep._id], duration: { days: 3, nights: 2 }, suitableFor: ['couple'], destinations: ['Top Station', 'Kolukkumalai'], itinerary: [{ day: 1, title: 'Kochi to Munnar', description: 'Pickup and drive via Cheeyappara falls.' }, { day: 2, title: 'Sunrise jeep safari', description: 'Early start to Kolukkumalai.' }, { day: 3, title: 'Back to Kochi', description: '' }], inclusions: ['Breakfast', 'Cab for 3 days'], exclusions: ['Entry tickets'] },
    { title: 'Family Tea Trails', description: 'Easy family trip with a homestay.', price: 5200, costPerPerson: 4000, image: img, stayId: homestay._id, sightseeingIds: [museum._id], duration: { days: 2, nights: 1 }, suitableFor: ['family'] }
  ]);
  await M('Destination').create({ name: 'Kolukkumalai', description: 'The highest organic tea estate in the world.', location: 'Suryanelli', type: 'Must Visit', images: [img], bestTimeToVisit: 'September to March, at sunrise' });
  await M('User').create({ name: 'Owner', email: 'owner@test.invalid', password: 'owner-password-123', role: 'admin', emailVerified: true });
  await M('Settings').create({ key: 'business', businessName: 'Travollet', phone: '+919447123456', whatsappNumber: '+919447123456', email: 'hello@travollet.test', address: 'Main Bazaar, Munnar, Kerala' });

  // Two requests saved by the old website (no hold time, no customer snapshot): one upcoming, one long past.
  const DAY = 86400000;
  const utcDay = (n) => new Date((Math.floor(Date.now() / DAY) + n) * DAY);
  const oldGuest = await M('User').create({ name: 'Old Site Guest', email: 'old-guest@test.invalid', password: 'old-guest-password' });
  const oldRequest = (from, to) => ({
    userId: oldGuest._id, stayId: homestay._id, sightseeingIds: [], numberOfPeople: 2, numberOfDays: to - from,
    checkInDate: utcDay(from), checkOutDate: utcDay(to), status: 'booked', paymentStatus: 'pending', razorpayOrderId: 'order_old',
    pricing: { stayTotal: 3600, transportationTotal: 0, sightseeingTotal: 0, airportTransfer: 0, grandTotal: 3600 },
    createdAt: utcDay(-300), updatedAt: utcDay(-300)
  });
  await M('Package').collection.insertMany([oldRequest(20, 22), oldRequest(-300, -298)]);

  require('http').createServer(app).listen(API_PORT, () => console.log(`API ready on :${API_PORT}`));
})().catch((e) => { console.error(e); process.exit(1); });
