const express = require('express');
const Stay = require('../models/Stay');
const Sightseeing = require('../models/Sightseeing');
const Transportation = require('../models/Transportation');
const Destination = require('../models/Destination');
const TourPackage = require('../models/TourPackage');
const { publicStay, publicActivity, publicVehicle } = require('../utils/catalog');
const { BUDGETS, BUDGET_IDS } = require('../utils/budgets');
const budgetName = (id) => (BUDGETS.find((b) => b.id === id) || {}).name || '';

const router = express.Router();

const SITE_URL = 'https://travollet.in';
const SITE_NAME = 'Travollet';
const DEFAULT_DESC = 'Munnar trips planned by locals: handpicked stays, registered local drivers and sightseeing in one request. No online payment, pay after we confirm.';
const DEFAULT_IMAGE = `${SITE_URL}/images/og-default.jpg`;

// Scale a Cloudinary or Unsplash URL to 1200px wide for link preview cards.
const previewImage = (url) => {
  if (!url || typeof url !== 'string') return DEFAULT_IMAGE;
  if (url.includes('res.cloudinary.com') && url.includes('/upload/') && !/\/upload\/[^/]*(w_|f_auto)/.test(url)) {
    return url.replace('/upload/', '/upload/f_auto,q_auto,c_limit,w_1200/');
  }
  if (url.includes('images.unsplash.com')) {
    try {
      const parsed = new URL(url);
      parsed.searchParams.set('w', '1200');
      parsed.searchParams.set('auto', 'format');
      parsed.searchParams.set('q', '80');
      return parsed.toString();
    } catch { return url; }
  }
  return url;
};

const escape = (str) => String(str || '')
  .replace(/&/g, '&amp;')
  .replace(/"/g, '&quot;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;');

const metaHtml = ({ title, description, image, pageUrl }) => `<!doctype html>
<html lang="en-IN">
<head>
  <meta charset="UTF-8" />
  <title>${escape(title)}</title>
  <meta name="description" content="${escape(description)}" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="${SITE_NAME}" />
  <meta property="og:title" content="${escape(title)}" />
  <meta property="og:description" content="${escape(description)}" />
  <meta property="og:image" content="${escape(image)}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:url" content="${escape(pageUrl)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escape(title)}" />
  <meta name="twitter:description" content="${escape(description)}" />
  <meta name="twitter:image" content="${escape(image)}" />
  <link rel="canonical" href="${escape(pageUrl)}" />
  <meta http-equiv="refresh" content="0;url=${escape(pageUrl)}" />
</head>
<body>
  <p>Redirecting to <a href="${escape(pageUrl)}">${escape(pageUrl)}</a></p>
</body>
</html>`;

const isValidId = (id) => /^[a-f0-9]{24}$/i.test(String(id || ''));

// Known social-media preview bots. The .htaccess routes these user-agents here.
const BOT_AGENTS = [
  'facebookexternalhit', 'facebot', 'whatsapp', 'twitterbot', 'linkedinbot',
  'telegrambot', 'slackbot', 'discordbot', 'pinterest', 'applebot'
];
const isBot = (ua) => BOT_AGENTS.some((b) => (ua || '').toLowerCase().includes(b));

// Allow any origin to fetch these previews: bots may come from multiple CDN edge nodes.
router.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  next();
});

