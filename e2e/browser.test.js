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

// The stay calendar (admin and owner portal) opens on this month: go forward to each night's
// month, then tap the first night and the last one (the click waits for the month to load).
const monthsBetween = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));
const pickNights = async (scope, from, to = from) => {
  let shown = dayInput(0).slice(0, 7);
  for (const date of from === to ? [from] : [from, to]) {
    for (let i = monthsBetween(shown, date); i > 0; i -= 1) await scope.getByRole('button', { name: 'Next month' }).click();
    shown = date.slice(0, 7);
    await scope.locator(`button[data-date="${date}"]`).click();
  }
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

// The home page's moving rows of cards (see useMovingRow.js): where the cards are now, how wide one
// lap is, and how far they moved between two readings, allowing for the loop wrapping round.
const rowOffset = (page, track) => page.locator(track).evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41);
const rowLap = (page, track) => page.locator(track).evaluate((el) => el.offsetWidth / 2);
const rowMoved = (before, after, lap) => {
  let moved = after - before;
  while (moved > lap / 2) moved -= lap;
  while (moved < -lap / 2) moved += lap;
  return moved;
};
// Puts an element 120px below the top of the screen and gives its row time to notice.
const bringIntoView = async (page, selector) => {
  await page.evaluate((s) => window.scrollTo(0, window.scrollY + document.querySelector(s).getBoundingClientRect().top - 120), selector);
  await page.waitForTimeout(500);
};
// A finger drawn across a phone screen, through Chromium's own touch input, so touch-action, pointer
// events, page scrolling and taps behave as they do on a real phone.
const touch = async (page) => {
  const cdp = await page.context().newCDPSession(page);
  const send = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  return {
    // `held`: waits for something to happen while the finger rests, before it moves (press and hold).
    swipe: async (from, to, steps = 10, held = null) => {
      await send('touchStart', [from]);
      if (held) await held();
      for (let i = 1; i <= steps; i += 1) {
        await send('touchMove', [{ x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps }]);
        await page.waitForTimeout(16);
      }
      await send('touchEnd', []);
    },
    tap: async (point) => {
      await send('touchStart', [point]);
      await send('touchEnd', []);
    },
    detach: () => cdp.detach()
  };
};

