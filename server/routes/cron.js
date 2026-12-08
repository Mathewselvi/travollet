const crypto = require('crypto');
const express = require('express');
const { runDailyJobs } = require('../utils/dailyEmails');

const router = express.Router();

// Vercel calls this every morning (see "crons" in server/vercel.json) and sends
// "Authorization: Bearer <CRON_SECRET>". Nobody else can run it.
const cronSecret = () => String(process.env.CRON_SECRET || '').trim();

const isVercelCron = (req) => {
  const expected = Buffer.from(`Bearer ${cronSecret()}`);
  const given = Buffer.from(String(req.get('authorization') || ''));
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
};

router.get('/daily', async (req, res) => {
  if (!cronSecret()) return res.status(503).json({ message: 'CRON_SECRET is not set on the server.' });
  if (!isVercelCron(req)) return res.status(401).json({ message: 'Not allowed' });
  const result = await runDailyJobs(new Date());
  res.json({ ok: true, ...result });
});

module.exports = router;
