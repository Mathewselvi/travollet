const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '.env'), quiet: true });

const http = require('http');
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const { BookingInputError } = require('./utils/pricing');

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

const PORT = process.env.PORT || 5001;
const isProduction = process.env.NODE_ENV === 'production';

if (!process.env.JWT_SECRET) {
  console.error('FATAL: JWT_SECRET is not set. Logins will fail until it is configured.');
}

// ---- CORS: only our own website may call the API from a browser ----
const normaliseOrigin = (origin) => String(origin || '').trim().replace(/\/+$/, '');
const configuredOrigins = [process.env.CLIENT_URL, ...(process.env.CORS_ORIGINS || '').split(',')]
  .map(normaliseOrigin)
  .filter(Boolean);
const devOrigins = isProduction ? [] : ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:4173', 'http://127.0.0.1:4173'];
const allowedOrigins = new Set([...devOrigins, ...configuredOrigins]);
// Until CLIENT_URL is set, keep accepting *.vercel.app so an existing deployment keeps working.
const allowAnyVercelApp = configuredOrigins.length === 0;
if (allowAnyVercelApp && isProduction) {
  console.warn('[CORS] CLIENT_URL is not set, so any *.vercel.app site may call this API. Set CLIENT_URL to your website address.');
}

app.use(cors({
  origin: (origin, callback) => {
    const allowed = !origin
      || allowedOrigins.has(origin)
      || (allowAnyVercelApp && /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin));
    callback(null, allowed);
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  maxAge: 600
}));

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

// Images go straight to Cloudinary, so requests are small.
app.use(express.json({ limit: '1mb' }));
app.use((req, res, next) => {
  if (req.body === undefined) req.body = {};
  next();
});

app.get('/', (req, res) => {
  res.json({ message: 'Travollet API is running!' });
});

// ---- Database: one shared connection, reused across serverless invocations ----
let connecting = null;
const connectDB = () => {
  if (mongoose.connection.readyState === 1) return Promise.resolve();
  if (!process.env.MONGODB_URI) return Promise.reject(new Error('MONGODB_URI is not set'));
  if (!connecting) {
    connecting = mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 })
      .then(() => {
        // Stays saved before budget groups followed the price get the group for their price.
        // Three quick updates once per start; a failure here never stops the server.
        const Stay = require('./models/Stay');
        const { BUDGET_IDS, budgetFilter } = require('./utils/budgets');
        Promise.all(BUDGET_IDS.map((id) => Stay.updateMany({ ...budgetFilter(id), category: { $ne: id } }, { $set: { category: id } })))
          .catch((error) => console.warn('[DB] Budget groups not updated:', error.message));
        // The virtual guide starts with well-known Munnar sights (only when its list is empty).
        if (process.env.NODE_ENV !== 'test') {
          require('./utils/guideStarter').ensureStarterPlaces()
            .then((added) => { if (added) console.log(`[GUIDE] Added ${added} starter places.`); })
            .catch((error) => console.warn('[GUIDE] Starter places not added:', error.message));
        }
      })
      .catch((error) => {
        connecting = null;
        throw error;
      });
  }
  return connecting;
};

app.use(async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (error) {
    console.error('[DB] Connection failed:', error.message);
    res.status(503).json({ message: 'The service is temporarily unavailable. Please try again in a minute.' });
  }
});

app.get('/api/health', (req, res) => {
  res.json({ ok: true });
});

app.use('/api/auth', require('./routes/auth'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/user', require('./routes/user'));
app.use('/api/packages', require('./routes/packages'));
app.use('/api/tour-packages', require('./routes/tourPackages'));
app.use('/api/owner', require('./routes/owner'));
app.use('/api/reviews', require('./routes/reviews'));
app.use('/api/chat', require('./routes/chat'));
app.use('/api/gallery', require('./routes/gallery'));
app.use('/api/content', require('./routes/siteContent'));
app.use('/api/settings', require('./routes/settings'));
app.use('/api/enquiries', require('./routes/enquiries'));
app.use('/api/subscribers', require('./routes/subscribers'));
app.use('/api/cron', require('./routes/cron'));
app.use('/api/meta-preview', require('./routes/metaPreview'));
app.use('/api/sitemap', require('./routes/sitemap'));

app.use('/api', (req, res) => {
  res.status(404).json({ message: 'Not found' });
});

// Every error ends here as a short JSON message; details stay in the server log.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ message: 'Invalid request body.' });
  if (err.type === 'entity.too.large') return res.status(413).json({ message: 'That request is too large.' });
  if (err instanceof BookingInputError) return res.status(err.status).json({ message: err.message });
  if (err.name === 'ValidationError') {
    const first = Object.values(err.errors || {})[0];
    const message = first?.kind === 'required' ? `${first.path} is required.` : (first?.message || 'Please check the form and try again.');
    return res.status(400).json({ message });
  }
  if (err.name === 'CastError') return res.status(400).json({ message: `Invalid value for ${err.path}.` });
  if (err.code === 11000) return res.status(409).json({ message: 'An item with that name already exists.' });

  console.error('[ERROR]', req.method, req.originalUrl, err);
  res.status(500).json({ message: 'Something went wrong. Please try again.' });
});

// Local development: `npm run dev`. On Vercel the exported app is used as the handler.
if (require.main === module) {
  http.createServer(app).listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
  });
}

module.exports = app;
