const mongoose = require('mongoose');

const tourPackageSchema = new mongoose.Schema({
    title: {
        type: String,
        required: true,
        trim: true
    },
    description: {
        type: String,
        required: true
    },
    // Price per person for the whole package.
    price: {
        type: Number,
        required: true,
        min: 0
    },
    // Optional: what the whole package costs us per person. When empty, the cost is added up
    // from the stay, vehicle and experiences. Only admins see it (select: false).
    costPerPerson: {
        type: Number,
        min: 0,
        select: false
    },
    image: {
        type: String,
        required: true
    },
    stayId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Stay',
        required: false
    },
    transportationId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Transportation',
        required: false
    },
    sightseeingIds: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Sightseeing'
    }],
    destinations: [{
        type: String,
        trim: true
    }],
    duration: {
        days: {
            type: Number,
            required: true,
            min: 1
        },
        nights: {
            type: Number,
            required: true,
            min: 0
        }
    },
    // Day-by-day plan shown on the package page.
    itinerary: [{
        _id: false,
        day: { type: Number, min: 1 },
        title: { type: String, trim: true },
        description: { type: String, trim: true }
    }],
    inclusions: [{
        type: String,
        trim: true
    }],
    exclusions: [{
        type: String,
        trim: true
    }],
    // Lets the home-page planner suggest the right trips.
    suitableFor: [{
        type: String,
        enum: ['couple', 'family', 'friends', 'solo']
    }],
    isActive: {
        type: Boolean,
        default: true
    }
}, {
    timestamps: true
});

module.exports = mongoose.model('TourPackage', tourPackageSchema);
