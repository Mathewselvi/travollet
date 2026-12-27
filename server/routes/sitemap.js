const express = require('express');
const Stay = require('../models/Stay');
const Destination = require('../models/Destination');
const Sightseeing = require('../models/Sightseeing');
const TourPackage = require('../models/TourPackage');

const router = express.Router();

const SITE = 'https://travollet.in';

const toXmlDate = (date) => (date ? new Date(date).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10));

const url = (loc, { lastmod, changefreq = 'weekly', priority = '0.6' } = {}) => `
  <url>
    <loc>${loc}</loc>
    ${lastmod ? `<lastmod>${toXmlDate(lastmod)}</lastmod>` : ''}
    <changefreq>${changefreq}</changefreq>
    <priority>${priority}</priority>
  </url>`;

const STATIC = [
  { path: '/', changefreq: 'daily', priority: '1.0' },
  { path: '/stays', changefreq: 'daily', priority: '0.9' },
  { path: '/destinations', changefreq: 'weekly', priority: '0.8' },
  { path: '/packages', changefreq: 'weekly', priority: '0.8' },
  { path: '/experiences', changefreq: 'weekly', priority: '0.8' },
  { path: '/vehicles', changefreq: 'weekly', priority: '0.7' },
  { path: '/gallery', changefreq: 'weekly', priority: '0.6' },
  { path: '/about', changefreq: 'monthly', priority: '0.5' },
  { path: '/contact', changefreq: 'monthly', priority: '0.6' },
  { path: '/category/basic', changefreq: 'weekly', priority: '0.7' },
  { path: '/category/premium', changefreq: 'weekly', priority: '0.7' },
  { path: '/category/luxury', changefreq: 'weekly', priority: '0.7' },
  { path: '/privacy', changefreq: 'monthly', priority: '0.3' },
  { path: '/terms', changefreq: 'monthly', priority: '0.3' }
];

router.get('/', async (req, res) => {
  const [stays, destinations, activities, packages] = await Promise.all([
    Stay.find({ isActive: true }).select('_id updatedAt').lean(),
    Destination.find({}).select('_id updatedAt').lean(),
    Sightseeing.find({ isActive: true }).select('_id updatedAt').lean(),
    TourPackage.find({ isActive: true }).select('_id updatedAt').lean()
  ]);

  const urls = [
    ...STATIC.map(({ path, changefreq, priority }) => url(`${SITE}${path}`, { changefreq, priority })),
    ...stays.map((s) => url(`${SITE}/stays/${s._id}`, { lastmod: s.updatedAt, priority: '0.8' })),
    ...destinations.map((d) => url(`${SITE}/destinations/${d._id}`, { lastmod: d.updatedAt, priority: '0.7' })),
    ...activities.map((a) => url(`${SITE}/activity/${a._id}`, { lastmod: a.updatedAt, priority: '0.7' })),
    ...packages.map((p) => url(`${SITE}/packages/${p._id}`, { lastmod: p.updatedAt, priority: '0.7' }))
  ];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}\n</urlset>`;
  res.set('Content-Type', 'application/xml');
  res.set('Cache-Control', 'public, max-age=3600');
  res.send(xml);
});

module.exports = router;
