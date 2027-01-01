const mongoose = require('mongoose');

// A place the virtual guide can suggest near a stay: something to see, somewhere to eat, or a
// thing to do. The team adds these in Admin → Guide Places; the AI only ever picks from this list
// (plus destinations and experiences that have a map position), so it never invents a place.
const CATEGORIES = ['viewpoint', 'waterfall', 'lake_dam', 'park', 'tea_estate', 'heritage', 'restaurant', 'cafe', 'shop', 'activity'];

const guidePlaceSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  category: { type: String, enum: CATEGORIES, required: true },
  area: { type: String, trim: true, maxlength: 120 },
  description: { type: String, required: true, trim: true, maxlength: 600 },
  tip: { type: String, trim: true, maxlength: 300 },
  foodType: { type: String, trim: true, maxlength: 120 },
  priceLevel: { type: String, enum: ['', 'budget', 'mid', 'premium'], default: '' },
  openHours: { type: String, trim: true, maxlength: 120 },
  image: { type: String, trim: true },
  coordinates: {
    type: new mongoose.Schema({ lat: Number, lng: Number }, { _id: false }),
    required: true
  },
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

guidePlaceSchema.statics.CATEGORIES = CATEGORIES;

module.exports = mongoose.model('GuidePlace', guidePlaceSchema);
