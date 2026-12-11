const mongoose = require('mongoose');
const Review = require('../models/Review');

// Average rating and number of published reviews per item: Map id → { rating, count }.
const ratingsFor = async (itemType, ids) => {
  const objectIds = ids.filter((id) => mongoose.isValidObjectId(String(id))).map((id) => new mongoose.Types.ObjectId(String(id)));
  if (!objectIds.length) return new Map();
  const rows = await Review.aggregate([
    { $match: { itemType, item: { $in: objectIds }, status: 'published' } },
    { $group: { _id: '$item', rating: { $avg: '$rating' }, count: { $sum: 1 } } }
  ]);
  return new Map(rows.map((row) => [String(row._id), { rating: Math.round(row.rating * 10) / 10, count: row.count }]));
};

// Adds `rating` and `reviewCount` to listed stays or experiences.
const withRatings = async (itemType, items) => {
  const ratings = await ratingsFor(itemType, items.map((item) => item._id));
  return items.map((item) => {
    const found = ratings.get(String(item._id));
    return found ? { ...item, rating: found.rating, reviewCount: found.count } : item;
  });
};

// "Asha K." from "Asha Kurian": first name and the initial of the last.
const reviewerName = (fullName) => {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Guest';
  const first = parts[0].slice(0, 30);
  return parts.length > 1 ? `${first} ${parts[parts.length - 1][0].toUpperCase()}.` : first;
};

module.exports = { ratingsFor, withRatings, reviewerName };
