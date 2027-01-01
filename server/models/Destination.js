const mongoose = require('mongoose');

const destinationSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        trim: true
    },
    description: {
        type: String,
        required: true
    },
    location: {
        type: String,
        required: true
    },
    type: {
        type: String,
        enum: ['Popular Spot', 'Hidden Gem', 'Must Visit', 'Nature', 'Adventure'],
        default: 'Popular Spot'
    },
    images: [{
        type: String,
        required: true
    }],
    bestTimeToVisit: {
        type: String
    },
    // Map position, so the virtual guide can suggest this place to guests staying nearby.
    coordinates: {
        type: new mongoose.Schema({ lat: Number, lng: Number }, { _id: false })
    },
    isActive: {
        type: Boolean,
        default: true
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

module.exports = mongoose.model('Destination', destinationSchema);
