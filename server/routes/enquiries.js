const express = require('express');
const Enquiry = require('../models/Enquiry');
const { normalisePhone } = require('../utils/phone');
const { rateLimit } = require('../utils/rateLimit');
const { sendEnquiryAlert } = require('../utils/accountEmails');

const router = express.Router();

// Contact form. Works without an account, so it is rate-limited per IP.
router.post('/',
  rateLimit({ name: 'enquiry', windowMs: 60 * 60 * 1000, max: 5, message: 'You have sent several messages already. Please call or WhatsApp us instead.' }),
  async (req, res) => {
    const name = String(req.body.name || '').trim().slice(0, 80);
    const phone = normalisePhone(req.body.phone);
    const email = String(req.body.email || '').trim().toLowerCase();
    const message = String(req.body.message || '').trim();

    if (!name) return res.status(400).json({ message: 'Please enter your name.' });
    if (!phone) return res.status(400).json({ message: 'Please enter a valid phone number (add the country code if outside India).' });
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return res.status(400).json({ message: 'That email address does not look right.' });
    if (message.length < 5 || message.length > 2000) return res.status(400).json({ message: 'Please write a message (5 to 2000 characters).' });

    let travelDate;
    if (req.body.travelDate) {
      travelDate = new Date(req.body.travelDate);
      if (Number.isNaN(travelDate.getTime())) travelDate = undefined;
    }
    const guests = Number(req.body.guests);

    const enquiry = await Enquiry.create({
      name,
      phone,
      email: email || undefined,
      message,
      travelDate,
      guests: Number.isInteger(guests) && guests > 0 && guests <= 100 ? guests : undefined
    });

    try {
      await sendEnquiryAlert(enquiry);
    } catch (error) {
      console.error('[ENQUIRY] Alert email failed:', error.message);
    }

    res.status(201).json({ message: 'Thank you! We have your message and will get back to you soon.' });
  });

module.exports = router;