// A short WebM made by the browser itself (so there is no video file in the repository). It stands
// in for the home page video Cloudinary would serve; Chromium plays it from the .mp4 address too.
const makeTestVideo = async (browser) => {
  const page = await browser.newPage();
  const base64 = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 180;
    const paint = canvas.getContext('2d');
    const recorder = new MediaRecorder(canvas.captureStream(25), { mimeType: 'video/webm;codecs=vp8' });
    const chunks = [];
    recorder.ondataavailable = (event) => chunks.push(event.data);
    const stopped = new Promise((resolve) => { recorder.onstop = resolve; });
    recorder.start();
    const start = performance.now();
    await new Promise((resolve) => {
      const draw = () => {
        const seconds = (performance.now() - start) / 1000;
        paint.fillStyle = `hsl(${(seconds * 120) % 360} 45% 30%)`;
        paint.fillRect(0, 0, 320, 180);
        if (seconds < 1.5) requestAnimationFrame(draw);
        else resolve();
      };
      draw();
    });
    recorder.stop();
    await stopped;
    const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
    let text = '';
    bytes.forEach((b) => { text += String.fromCharCode(b); });
    return btoa(text);
  });
  await page.close();
  return Buffer.from(base64, 'base64');
};
const HERO_CLIP = 'https://res.cloudinary.com/democloud/video/upload/v1700000000/travollet_uploads/e2e-hero.mp4';
// The two sizes the server asks Cloudinary to make (VIDEO_EAGER) and the website plays.
const clipAt = (width) => HERO_CLIP.replace('/upload/', `/upload/ac_none,c_limit,q_auto,vc_auto,w_${width}/`);
// Plays the test video for any Cloudinary video address, or answers "still preparing" (423) while
// `served.preparing` is set, and keeps a list of the addresses asked for.
const serveVideos = async (context, video, served = {}) => {
  served.asked = [];
  await context.route('https://res.cloudinary.com/democloud/video/upload/**', (route) => {
    served.asked.push(route.request().url());
    return served.preparing ? route.fulfill({ status: 423, body: '' }) : route.fulfill({ body: video, contentType: 'video/webm' });
  });
  return served;
};
// The banner video on the home page, or null.
const heroVideoState = (page) => page.evaluate(() => {
  const video = document.querySelector('section video');
  return video && {
    src: video.getAttribute('src'), playing: !video.paused && video.currentTime > 0, muted: video.muted, loop: video.loop,
    inline: video.hasAttribute('playsinline'), hidden: video.getAttribute('aria-hidden'), opacity: getComputedStyle(video).opacity
  };
});
const waitForHeroVideo = (page) => page.waitForFunction(() => {
  const video = document.querySelector('section video');
  return video && !video.paused && video.currentTime > 0 && getComputedStyle(video).opacity === '1';
}, null, { timeout: 10000 });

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
    ['/category/premium', 'Comfort Stays'],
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
    // It starts with the dates searched earlier, and they can be changed.
    await page.getByRole('heading', { name: 'Choose Your Budget' }).waitFor();
    if (await page.getByLabel('Check-in Date').inputValue() !== dayInput(70)) throw new Error('the planner does not know the dates searched earlier');
    await page.getByRole('button', { name: 'Change Dates' }).click();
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
    // The home banner finds stays; packages and the whole trip are one link away.
    await vpage.getByRole('link', { name: 'Search packages & experiences' }).click();
    await vpage.waitForURL(/\/search/);
    await vpage.getByRole('form', { name: 'Search your trip' }).waitFor();
    await vpage.getByLabel('Check-in').fill(searchFrom);
    await vpage.getByLabel('Check-out').fill(searchTo);
    await vpage.getByLabel('Travellers').selectOption('2');
    await vpage.getByRole('button', { name: 'Update', exact: true }).click();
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
    await vpage.getByRole('heading', { name: 'Choose Your Budget' }).waitFor();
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
    await vpage.getByRole('heading', { name: 'Choose Your Budget' }).waitFor();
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
    await fillGuest(dialog, 'Rahul', '98950 22222', 'rahul@test.invalid');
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
    await fillGuest(vpage.locator('#trip-summary'), 'Anil', '98950 33333', 'anil@test.invalid');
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
  const isInvoice = async (download) => {
    if (!/^Travollet-Invoice-TRV-\d\d-\d\d-\d{3}\.pdf$/.test(download.suggestedFilename())) throw new Error(`invoice saved as ${download.suggestedFilename()}`);
    if (fs.readFileSync(await download.path()).subarray(0, 5).toString() !== '%PDF-') throw new Error('the invoice is not a PDF');
  };
  await step(apage, 'confirm a request, record an advance and download the invoice', async () => {
    await bookingRow('Munnar Couple Escape').first().getByRole('button', { name: 'Mark Confirmed' }).click();
    await expectText(apage, 'Confirmed. The customer has been emailed.');
    await showBookings('confirmed');
    await bookingRow('Munnar Couple Escape').first().getByRole('button', { name: 'Record Payment' }).click();
    const pay = apage.getByRole('dialog', { name: 'Record a Payment' });
    await pay.getByLabel('Amount received (₹) *').fill('1000');
    await pay.getByLabel('Reference (optional)').fill('UPI 4521');
    await pay.getByRole('button', { name: 'Save Payment' }).click();
    await expectText(apage, 'Payment of ₹1,000 saved.');
    await pay.waitFor({ state: 'hidden' });
    await expectText(bookingRow('Munnar Couple Escape').first(), 'Advance ₹1,000');
    const emails = JSON.parse(fs.readFileSync(path.join(OUTPUT, 'emails.json'), 'utf8'));
    const receipt = emails.find((e) => /^Payment received: ₹1,000/.test(e.subject));
    if (!receipt || !receipt.attachments[0]?.endsWith('.pdf') || !receipt.bcc.includes('admin-inbox@test.invalid')) {
      throw new Error(`receipt email: ${JSON.stringify(receipt && { to: receipt.to, bcc: receipt.bcc, attachments: receipt.attachments })}`);
    }
    const [download] = await Promise.all([
      apage.waitForEvent('download'),
      bookingRow('Munnar Couple Escape').first().getByRole('button', { name: 'Invoice' }).click()
    ]);
    await isInvoice(download);
    await apage.screenshot({ path: path.join(SHOTS, 'admin-bookings.png'), fullPage: true });
  });
  await step(apage, 'booking details: private notes, and the balance from the payments list', async () => {
    await bookingRow('Munnar Couple Escape').first().getByRole('button', { name: 'View Details' }).click();
    const details = apage.getByRole('dialog', { name: 'Booking Details' });
    await apage.getByPlaceholder('Room numbers, driver name…').fill('Room 204, driver Biju');
    await apage.getByRole('button', { name: 'Save Notes' }).click();
    await expectText(apage, 'Notes saved');
    await expectText(details, 'UPI 4521');
    await details.getByRole('button', { name: 'Record Payment' }).click();
    const pay = apage.getByRole('dialog', { name: 'Record a Payment' });
    await pay.getByLabel('Paid by').selectOption('cash');
    await pay.getByRole('button', { name: 'Save Payment' }).click();
    await pay.waitFor({ state: 'hidden' });
    await expectText(details, 'Download Invoice (TRV/');
    await details.getByRole('button', { name: 'Record Payment' }).waitFor({ state: 'detached' });
    await details.screenshot({ path: path.join(SHOTS, 'admin-payments.png') });
    await details.getByLabel('Close').first().click();
    await expectText(bookingRow('Munnar Couple Escape').first(), 'Paid');
  });
  await step(page, 'the customer downloads the invoice from the booking page', async () => {
    // Asha reset her password in an earlier step, which signed this browser out.
    await page.goto(BASE + '/login');
    await page.getByLabel('Email Address', { exact: true }).fill(email);
    await page.getByLabel('Password', { exact: true }).fill('brand-new-pass');
    await page.getByRole('button', { name: 'Sign In' }).click();
    await page.waitForURL((url) => !url.pathname.startsWith('/login'));
    await page.goto(BASE + '/dashboard');
    const card = page.locator('article', { hasText: 'Munnar Couple Escape' }).first();
    await card.getByRole('link', { name: /VIEW DETAILS/i }).click();
    await page.getByRole('heading', { name: 'Booking Details' }).waitFor();
    await expectText(page, 'Your trip is confirmed and paid.');
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download Invoice' }).click()]);
    await isInvoice(download);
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
    // A stay from before rooms existed: its price shows as its first room.
    await apage.getByLabel('Room 1: Price / night').fill('1900');
    await apage.getByRole('button', { name: 'Save & Close' }).click();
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
  await step(apage, 'the stay calendar: close nights for the whole stay', async () => {
    await apage.locator('tr', { hasText: 'Cloud Nine Villa' }).getByRole('button', { name: 'Calendar for Cloud Nine Villa' }).click();
    const calendar = apage.getByRole('dialog', { name: 'Calendar' });
    await pickNights(calendar, dayInput(60), dayInput(62));
    await calendar.getByRole('radio', { name: 'Blocked' }).click();
    await calendar.getByRole('button', { name: 'Save', exact: true }).click();
    await expectText(apage, 'Calendar saved');
    await calendar.getByRole('button', { name: 'Done' }).click();
  });

  // ---------------------------------------------------------------- stay owners
  const ownerMail = 'ravi.owner@test.invalid';
  const mails = () => JSON.parse(fs.readFileSync(path.join(OUTPUT, 'emails.json'), 'utf8'));
  const linkIn = (html, pattern) => (new RegExp(`href="(${pattern})"`).exec(html || '') || [])[1]?.replace(/&amp;/g, '&');
  await step(apage, 'add a stay owner: they get an invitation to choose a password', async () => {
    await apage.getByRole('link', { name: 'Owners' }).click();
    await apage.getByRole('heading', { name: 'Stay Owners' }).waitFor();
    await apage.getByRole('button', { name: 'Add Owner' }).click();
    const form = apage.getByRole('dialog');
    await form.getByLabel('Name *').fill('Ravi Kumar');
    await form.getByLabel('Email *').fill(ownerMail);
    await form.getByLabel('Cloud Nine Villa').check();
    await form.getByRole('button', { name: 'Add & Send Invitation' }).click();
    await form.waitFor({ state: 'hidden' });
    await expectText(apage.locator('li', { hasText: 'Ravi Kumar' }), 'Invited');
    if (!linkIn(mails().reverse().find((e) => e.to === ownerMail)?.html, '[^"]*/reset-password/[^"]+')) throw new Error('the invitation has no link');
  });
  const ownerSite = await newContext(browser);
  const opage = await ownerSite.newPage();
  watch(opage, 'owner');
  await step(opage, 'the owner chooses a password from the invitation and lands in the owner portal', async () => {
    await opage.goto(linkIn(mails().reverse().find((e) => e.to === ownerMail).html, '[^"]*/reset-password/[^"]+'));
    await opage.getByRole('heading', { name: 'Choose Your Password' }).waitFor();
    await opage.getByLabel('New Password', { exact: true }).fill('owner-portal-pass');
    await opage.getByLabel('Confirm New Password').fill('owner-portal-pass');
    await opage.getByRole('button', { name: 'Save New Password' }).click();
    await opage.waitForURL(/\/owner$/);
    await opage.getByRole('heading', { name: 'Hello, Ravi' }).waitFor();
    await opage.getByRole('heading', { name: 'Cloud Nine Villa' }).waitFor();
  });
  await step(opage, 'the owner closes two nights and says the calendar is right', async () => {
    await pickNights(opage, dayInput(100), dayInput(101));
    await opage.getByRole('radio', { name: 'Blocked' }).click();
    await opage.getByRole('button', { name: 'Save', exact: true }).click();
    await expectText(opage, 'Calendar saved');
    await opage.getByRole('button', { name: 'My calendar is up to date' }).click();
    await expectText(opage, 'Guests now see that your calendar was checked today');
    await expectText(opage, 'Last updated today by you');
    await opage.screenshot({ path: path.join(SHOTS, 'owner-portal.png'), fullPage: true });
  });
  const guestSite = await newContext(browser);
  const spage = await guestSite.newPage();
  watch(spage, 'stays guest');
  await step(spage, 'Stays page with dates: the price for the nights, filters, a saved heart and a request from the card', async () => {
    await spage.goto(BASE + '/stays');
    await spage.getByRole('heading', { name: 'Munnar Stays' }).waitFor();
    await spage.getByLabel('Check-in', { exact: true }).fill(dayInput(90));
    await spage.getByLabel('Check-out', { exact: true }).fill(dayInput(92));
    await spage.getByLabel('Guests', { exact: true }).selectOption('2');
    await spage.getByRole('button', { name: 'Check Dates' }).click();
    await spage.waitForURL(/\/stays\?checkIn=/);
    const villa = spage.locator('div.group', { hasText: 'Cloud Nine Villa' }).first();
    // 9,500 a night × 2 nights × 1 room
    await expectText(villa, '₹19,000 for 2 nights');
    await spage.getByRole('button', { name: 'Luxury', exact: true }).click();
    await spage.waitForTimeout(300);
    if (await spage.locator('div.group', { hasText: 'Tea Valley Homestay' }).count()) throw new Error('the Luxury filter still shows a basic stay');
    await villa.getByRole('button', { name: 'Save Cloud Nine Villa' }).click();
    await expectText(spage, 'Saved Cloud Nine Villa');
    await spage.getByRole('button', { name: /Saved \(1\)/ }).waitFor();
    await spage.screenshot({ path: path.join(SHOTS, 'stays-with-dates.png'), fullPage: true });
    await villa.getByRole('button', { name: /^Request\s*:\s*Cloud Nine Villa/ }).click();
    const dialog = spage.getByRole('dialog');
    await expectText(dialog, '₹19,000');
    await fillGuest(dialog, 'Anil Menon', '98950 33333', 'anil@test.invalid');
    await dialog.getByRole('button', { name: 'Send Request' }).click();
    await spage.waitForURL(/\/booking-success\//);
    await expectText(spage, 'Cloud Nine Villa');
  });
  // The card of a page whose dates are known: nothing to fill in.
  const notAskedAgain = async (card) => {
    await card.getByRole('button', { name: 'Request to Book' }).waitFor();
    const asks = await card.getByRole('button', { name: /^(Check-in|Check-out|Pickup|Return|Day|Check Availability|Choose Dates)/i }).count();
    const fields = await card.getByLabel(/^(Guests|Riders|Travellers)$/).count();
    if (asks || fields) throw new Error('the page asks for the dates or the group again');
  };
  await step(spage, 'after choosing dates only the free stays are listed, and their pages do not ask for the dates again', async () => {
    await spage.goto(BASE + '/stays');
    // Still on the dates of the visit before.
    await spage.waitForURL(new RegExp(`/stays\\?checkIn=${dayInput(90)}&checkOut=${dayInput(92)}&guests=2`));
    // The owner closed the villa for two nights: 100 and 101.
    await spage.getByLabel('Check-in', { exact: true }).fill(dayInput(101));
    await spage.getByLabel('Check-out', { exact: true }).fill(dayInput(103));
    await spage.getByLabel('Guests', { exact: true }).selectOption('3');
    await spage.getByRole('button', { name: 'Update' }).click();
    await spage.waitForURL(new RegExp(`checkIn=${dayInput(101)}`));
    const villa = spage.locator('div.group', { hasText: 'Cloud Nine Villa' });
    await villa.waitFor({ state: 'detached' });
    const homestay = spage.locator('div.group', { hasText: 'Tea Valley Homestay' }).first();
    await expectText(homestay, '₹3,800 for 2 nights');
    await homestay.getByRole('link', { name: /^Details\s*:\s*Tea Valley Homestay/ }).click();
    await spage.waitForURL(new RegExp(`/stays/[a-f0-9]{24}\\?checkIn=${dayInput(101)}&checkOut=${dayInput(103)}&guests=3`));
    const card = spage.locator('#booking-card');
    await notAskedAgain(card);
    await expectText(card, '2 nights · 3 guests');
    await expectText(card, 'Available for your dates');
    await expectText(card, '₹3,800');
    await spage.screenshot({ path: path.join(SHOTS, 'stay-page-with-dates.png') });
    // They can still change their mind; the list they go back to follows.
    await card.getByRole('button', { name: 'Change dates or guests' }).click();
    await card.getByLabel('Guests').selectOption('4');
    await expectText(card, '₹7,600');
    await spage.goBack();
    await spage.waitForURL(new RegExp(`/stays\\?checkIn=${dayInput(101)}&checkOut=${dayInput(103)}&guests=4`));
    // The bikes, the experiences and the planner know them too.
    await spage.goto(BASE + '/vehicles');
    await spage.waitForURL(new RegExp(`/vehicles\\?checkIn=${dayInput(101)}`));
    await spage.locator('div.group').first().getByRole('link', { name: /^Details/ }).click();
    await notAskedAgain(card);
    await expectText(card, '2 days · 4 people');
    await spage.goto(BASE + '/experiences');
    await spage.waitForURL(new RegExp(`/experiences\\?checkIn=${dayInput(101)}`));
    await spage.locator('div.group', { hasText: 'Kolukkumalai Sunrise Jeep' }).getByRole('link', { name: /^Details/ }).click();
    await notAskedAgain(card);
    await expectText(card, '₹6,000');
    if (await card.getByLabel('Your day').inputValue() !== dayInput(101)) throw new Error('the experience does not start on their first day');
    if (await card.getByLabel('Your day').locator('option').count() !== 3) throw new Error('the days of the trip are not all offered');
    await card.getByLabel('Your day').selectOption(dayInput(102));
    await card.getByRole('button', { name: 'Request to Book' }).click();
    await spage.getByRole('dialog').waitFor();
    if (await spage.getByRole('dialog').getByLabel('Which day?').inputValue() !== dayInput(102)) throw new Error('the request has another day');
    await spage.keyboard.press('Escape');
    await spage.goto(BASE + '/customize');
    await spage.getByRole('heading', { name: 'Choose Your Budget' }).waitFor();
    // With no stay free there is something to do.
    await spage.goto(`${BASE}/stays?checkIn=${dayInput(101)}&checkOut=${dayInput(103)}&guests=50`);
    await expectText(spage, 'No stays are free for your dates and group');
    // Cleared dates stay cleared: all the stays, and the stay's page asks.
    await spage.getByRole('button', { name: 'Clear dates' }).click();
    await villa.first().waitFor();
    await villa.first().getByRole('link', { name: /^View Details/ }).click();
    await spage.locator('#booking-card').getByRole('button', { name: /^Check-in/ }).waitFor();
  });
  await step(spage, 'stay page: the calendar shows the nights the owner closed, and the card prices the chosen dates', async () => {
    await spage.goto(`${BASE}/stays/${stays.find((s) => s.name === 'Cloud Nine Villa')._id}`);
    await spage.getByRole('button', { name: /^Check-in/ }).click();
    const calendar = spage.getByRole('dialog', { name: 'Check Availability' });
    await expectText(calendar, 'Tap your check-in day.');
    const dayName = (date) => spage.evaluate((d) => new Date(d).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' }), date);
    const day = async (offset) => calendar.getByRole('button', { name: new RegExp(`^${await dayName(dayInput(offset))}`) });
    const [from, closed, to] = [await day(98), await day(101), await day(100)];
    for (let i = 0; i < 6 && !(await from.isVisible()); i += 1) await calendar.getByRole('button', { name: 'Next month' }).click();
    await calendar.getByRole('button', { name: /from ₹9,500 a room/ }).first().waitFor();
    if (!(await closed.isVisible())) await calendar.getByRole('button', { name: 'Next month' }).click();
    await calendar.getByRole('button', { name: new RegExp(`^${await dayName(dayInput(101))}, full`) }).waitFor();
    if (await closed.isEnabled()) throw new Error('a night the owner closed can be chosen');
    if (!(await from.isVisible())) await calendar.getByRole('button', { name: 'Previous month' }).click();
    await from.click();
    await expectText(calendar, 'is full, so check out by then.');
    // Guests can leave on the morning of a closed night.
    if (!(await to.isVisible())) await calendar.getByRole('button', { name: 'Next month' }).click();
    await to.click();
    await expectText(calendar, '2 nights:');
    await spage.screenshot({ path: path.join(SHOTS, 'stay-calendar.png') });
    await calendar.getByRole('button', { name: 'Done' }).click();
    const card = spage.locator('#booking-card');
    await notAskedAgain(card);
    await expectText(card, 'Available for your dates');
    await expectText(card, '₹19,000');
    await card.getByRole('button', { name: 'Request to Book' }).click();
    await spage.getByRole('dialog', { name: 'Cloud Nine Villa' }).waitFor();
    await spage.keyboard.press('Escape');
    await spage.evaluate(() => window.scrollTo(0, 0));
    await spage.waitForTimeout(500);
    await spage.screenshot({ path: path.join(SHOTS, 'stay-page.png'), fullPage: true });
  });
  let ownerAsk = null;
  await step(apage, 'the team asks the owner by email, without the guest\'s contact details', async () => {
    await apage.getByRole('link', { name: /^Bookings/ }).click();
    await showBookings('requests');
    await bookingRow('Anil Menon').first().getByRole('button', { name: 'View Details' }).click();
    const details = apage.getByRole('dialog', { name: 'Booking Details' });
    await details.getByRole('button', { name: 'Ask by Email' }).click();
    await expectText(apage, 'Asked Ravi Kumar by email.');
    ownerAsk = mails().reverse().find((e) => e.to.includes(ownerMail) && /^Can you host\?/.test(e.subject));
    if (!ownerAsk) throw new Error('the owner was not emailed');
    if (/98950|anil@test\.invalid|₹19,000/.test(ownerAsk.html)) throw new Error('the owner email shows the guest\'s contact or price');
    await details.getByLabel('Close').first().click();
  });
  await step(opage, 'the owner taps Yes in the email: no sign-in, and the team sees the answer', async () => {
    const link = linkIn(ownerAsk?.html, '[^"]*/owner/reply/[^"?]+\\?answer=yes');
    if (!link) throw new Error('no Yes link in the owner email');
    const fresh = await newContext(browser);
    const lpage = await fresh.newPage();
    watch(lpage, 'owner link');
    await lpage.goto(link);
    await lpage.getByRole('heading', { name: 'Can You Take These Guests?' }).waitFor();
    await expectText(lpage, 'Waiting for you');
    if (await lpage.getByText('Anil').count()) throw new Error('the guest\'s name shows before the booking is confirmed');
    await lpage.getByRole('button', { name: 'Yes, we have rooms' }).click();
    await expectText(lpage, 'We will confirm the guest');
    await fresh.close();
    await apage.reload();
    await expectText(bookingRow('Anil Menon').first(), 'Owner: Yes, can host');
  });
  let reviewLink = '';
  await step(apage, 'confirm and complete the owner\'s booking: the owner sees the guest\'s first name, the guest gets a review link', async () => {
    await bookingRow('Anil Menon').first().getByRole('button', { name: 'Mark Confirmed' }).click();
    await expectText(apage, 'Confirmed. The customer has been emailed.');
    await opage.reload();
    await opage.getByRole('tab', { name: 'Guests' }).click();
    await expectText(opage, 'Guest: Anil M.');
    await showBookings('confirmed');
    await bookingRow('Anil Menon').first().getByRole('button', { name: 'Mark Completed' }).click();
    await apage.getByRole('button', { name: 'Mark completed', exact: true }).click();
    await expectText(apage, 'Marked as completed');
    reviewLink = linkIn(mails().reverse().find((e) => e.to === 'anil@test.invalid' && /\/review\//.test(e.html))?.html, '[^"]*/review/[^"]+');
    if (!reviewLink) throw new Error('no review link in the trip-completed email');
    await showBookings('requests');
  });
  await step(spage, 'the guest rates the stay from the email and the review shows on the stay page', async () => {
    await spage.goto(reviewLink);
    await spage.getByRole('heading', { name: 'How Was Your Trip?' }).waitFor();
    await spage.getByLabel('Who did you travel with?').selectOption('couple');
    await spage.getByRole('button', { name: '5 stars for Cloud Nine Villa' }).click();
    await spage.getByLabel(/What should the next guests know/).fill('Waking up above the clouds was magical.');
    await spage.getByRole('button', { name: 'Send My Review' }).click();
    await expectText(spage, 'Your review is published');
    await spage.goto(`${BASE}/stays/${stays.find((s) => s.name === 'Cloud Nine Villa')._id}`);
    await spage.getByRole('heading', { name: 'Guest Reviews' }).waitFor();
    await expectText(spage, 'Waking up above the clouds was magical.');
  });
  await guestSite.close();
  await ownerSite.close();

  // ---------------------------------------------------------------- bike rental agencies
  const agencyMail = 'biju.bikes@test.invalid';
  // Picked up on the first day, the last full day, and brought back on the third.
  const [bikeFrom, bikeLast, bikeTo] = [dayInput(110), dayInput(111), dayInput(112)];
  await step(apage, 'add a bike and the rental agency it comes from: the agency gets an invitation', async () => {
    await apage.getByRole('link', { name: 'Transport', exact: true }).click();
    await apage.getByRole('link', { name: 'Add New Vehicle' }).click();
    await apage.getByLabel('Vehicle Name *').fill('Classic 350');
    await apage.getByLabel('Type *').selectOption('bike_rental');
    await apage.getByLabel('Price per Day *').fill('1400');
    await apage.getByLabel('Your Cost per Day').fill('1000');
    await apage.getByLabel('How Many They Have *').fill('2');
    await apage.getByLabel('Engine (cc)').fill('349');
    await apage.getByLabel('Gears').selectOption('manual');
    await apage.getByLabel('Refundable Deposit').fill('3000');
    await apage.getByRole('button', { name: 'Save & Close' }).click();
    await expectText(apage, 'Vehicle saved');
    await expectText(apage.locator('tr', { hasText: 'Classic 350' }), 'Cost ₹1,000 · Margin ₹400');
    await apage.getByRole('link', { name: 'Bike Agencies' }).click();
    await apage.getByRole('heading', { name: 'Bike Agencies' }).waitFor();
    await apage.getByRole('button', { name: 'Add Agency' }).click();
    const form = apage.getByRole('dialog', { name: 'Add a Bike Agency' });
    await form.getByLabel('Agency Name *').fill('Hill Riders');
    await form.getByLabel("Owner's Name").fill('Biju Thomas');
    await form.getByLabel('Phone', { exact: true }).fill('94470 11111');
    await form.getByLabel('Email for Their Panel').fill(agencyMail);
    await form.getByLabel(/Activa scooter/).check();
    await form.getByLabel(/Classic 350/).check();
    await form.getByRole('button', { name: 'Add Agency' }).click();
    await form.waitFor({ state: 'hidden' });
    await apage.getByRole('heading', { name: 'Hill Riders' }).waitFor();
    await expectText(apage, agencyMail);
    await expectText(apage, 'Invited');
    await apage.screenshot({ path: path.join(SHOTS, 'admin-agencies.png'), fullPage: true });
  });
  const agencySite = await newContext(browser);
  const bpage = await agencySite.newPage();
  watch(bpage, 'agency');
  await step(bpage, 'the agency chooses a password and lands in its own bike panel', async () => {
    await bpage.goto(linkIn(mails().reverse().find((e) => e.to === agencyMail)?.html, '[^"]*/reset-password/[^"]+'));
    await bpage.getByRole('heading', { name: 'Choose Your Password' }).waitFor();
    await bpage.getByLabel('New Password', { exact: true }).fill('agency-panel-pass');
    await bpage.getByLabel('Confirm New Password').fill('agency-panel-pass');
    await bpage.getByRole('button', { name: 'Save New Password' }).click();
    await bpage.waitForURL(/\/owner$/);
    await bpage.getByRole('heading', { name: 'Hello, Biju' }).waitFor();
    await expectText(bpage, 'Bike Rental Panel');
    await bpage.getByRole('heading', { name: 'What Is Free' }).waitFor();
    await bpage.getByRole('tab', { name: 'Calendar' }).waitFor({ state: 'detached' });
  });
  await step(bpage, 'the agency notes the bikes out with its own customers and says the rest is right', async () => {
    const book = async (bike, count, note) => {
      await bpage.locator('table').getByRole('button', { name: new RegExp(`^${bike}\\D*\\d+$`) }).click();
      await bpage.getByRole('heading', { name: bike }).waitFor();
      await bpage.getByLabel('First day').fill(bikeFrom);
      await bpage.getByLabel('Last day').fill(bikeLast);
      await bpage.getByLabel('How many are out?').selectOption(String(count));
      await bpage.getByLabel(/^Name or note/).fill(note);
      await bpage.getByRole('button', { name: 'Save Booking' }).click();
      await bpage.getByRole('button', { name: 'Save Booking', disabled: true }).waitFor();
    };
    await book('Classic 350', 2, 'Walk-in customer');
    await book('Activa scooter', 4, 'College group');
    await bpage.getByRole('button', { name: 'Yes, All This Is Right' }).click();
    await expectText(bpage, 'marked as checked today');
    await bpage.screenshot({ path: path.join(SHOTS, 'agency-panel.png'), fullPage: true });
    // The same panel on a phone, where the agency will mostly open it.
    await bpage.setViewportSize({ width: 375, height: 812 });
    await bpage.waitForTimeout(400);
    const width = await bpage.evaluate(() => document.documentElement.scrollWidth);
    if (width > 375) throw new Error(`the agency panel is ${width}px wide on a phone`);
    await bpage.screenshot({ path: path.join(SHOTS, 'agency-panel-phone.png'), fullPage: true });
    await bpage.setViewportSize({ width: 1280, height: 900 });
  });
  const riderSite = await newContext(browser);
  const rpage = await riderSite.newPage();
  watch(rpage, 'rider');
  const classicId = (await api('/user/transportation')).find((v) => v.name === 'Classic 350')?._id;
  await step(rpage, 'Bikes page with dates: the price for the days, what is left, and not the bike that is out', async () => {
    await rpage.goto(BASE + '/vehicles');
    await rpage.getByLabel('Pickup', { exact: true }).fill(bikeFrom);
    await rpage.getByLabel('Return', { exact: true }).fill(bikeTo);
    await rpage.getByLabel('Travellers', { exact: true }).selectOption('2');
    await rpage.getByRole('button', { name: 'Check Dates' }).click();
    await rpage.waitForURL(/\/vehicles\?checkIn=/);
    const scooty = rpage.locator('div.group', { hasText: 'Activa scooter' }).first();
    const bike = rpage.locator('div.group', { hasText: 'Classic 350' }).first();
    await expectText(scooty, '₹1,200 for 2 days · only 1 left');
    if (await bike.count()) throw new Error('a bike that is out is listed');
    await rpage.screenshot({ path: path.join(SHOTS, 'bikes-with-dates.png'), fullPage: true });
    const cab = rpage.locator('div.group', { hasText: 'Sedan with driver' }).first();
    await cab.waitFor();
    await rpage.getByRole('button', { name: 'Scooty', exact: true }).click();
    await cab.waitFor({ state: 'detached' });
    await scooty.getByRole('button', { name: /^Request\s*:\s*Activa scooter/ }).click();
    const dialog = rpage.getByRole('dialog');
    await expectText(dialog, '₹1,200');
    await fillGuest(dialog, 'Devi Raj', '98950 44444', 'devi@test.invalid');
    await dialog.getByRole('button', { name: 'Send Request' }).click();
    await rpage.waitForURL(/\/booking-success\//);
    await expectText(rpage, 'Activa scooter');
  });
  await step(rpage, 'bike page: the calendar shows the days it is out, and the card prices the chosen days', async () => {
    await rpage.goto(`${BASE}/transport/${classicId}`);
    const card = rpage.locator('#booking-card');
    // Opened from a link, on the dates searched before, when it is out.
    await expectText(card, 'All out on your dates.');
    if (await card.getByRole('button', { name: 'Request to Book' }).isEnabled()) throw new Error('a bike that is out can be requested');
    await card.getByRole('link', { name: 'See what else is free on your dates' }).waitFor();
    await card.getByRole('button', { name: 'Change days or riders' }).click();
    await card.getByRole('button', { name: /^Pickup/ }).click();
    const calendar = rpage.getByRole('dialog', { name: 'Choose Your Days' });
    await calendar.getByRole('button', { name: 'Clear' }).click();
    await expectText(calendar, 'Tap your pickup day.');
    const dayName = (date) => rpage.evaluate((d) => new Date(d).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' }), date);
    const day = async (date, rest = '') => calendar.getByRole('button', { name: new RegExp(`^${await dayName(date)}${rest}`) });
    const out = await day(bikeFrom, ', full');
    for (let i = 0; i < 6 && !(await (await day(bikeFrom)).isVisible()); i += 1) await calendar.getByRole('button', { name: 'Next month' }).click();
    await out.waitFor();
    if (await out.isEnabled()) throw new Error('a day the bikes are out can be chosen');
    const pickup = await day(bikeTo, ', 2 free');
    if (!(await (await day(bikeTo)).isVisible())) await calendar.getByRole('button', { name: 'Next month' }).click();
    await pickup.click();
    const back = await day(dayInput(114));
    if (!(await back.isVisible())) await calendar.getByRole('button', { name: 'Next month' }).click();
    await back.click();
    await expectText(calendar, '2 days:');
    await rpage.screenshot({ path: path.join(SHOTS, 'bike-calendar.png') });
    await calendar.getByRole('button', { name: 'Done' }).click();
    await expectText(card, 'Available for your dates: only 2 left');
    await expectText(card, '₹2,800');
    await card.getByLabel('How many').selectOption('2');
    await expectText(card, '₹5,600');
    await card.getByRole('button', { name: 'Request to Book' }).click();
    await rpage.getByRole('dialog', { name: 'Classic 350' }).waitFor();
    await rpage.keyboard.press('Escape');
    await rpage.evaluate(() => window.scrollTo(0, 0));
    await rpage.waitForTimeout(500);
    await rpage.screenshot({ path: path.join(SHOTS, 'bike-page.png'), fullPage: true });
  });
  let bikeAsk = null;
  await step(apage, 'the team asks the agency by email, without the guest\'s contact details or price', async () => {
    await apage.getByRole('link', { name: /^Bookings/ }).click();
    await showBookings('requests');
    await expectText(bookingRow('Devi Raj').first(), 'Agency not asked yet');
    await bookingRow('Devi Raj').first().getByRole('button', { name: 'View Details' }).click();
    const details = apage.getByRole('dialog', { name: 'Booking Details' });
    await expectText(details, 'Hill Riders');
    await details.getByRole('button', { name: 'Ask by Email' }).click();
    await expectText(apage, 'Asked Biju Thomas by email.');
    bikeAsk = mails().reverse().find((e) => e.to.includes(agencyMail) && /^Is it free\?/.test(e.subject));
    if (!bikeAsk) throw new Error('the agency was not emailed');
    if (/98950|devi@test\.invalid|₹1,200/.test(bikeAsk.html)) throw new Error('the agency email shows the guest\'s contact or price');
    await details.getByRole('button', { name: 'Give Another Bike' }).click();
    await details.locator('#move-vehicle option', { hasText: 'Classic 350 · Hill Riders · all out' }).waitFor({ state: 'attached' });
    await details.getByLabel('Close').first().click();
  });
  await step(bpage, 'the agency taps Yes in the email: no sign-in, and the team sees the answer', async () => {
    const link = linkIn(bikeAsk?.html, '[^"]*/owner/reply/[^"?]+\\?answer=yes');
    if (!link) throw new Error('no Yes link in the agency email');
    const fresh = await newContext(browser);
    const lpage = await fresh.newPage();
    watch(lpage, 'agency link');
    await lpage.goto(link);
    await lpage.getByRole('heading', { name: 'Is This Bike Free?' }).waitFor();
    if (await lpage.getByText('Devi').count()) throw new Error('the customer\'s name shows before the booking is confirmed');
    await lpage.getByRole('button', { name: 'Yes, we have it' }).click();
    await lpage.getByRole('heading', { name: 'Thank You' }).waitFor();
    await fresh.close();
    await apage.reload();
    await expectText(bookingRow('Devi Raj').first(), 'Agency: Yes, it is free');
  });
  await step(apage, 'confirm the rental: the agency sees the booking and what we pay, never the price', async () => {
    await bookingRow('Devi Raj').first().getByRole('button', { name: 'Mark Confirmed' }).click();
    await expectText(apage, 'Confirmed. The customer has been emailed.');
    await bpage.reload();
    await bpage.getByRole('tab', { name: 'Bookings' }).click();
    await expectText(bpage, 'Customer: Devi R.');
    await expectText(bpage, 'We pay you ₹800');
    if (await bpage.getByText(/₹1,200|98950/).count()) throw new Error('the agency sees the guest\'s price or phone');
  });
  await riderSite.close();
  await agencySite.close();
  // Stands in for Cloudinary copying the picture behind a pasted link; "not-a-picture" links are refused.
  const copied = [];
  await adminCtx.route('https://api.cloudinary.com/v1_1/democloud/image/upload', (route) => {
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const body = route.request().postDataBuffer().toString('latin1');
    const link = (/name="file"\r\n\r\n([^\r]*)/.exec(body) || [])[1];
    copied.push(link);
    const answer = /not-a-picture/.test(link)
      ? { status: 400, json: { error: { message: 'Invalid image file' } } }
      : { status: 200, json: { secure_url: `https://res.cloudinary.com/democloud/image/upload/v1/travollet_uploads/pasted-${copied.length}.jpg`, public_id: `travollet_uploads/pasted-${copied.length}` } };
    return route.fulfill({ status: answer.status, headers, contentType: 'application/json', body: JSON.stringify(answer.json) });
  });
  await step(apage, 'add a destination with pasted image links: copied into our own storage', async () => {
    await apage.getByRole('link', { name: 'Destinations' }).click();
    await apage.getByRole('link', { name: 'Add New Place' }).click();
    await apage.getByLabel('Name *').fill('Top Station');
    await apage.getByLabel('Location *').fill('Top Station, Munnar');
    await apage.getByLabel('Description *').fill('Views over the Western Ghats into Tamil Nadu.');
    const url = apage.getByLabel('Option 2: Image URL');
    // A page that is not a picture, and a Google Drive share link next to a normal picture.
    await url.fill('https://example.com/not-a-picture');
    await apage.getByRole('button', { name: 'Add', exact: true }).click();
    await expectText(apage, 'That link does not open a picture');
    await url.fill('https://example.com/top-station.jpg\nhttps://drive.google.com/file/d/Drive-Photo_1/view?usp=sharing');
    await apage.getByRole('button', { name: 'Add', exact: true }).click();
    await expectText(apage, '2 photos added');
    if (await url.inputValue()) throw new Error('the links stay in the box after they were added');
    if (copied.slice(1).join(' ') !== 'https://example.com/top-station.jpg https://lh3.googleusercontent.com/d/Drive-Photo_1=w2400') throw new Error(`copied ${copied.join(' ')}`);
    await apage.getByRole('button', { name: 'Save & Close' }).click();
    await expectText(apage, 'Place saved');
    const saved = (await api('/user/destinations')).find((d) => d.name === 'Top Station');
    if (saved.images.length !== 2 || !saved.images.every((src) => src.startsWith('https://res.cloudinary.com/democloud/'))) throw new Error(`saved ${saved.images.join(' ')}`);
    await apage.screenshot({ path: path.join(SHOTS, 'admin-destinations.png'), fullPage: true });
  });
  // The photos of a form (see PhotoGrid.jsx): the middle of one, and the saved order as numbers.
  const photoAt = async (page, index) => {
    const photo = page.locator('[data-photo]').nth(index);
    await photo.scrollIntoViewIfNeeded();
    const box = await photo.boundingBox();
    return { x: box.x + box.width / 2, y: box.y + box.height / 3 };
  };
  const topStation = async () => (await api('/user/destinations')).find((d) => d.name === 'Top Station');
  await step(apage, 'arrange photos: drag one to its new place, or make it the cover', async () => {
    const before = await topStation();
    await apage.goto(`${BASE}/admin/destinations/${before._id}`);
    await apage.getByLabel('Option 2: Image URL').fill('https://example.com/three.jpg\nhttps://example.com/four.jpg');
    await apage.getByRole('button', { name: 'Add', exact: true }).click();
    await apage.locator('[data-photo]').nth(3).waitFor();
    await apage.getByRole('button', { name: 'Save Changes' }).click();
    await expectText(apage, 'Place saved');
    const [a, b, c, d] = (await topStation()).images;
    await expectText(apage, 'Drag a photo to its new place.');
    const from = await photoAt(apage, 3);
    const to = await photoAt(apage, 1);
    await apage.mouse.move(from.x, from.y);
    await apage.mouse.down();
    await apage.mouse.move(to.x, to.y, { steps: 8 });
    await apage.screenshot({ path: path.join(SHOTS, 'admin-photo-drag.png') });
    await apage.mouse.up();
    await expectText(apage, 'Not saved yet');
    await apage.getByRole('button', { name: 'Make photo 3 the cover' }).click();
    await apage.getByRole('button', { name: 'Save & Close' }).click();
    await apage.waitForURL(/\/admin\/destinations$/);
    const saved = (await topStation()).images;
    if (saved.join() !== [b, a, d, c].join()) throw new Error(`the photos are saved as ${saved.map((src) => [a, b, c, d].indexOf(src) + 1).join(', ')}, not 2, 1, 4, 3`);
  });
  const adminPhone = await newContext(browser, { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, storageState: await adminCtx.storageState() });
  const aphone = await adminPhone.newPage();
  watch(aphone, 'admin phone');
  await step(aphone, 'arrange photos on a phone: a swipe scrolls the page, press and hold moves the photo', async () => {
    const { _id, images } = await topStation();
    await aphone.goto(`${BASE}/admin/destinations/${_id}`);
    await aphone.locator('[data-photo]').nth(3).waitFor();
    const finger = await touch(aphone);
    const top = () => aphone.evaluate(() => window.scrollY);
    await aphone.locator('[data-photo]').first().evaluate((el) => window.scrollTo(0, window.scrollY + el.getBoundingClientRect().top - 200));
    const start = await top();
    const photo = await photoAt(aphone, 3);
    await finger.swipe(photo, { x: photo.x, y: photo.y - 120 });
    await aphone.waitForFunction((y) => window.scrollY > y + 30, start);
    await expectText(aphone, 'All changes saved');
    await aphone.locator('[data-photo]').first().evaluate((el) => window.scrollTo(0, window.scrollY + el.getBoundingClientRect().top - 200));
    await aphone.waitForTimeout(300);
    const held = await top();
    await finger.swipe(await photoAt(aphone, 3), await photoAt(aphone, 0), 10, () => aphone.locator('[data-photo].ring-2').waitFor());
    await expectText(aphone, 'Not saved yet');
    if (await top() !== held) throw new Error('the page moved while the photo was dragged');
    await finger.detach();
    await aphone.getByRole('button', { name: /^Save( Changes)?$/ }).click();
    await expectText(aphone, 'Place saved');
    const saved = (await topStation()).images;
    if (saved.join() !== [images[3], images[0], images[1], images[2]].join()) throw new Error(`the photos are saved as ${saved.map((src) => images.indexOf(src) + 1).join(', ')}, not 4, 1, 2, 3`);
  });
  await adminPhone.close();
  await apage.goto(`${BASE}/admin/destinations`);
  await step(apage, 'add a stay with rooms and the full property: property details first, then one card per kind of room', async () => {
    await apage.getByRole('link', { name: 'Stays' }).click();
    await apage.getByRole('link', { name: 'Add New Stay' }).click();
    const headings = await apage.locator('form h2').allInnerTexts();
    if (headings.indexOf('Property Details') > headings.indexOf('Full Property') || headings.indexOf('Full Property') > headings.indexOf('Rooms')) {
      throw new Error(`form order: ${headings.join(', ')}`);
    }
    if (await apage.getByText('Pricing & Capacity').count()) throw new Error('the old Pricing & Capacity section is still there');
    await apage.getByLabel('Property Name *').fill('Green Estate');
    await apage.getByLabel('Location *').fill('Pallivasal, Munnar');
    await apage.getByLabel('Option 2: Image URL').first().fill('https://example.com/estate.jpg');
    await apage.getByRole('button', { name: 'Add', exact: true }).first().click();
    await expectText(apage, '1 photo added');
    await apage.getByRole('button', { name: 'Save & Close' }).click();
    await expectText(apage, 'Add at least one room, or choose Yes for the full property.');
    await apage.getByRole('radio', { name: 'Yes' }).click();
    await apage.getByLabel('Price per Night *').fill('15000');
    await apage.getByLabel('Your Cost per Night').fill('11000');
    await apage.getByLabel('Most Guests *').fill('25');
    await apage.getByRole('button', { name: '+ Add a Room' }).click();
    await apage.getByLabel('Room 1: Name').fill('Deluxe Room');
    await apage.getByLabel('Room 1: Price / night').fill('4000');
    await apage.getByLabel('Room 1: Your cost / night').fill('3000');
    await apage.getByLabel('Room 1: How many rooms').fill('4');
    await apage.getByRole('button', { name: '+ Add a Room' }).click();
    await apage.getByLabel('Room 2: Name').fill('Superior Room');
    await apage.getByLabel('Room 2: Price / night').fill('3000');
    await apage.getByLabel('Room 2: How many rooms').fill('2');
    await apage.getByLabel('Room 2: Features (comma separated)').fill('Balcony, TV, Kettle, Towels, Dental Kit, Toiletries (Shampoo, Soap), Mineral Water (Additional Charge)');
    await apage.getByLabel('Room 2: Extra beds per room').fill('1');
    await apage.getByRole('button', { name: 'Save & Close' }).click();
    await expectText(apage, 'Room 2: add the extra bed price');
    await apage.getByLabel('Room 2: Extra bed price / night').fill('800');
    await apage.getByLabel('Room 2: Your cost / extra bed').fill('600');
    await apage.screenshot({ path: path.join(SHOTS, 'admin-stay-full-property.png'), fullPage: true });
    await apage.getByRole('button', { name: 'Save & Close' }).click();
    await expectText(apage, 'Stay saved');
    const row = apage.locator('tr', { hasText: 'Green Estate' });
    await expectText(row, '₹3,000');
    await row.getByRole('button', { name: 'Calendar for Green Estate' }).click();
    const calendar = apage.getByRole('dialog', { name: 'Calendar' });
    await pickNights(calendar, dayInput(70));
    await calendar.getByRole('switch', { name: 'Full property' }).waitFor();
    await calendar.getByText('Deluxe Room', { exact: true }).waitFor();
    await calendar.getByRole('button', { name: 'Done' }).click();
    await apage.locator('tr', { hasText: 'Green Estate' }).getByRole('link', { name: 'Edit' }).click();
    if (await apage.getByLabel('Most Guests *').inputValue() !== '25') throw new Error('the full property was not kept');
    if (await apage.getByLabel('Room 2: Extra bed price / night').inputValue() !== '800') throw new Error('the extra bed price was not kept');
    await apage.getByRole('link', { name: /Back to Stays/ }).first().click();
  });
  const estateSite = await newContext(browser);
  const epage = await estateSite.newPage();
  watch(epage, 'full property guest');
  await step(epage, 'a group of 12 is offered the full property: one price for the whole place', async () => {
    const estate = (await api('/user/stays/all')).find((stay) => stay.name === 'Green Estate');
    if (!estate) throw new Error('the new stay is not on the website');
    await epage.goto(`${BASE}/stays?checkIn=${dayInput(120)}&checkOut=${dayInput(122)}&guests=12`);
    await expectText(epage.locator('div.group', { hasText: 'Green Estate' }).first(), '₹30,000 for 2 nights · Full Property');
    await epage.goto(`${BASE}/stays/${estate._id}?checkIn=${dayInput(120)}&checkOut=${dayInput(122)}&guests=12`);
    await epage.getByRole('heading', { name: 'Choose Your Room' }).waitFor();
    await expectText(epage, 'The whole place, just for your group');
    await expectText(epage, 'Full Property × 2 nights');
    await expectText(epage, '₹30,000');
    await epage.getByRole('button', { name: 'Selected: Full Property' }).waitFor();
    await epage.screenshot({ path: path.join(SHOTS, 'stay-full-property.png'), fullPage: true });
    await epage.goto(`${BASE}/stays/${estate._id}?checkIn=${dayInput(120)}&checkOut=${dayInput(122)}&guests=2`);
    await epage.getByRole('button', { name: 'Selected: Superior Room' }).waitFor();
  });
  await step(epage, 'a room card shows the best of the room, the rest one tap away; a third guest gets the extra bed', async () => {
    const estate = (await api('/user/stays/all')).find((stay) => stay.name === 'Green Estate');
    await epage.goto(`${BASE}/stays/${estate._id}?checkIn=${dayInput(120)}&checkOut=${dayInput(122)}&guests=3`);
    const room = epage.getByRole('listitem').filter({ has: epage.getByRole('heading', { name: 'Superior Room' }) });
    await expectText(room, 'Extra bed ₹800/night');
    await expectText(room, '₹7,600');
    await expectText(room, '1 room + 1 extra bed · 2 nights');
    await expectText(room, 'Balcony');
    if (await room.getByText('Dental Kit').count()) throw new Error('the card lists every amenity');
    const card = epage.locator('#booking-card');
    await expectText(card, '1 extra bed × 2 nights');
    await expectText(card, '₹1,600');
    await epage.screenshot({ path: path.join(SHOTS, 'stay-extra-bed.png'), fullPage: true });
    await room.getByRole('button', { name: 'See everything in the Superior Room' }).click();
    const all = epage.getByRole('dialog', { name: 'Superior Room' });
    await expectText(all, 'Dental Kit');
    await expectText(all, 'Toiletries (Shampoo, Soap)');
    await expectText(all, 'At extra cost');
    await all.getByText('Mineral Water', { exact: true }).waitFor();
    await all.getByRole('button', { name: 'Close' }).click();
    // The View Details button opens the same, on every card; the full property's lists its rooms.
    await room.getByRole('button', { name: /^View Details/ }).click();
    await expectText(all, 'Dental Kit');
    await epage.keyboard.press('Escape');
    await all.waitFor({ state: 'detached' });
    await epage.getByRole('button', { name: /^View Details\s*: Full Property/ }).click();
    const place = epage.getByRole('dialog', { name: 'Full Property' });
    await expectText(place, '4 × Deluxe Room');
    await expectText(place, '2 × Superior Room');
    await epage.screenshot({ path: path.join(SHOTS, 'full-property-details.png') });
    await place.getByRole('button', { name: 'Choose: Full Property' }).click();
    await place.waitFor({ state: 'detached' });
    await epage.getByRole('button', { name: 'Selected: Full Property' }).waitFor();
    await room.getByRole('button', { name: 'Choose: Superior Room' }).click();
    await expectText(card, '1 extra bed × 2 nights');
    // A second room instead of the extra bed.
    await card.getByRole('button', { name: 'Request to Book' }).click();
    const request = epage.getByRole('dialog', { name: 'Green Estate' });
    await request.getByLabel('Rooms', { exact: true }).selectOption({ label: '2 rooms' });
    await expectText(request, '₹12,000');
    await request.getByLabel('Rooms', { exact: true }).selectOption({ label: '1 room + 1 extra bed' });
    await expectText(request, '₹7,600');
    await epage.keyboard.press('Escape');
  });
  await estateSite.close();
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

  const testVideo = await makeTestVideo(browser);
  const adminVideos = await serveVideos(adminCtx, testVideo, { preparing: true });
  await step(apage, 'Site Content: the admin uploads a home page video straight to Cloudinary, which makes the two sizes the website plays; the preview waits until they are ready', async () => {
    const uploads = [];
    await adminCtx.route('https://api.cloudinary.com/v1_1/democloud/video/upload', (route) => {
      const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': '*' };
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      uploads.push(route.request().postDataBuffer().toString('latin1'));
      return route.fulfill({ headers: cors, contentType: 'application/json', body: JSON.stringify({ secure_url: HERO_CLIP, public_id: 'travollet_uploads/e2e-hero' }) });
    });
    await apage.goto(BASE + '/admin/content');
    await expectText(apage, 'No video: the banner photo is shown');
    await apage.getByLabel('Upload Video: Home page video').setInputFiles({ name: 'munnar-edit.mp4', mimeType: 'video/mp4', buffer: testVideo });
    await expectText(apage, 'Home page video uploaded');
    const field = (name) => ((uploads[0] || '').match(new RegExp(`name="${name}"\\r\\n\\r\\n([^\\r]*)`)) || [])[1];
    if (field('eager') !== 'ac_none,c_limit,q_auto,vc_auto,w_1920/mp4|ac_none,c_limit,q_auto,vc_auto,w_1280/mp4' || field('eager_async') !== 'true') {
      throw new Error(`the upload did not ask for the sizes: ${field('eager')} / ${field('eager_async')}`);
    }
    if (field('allowed_formats') !== 'mp4,mov,webm,m4v' || field('folder') !== 'travollet_uploads' || field('api_key') !== '123' || !field('signature') || !field('timestamp')) {
      throw new Error('the upload was not signed for a video');
    }
    if (/name="(cloudName|apiKey)"/.test(uploads[0])) throw new Error('the upload sent settings Cloudinary does not take');
    await expectText(apage, 'Preparing the video. This preview starts by itself.');
    adminVideos.preparing = false;
    await apage.waitForFunction(() => {
      const preview = document.querySelector('video[aria-label="Home page video preview"]');
      return preview && !preview.paused && preview.currentTime > 0;
    }, null, { timeout: 25000 });
    const previewSrc = await apage.getByLabel('Home page video preview').getAttribute('src');
    if (previewSrc !== clipAt(1280)) throw new Error(`the preview plays ${previewSrc}`);
    await apage.getByRole('button', { name: 'Remove Video' }).waitFor();
    await apage.screenshot({ path: path.join(SHOTS, 'admin-site-content-video.png') });
  });
  await step(apage, 'home page: the video fades in over the banner photo, muted on a loop; pause stops it, and it rests while scrolled away', async () => {
    await apage.goto(BASE + '/');
    await waitForHeroVideo(apage);
    const state = await heroVideoState(apage);
    if (state.src !== clipAt(1920)) throw new Error(`a laptop plays ${state.src}`);
    if (!state.muted || !state.loop || !state.inline || state.hidden !== 'true') throw new Error(`video settings: ${JSON.stringify(state)}`);
    await apage.screenshot({ path: path.join(SHOTS, 'home-video.png') });
    await apage.getByRole('button', { name: 'Pause the background video' }).click();
    await apage.waitForFunction(() => document.querySelector('section video').paused);
    await apage.waitForTimeout(400);
    if (!(await apage.evaluate(() => document.querySelector('section video').paused))) throw new Error('the video started again by itself');
    await apage.getByRole('button', { name: 'Play the background video' }).click();
    await apage.waitForFunction(() => !document.querySelector('section video').paused);
    await apage.evaluate(() => window.scrollTo(0, document.getElementById('services').offsetTop + 1500));
    await apage.waitForFunction(() => document.querySelector('section video').paused);
    await apage.evaluate(() => window.scrollTo(0, 0));
    await apage.waitForFunction(() => !document.querySelector('section video').paused);
  });
  await step(apage, 'home page video: 720p on phones with the pause button in the corner; just the photo with reduced motion, data saver, or while Cloudinary is still preparing it', async () => {
    const visits = [
      { name: 'phone', options: { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true } },
      { name: 'reduced motion', options: { reducedMotion: 'reduce' } },
      { name: 'data saver', init: () => Object.defineProperty(navigator, 'connection', { value: { saveData: true, effectiveType: '4g' } }) },
      { name: 'still preparing', preparing: true }
    ];
    for (const visit of visits) {
      const context = await newContext(browser, visit.options);
      if (visit.init) await context.addInitScript(visit.init);
      const served = await serveVideos(context, testVideo, { preparing: visit.preparing });
      const vp = await context.newPage();
      watch(vp, `video, ${visit.name}`);
      await vp.goto(BASE + '/');
      if (visit.name === 'phone') {
        await waitForHeroVideo(vp);
        const state = await heroVideoState(vp);
        if (state.src !== clipAt(1280)) throw new Error(`a phone plays ${state.src}`);
        const button = await vp.getByRole('button', { name: 'Pause the background video' }).boundingBox();
        if (!button || button.x + button.width > 375 - 12 || button.x < 375 - 80) throw new Error(`pause button at ${JSON.stringify(button)}`);
        await vp.screenshot({ path: path.join(SHOTS, 'phone-home-video.png') });
      } else {
        await vp.getByRole('heading', { name: /Discover Munnar/ }).waitFor();
        await vp.waitForTimeout(1500);
        if (await vp.locator('section video').count()) throw new Error(`${visit.name}: the video is still on the page`);
        if (await vp.getByRole('button', { name: /background video/ }).count()) throw new Error(`${visit.name}: a pause button with no video`);
        if (visit.preparing ? !served.asked.length : served.asked.length) throw new Error(`${visit.name}: asked for the video ${served.asked.length} times`);
      }
      await context.close();
    }
  });
  await step(apage, 'Site Content: removing the video brings back the banner photo', async () => {
    await apage.goto(BASE + '/admin/content');
    await apage.getByRole('button', { name: 'Remove Video' }).click();
    await apage.getByRole('button', { name: 'Remove', exact: true }).click();
    await expectText(apage, 'Home page video removed');
    await expectText(apage, 'No video: the banner photo is shown');
    await apage.goto(BASE + '/');
    await apage.getByRole('heading', { name: /Discover Munnar/ }).waitFor();
    await apage.waitForTimeout(1000);
    if (await apage.locator('section video').count()) throw new Error('the video is still on the home page');
  });
  await step(apage, 'every form that takes photos has both options: upload and image URL', async () => {
    for (const form of ['stays', 'transportation', 'sightseeing', 'tour-packages', 'destinations', 'airport-transfers']) {
      await apage.goto(`${BASE}/admin/${form}/new`);
      await apage.getByText(/^Option 1: Upload Images?$/).waitFor();
      await apage.getByLabel('Option 2: Image URL').waitFor();
    }
  });
  await step(apage, 'gallery and Site Content: a photo from an image URL', async () => {
    await apage.goto(BASE + '/admin/gallery');
    await apage.getByLabel('Option 2: Image URL').fill('https://example.com/gallery.jpg');
    await apage.getByRole('button', { name: 'Add to Gallery' }).click();
    await expectText(apage, '1 photo added to the gallery');
    const [photo] = await api('/gallery');
    if (!photo.imageUrl.startsWith('https://res.cloudinary.com/democloud/') || !photo.publicId) throw new Error(`the gallery saved ${photo.imageUrl}`);
    await apage.getByRole('button', { name: /^Delete photo/ }).first().click();
    await apage.getByRole('button', { name: 'Delete', exact: true }).click();
    await expectText(apage, 'Photo deleted');

    await apage.goto(BASE + '/admin/content');
    await apage.getByRole('button', { name: 'Add Missing Image Slots' }).click();
    await apage.getByRole('button', { name: /^Image URL\s*:\s*Contact banner$/ }).click();
    await apage.getByLabel('Paste the image URL').fill('https://example.com/contact.jpg');
    await apage.getByRole('button', { name: 'Use', exact: true }).click();
    await expectText(apage, 'Contact banner updated');
    const banner = (await api('/content')).find((item) => item.key === 'contact_hero_bg');
    if (!banner.imageUrl.startsWith('https://res.cloudinary.com/democloud/')) throw new Error(`the banner is ${banner.imageUrl}`);
    await apage.screenshot({ path: path.join(SHOTS, 'admin-content.png'), fullPage: true });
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
    `/search?checkIn=${dayInput(70)}&checkOut=${dayInput(72)}&guests=2`, `/stays/${stays[0]._id}`, `/activity/${activities[0]._id}`,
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
  await step(ppage, 'phone: the service cards and the travel styles each slide left in one row, and the copies that close the loop stay hidden', async () => {
    await ppage.goto(BASE + '/');
    await ppage.waitForLoadState('networkidle');
    for (const [row, track, count] of [['.service-row', '.service-track', 4], ['.style-row', '.style-track', 3]]) {
      await bringIntoView(ppage, row);
      const info = await ppage.locator(track).evaluate((el) => {
        const cards = [...el.children];
        return {
          sliding: el.getAnimations().some((animation) => animation.playState === 'running'),
          rows: new Set(cards.map((c) => Math.round(c.getBoundingClientRect().top))).size,
          count: cards.length,
          hiddenCopies: cards.filter((c) => c.getAttribute('aria-hidden') === 'true' && c.tabIndex === -1).length
        };
      });
      const lap = await rowLap(ppage, track);
      const before = await rowOffset(ppage, track);
      await ppage.waitForTimeout(600);
      const moved = rowMoved(before, await rowOffset(ppage, track), lap);
      if (!info.sliding || moved > -5) throw new Error(`${row}: the cards do not slide left (moved ${moved.toFixed(1)}px)`);
      if (info.rows !== 1) throw new Error(`${row}: the cards are on ${info.rows} rows`);
      if (info.count !== count * 2 || info.hiddenCopies !== count) throw new Error(`${row}: ${info.hiddenCopies} of ${info.count} cards are hidden copies`);
    }
  });
  await step(ppage, 'phone: a finger drags the service cards both ways, they glide on, hold still, then slide again, and a drag opens nothing', async () => {
    await ppage.goto(BASE + '/');
    await ppage.waitForLoadState('networkidle');
    await bringIntoView(ppage, '.service-row');
    const finger = await touch(ppage);
    const lap = await rowLap(ppage, '.service-track');
    const box = await ppage.locator('.service-row').boundingBox();
    const y = box.y + box.height / 2;
    let before = await rowOffset(ppage, '.service-track');
    await finger.swipe({ x: 300, y }, { x: 80, y });
    let after = await rowOffset(ppage, '.service-track');
    if (rowMoved(before, after, lap) > -180) throw new Error(`a 220px drag to the left moved the cards ${rowMoved(before, after, lap).toFixed(0)}px`);
    if (new URL(ppage.url()).pathname !== '/') throw new Error(`the drag opened ${ppage.url()}`);
    await ppage.waitForTimeout(1200);
    if (rowMoved(after, await rowOffset(ppage, '.service-track'), lap) > -5) throw new Error('the cards did not glide on after the flick');
    before = await rowOffset(ppage, '.service-track');
    await finger.swipe({ x: 80, y }, { x: 300, y });
    after = await rowOffset(ppage, '.service-track');
    await finger.detach();
    if (rowMoved(before, after, lap) < 180) throw new Error(`a 220px drag to the right moved the cards ${rowMoved(before, after, lap).toFixed(0)}px`);
    await ppage.waitForTimeout(1500);
    const held = await rowOffset(ppage, '.service-track');
    await ppage.waitForTimeout(400);
    if (Math.abs(rowMoved(held, await rowOffset(ppage, '.service-track'), lap)) > 0.5) throw new Error('the cards did not hold still after the drag');
    await ppage.waitForTimeout(2600);
    const resumed = await rowOffset(ppage, '.service-track');
    await ppage.waitForTimeout(500);
    if (rowMoved(resumed, await rowOffset(ppage, '.service-track'), lap) > -5) throw new Error('the cards did not slide again after the pause');
  });
  await step(ppage, 'phone: swiping up over the cards scrolls the page, and a tap still opens the card under the finger', async () => {
    await ppage.goto(BASE + '/');
    await ppage.waitForLoadState('networkidle');
    await bringIntoView(ppage, '.service-row');
    const finger = await touch(ppage);
    const box = await ppage.locator('.service-row').boundingBox();
    const top = await ppage.evaluate(() => window.scrollY);
    await finger.swipe({ x: 190, y: box.y + box.height / 2 + 60 }, { x: 196, y: box.y + box.height / 2 - 190 });
    await ppage.waitForTimeout(600);
    const scrolled = (await ppage.evaluate(() => window.scrollY)) - top;
    if (scrolled < 120) throw new Error(`swiping up over the cards scrolled the page ${scrolled}px`);
    await bringIntoView(ppage, '.service-row');
    // The middle of the card that shows most, well away from the gaps between cards.
    const target = await ppage.evaluate(() => [...document.querySelectorAll('.service-track > a')]
      .map((card) => {
        const r = card.getBoundingClientRect();
        const left = Math.max(r.left, 0);
        const right = Math.min(r.right, window.innerWidth);
        return { href: card.getAttribute('href'), x: (left + right) / 2, y: r.top + r.height / 2, shown: right - left };
      })
      .sort((a, b) => b.shown - a.shown)[0]);
    await finger.tap({ x: target.x, y: target.y });
    await ppage.waitForURL((url) => new URL(url).pathname === target.href, { timeout: 5000 });
    await finger.detach();
  });
  await step(ppage, 'phone: the travel-style cards follow a finger too, and keyboard focus brings each card fully into view', async () => {
    await ppage.goto(BASE + '/');
    await ppage.waitForLoadState('networkidle');
    await bringIntoView(ppage, '.style-row');
    const finger = await touch(ppage);
    const lap = await rowLap(ppage, '.style-track');
    const box = await ppage.locator('.style-row').boundingBox();
    const before = await rowOffset(ppage, '.style-track');
    await finger.swipe({ x: 320, y: box.y + box.height / 2 }, { x: 60, y: box.y + box.height / 2 });
    const moved = rowMoved(before, await rowOffset(ppage, '.style-track'), lap);
    await finger.detach();
    if (moved > -220 || new URL(ppage.url()).pathname !== '/') throw new Error(`a 260px drag moved the travel styles ${moved.toFixed(0)}px (now at ${ppage.url()})`);
    await ppage.goto(BASE + '/');
    await ppage.waitForLoadState('networkidle');
    const reached = [];
    for (let i = 0; i < 80 && reached.length < 7; i += 1) {
      await ppage.keyboard.press('Tab');
      if (!(await ppage.evaluate(() => Boolean(document.activeElement?.closest('.moving-row'))))) continue;
      await ppage.waitForTimeout(150);
      reached.push(await ppage.evaluate(() => {
        const card = document.activeElement;
        const r = card.getBoundingClientRect();
        return { href: card.getAttribute('href'), copy: card.hasAttribute('data-copy'), inView: r.left >= -1 && r.right <= window.innerWidth + 1 };
      }));
    }
    const expected = ['/stays', '/experiences', '/packages', '/vehicles', '/category/basic', '/category/premium', '/category/luxury'];
    if (reached.map((card) => card.href).join() !== expected.join()) throw new Error(`the keyboard reached ${reached.map((card) => card.href).join(', ')}`);
    const hidden = reached.filter((card) => card.copy || !card.inView);
    if (hidden.length) throw new Error(`focused cards that are copies or off screen: ${JSON.stringify(hidden)}`);
  });
  await step(ppage, 'phone: with reduced motion both rows of cards stand still and scroll sideways under a finger', async () => {
    await ppage.emulateMedia({ reducedMotion: 'reduce' });
    try {
      await ppage.goto(BASE + '/');
      await ppage.waitForLoadState('networkidle');
      const states = await ppage.evaluate(() => [...document.querySelectorAll('.moving-row')].map((row) => ({
        animations: row.firstElementChild.getAnimations().length,
        overflow: getComputedStyle(row).overflowX,
        copies: [...row.querySelectorAll('[data-copy]')].filter((c) => c.checkVisibility()).length
      })));
      if (states.length !== 2 || states.some((s) => s.animations || s.overflow !== 'auto' || s.copies)) throw new Error(JSON.stringify(states));
      await bringIntoView(ppage, '.style-row');
      const box = await ppage.locator('.style-row').boundingBox();
      const finger = await touch(ppage);
      await finger.swipe({ x: 320, y: box.y + box.height / 2 }, { x: 80, y: box.y + box.height / 2 });
      await finger.detach();
      await ppage.waitForTimeout(800);
      const scrolled = await ppage.locator('.style-row').evaluate((row) => row.scrollLeft);
      if (scrolled < 100) throw new Error(`a finger scrolled the travel styles ${scrolled}px`);
    } finally {
      await ppage.emulateMedia({ reducedMotion: 'no-preference' });
    }
  });
  // The black-and-white "Our Philosophy" photo: its size, and how it turns to colour (a tap on
  // phones and tablets, the mouse on laptops).
  const philosophyPhoto = async (page, { maxHeight, minHeight, mouse }) => {
    await page.goto(BASE + '/');
    await page.waitForLoadState('networkidle');
    const photo = page.locator('img[alt="Our Story"]');
    await photo.scrollIntoViewIfNeeded();
    await page.waitForTimeout(800);
    const filter = () => photo.evaluate((el) => getComputedStyle(el).filter);
    const { height } = await photo.boundingBox();
    if (height > maxHeight || height < minHeight) throw new Error(`the photo is ${Math.round(height)}px tall`);
    if (await filter() !== 'grayscale(1)') throw new Error('the photo does not start in black and white');
    if (mouse) await photo.hover();
    else await photo.tap();
    await page.waitForTimeout(900);
    if (await filter() !== 'grayscale(0)') throw new Error(`${mouse ? 'the mouse' : 'a tap'} does not bring the colour`);
    if (mouse) await page.mouse.move(5, 5);
    else await photo.tap();
    await page.waitForTimeout(900);
    if (await filter() !== 'grayscale(1)') throw new Error('the photo does not go back to black and white');
  };
  await step(ppage, 'phone: the philosophy photo is small and a tap turns it to colour', async () => {
    await philosophyPhoto(ppage, { minHeight: 300, maxHeight: 480 });
  });
  await step(ppage, 'phone: footer links and the search fields are big enough to tap', async () => {
    await ppage.goto(BASE + '/');
    const small = await ppage.evaluate(() => [...document.querySelectorAll('footer a, footer button, form[aria-label="Search your trip"] :is(input, select, button)')]
      .filter((el) => el.checkVisibility() && el.getBoundingClientRect().height < 32)
      .map((el) => el.textContent.trim() || el.id));
    if (small.length) throw new Error(`under 32px tall: ${small.join(', ')}`);
  });
  await step(ppage, 'phone: a stay shows its photos as slides with nothing on top of them, and its kinds of room', async () => {
    const villa = stays.find((s) => s.name === 'Cloud Nine Villa');
    const photos = ['/icon-512.png?1', '/icon-512.png?2', '/icon-512.png?3'];
    const details = new RegExp(`/stays/details/${villa._id}(\\?|$)`);
    await ppage.route(details, async (route) => {
      const response = await route.fetch();
      const room = { maxOccupancy: 2, totalRooms: 3, beds: '1 king bed', amenities: ['Balcony'] };
      await route.fulfill({ response, json: { ...(await response.json()), images: photos, roomTypes: [
        { ...room, _id: 'a'.repeat(24), name: 'Garden Room', pricePerNight: 4000, images: [photos[1], '/icon-512.png?4'] },
        { ...room, _id: 'b'.repeat(24), name: 'Valley Suite', pricePerNight: 6000, images: [] }
      ] } });
    });
    await ppage.evaluate(() => sessionStorage.removeItem('guestDates'));
    await ppage.goto(`${BASE}/stays/${villa._id}`);
    const counter = ppage.getByRole('button', { name: /^See all 4 photos/ });
    await counter.waitFor();
    await ppage.waitForTimeout(600);
    const slides = await counter.evaluate((el) => {
      const bottom = el.getBoundingClientRect().bottom;
      return { bottom, card: document.querySelector('#booking-card').getBoundingClientRect().top, name: document.querySelector('h1').getBoundingClientRect().top };
    });
    if (slides.bottom < 300 || slides.name < slides.bottom || slides.card < slides.name) throw new Error(`the photo is covered: ${JSON.stringify(slides)}`);
    const first = Number((await counter.innerText()).split('/')[0]);
    const finger = await touch(ppage);
    await finger.swipe({ x: 320, y: 230 }, { x: 60, y: 230 });
    await ppage.waitForTimeout(700);
    const second = Number((await counter.innerText()).split('/')[0]);
    if (second !== (first % 4) + 1) throw new Error(`a swipe went from photo ${first} to ${second}`);
    if (await ppage.getByRole('dialog').count()) throw new Error('a swipe opened the photo viewer');
    await finger.tap({ x: 180, y: 230 });
    await ppage.getByRole('dialog', { name: /^Photos of Cloud Nine Villa/ }).waitFor();
    await ppage.keyboard.press('Escape');
    await finger.detach();
    await ppage.getByRole('heading', { name: 'Choose Your Room' }).waitFor();
    await ppage.getByRole('button', { name: 'Choose: Valley Suite' }).waitFor();
    await ppage.getByRole('button', { name: 'See photos of the Garden Room' }).click();
    await ppage.getByRole('dialog', { name: 'Photos of Cloud Nine Villa, Garden Room' }).waitFor();
    await ppage.keyboard.press('Escape');
    const overflow = await ppage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (overflow > 1) throw new Error(`page is ${overflow}px wider than the screen`);
    await ppage.screenshot({ path: path.join(SHOTS, 'phone-stay.png'), fullPage: true });
    await ppage.unroute(details);
  });
  await step(ppage, 'phone: a sightseeing page shows the photo first, then the booking card, and the day is picked in a pop-up calendar', async () => {
    const jeep = activities.find((a) => a.name === 'Kolukkumalai Sunrise Jeep');
    await ppage.evaluate(() => sessionStorage.removeItem('guestDates'));
    await ppage.goto(`${BASE}/activity/${jeep._id}`);
    const card = ppage.locator('#booking-card');
    await card.waitFor();
    const places = await ppage.evaluate(() => ({
      photo: document.querySelector('[aria-roledescription="carousel"]').getBoundingClientRect().bottom,
      name: document.querySelector('h1').getBoundingClientRect().top,
      card: document.querySelector('#booking-card').getBoundingClientRect().top
    }));
    if (places.photo < 300 || places.name < places.photo || places.card < places.name || places.card > 1000) throw new Error(`wrong order on the page: ${JSON.stringify(places)}`);
    await card.getByRole('button', { name: 'Add to Your Trip' }).click();
    await card.getByRole('button', { name: 'Remove from trip' }).click();
    await card.getByRole('button', { name: 'Add to Your Trip' }).waitFor();
    await card.getByLabel('Travellers').selectOption('3');
    await card.getByRole('button', { name: 'Check Availability' }).click();
    const calendar = ppage.getByRole('dialog', { name: 'Choose Your Day' });
    await expectText(calendar, 'Tap the day you want to go.');
    const dayName = await ppage.evaluate((d) => new Date(d).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' }), dayInput(130));
    const day = calendar.getByRole('button', { name: new RegExp(`^${dayName}`) });
    for (let i = 0; i < 6 && !(await day.isVisible()); i += 1) await calendar.getByRole('button', { name: 'Next month' }).click();
    if (await calendar.getByRole('button', { name: 'Done' }).isEnabled()) throw new Error('Done works before a day is chosen');
    await day.click();
    await ppage.screenshot({ path: path.join(SHOTS, 'phone-sightseeing-calendar.png') });
    await calendar.getByRole('button', { name: 'Done' }).click();
    await expectText(card, 'Available on your day');
    await expectText(card, '₹4,500');
    const overflow = await ppage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (overflow > 1) throw new Error(`page is ${overflow}px wider than the screen`);
    await ppage.screenshot({ path: path.join(SHOTS, 'phone-sightseeing.png'), fullPage: true });
    await card.getByRole('button', { name: 'Request to Book' }).click();
    const dialog = ppage.getByRole('dialog', { name: 'Kolukkumalai Sunrise Jeep' });
    await expectText(dialog, '₹4,500');
    await ppage.keyboard.press('Escape');
  });
  await step(ppage, 'phone: pages opened with dates fit the screen and show the price at once', async () => {
    const dated = `?checkIn=${dayInput(70)}&checkOut=${dayInput(72)}&guests=2`;
    for (const route of [`/stays/${stays[0]._id}`, `/transport/${vehicles[0]._id}`, `/activity/${activities[0]._id}`]) {
      await ppage.goto(BASE + route + dated);
      const card = ppage.locator('#booking-card');
      await card.getByRole('button', { name: 'Request to Book' }).waitFor();
      await expectText(card, 'Total');
      await card.getByRole('button', { name: /^Change/ }).click();
      const overflow = await ppage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (overflow > 1) throw new Error(`${route} is ${overflow}px wider than the screen`);
    }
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
  await step(lpage, 'laptop: the four service cards and the three travel styles stand side by side without motion', async () => {
    await lpage.goto(BASE + '/');
    await lpage.waitForLoadState('networkidle');
    const states = await lpage.evaluate(() => ['.service-track', '.style-track'].map((selector) => {
      const track = document.querySelector(selector);
      const shown = [...track.children].filter((c) => c.checkVisibility());
      return { selector, animations: track.getAnimations().length, shown: shown.length, rows: new Set(shown.map((c) => Math.round(c.getBoundingClientRect().top))).size };
    }));
    const [services, styles] = states;
    if (services.animations || services.shown !== 4 || services.rows !== 1 || styles.animations || styles.shown !== 3 || styles.rows !== 1) throw new Error(JSON.stringify(states));
  });
  await step(lpage, 'laptop: the philosophy photo stands tall beside the text and the mouse turns it to colour', async () => {
    await philosophyPhoto(lpage, { minHeight: 690, maxHeight: 710, mouse: true });
  });
  const tablet = await newContext(browser, { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true });
  const tabPage = await tablet.newPage();
  watch(tabPage, 'tablet');
  await step(tabPage, 'tablet: the service cards slide and follow a finger, the three travel styles stand side by side', async () => {
    await tabPage.goto(BASE + '/');
    await tabPage.waitForLoadState('networkidle');
    await bringIntoView(tabPage, '.service-row');
    const lap = await rowLap(tabPage, '.service-track');
    const start = await rowOffset(tabPage, '.service-track');
    await tabPage.waitForTimeout(600);
    const slid = await rowOffset(tabPage, '.service-track');
    if (rowMoved(start, slid, lap) > -5) throw new Error('the service cards do not slide on a tablet');
    const box = await tabPage.locator('.service-row').boundingBox();
    const finger = await touch(tabPage);
    await finger.swipe({ x: 600, y: box.y + box.height / 2 }, { x: 300, y: box.y + box.height / 2 });
    await finger.detach();
    const dragged = rowMoved(slid, await rowOffset(tabPage, '.service-track'), lap);
    if (dragged > -250) throw new Error(`a 300px drag moved the service cards ${dragged.toFixed(0)}px`);
    const styles = await tabPage.locator('.style-track').evaluate((track) => {
      const shown = [...track.children].filter((card) => card.checkVisibility());
      return { animations: track.getAnimations().length, shown: shown.length, rows: new Set(shown.map((card) => Math.round(card.getBoundingClientRect().top))).size };
    });
    if (styles.animations || styles.shown !== 3 || styles.rows !== 1) throw new Error(`travel styles on a tablet: ${JSON.stringify(styles)}`);
  });
  await step(tabPage, 'tablet: the philosophy photo is wide under the text and a tap turns it to colour', async () => {
    await philosophyPhoto(tabPage, { minHeight: 400, maxHeight: 560 });
  });
  await tablet.close();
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
