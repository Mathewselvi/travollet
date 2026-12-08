const express = require('express');
const Subscriber = require('../models/Subscriber');
const { rateLimit } = require('../utils/rateLimit');

const router = express.Router();
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Footer newsletter box. Works without an account, so it is rate-limited per IP. The answer is the
// same whether or not the address was already on the list.
router.post('/',
  rateLimit({ name: 'subscribe', windowMs: 60 * 60 * 1000, max: 10, message: 'Too many sign-ups from this connection. Please try again later.' }),
  async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!email || email.length > 120 || !EMAIL.test(email)) {
      return res.status(400).json({ message: 'Please enter a valid email address.' });
    }
    try {
      await Subscriber.updateOne({ email }, { $setOnInsert: { email } }, { upsert: true });
    } catch (error) {
      if (error.code !== 11000) throw error; // two sign-ups for the same address at once
    }
    res.status(201).json({ message: 'Thank you for subscribing!' });
  });

module.exports = router;
