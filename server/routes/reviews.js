const express = require('express');
const mongoose = require('mongoose');
const Review = require('../models/Review');
const Package = require('../models/Package');
const { BookingInputError } = require('../utils/pricing');
const { readReviewToken } = require('../utils/signedLinks');
const { reviewerName } = require('../utils/reviews');
const { contactOf } = require('../utils/bookingInfo');
const { rateLimit } = require('../utils/rateLimit');

// Reviews come only from guests whose trip we marked completed, through the link in their
// thank-you email or on their booking page: one per stay or experience of the trip. So every
// review is from someone who really went.

const router = express.Router();
const MINUTE = 60 * 1000;
const TYPES = ['stay', 'activity'];

const isId = (value) => mongoose.isValidObjectId(String(value || ''));

// Published reviews of one stay or experience, newest first, with the average and how many of
// each star.
router.get('/', async (req, res) => {
  const { type, item } = req.query;
  if (!TYPES.includes(type) || !isId(item)) throw new BookingInputError('Choose a stay or an experience.');
  const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 10));
  const skip = Math.max(0, Number.parseInt(req.query.skip, 10) || 0);
  const filter = { itemType: type, item: new mongoose.Types.ObjectId(String(item)), status: 'published' };

  const [reviews, stars] = await Promise.all([
    Review.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)
      .select('rating text travellerType name tripDate reply repliedAt createdAt').lean(),
    Review.aggregate([{ $match: filter }, { $group: { _id: '$rating', count: { $sum: 1 } } }])
  ]);
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const row of stars) distribution[row._id] = row.count;
  const count = stars.reduce((sum, row) => sum + row.count, 0);
  const average = count ? Math.round((stars.reduce((sum, row) => sum + row._id * row.count, 0) / count) * 10) / 10 : null;
  res.json({ average, count, distribution, reviews });
});

// ---------------------------------------------------------------------------------------
// The guest's review link
// ---------------------------------------------------------------------------------------
const tokenLimit = rateLimit({ name: 'review-link', windowMs: 15 * MINUTE, max: 60 });

const completedBookingFrom = async (token) => {
  const data = readReviewToken(token);
  if (!data || !isId(data.b)) return null;
  return Package.findById(data.b)
    .populate('userId', 'name')
    .populate('stayId', 'name images location')
    .populate('sightseeingIds', 'name images location')
    .populate('sightseeingSchedule.sightseeing', 'name images location');
};

// The stay and experiences of the trip, each once.
const itemsOf = (booking) => {
  const items = [];
  const seen = new Set();
  const add = (itemType, doc) => {
    if (!doc || !doc._id || seen.has(String(doc._id))) return;
    seen.add(String(doc._id));
    items.push({ itemType, item: doc._id, name: doc.name, image: doc.images?.[0], location: doc.location });
  };
  add('stay', booking.stayId);
  for (const entry of booking.sightseeingSchedule || []) add('activity', entry.sightseeing);
  for (const activity of booking.sightseeingIds || []) add('activity', activity);
  return items;
};

const invalidLink = { message: 'This review link is not valid or has expired. Reply to our email and tell us how it went!' };

router.get('/booking/:token', tokenLimit, async (req, res) => {
  const booking = await completedBookingFrom(req.params.token);
  if (!booking) return res.status(404).json(invalidLink);
  if (booking.status !== 'completed') return res.status(400).json({ message: 'You can review your trip once it is complete.' });
  const existing = await Review.find({ booking: booking._id }).lean();
  res.json({
    name: reviewerName(contactOf(booking).name),
    tripDate: booking.checkInDate,
    items: itemsOf(booking).map((entry) => {
      const review = existing.find((r) => r.itemType === entry.itemType && String(r.item) === String(entry.item));
      return {
        ...entry,
        review: review ? { rating: review.rating, text: review.text, travellerType: review.travellerType } : null
      };
    })
  });
});

// Saves the guest's ratings: [{ itemType, item, rating, text, travellerType }]. Sending again
// changes them.
router.post('/booking/:token', tokenLimit, async (req, res) => {
  const booking = await completedBookingFrom(req.params.token);
  if (!booking) return res.status(404).json(invalidLink);
  if (booking.status !== 'completed') return res.status(400).json({ message: 'You can review your trip once it is complete.' });

  const items = itemsOf(booking);
  const input = Array.isArray(req.body.reviews) ? req.body.reviews.slice(0, 20) : [];
  const travellerTypes = Review.TRAVELLER_TYPES;
  const reviews = input
    .filter((r) => r && r.rating !== undefined && r.rating !== null && r.rating !== '')
    .map((r) => {
      const entry = items.find((i) => i.itemType === r.itemType && String(i.item) === String(r.item));
      if (!entry) throw new BookingInputError('You can only review the stay and experiences of this trip.');
      const rating = Number(r.rating);
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new BookingInputError('Choose from 1 to 5 stars.');
      return {
        itemType: entry.itemType,
        item: entry.item,
        rating,
        text: typeof r.text === 'string' ? r.text.trim().slice(0, 1000) : '',
        travellerType: travellerTypes.includes(r.travellerType) ? r.travellerType : ''
      };
    });
  if (!reviews.length) throw new BookingInputError('Give at least one star rating.');

  const name = reviewerName(contactOf(booking).name);
  await Promise.all(reviews.map((review) => Review.updateOne(
    { booking: booking._id, itemType: review.itemType, item: review.item },
    {
      $set: { rating: review.rating, text: review.text, travellerType: review.travellerType, name, tripDate: booking.checkInDate },
      $setOnInsert: { status: 'published' }
    },
    { upsert: true, runValidators: true }
  )));
  res.json({ message: 'Thank you! Your review is published and helps the next travellers.', saved: reviews.length });
});

module.exports = router;
