const express = require('express');
const Stay = require('../models/Stay');
const Destination = require('../models/Destination');
const Sightseeing = require('../models/Sightseeing');
const TourPackage = require('../models/TourPackage');
const Transportation = require('../models/Transportation');
const Gallery = require('../models/Gallery');
const { budgetFilter } = require('../utils/budgets');

const router = express.Router();

const SITE = 'https://travollet.in';

const toXmlDate = (date) => (date ? new Date(date).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10));

const urlEntry = (loc, { lastmod, changefreq = 'weekly', priority = '0.6' } = {}) => `
  <url>
    <loc>${loc}</loc>
    ${lastmod ? `<lastmod>${toXmlDate(lastmod)}</lastmod>` : ''}
    <changefreq>${changefreq}</changefreq>
    <priority>${priority}</priority>
  </url>`;

// Always-present pages (stays listing is kept because stays are the core product).
const ALWAYS = [
  { path: '/', changefreq: 'daily', priority: '1.0' },
  { path: '/stays', changefreq: 'daily', priority: '0.9' },
  { path: '/about', changefreq: 'monthly', priority: '0.5' },
  { path: '/contact', changefreq: 'monthly', priority: '0.6' },
  { path: '/faq', changefreq: 'monthly', priority: '0.5' },
  { path: '/cancellation-policy', changefreq: 'monthly', priority: '0.4' },
  { path: '/privacy', changefreq: 'monthly', priority: '0.3' },
  { path: '/terms', changefreq: 'monthly', priority: '0.3' }
];

router.get('/', async (req, res) => {
  const [stays, destinations, activities, packages, vehicles, gallery,
    stayBasic, stayPremium, stayLuxury] = await Promise.all([
    Stay.find({ isActive: true }).select('_id updatedAt').lean(),
    Destination.find({}).select('_id updatedAt').lean(),
    Sightseeing.find({ isActive: true }).select('_id updatedAt').lean(),
    TourPackage.find({ isActive: true }).select('_id updatedAt').lean(),
    Transportation.countDocuments({ isActive: true }),
    Gallery.countDocuments({}),
    Stay.countDocuments({ isActive: true, ...budgetFilter('basic') }),
    Stay.countDocuments({ isActive: true, ...budgetFilter('premium') }),
    Stay.countDocuments({ isActive: true, ...budgetFilter('luxury') })
  ]);

  const urls = [
    ...ALWAYS.map(({ path, changefreq, priority }) => urlEntry(`${SITE}${path}`, { changefreq, priority })),
    // Section listing pages — only when items exist.
    ...(destinations.length > 0 ? [urlEntry(`${SITE}/destinations`, { changefreq: 'weekly', priority: '0.8' })] : []),
    ...(packages.length > 0 ? [urlEntry(`${SITE}/packages`, { changefreq: 'weekly', priority: '0.8' })] : []),
    ...(activities.length > 0 ? [urlEntry(`${SITE}/experiences`, { changefreq: 'weekly', priority: '0.8' })] : []),
    ...(vehicles > 0 ? [urlEntry(`${SITE}/vehicles`, { changefreq: 'weekly', priority: '0.7' })] : []),
    ...(gallery > 0 ? [urlEntry(`${SITE}/gallery`, { changefreq: 'weekly', priority: '0.6' })] : []),
    // Budget category pages — only for groups that have stays.
    ...(stayBasic > 0 ? [urlEntry(`${SITE}/category/basic`, { changefreq: 'weekly', priority: '0.7' })] : []),
    ...(stayPremium > 0 ? [urlEntry(`${SITE}/category/premium`, { changefreq: 'weekly', priority: '0.7' })] : []),
    ...(stayLuxury > 0 ? [urlEntry(`${SITE}/category/luxury`, { changefreq: 'weekly', priority: '0.7' })] : []),
    // Individual item pages.
    ...stays.map((s) => urlEntry(`${SITE}/stays/${s._id}`, { lastmod: s.updatedAt, priority: '0.8' })),
    ...destinations.map((d) => urlEntry(`${SITE}/destinations/${d._id}`, { lastmod: d.updatedAt, priority: '0.7' })),
    ...activities.map((a) => urlEntry(`${SITE}/activity/${a._id}`, { lastmod: a.updatedAt, priority: '0.7' })),
    ...packages.map((p) => urlEntry(`${SITE}/packages/${p._id}`, { lastmod: p.updatedAt, priority: '0.7' }))
  ];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}\n</urlset>`;
  res.set('Content-Type', 'application/xml');
  res.set('Cache-Control', 'public, max-age=3600');
  res.send(xml);
});

module.exports = router;