router.get('/', async (req, res) => {
  const rawUrl = String(req.query.url || '/');
  const pageUrl = `${SITE_URL}${rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`}`;

  // Redirect humans back to the actual page; only bots get the meta HTML.
  if (!isBot(req.headers['user-agent'])) {
    return res.redirect(302, pageUrl);
  }

  const send = (data) => res.set('Content-Type', 'text/html; charset=utf-8')
    .set('Cache-Control', 'public, max-age=300, s-maxage=600')
    .send(metaHtml({ ...data, pageUrl }));

  // Parse /stays/:id, /destinations/:id, /activity/:id, /packages/:id,
  // /category/:id and the main listing pages.
  const [, section, id] = (rawUrl.match(/^\/(stays|destinations|activity|packages|transport|vehicles|experiences|gallery|category)(?:\/([^/?#]+))?/) || []);

  try {
    if (section === 'stays' && isValidId(id)) {
      const stay = await Stay.findOne({ _id: id, isActive: true }).lean();
      if (!stay) return send({ title: `Stay | ${SITE_NAME} Munnar`, description: DEFAULT_DESC, image: DEFAULT_IMAGE });
      const pub = publicStay(stay);
      return send({
        title: `${pub.name} | ${SITE_NAME} Munnar`,
        description: pub.description?.slice(0, 300) || DEFAULT_DESC,
        image: previewImage(pub.images?.[0])
      });
    }

    if (section === 'destinations' && isValidId(id)) {
      const dest = await Destination.findOne({ _id: id, isActive: true }).lean();
      if (!dest) return send({ title: `Destination | ${SITE_NAME} Munnar`, description: DEFAULT_DESC, image: DEFAULT_IMAGE });
      return send({
        title: `${dest.name} | ${SITE_NAME} Munnar`,
        description: dest.description?.slice(0, 300) || DEFAULT_DESC,
        image: previewImage(dest.images?.[0])
      });
    }

    if (section === 'activity' && isValidId(id)) {
      const exp = await Sightseeing.findOne({ _id: id, isActive: true }).lean();
      if (!exp) return send({ title: `Experience | ${SITE_NAME} Munnar`, description: DEFAULT_DESC, image: DEFAULT_IMAGE });
      const pub = publicActivity(exp);
      return send({
        title: `${pub.name} | ${SITE_NAME} Munnar`,
        description: pub.description?.slice(0, 300) || DEFAULT_DESC,
        image: previewImage(pub.images?.[0])
      });
    }

    if (section === 'packages' && isValidId(id)) {
      const pkg = await TourPackage.findOne({ _id: id, isActive: true }).lean();
      if (!pkg) return send({ title: `Package | ${SITE_NAME} Munnar`, description: DEFAULT_DESC, image: DEFAULT_IMAGE });
      return send({
        title: `${pkg.title} | ${SITE_NAME} Munnar`,
        description: pkg.description?.slice(0, 300) || DEFAULT_DESC,
        image: previewImage(pkg.images?.[0] || pkg.image)
      });
    }

    if (section === 'transport' && isValidId(id)) {
      const v = await Transportation.findOne({ _id: id, isActive: true }).lean();
      if (!v) return send({ title: `Bikes & Vehicles | ${SITE_NAME} Munnar`, description: DEFAULT_DESC, image: DEFAULT_IMAGE });
      const pub = publicVehicle(v);
      return send({
        title: `${pub.name} | ${SITE_NAME} Munnar`,
        description: pub.description?.slice(0, 300) || DEFAULT_DESC,
        image: previewImage(pub.images?.[0])
      });
    }

    if (section === 'category' && BUDGET_IDS.includes(id)) {
      const name = budgetName(id);
      return send({
        title: `${name} Stays in Munnar | ${SITE_NAME}`,
        description: `${name} stays in Munnar: homestays, resorts and cottages. See live prices and availability.`,
        image: DEFAULT_IMAGE
      });
    }

    // Listing pages and anything else: return the site default.
    const SECTION_META = {
      stays: ['Stays in Munnar', 'Handpicked stays in Munnar: resorts, homestays, cottages and villas.'],
      experiences: ['Things to Do in Munnar', 'Jeep safaris, tea estates, treks and boat rides.'],
      packages: ['Munnar Tour Packages', 'Ready-made Munnar trips with stay, transport and sightseeing.'],
      destinations: ['Destinations in Munnar', 'Top spots to visit in and around Munnar, Kerala.'],
      vehicles: ['Bikes & Vehicles in Munnar', 'Bikes, scooters and cabs for hire in Munnar.'],
      gallery: ['Photos from Munnar', 'Photos from stays, experiences and local sights around Munnar.']
    };
    const [t, d] = SECTION_META[section] || ['Munnar Trips', DEFAULT_DESC];
    return send({ title: `${t} | ${SITE_NAME}`, description: d, image: DEFAULT_IMAGE });
  } catch (err) {
    console.error('[meta-preview]', err.message);
    return send({ title: `${SITE_NAME} Munnar`, description: DEFAULT_DESC, image: DEFAULT_IMAGE });
  }
});

module.exports = router;
