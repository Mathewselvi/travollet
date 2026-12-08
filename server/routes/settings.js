const express = require('express');
const { getSettings, publicSettings } = require('../utils/settings');
const { googleClientId } = require('../utils/authConfig');

const router = express.Router();

// Business contact details shown on the website (header, footer, contact page, WhatsApp button),
// plus the Google sign-in client ID, which is public by design: the website's Google button
// uses the same ID the API checks sign-ins against. Empty when Google sign-in is not set up.
router.get('/', async (req, res) => {
  res.set('Cache-Control', 'public, max-age=60');
  res.json({ ...publicSettings(await getSettings()), googleClientId: googleClientId() });
});

module.exports = router;
