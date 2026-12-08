// Drives the real website in headless Chromium against stack.js (the API on a throwaway
// database) and the Vite dev server. Fails on any page error, React warning, console error or
// failed API call. Screenshots are saved in .output/screenshots.
const path = require('path');
const fs = require('fs');

const { chromium } = require('playwright');

const OUTPUT = path.join(__dirname, '.output');
const BASE = process.env.E2E_CLIENT_URL || 'http://localhost:5175';
const API = `http://localhost:${process.env.E2E_API_PORT || 5055}`;
const SHOTS = path.join(OUTPUT, 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });

const pad = (n) => String(n).padStart(2, '0');
const dayInput = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

let passed = 0;
const failures = [];
const consoleProblems = [];

// Expected 4xx answers the tests provoke on purpose (e.g. the check after a password reset).
const MISSING_STAY = '0123456789abcdef01234567';
const EXPECTED = [/\/api\/auth\/profile 401/, /\/api\/packages\/my-packages 401/, /\/api\/chat\/unread-count 401/, new RegExp(`/api/admin/stays/${MISSING_STAY} 404`), /POST \/api\/auth\/login 400/];
const watch = (page, label) => {
  // A page that asks for the same API address over and over is stuck in a request loop.
  const recent = new Map();
  page.on('request', (req) => {
    const url = req.url();
    if (!url.includes('/api/')) return;
    const now = Date.now();
    const times = (recent.get(url) || []).filter((t) => now - t < 2000);
    times.push(now);
    recent.set(url, times);
    if (times.length === 15) consoleProblems.push(`[${label}] request loop: ${url.replace(BASE, '')} asked for 15 times in 2 s`);
  });
  page.on('response', (r) => {
    const line = `${r.request().method()} ${r.url().replace(BASE, '')} ${r.status()}`;
    if (r.url().includes('/api/') && r.status() >= 400 && !EXPECTED.some((re) => re.test(line))) consoleProblems.push(`[${label}] API ${line}`);
  });
  page.on('pageerror', (err) => consoleProblems.push(`[${label}] page error: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() !== 'error' && msg.type() !== 'warning') return;
    const text = msg.text();
    // External requests are blocked on purpose in this test.
    if (/net::ERR_FAILED|ERR_BLOCKED|Failed to load resource/.test(text)) return;
    if (msg.type() === 'warning' && !/React|Warning|key|controlled/.test(text)) return;
    consoleProblems.push(`[${label}] console ${msg.type()}: ${text.slice(0, 300)}`);
  });
};

// Stands in for Google's sign-in script, which the tests never download. Its button signs in
// as window.googleAccount ("e2e-google:<email>:<name>", accepted by stack.js) and it remembers
// the client ID the website gave it.
const FAKE_GOOGLE = `window.google = { accounts: { id: {
  initialize: (config) => { window.googleConfig = config; },
  renderButton: (parent, options) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Google test button';
    button.style.cssText = 'height:40px;border:1px solid #ccc;border-radius:4px;width:' + options.width + 'px';
    button.onclick = () => window.googleConfig.callback({ credential: window.googleAccount });
    parent.appendChild(button);
  },
  prompt: () => {}, cancel: () => {}, disableAutoSelect: () => {}
} } };`;

const newContext = async (browser, { firstVisit = false, plannerGuide = false, ...options } = {}) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...options });
  // The first-visit welcome popup has its own step; every other visitor has already seen it.
  if (!firstVisit) await context.addInitScript(() => { try { localStorage.setItem('travollet_intro_seen', 'true'); } catch { /* ignore */ } });
  // The trip planner guide is tested by the visitors that ask for it; the others have closed it.
  if (!plannerGuide) await context.addInitScript(() => { try { localStorage.setItem('travollet_planner_guide', 'off'); } catch { /* ignore */ } });
  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith(BASE) || url.startsWith(API) || url.startsWith('data:')) return route.continue();
    return route.abort();
  });
  // Registered last, so it wins over the rule above.
  await context.route('https://accounts.google.com/gsi/client', (route) => route.fulfill({ contentType: 'text/javascript', body: FAKE_GOOGLE }));
  return context;
};

const step = async (page, name, fn) => {
  try {
    await fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (error) {
    failures.push(`${name}: ${error.message.split('\n')[0]}`);
    console.log(`  ✗ ${name}\n      ${error.message.split('\n').slice(0, 3).join('\n      ')}`);
    await page.screenshot({ path: path.join(SHOTS, `FAIL-${name.replace(/\W+/g, '-').slice(0, 60)}.png`), fullPage: false }).catch(() => {});
  }
};

const expectText = async (page, text, timeout = 8000) => {
  await page.getByText(text).first().waitFor({ state: 'visible', timeout });
};

(async () => {
  const api = async (url) => (await fetch(`${API}/api${url}`)).json();
  const packages = await api('/tour-packages');
  const couple = packages.find((p) => p.title === 'Munnar Couple Escape');
  const stays = await api('/user/stays/all');
  const vehicles = await api('/user/transportation');
  const activities = await api('/user/sightseeing');
  const destinations = await api('/user/destinations');

  const browser = await chromium.launch();

  // ---------------------------------------------------------------- public pages
  console.log('\nEvery public page renders cleanly');
  const ctx = await newContext(browser);
  const page = await ctx.newPage();
  watch(page, 'visitor');
  const routes = [
    ['/', /Discover Munnar/i],
    ['/packages', 'Curated Journeys'],
    [`/packages/${couple._id}`, 'Munnar Couple Escape'],
    ['/customize', 'Customize Your Escape'],
    [`/search?checkIn=${dayInput(70)}&checkOut=${dayInput(72)}&guests=2`, 'Your Munnar Trip'],
    ['/category/premium', 'Premium Collection'],
    [`/stays/${stays[0]._id}`, stays[0].name],
    [`/transport/${vehicles[0]._id}`, vehicles[0].name],
    [`/activity/${activities[0]._id}`, activities[0].name],
    ['/destinations', 'Explore Munnar'],
    [`/destinations/${destinations[0]._id}`, 'Things to Do Here'],
    ['/experiences', 'Munnar Experiences'],
    ['/stays', 'Munnar Stays'],
    ['/vehicles', 'Bikes & Vehicles'],
    ['/faq', 'Questions & Answers'],
    ['/gallery', 'Our Gallery'],
    ['/about', 'About Us'],
    ['/contact', 'Get in Touch'],
    ['/privacy', 'Privacy Policy'],
    ['/terms', 'Terms & Conditions'],
    ['/cancellation-policy', 'Cancellation & Refund Policy'],
    ['/login', 'Sign In'],
    ['/register', 'Create Account'],
    ['/forgot-password', 'Reset Password'],
    ['/no-such-page', 'Lost in the Mist']
  ];
  for (const [route, heading] of routes) {
    await step(page, `page ${route}`, async () => {
      await page.goto(BASE + route);
      await page.getByRole('heading', { name: heading }).first().waitFor({ timeout: 10000 });
    });
  }
  await step(page, 'home: the four service cards and the new menu links open the right pages', async () => {
    const cards = [['Stays', 'Munnar Stays'], ['Jeep Safaris', 'Munnar Experiences'], ['Packages', 'Curated Journeys'], ['Bike Rentals', 'Bikes & Vehicles']];
    for (const [card, heading] of cards) {
      await page.goto(BASE + '/');
      await page.locator('#services').getByRole('link', { name: new RegExp(`^${card}`) }).click();
      await page.getByRole('heading', { name: heading }).first().waitFor();
    }
    await expectText(page, vehicles[0].name);
    await page.getByRole('navigation').getByRole('link', { name: 'Stays', exact: true }).click();
    await page.getByRole('heading', { name: 'Munnar Stays' }).waitFor();
    await expectText(page, stays[0].name);
    await page.getByRole('navigation').getByRole('link', { name: 'Experiences', exact: true }).click();
    await page.getByRole('heading', { name: 'Munnar Experiences' }).waitFor();
  });
  await step(page, 'FAQ answers open and give the confirmation time from the settings', async () => {
    await page.goto(BASE + '/faq');
    await page.getByText('How soon will you confirm?').click();
    await expectText(page, 'Within 48 hours, by phone or WhatsApp');
    await page.getByText('Do I pay online?').click();
    await expectText(page, 'Nothing is charged on this website');
  });
  await step(page, 'footer links work and the newsletter box saves an email', async () => {
    await page.goto(BASE + '/');
    await page.getByRole('link', { name: 'Cancellation Policy' }).click();
    await page.getByRole('heading', { name: 'Cancellation & Refund Policy' }).waitFor();
    await page.getByLabel('Email address', { exact: true }).fill('reader@test.invalid');
    await page.getByRole('button', { name: /Subscribe/ }).click();
    await expectText(page, 'Thank you for subscribing!');
  });
  await page.screenshot({ path: path.join(SHOTS, 'policy.png') });
  await step(page, 'first visit shows the welcome intro once', async () => {
    const fresh = await newContext(browser, { firstVisit: true });
    const fpage = await fresh.newPage();
    watch(fpage, 'first visit');
    await fpage.goto(BASE + '/');
    await fpage.getByRole('dialog').first().waitFor({ timeout: 10000 });
    await fpage.getByRole('button', { name: 'Skip Intro' }).click();
    await fpage.getByRole('dialog').first().waitFor({ state: 'hidden' });
    await fpage.reload();
    await fpage.getByRole('heading', { name: /Discover Munnar/i }).waitFor();
    await fpage.waitForTimeout(1000);
    if (await fpage.getByRole('dialog').count()) throw new Error('the intro came back after it was skipped');
    await fresh.close();
  });

  // ---------------------------------------------------------------- tour package journey
  console.log('\nTour package: list → details → book → sign up mid-way → request');
  await step(page, 'packages list leads to the package page', async () => {
    await page.goto(BASE + '/packages');
    await page.getByRole('link', { name: /View Details.*Munnar Couple Escape/ }).click();
    await page.waitForURL(new RegExp(`/packages/${couple._id}$`));
    await page.getByRole('heading', { name: 'Day by Day' }).waitFor();
    await expectText(page, 'Nothing to Pay Online');
    await page.screenshot({ path: path.join(SHOTS, 'package-details.png'), fullPage: true });
  });
  await step(page, 'booking step checks availability live and shows the total', async () => {
    await page.getByRole('link', { name: 'Book Now' }).click();
    await page.waitForURL(/\/packages\/[a-f0-9]{24}\/book/);
    await page.getByLabel('When do you want to go?').fill(dayInput(30));
    await page.getByLabel('Who is traveling?').selectOption('2');
    await expectText(page, 'Available · 1 room');
    await expectText(page, '₹15,000');
    await page.screenshot({ path: path.join(SHOTS, 'package-booking.png'), fullPage: true });
  });
  const email = `asha${Date.now()}@test.invalid`;
  await step(page, 'signing up mid-way returns to the booking step with choices kept', async () => {
    // No account is needed; the guest form offers to log in instead.
    await page.getByLabel('Your name').waitFor();
    await page.locator('main').getByRole('link', { name: 'Log in', exact: true }).click();
    await page.waitForURL(/\/login/);
    await page.getByRole('link', { name: 'Register here' }).click();
    await page.getByLabel('Full Name').fill('Asha Kumar');
    await page.getByLabel('Email Address', { exact: true }).fill(email);
    await page.getByLabel('Phone Number').fill('98470 12345');
    await page.getByLabel('Password', { exact: true }).fill('secret1234');
    await page.getByLabel('Confirm Password').fill('secret1234');
    await page.getByRole('button', { name: 'Create Account' }).click();
    await page.waitForURL(/\/packages\/[a-f0-9]{24}\/book\?/);
    await expectText(page, 'Available · 1 room');
  });
  await step(page, 'request is sent; success page is honest about status', async () => {
    if (await page.getByLabel('Your name').count()) throw new Error('signed-in customers should not see the guest form');
    await page.getByRole('button', { name: 'Request Booking' }).click();
    await page.waitForURL(/\/booking-success\//);
    await expectText(page, 'Thank you! We have your request.');
    await expectText(page, 'Awaiting confirmation');
    await expectText(page, 'Pay later');
    await page.screenshot({ path: path.join(SHOTS, 'success.png') });
  });

  // ---------------------------------------------------------------- custom trip journey
  console.log('\nCustom trip: dates → stay → vehicle → experience → pickup → request');
  await step(page, 'build a custom trip and see the live price', async () => {
    await page.goto(BASE + '/customize');
    const startOver = page.getByRole('button', { name: 'Start over' });
    if (await startOver.first().isVisible().catch(() => false)) {
      await startOver.first().click();
      await page.getByRole('button', { name: 'Start over' }).last().click();
    }
    await page.getByLabel('Check-in Date').fill(dayInput(40));
    await page.getByLabel('Check-out Date').fill(dayInput(42));
    await page.getByLabel('Number of Travelers').fill('4');
    await page.getByRole('button', { name: 'Find Available Options' }).click();
    await page.getByRole('button', { name: /Tea Valley Homestay/ }).click();
    await page.getByRole('button', { name: /Sedan with driver/ }).click();
    await page.getByRole('button', { name: /Kolukkumalai Sunrise Jeep/ }).click();
    // The switch is drawn over a visually hidden checkbox, so click through it.
    await page.getByLabel('I need an airport or station pickup or drop').check({ force: true });
    await page.getByRole('button', { name: 'One more Innova (7 seats)' }).click();
    await page.getByLabel('Arrival Time').fill(`${dayInput(40)}T10:30`);
    // 2 rooms × 2 nights × 1800 + 2 × 2800 + 4 × 1500 + 4800
    await expectText(page, '₹23,600');
    await expectText(page, '2 rooms');
    await page.screenshot({ path: path.join(SHOTS, 'customize.png'), fullPage: true });
  });
  await step(page, 'trip survives a reload', async () => {
    await page.reload();
    await expectText(page, '₹23,600');
  });
  await step(page, 'send the custom request', async () => {
    await page.getByRole('button', { name: 'Request Booking' }).click();
    await page.waitForURL(/\/booking-success\//);
    await expectText(page, 'Thank you! We have your request.');
  });
  await step(page, 'booking page shows pickup time in Indian time and the experience day', async () => {
    await page.getByRole('link', { name: 'View Booking', exact: true }).click();
    await expectText(page, 'Kochi Airport (COK)');
    await expectText(page, '10:30');
    await expectText(page, 'Kolukkumalai Sunrise Jeep');
    await page.screenshot({ path: path.join(SHOTS, 'booking-details.png'), fullPage: true });
  });

  // ---------------------------------------------------------------- dashboard
  console.log('\nMy trips, cancel, messages');
  await step(page, 'dashboard lists both trips', async () => {
    await page.goto(BASE + '/dashboard');
    await expectText(page, 'Munnar Couple Escape');
    await expectText(page, 'Tea Valley Homestay');
    await page.screenshot({ path: path.join(SHOTS, 'dashboard.png'), fullPage: true });
  });
  await step(page, 'cancel a request with the confirmation dialog', async () => {
    const card = page.locator('article', { hasText: 'Tea Valley Homestay' });
    await card.getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('button', { name: 'Yes, cancel' }).click();
    await expectText(page, 'Cancelled. We have let our team know.');
    await page.locator('article', { hasText: 'Tea Valley Homestay' }).getByText('Cancelled', { exact: true }).waitFor();
  });
  await step(page, 'send a message to the team', async () => {
    await page.getByRole('tab', { name: /Messages/ }).click();
    await page.getByLabel('Your message').fill('Is it misty in the mornings?');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await page.locator('p.whitespace-pre-wrap', { hasText: 'Is it misty in the mornings?' }).waitFor({ timeout: 8000 });
  });
  await step(page, 'profile shows details and saves the phone', async () => {
    await page.goto(BASE + '/profile');
    await page.getByLabel('Phone (WhatsApp)').fill('9847099999');
    await page.getByRole('button', { name: 'Save Details' }).click();
    await expectText(page, 'Profile saved');
  });

  // ---------------------------------------------------------------- search, single items, no account
  console.log('\nSearch: dates first, then packages, a custom trip or one thing, without an account');
  const visitor = await newContext(browser, { plannerGuide: true });
  const vpage = await visitor.newPage();
  watch(vpage, 'search visitor');
  const searchFrom = dayInput(70);
  const searchTo = dayInput(72);
  const fillGuest = async (scope, name, phoneNumber, mail) => {
    await scope.getByLabel('Your name').fill(name);
    await scope.getByLabel('Phone / WhatsApp').fill(phoneNumber);
    if (mail) await scope.getByLabel(/^Email/).fill(mail);
  };
  await step(vpage, 'home search shows packages that fit the dates, with group totals', async () => {
    // Arrives from an Instagram post: the request should say so.
    await vpage.goto(BASE + '/?utm_source=instagram&utm_medium=social&utm_campaign=december');
    await vpage.getByLabel('Check-in').fill(searchFrom);
    await vpage.getByLabel('Check-out').fill(searchTo);
    await vpage.getByLabel('Travellers').selectOption('2');
    await vpage.getByRole('button', { name: 'Search', exact: true }).click();
    await vpage.waitForURL(/\/search\?checkIn=/);
    await vpage.getByRole('heading', { name: 'Your Munnar Trip' }).waitFor();
    const couple2n = vpage.locator('div.group', { hasText: 'Munnar Couple Escape' }).first();
    await expectText(couple2n, 'Matches your dates');
    await expectText(couple2n, '₹15,000');
    await expectText(couple2n, 'Available');
    await expectText(vpage.locator('div.group', { hasText: 'Family Tea Trails' }).first(), 'Fits inside your dates');
    await vpage.screenshot({ path: path.join(SHOTS, 'search.png'), fullPage: true });
  });
  await step(vpage, 'a package from the results opens its booking step with the date and group filled in', async () => {
    await vpage.locator('div.group', { hasText: 'Munnar Couple Escape' }).first().getByRole('link', { name: /Book Now/ }).click();
    await vpage.waitForURL(/\/packages\/[a-f0-9]{24}\/book\?/);
    if (await vpage.getByLabel('When do you want to go?').inputValue() !== searchFrom) throw new Error('date not carried over');
    await expectText(vpage, 'Available · 1 room');
    await vpage.goBack();
    await vpage.getByRole('heading', { name: 'Your Munnar Trip' }).waitFor();
  });
  await step(vpage, '"Build Your Own Trip" opens the planner with the dates filled in', async () => {
    await vpage.getByRole('link', { name: 'Start Planning' }).click();
    await vpage.waitForURL(/\/customize\?checkIn=/);
    await vpage.getByRole('heading', { name: 'Choose Your Travel Style' }).waitFor();
    if (await vpage.getByLabel('Check-in Date').inputValue() !== searchFrom) throw new Error('planner did not get the dates');
    await vpage.goBack();
    await vpage.getByRole('heading', { name: 'Your Munnar Trip' }).waitFor();
  });
  await step(vpage, 'the planner guide takes a first-time visitor through each step', async () => {
    await vpage.goto(`${BASE}/customize?checkIn=${searchFrom}&checkOut=${searchTo}&guests=2`);
    const guide = vpage.getByRole('region', { name: 'Trip planner guide' });
    // Dates came from the search, so it starts at the stay.
    await expectText(guide, 'Step 2 of 6');
    await expectText(guide, 'Choose where you stay');
    await vpage.screenshot({ path: path.join(SHOTS, 'planner-guide.png') });
    await vpage.getByRole('button', { name: /Tea Valley Homestay/ }).click();
    await expectText(guide, 'Tea Valley Homestay added');
    await expectText(guide, '1 room for 2 travellers');
    await guide.getByRole('button', { name: 'Next: Transport' }).click();
    await expectText(guide, 'Need transport?');
    if (!(await vpage.locator('#plan-vehicle').getAttribute('class')).includes('border-gold')) throw new Error('the transport section is not outlined');
    await guide.getByRole('button', { name: 'Skip', exact: true }).click();
    await expectText(guide, 'Add things to do');
    await guide.getByRole('button', { name: 'Skip', exact: true }).click();
    await expectText(guide, 'Arriving by plane or train?');
    await guide.getByRole('button', { name: 'No pickup needed' }).click();
    await expectText(guide, 'Check and send your request');
    await expectText(guide, 'add your name and phone');
    await expectText(guide, 'Step 6 of 6');
    // Closed stays closed, and "How it works" brings it back at the first step not done yet.
    await guide.getByRole('button', { name: 'Hide the guide' }).click();
    await guide.waitFor({ state: 'hidden' });
    await vpage.reload();
    await vpage.getByRole('heading', { name: 'Choose Your Travel Style' }).waitFor();
    await vpage.waitForTimeout(500);
    if (await guide.count()) throw new Error('the guide came back after it was closed');
    await vpage.getByRole('button', { name: 'How it works' }).click();
    await expectText(guide, 'Need transport?');
    // Leave the planner empty for the next steps.
    await vpage.getByRole('button', { name: /Tea Valley Homestay/ }).click();
    await vpage.goto(`${BASE}/search?checkIn=${searchFrom}&checkOut=${searchTo}&guests=2`);
    await vpage.getByRole('heading', { name: 'Your Munnar Trip' }).waitFor();
  });
  await step(vpage, 'request just a jeep safari without an account', async () => {
    await vpage.getByRole('tab', { name: /Experiences/ }).click();
    await vpage.getByRole('button', { name: /^Request\s*:\s*Kolukkumalai Sunrise Jeep/ }).click();
    const dialog = vpage.getByRole('dialog');
    await dialog.getByLabel('Which day?').selectOption(searchFrom);
    await expectText(dialog, '₹3,000');
    await fillGuest(dialog, 'Meera Nair', '98950 11111', 'meera@test.invalid');
    await vpage.screenshot({ path: path.join(SHOTS, 'search-request.png') });
    await dialog.getByRole('button', { name: 'Send Request' }).click();
    await vpage.waitForURL(/\/booking-success\//);
    await expectText(vpage, 'Thank you! We have your request.');
    await expectText(vpage, 'Kolukkumalai Sunrise Jeep');
    await expectText(vpage, 'within 24 hours');
    await vpage.getByRole('link', { name: 'Create an Account' }).waitFor();
    await vpage.screenshot({ path: path.join(SHOTS, 'guest-success.png') });
  });
  await step(vpage, 'request two scooters without an account', async () => {
    await vpage.goto(`${BASE}/search?checkIn=${searchFrom}&checkOut=${searchTo}&guests=2`);
    await vpage.getByRole('tab', { name: /Vehicles/ }).click();
    await vpage.getByRole('button', { name: /^Request\s*:\s*Activa scooter/ }).click();
    const dialog = vpage.getByRole('dialog');
    await dialog.getByLabel('How many?').selectOption('2');
    // 600 a day × 2 days × 2 scooters
    await expectText(dialog, '₹2,400');
    await fillGuest(dialog, 'Rahul', '98950 22222');
    await dialog.getByRole('button', { name: 'Send Request' }).click();
    await vpage.waitForURL(/\/booking-success\//);
    await expectText(vpage, '2 × Activa scooter');
  });
  await step(vpage, 'request a stay on its own, with the rooms worked out', async () => {
    await vpage.goto(`${BASE}/search?checkIn=${searchFrom}&checkOut=${searchTo}&guests=4`);
    await vpage.getByRole('button', { name: /^Request\s*:\s*Tea Valley Homestay/ }).click();
    const dialog = vpage.getByRole('dialog');
    // 4 travellers, 3 per room → 2 rooms × 2 nights × 1800
    await expectText(dialog, '₹7,200');
    await vpage.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
  });
  await step(vpage, 'plan a trip without a stay and without an account', async () => {
    await vpage.goto(`${BASE}/customize?checkIn=${dayInput(80)}&checkOut=${dayInput(81)}&guests=2`);
    await vpage.getByRole('button', { name: /Sedan with driver/ }).click();
    await expectText(vpage, '₹2,800');
    await fillGuest(vpage.locator('#trip-summary'), 'Anil', '98950 33333');
    await vpage.getByRole('button', { name: 'Request Booking' }).click();
    await vpage.waitForURL(/\/booking-success\//);
    await expectText(vpage, 'Sedan with driver');
  });
  await step(vpage, 'a tour package without an account', async () => {
    const family = packages.find((p) => p.title === 'Family Tea Trails');
    await vpage.goto(`${BASE}/packages/${family._id}/book?checkIn=${dayInput(85)}&guests=3`);
    await expectText(vpage, 'Available · 1 room');
    await fillGuest(vpage.locator('main'), 'Joseph', '+971 50 123 4567', 'joseph@test.invalid');
    await vpage.getByRole('button', { name: 'Request Booking' }).click();
    await vpage.waitForURL(/\/booking-success\//);
    await expectText(vpage, 'Family Tea Trails');
    const emails = JSON.parse(fs.readFileSync(path.join(OUTPUT, 'emails.json'), 'utf8'));
    if (!emails.some((e) => e.to === 'joseph@test.invalid' && /within 24 hours/.test(e.html))) throw new Error('guest did not get the request email');
    const teamMail = emails.reverse().find((e) => e.to === 'admin-inbox@test.invalid' && /Family Tea Trails/.test(e.html));
    if (!/no account/.test(teamMail.html) || !/Found us via:<\/strong> Instagram \(campaign: december\)/.test(teamMail.html)) throw new Error('team email misses the guest or source');
  });
  await visitor.close();

  // ---------------------------------------------------------------- contact + password reset (logged out)
  console.log('\nContact form and password reset');
  const guest = await newContext(browser);
  const gpage = await guest.newPage();
  watch(gpage, 'guest');
  await step(gpage, 'contact form works without an account', async () => {
    await gpage.goto(BASE + '/contact');
    await gpage.getByLabel('Your name *').fill('Meera');
    await gpage.getByLabel('Phone / WhatsApp *').fill('9000000001');
    await gpage.getByLabel('Message *').fill('Planning a family trip in May with my parents.');
    await gpage.getByRole('button', { name: 'Send Message' }).click();
    await expectText(gpage, 'Thank you! Message received.');
  });
  await step(gpage, 'forgot password email link sets a new password and logs in', async () => {
    await gpage.goto(BASE + '/forgot-password');
    await gpage.getByLabel('Email Address', { exact: true }).fill(email);
    await gpage.getByRole('button', { name: 'Email Me a Reset Link' }).click();
    await expectText(gpage, 'If an account exists');
    const emails = JSON.parse(fs.readFileSync(path.join(OUTPUT, 'emails.json'), 'utf8'));
    const reset = emails.reverse().find((e) => e.to === email && e.subject.includes('Reset'));
    const token = reset.html.match(/\/reset-password\/([a-f0-9]{64})/)[1];
    await gpage.goto(`${BASE}/reset-password/${token}`);
    await gpage.getByLabel('New Password', { exact: true }).fill('brand-new-pass');
    await gpage.getByLabel('Confirm New Password').fill('brand-new-pass');
    await gpage.getByRole('button', { name: 'Save New Password' }).click();
    await gpage.waitForURL(/\/dashboard/);
  });
  await step(gpage, 'the old session in the other browser was signed out', async () => {
    await page.goto(BASE + '/dashboard');
    await page.waitForURL(/\/login/);
  });

  // ---------------------------------------------------------------- admin
  console.log('\nAdmin');
  const adminCtx = await newContext(browser);
  const apage = await adminCtx.newPage();
  watch(apage, 'admin');
  const showBookings = (value) => apage.getByLabel('Show bookings').selectOption(value);
  const bookingRow = (text) => apage.locator('tbody tr', { hasText: text });
  await step(apage, 'admin logs in and sees the overview', async () => {
    await apage.goto(BASE + '/login');
    await apage.getByLabel('Email Address', { exact: true }).fill('owner@test.invalid');
    await apage.getByLabel('Password', { exact: true }).fill('owner-password-123');
    await apage.getByRole('button', { name: 'Sign In' }).click();
    await apage.waitForURL(/\/admin$/);
    await apage.getByRole('heading', { name: 'Dashboard Overview' }).waitFor();
    await expectText(apage, 'New Requests');
    await apage.screenshot({ path: path.join(SHOTS, 'admin-overview.png'), fullPage: true });
  });
  await step(apage, 'overview shows this month\'s profit and where bookings came from', async () => {
    await apage.getByRole('link', { name: /^Overview|^Dashboard/ }).first().click().catch(() => apage.goto(BASE + '/admin'));
    await expectText(apage, 'Profit This Month');
    // Jeep, scooters, the custom trip and the package all came from the Instagram link.
    const row = apage.locator('tr', { hasText: 'Instagram' }).first();
    await row.getByRole('cell', { name: '4', exact: true }).first().waitFor();
    await apage.screenshot({ path: path.join(SHOTS, 'admin-profit.png'), fullPage: true });
  });
  await step(apage, 'booking details: cost filled in from the catalogue, profit, and the source can be corrected', async () => {
    await apage.getByRole('link', { name: /^Bookings/ }).click();
    await showBookings('requests');
    await bookingRow('Meera Nair').first().getByRole('button', { name: 'View Details' }).click();
    const dialog = apage.getByRole('dialog');
    // 2 people × 1100 cost against 2 × 1500 price
    if (await dialog.getByLabel(/Our cost/).inputValue() !== '2200') throw new Error('cost not filled in from the catalogue');
    await expectText(dialog, '₹800');
    await dialog.getByLabel(/Our cost/).fill('2000');
    await dialog.getByRole('button', { name: 'Save Cost' }).click();
    await expectText(apage, 'Cost saved');
    await expectText(dialog, '₹1,000');
    await dialog.getByLabel('How did they find us?').selectOption('referral');
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expectText(apage, 'Source saved');
    await apage.screenshot({ path: path.join(SHOTS, 'admin-booking-profit.png'), fullPage: true });
    await dialog.getByLabel('Close').first().click();
    await expectText(bookingRow('Meera Nair').first(), 'Profit ₹1,000');
    await expectText(bookingRow('Meera Nair').first(), 'Via Friend or referral');
    await expectText(bookingRow('Meera Nair').first(), 'No account');
  });
  await step(apage, 'requests from the old website show as expired, not as new', async () => {
    await apage.getByRole('link', { name: /^Bookings/ }).click();
    const oldRows = bookingRow('Old Site Guest');
    await showBookings('requests');
    await apage.locator('tbody tr').first().waitFor();
    if (await oldRows.count()) throw new Error('an old-site request is listed as new');
    await showBookings('expired');
    await oldRows.first().waitFor();
    if (await oldRows.count() !== 1) throw new Error(`expected only the upcoming old request, found ${await oldRows.count()}`);
    await expectText(oldRows.first(), 'Request expired');
    await showBookings('all');
    await expectText(apage, 'Old Site Guest');
    if (await oldRows.count() !== 2) throw new Error(`expected both old requests under All, found ${await oldRows.count()}`);
    await showBookings('requests');
  });
  await step(apage, 'confirm a request and record payment', async () => {
    await bookingRow('Munnar Couple Escape').first().getByRole('button', { name: 'Mark Confirmed' }).click();
    await expectText(apage, 'Confirmed. The customer has been emailed.');
    await showBookings('confirmed');
    await bookingRow('Munnar Couple Escape').first().getByRole('button', { name: 'Mark Paid' }).click();
    await apage.getByRole('button', { name: 'Mark paid', exact: true }).click();
    await expectText(apage, 'Marked as paid');
    await apage.screenshot({ path: path.join(SHOTS, 'admin-bookings.png'), fullPage: true });
  });
  await step(apage, 'booking details modal saves private notes', async () => {
    await bookingRow('Munnar Couple Escape').first().getByRole('button', { name: 'View Details' }).click();
    await apage.getByPlaceholder('Room numbers, driver name, advance received…').fill('Room 204, driver Biju');
    await apage.getByRole('button', { name: 'Save Notes' }).click();
    await expectText(apage, 'Notes saved');
    await apage.getByRole('dialog').getByLabel('Close').click();
  });
  await step(apage, 'add a phone booking by hand', async () => {
    await apage.getByRole('button', { name: 'Add Booking' }).click();
    await apage.getByLabel('Customer name *').fill('Walk-in Guest');
    await apage.getByLabel('Phone *').fill('9876543210');
    await apage.getByLabel('Package *').selectOption({ label: /Family Tea Trails/ }).catch(async () => {
      const value = await apage.locator('select').filter({ hasText: 'Family Tea Trails' }).locator('option', { hasText: 'Family Tea Trails' }).getAttribute('value');
      await apage.getByLabel('Package *').selectOption(value);
    });
    await apage.getByLabel('Arrival *').fill(dayInput(50));
    await apage.getByLabel('How did they find you? *').selectOption('whatsapp');
    await apage.getByRole('button', { name: 'Add Booking' }).last().click();
    await expectText(apage, 'Booking added');
  });
  await step(apage, 'edit a stay price', async () => {
    await apage.getByRole('link', { name: 'Stays' }).click();
    await apage.locator('tr', { hasText: 'Tea Valley Homestay' }).getByRole('link', { name: 'Edit' }).click();
    await apage.getByLabel('Price per Night *').fill('1900');
    await apage.getByRole('button', { name: 'Update Stay' }).click();
    await expectText(apage, 'Stay saved');
    await expectText(apage, '₹1,900');
    await expectText(apage.locator('tr', { hasText: 'Tea Valley Homestay' }), 'Cost ₹1,400 · Margin ₹500');
  });
  await step(apage, 'a link to a deleted stay says so and does not keep asking', async () => {
    let asked = 0;
    const count = (req) => { if (req.url().includes(`/api/admin/stays/${MISSING_STAY}`)) asked += 1; };
    apage.on('request', count);
    await apage.goto(`${BASE}/admin/stays/${MISSING_STAY}`);
    await expectText(apage, 'could not be found');
    await apage.waitForTimeout(2000);
    apage.off('request', count);
    if (asked > 2) throw new Error(`asked for the missing stay ${asked} times`);
    await apage.getByRole('link', { name: /Back to Stays/ }).first().click();
  });
  await step(apage, 'block dates on a stay', async () => {
    await apage.locator('tr', { hasText: 'Cloud Nine Villa' }).getByRole('button', { name: 'Block dates for Cloud Nine Villa' }).click();
    await apage.getByLabel('Start Date').fill(dayInput(60));
    await apage.getByLabel('End Date (Optional)').fill(dayInput(62));
    await apage.getByRole('button', { name: 'Block Dates', exact: true }).click();
    await expectText(apage, 'Blocked dates saved');
    await apage.getByRole('button', { name: 'Done' }).click();
  });
  await step(apage, 'add a destination with a pasted image link', async () => {
    await apage.getByRole('link', { name: 'Destinations' }).click();
    await apage.getByRole('link', { name: 'Add New Place' }).click();
    await apage.getByLabel('Name *').fill('Top Station');
    await apage.getByLabel('Location *').fill('Top Station, Munnar');
    await apage.getByLabel('Description *').fill('Views over the Western Ghats into Tamil Nadu.');
    await apage.getByPlaceholder('Or paste an image URL (https://...)').fill('https://example.com/top-station.jpg');
    await apage.getByRole('button', { name: 'Add', exact: true }).click();
    await apage.getByRole('button', { name: 'Create Place' }).click();
    await expectText(apage, 'Place saved');
    await apage.screenshot({ path: path.join(SHOTS, 'admin-destinations.png'), fullPage: true });
  });
  await step(apage, 'new package form shows the day-by-day editor', async () => {
    await apage.getByRole('link', { name: 'Packages' }).click();
    await apage.getByRole('link', { name: 'Add New Package' }).click();
    await apage.getByRole('button', { name: '+ Add a Day' }).click();
    await apage.getByPlaceholder('Title, e.g. Kochi to Munnar').first().waitFor();
    await apage.screenshot({ path: path.join(SHOTS, 'admin-package-form.png'), fullPage: true });
  });
  await step(apage, 'enquiries and newsletter sign-ups reach the admin', async () => {
    await apage.getByRole('link', { name: /^Enquiries/ }).click();
    await expectText(apage, 'Planning a family trip in May with my parents.');
    await apage.getByRole('button', { name: 'Mark Contacted' }).click();
    await expectText(apage, 'Marked as contacted');
    await expectText(apage, 'reader@test.invalid');
  });
  await step(apage, 'reply to the customer message', async () => {
    await apage.getByRole('link', { name: /^Messages/ }).click();
    await apage.getByRole('button', { name: /^Asha Kumar/ }).click();
    await expectText(apage, 'Is it misty in the mornings?');
    await apage.getByLabel('Reply').fill('Yes, until about 9am. Lovely!');
    await apage.getByRole('button', { name: 'Send', exact: true }).click();
    await expectText(apage, 'Yes, until about 9am. Lovely!');
  });
  await step(apage, 'settings save and appear on the website', async () => {
    await apage.getByRole('link', { name: 'Settings' }).click();
    await apage.getByLabel('Address').fill('Near Old Munnar bus stand, Kerala');
    await apage.getByRole('button', { name: 'Save Settings' }).click();
    await expectText(apage, 'Settings saved');
    await apage.goto(BASE + '/contact');
    await expectText(apage, 'Near Old Munnar bus stand, Kerala');
  });
  await adminCtx.close();

  // ---------------------------------------------------------------- Google sign-in, the admin address and My Account
  console.log('\nGoogle sign-in, the admin address (ADMIN_EMAIL) and My Account');
  const team = await newContext(browser);
  const tpage = await team.newPage();
  watch(tpage, 'team');
  const googleSignIn = async (account) => {
    await tpage.goto(BASE + '/login');
    const button = tpage.getByRole('button', { name: 'Google test button' });
    await button.waitFor();
    await tpage.evaluate((value) => { window.googleAccount = value; }, account);
    await button.click();
  };
  await step(tpage, 'a customer signs in with Google: the button uses the API\'s client ID and opens their dashboard', async () => {
    await googleSignIn('e2e-google:priya@test.invalid:Priya Raman');
    await tpage.waitForURL(/\/dashboard$/);
    await expectText(tpage, 'Priya Raman');
    const clientId = await tpage.evaluate(() => window.googleConfig.client_id);
    if (clientId !== 'e2e-client.apps.googleusercontent.com') throw new Error(`the button used ${clientId}`);
    await tpage.getByRole('button', { name: 'Logout' }).click();
  });
  await step(tpage, 'signing in with Google as the admin address opens the admin panel', async () => {
    await googleSignIn('e2e-google:admin-inbox@test.invalid:Travollet Team');
    await tpage.waitForURL(/\/admin$/);
    await tpage.getByRole('heading', { name: 'Dashboard Overview' }).waitFor();
  });
  await step(tpage, 'My Account: the admin adds a password to the Google sign-in, then changes it', async () => {
    await tpage.getByRole('link', { name: 'My Account' }).click();
    await tpage.getByRole('heading', { name: 'Add a Password' }).waitFor();
    await expectText(tpage, 'admin-inbox@test.invalid');
    await tpage.getByLabel('New password', { exact: true }).fill('team-first-pass');
    await tpage.getByLabel('Confirm new password').fill('team-first-pass');
    await tpage.getByRole('button', { name: 'Add Password' }).click();
    await expectText(tpage, 'Password added');
    await tpage.getByRole('heading', { name: 'Change Password' }).waitFor();
    await expectText(tpage, 'Google or email and password');
    await tpage.getByLabel('Current password').fill('team-first-pass');
    await tpage.getByLabel('New password', { exact: true }).fill('team-second-pass');
    await tpage.getByLabel('Confirm new password').fill('team-second-pass');
    await tpage.getByRole('button', { name: 'Change Password' }).click();
    await expectText(tpage, 'Password changed');
    await tpage.screenshot({ path: path.join(SHOTS, 'admin-account.png'), fullPage: true });
  });
  await step(tpage, 'after signing out, the old password is refused and the new one opens the admin panel', async () => {
    await tpage.getByRole('button', { name: 'Sign Out' }).click();
    await tpage.getByRole('dialog').getByRole('button', { name: 'Sign Out' }).click();
    await tpage.waitForURL(/\/login/);
    await tpage.getByLabel('Email Address', { exact: true }).fill('admin-inbox@test.invalid');
    await tpage.getByLabel('Password', { exact: true }).fill('team-first-pass');
    await tpage.getByRole('button', { name: 'Sign In' }).click();
    await expectText(tpage, 'Incorrect email or password.');
    await tpage.getByLabel('Password', { exact: true }).fill('team-second-pass');
    await tpage.getByRole('button', { name: 'Sign In' }).click();
    // Back in the admin panel (on the page they signed out from).
    await tpage.waitForURL(/\/admin(\/|$)/);
    await tpage.getByRole('button', { name: 'Sign Out' }).waitFor();
  });
  await step(tpage, 'Settings shows how emails and Google sign-in are set up, and sends a test email', async () => {
    await tpage.getByRole('link', { name: 'Settings' }).click();
    await tpage.getByRole('heading', { name: 'Emails & Google Sign-in' }).waitFor();
    await expectText(tpage, 'Sent from noreply@test.invalid.');
    await expectText(tpage, 'go to admin-inbox@test.invalid');
    await expectText(tpage, 'Sign in with Google" shows');
    await tpage.getByRole('button', { name: 'Send a Test Email' }).click();
    await expectText(tpage, 'Test email sent to admin-inbox@test.invalid');
    const emails = JSON.parse(fs.readFileSync(path.join(OUTPUT, 'emails.json'), 'utf8'));
    if (!emails.some((e) => e.to === 'admin-inbox@test.invalid' && /^Test email from/.test(e.subject))) throw new Error('no test email was sent');
    await tpage.screenshot({ path: path.join(SHOTS, 'admin-setup-status.png'), fullPage: true });
  });
  await team.close();

  // ---------------------------------------------------------------- phones
  console.log('\nPhone screens: no sideways scrolling');
  const phone = await newContext(browser, { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, plannerGuide: true });
  const ppage = await phone.newPage();
  watch(ppage, 'phone');
  const phoneRoutes = ['/', '/packages', `/packages/${couple._id}`, `/packages/${couple._id}/book`, '/customize', '/contact', '/about',
    `/search?checkIn=${dayInput(70)}&checkOut=${dayInput(72)}&guests=2`, `/stays/${stays[0]._id}`,
    '/experiences', '/stays', '/vehicles', '/faq', '/privacy', '/gallery', '/login', '/register', '/destinations', '/no-such-page'];
  for (const route of phoneRoutes) {
    await step(ppage, `phone ${route}`, async () => {
      await ppage.goto(BASE + route);
      await ppage.waitForLoadState('networkidle');
      const overflow = await ppage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (overflow > 1) throw new Error(`page is ${overflow}px wider than the screen`);
      // iPhones zoom into any field with text smaller than 16px.
      const zooming = await ppage.evaluate(() => [...document.querySelectorAll('input, select, textarea')]
        .filter((el) => !['checkbox', 'radio', 'hidden', 'range', 'file'].includes(el.type) && el.checkVisibility() && parseFloat(getComputedStyle(el).fontSize) < 16)
        .map((el) => el.id || el.name || el.type));
      if (zooming.length) throw new Error(`fields with small text make iPhones zoom: ${zooming.join(', ')}`);
    });
  }
  await step(ppage, 'phone: native touch scrolling, the closed menu is not drawn, no blur on fading sections', async () => {
    await ppage.goto(BASE + '/');
    await ppage.waitForLoadState('networkidle');
    if (await ppage.evaluate(() => document.documentElement.classList.contains('lenis'))) throw new Error('the smooth-scroll script runs on a touch screen');
    const menu = await ppage.locator('#mobile-menu').evaluate((el) => getComputedStyle(el).visibility);
    if (menu !== 'hidden') throw new Error(`the closed menu is ${menu}, so the phone still draws it`);
    const filters = await ppage.evaluate(() => [...document.querySelectorAll('.reveal-on-scroll')].map((el) => getComputedStyle(el).filter).filter((f) => f !== 'none'));
    if (filters.length) throw new Error(`fading sections use a filter on phones: ${filters.join(', ')}`);
  });
  await step(ppage, 'phone: the service cards slide left in one row, and the copies that close the loop stay hidden', async () => {
    await ppage.goto(BASE + '/');
    const info = await ppage.locator('.service-track').evaluate((el) => {
      const cards = [...el.children];
      return {
        animation: getComputedStyle(el).animationName,
        rows: new Set(cards.map((c) => Math.round(c.getBoundingClientRect().top))).size,
        count: cards.length,
        hiddenCopies: cards.filter((c) => c.getAttribute('aria-hidden') === 'true' && c.tabIndex === -1).length
      };
    });
    if (info.animation !== 'service-slide') throw new Error(`the cards do not slide (animation: ${info.animation})`);
    if (info.rows !== 1) throw new Error(`the cards are on ${info.rows} rows`);
    if (info.count !== 8 || info.hiddenCopies !== 4) throw new Error(`${info.hiddenCopies} of ${info.count} cards are hidden copies`);
  });
  await step(ppage, 'phone: with reduced motion the service cards stand still and can be swiped', async () => {
    await ppage.emulateMedia({ reducedMotion: 'reduce' });
    await ppage.goto(BASE + '/');
    const state = await ppage.locator('.service-row').evaluate((row) => ({
      animation: getComputedStyle(row.firstElementChild).animationName,
      overflow: getComputedStyle(row).overflowX,
      copies: [...row.querySelectorAll('[data-copy]')].filter((c) => c.checkVisibility()).length
    }));
    await ppage.emulateMedia({ reducedMotion: 'no-preference' });
    if (state.animation !== 'none' || state.overflow !== 'auto' || state.copies) throw new Error(JSON.stringify(state));
  });
  await step(ppage, 'phone: footer links and the search fields are big enough to tap', async () => {
    await ppage.goto(BASE + '/');
    const small = await ppage.evaluate(() => [...document.querySelectorAll('footer a, footer button, form[aria-label="Search your trip"] :is(input, select, button)')]
      .filter((el) => el.checkVisibility() && el.getBoundingClientRect().height < 32)
      .map((el) => el.textContent.trim() || el.id));
    if (small.length) throw new Error(`under 32px tall: ${small.join(', ')}`);
  });
  await step(ppage, 'phone: the planner guide sits above the price bar and steps aside at the summary', async () => {
    await ppage.goto(`${BASE}/customize?checkIn=${dayInput(70)}&checkOut=${dayInput(72)}&guests=2`);
    const guide = ppage.getByRole('region', { name: 'Trip planner guide' });
    await expectText(guide, 'Choose where you stay');
    if (await ppage.locator('.chat-launcher').isVisible()) throw new Error('the chat button covers the guide');
    await ppage.getByRole('button', { name: /Tea Valley Homestay/ }).click();
    await expectText(guide, 'Tea Valley Homestay added');
    const bar = ppage.getByRole('button', { name: 'Review & Request' });
    await bar.waitFor();
    const g = await guide.boundingBox();
    const b = await bar.boundingBox();
    if (g.y + g.height > b.y) throw new Error('the guide covers the price bar');
    await ppage.screenshot({ path: path.join(SHOTS, 'phone-planner-guide.png') });
    await bar.click();
    await guide.waitFor({ state: 'hidden' });
    await ppage.getByRole('button', { name: /Tea Valley Homestay/ }).click();
  });
  await ppage.goto(BASE + '/');
  await ppage.screenshot({ path: path.join(SHOTS, 'phone-home.png'), fullPage: true });
  await step(ppage, 'phone menu opens and navigates', async () => {
    await ppage.getByRole('button', { name: 'Open menu' }).click();
    await ppage.locator('#mobile-menu').getByRole('link', { name: 'Packages' }).click();
    await ppage.getByRole('heading', { name: 'Curated Journeys' }).waitFor();
  });

  console.log('\nLaptop scrolling');
  const laptop = await newContext(browser, { viewport: { width: 1440, height: 900 } });
  const lpage = await laptop.newPage();
  watch(lpage, 'laptop');
  await step(lpage, 'laptop: the four service cards stand side by side without motion', async () => {
    await lpage.goto(BASE + '/');
    const state = await lpage.locator('.service-track').evaluate((el) => {
      const shown = [...el.children].filter((c) => c.checkVisibility());
      return { animation: getComputedStyle(el).animationName, shown: shown.length, rows: new Set(shown.map((c) => Math.round(c.getBoundingClientRect().top))).size };
    });
    if (state.animation !== 'none' || state.shown !== 4 || state.rows !== 1) throw new Error(JSON.stringify(state));
  });
  await step(lpage, 'laptop: the menu bar fits with a long name and a trip in progress, and becomes the menu button when it would not', async () => {
    const signup = await (await fetch(`${API}/api/auth/register`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Lakshmi Narayanan Krishnamoorthy', email: `menu${Date.now()}@test.invalid`, password: 'secret12345', phone: '9847012345' })
    })).json();
    if (!signup.token) throw new Error(`sign-up failed: ${JSON.stringify(signup)}`);
    const measure = (page) => page.evaluate(() => {
      const nav = document.querySelector('nav');
      const logo = nav.querySelector('a[aria-label="Travollet home"] img').getBoundingClientRect();
      const items = [...nav.querySelectorAll('a, button')].filter((el) => el.checkVisibility() && !el.closest('#mobile-menu') && el.getAttribute('aria-label') !== 'Travollet home');
      const boxes = items.map((el) => el.getBoundingClientRect());
      return { labels: items.map((el) => el.textContent.trim() || el.getAttribute('aria-label')), left: Math.min(...boxes.map((b) => b.left)), right: Math.max(...boxes.map((b) => b.right)), logoRight: logo.right, width: innerWidth };
    });
    // [signed in, width, expect the full bar]
    for (const [signedIn, width, fullBar] of [[true, 1280, true], [true, 1024, false], [false, 1024, true]]) {
      const ctx = await newContext(browser, { viewport: { width, height: 800 } });
      await ctx.addInitScript(([token]) => {
        if (token) localStorage.setItem('token', token);
        localStorage.setItem('tripCart', JSON.stringify({ stay: null, transportation: null, sightseeing: [{ _id: 'a', name: 'Jeep safari' }, { _id: 'b', name: 'Tea museum' }], dates: null }));
      }, [signedIn ? signup.token : null]);
      const page = await ctx.newPage();
      watch(page, `menu bar ${width}`);
      for (const route of ['/', '/packages']) {
        await page.goto(BASE + route);
        const where = `${signedIn ? 'signed in' : 'signed out'}, ${width} px, ${route}`;
        if (fullBar) {
          // Signed in: wait until the saved sign-in is restored and the bar shows the account items.
          if (signedIn) await page.getByRole('button', { name: 'Logout' }).waitFor();
          await page.getByRole('link', { name: 'Your Trip 2' }).waitFor();
          const bar = await measure(page);
          if (bar.right > bar.width || bar.left < bar.logoRight) throw new Error(`${where}: the menu bar runs off the screen or into the logo: ${JSON.stringify(bar)}`);
          if (signedIn && !['Dashboard', 'Lakshmi Narayanan Krishnamoorthy', 'Logout'].every((label) => bar.labels.includes(label))) throw new Error(`${where}: ${bar.labels.join(' | ')}`);
        } else {
          await page.getByRole('button', { name: 'Open menu' }).waitFor();
          const bar = await measure(page);
          if (bar.labels.includes('Logout') || bar.labels.includes('Dashboard')) throw new Error(`${where}: the full bar is shown although it does not fit: ${bar.labels.join(' | ')}`);
        }
      }
      await ctx.close();
    }
  });
  await step(lpage, 'laptop: smooth wheel scrolling is on and sections drop their blur once they appear', async () => {
    await lpage.goto(BASE + '/');
    await lpage.waitForLoadState('networkidle');
    await lpage.waitForFunction(() => document.documentElement.classList.contains('lenis'));
    const left = await lpage.evaluate(async () => {
      for (let y = 0; y < document.documentElement.scrollHeight; y += 300) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); }
      await new Promise((r) => setTimeout(r, 1500));
      return [...document.querySelectorAll('.reveal-on-scroll.active')].map((el) => getComputedStyle(el).filter).filter((f) => f !== 'none');
    });
    if (left.length) throw new Error(`sections still carry a filter after appearing: ${left.join(', ')}`);
  });

  await browser.close();

  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (consoleProblems.length) {
    console.log(`\nConsole problems (${consoleProblems.length}):`);
    [...new Set(consoleProblems)].forEach((p) => console.log(`  - ${p}`));
  } else {
    console.log('No page errors or React warnings in the console.');
  }
  process.exit(failures.length || consoleProblems.length ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
