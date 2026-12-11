const express = require('express');
const mongoose = require('mongoose');
const Gallery = require('../models/Gallery');
const { adminAuth } = require('../middleware/auth');
const { cloudinary } = require('../config/cloudinary');

const router = express.Router();

const isImageUrl = (url) => typeof url === 'string' && /^https:\/\/\S+$/i.test(url.trim());

// The admin's browser puts the files (or pasted image links) in Cloudinary first, then sends us
// the results:
// { images: [{ imageUrl, publicId }], caption }.
router.post('/', adminAuth, async (req, res) => {
    const images = Array.isArray(req.body.images) ? req.body.images.slice(0, 30) : [];
    const valid = images.filter((img) => isImageUrl(img?.imageUrl));
    if (!valid.length) {
        return res.status(400).json({ message: 'No images to add' });
    }

    const caption = typeof req.body.caption === 'string' ? req.body.caption.trim().slice(0, 200) : '';
    const saved = await Gallery.insertMany(valid.map((img) => ({
        imageUrl: img.imageUrl.trim(),
        publicId: typeof img.publicId === 'string' ? img.publicId : undefined,
        caption,
        uploadedBy: req.user._id
    })));

    res.status(201).json({ message: `${saved.length} image(s) added`, images: saved });
});


router.get('/', async (req, res) => {
    const images = await Gallery.find().sort({ createdAt: -1 }).limit(200);
    res.json(images);
});


router.delete('/:id', adminAuth, async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(404).json({ message: 'Image not found' });
    }
    const image = await Gallery.findById(req.params.id);
    if (!image) {
        return res.status(404).json({ message: 'Image not found' });
    }

    if (image.publicId) {
        try {
            await cloudinary.uploader.destroy(image.publicId);
        } catch (err) {
            console.warn(`Failed to delete from Cloudinary: ${err.message}`);
        }
    }

    await image.deleteOne();
    res.json({ message: 'Image deleted' });
});

module.exports = router;
