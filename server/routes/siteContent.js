const express = require('express');
const SiteContent = require('../models/SiteContent');
const { adminAuth } = require('../middleware/auth');
const { cloudinary, UPLOAD_FOLDER } = require('../config/cloudinary');

const router = express.Router();

// Images the admin can replace in Admin → Site images. The website uses its own fallback
// image for any slot that has not been created yet.
const DEFAULTS = [
    { key: 'home_hero_bg', label: 'Home: main banner', section: 'Home Page', imageUrl: 'https://images.unsplash.com/photo-1580818135730-ebd11086660b?q=80&w=1920&auto=format&fit=crop' },
    { key: 'home_service_stays', label: 'Home: Stays card (also the Stays page banner)', section: 'Home Page', imageUrl: 'https://images.unsplash.com/photo-1578683010236-d716f9a3f461?q=80&w=1200&auto=format&fit=crop' },
    { key: 'home_service_jeep', label: 'Home: Jeep Safaris card', section: 'Home Page', imageUrl: 'https://images.unsplash.com/photo-1652885363231-b0cb27a13197?q=80&w=1200&auto=format&fit=crop' },
    { key: 'home_service_packages', label: 'Home: Packages card', section: 'Home Page', imageUrl: 'https://images.unsplash.com/photo-1637066742971-726bee8d9f56?q=80&w=1200&auto=format&fit=crop' },
    { key: 'home_service_bikes', label: 'Home: Bike Rentals card (also the Bikes & Vehicles page banner)', section: 'Home Page', imageUrl: 'https://images.unsplash.com/photo-1689600615622-0e6aa9f1a949?q=80&w=1200&auto=format&fit=crop' },
    { key: 'home_category_basic', label: 'Home: Budget stays card', section: 'Home Page', imageUrl: 'https://images.unsplash.com/photo-1629813538702-64c925934e19?q=80&w=1200&auto=format&fit=crop' },
    { key: 'home_category_premium', label: 'Home: Comfort stays card', section: 'Home Page', imageUrl: 'https://images.unsplash.com/photo-1686376351261-7a1d6e6e2939?q=80&w=1200&auto=format&fit=crop' },
    { key: 'home_category_luxury', label: 'Home: Luxury stays card', section: 'Home Page', imageUrl: 'https://images.unsplash.com/photo-1663597676642-6a3d7afdbff3?q=80&w=1200&auto=format&fit=crop' },
    { key: 'home_philosophy_bg', label: 'Home: about us photo', section: 'Home Page', imageUrl: '/images/about.jpg' },
    // The welcome intro new visitors see on their first visit: one photo per step, Munnar places
    // and our own stays. Without a slot the intro picks stay and place photos by itself.
    { key: 'intro_photo_1', label: 'Welcome intro: step 1 (Welcome)', section: 'Welcome Intro', imageUrl: 'https://pbs.twimg.com/media/GGoBtAYWIAAXzGg.jpg' },
    { key: 'intro_photo_2', label: 'Welcome intro: step 2 (Explore)', section: 'Welcome Intro', imageUrl: 'https://res.cloudinary.com/dpxi5zo0a/image/upload/v1797584122/travollet_uploads/vaoglomiixeqz1o40dv0.jpg' },
    { key: 'intro_photo_3', label: 'Welcome intro: step 3 (Experiences)', section: 'Welcome Intro', imageUrl: 'https://www.keralahydeltourism.com/images/news/Sun_moon_valley.jpg' },
    { key: 'intro_photo_4', label: 'Welcome intro: step 4 (Plan your trip)', section: 'Welcome Intro', imageUrl: 'https://res.cloudinary.com/dpxi5zo0a/image/upload/v1797240677/travollet_uploads/belokdbi8ioki0jznc6h.webp' },
    { key: 'intro_photo_5', label: 'Welcome intro: step 5 (Booking)', section: 'Welcome Intro', imageUrl: 'https://res.cloudinary.com/dpxi5zo0a/image/upload/v1797321142/travollet_uploads/x3rkalguqk5lhy81uoc1.jpg' },
    { key: 'intro_photo_6', label: 'Welcome intro: step 6 (Your journey)', section: 'Welcome Intro', imageUrl: 'https://res.cloudinary.com/dpxi5zo0a/image/upload/v1797584137/travollet_uploads/kh7vggyjaqk7fgrpzeib.jpg' },
    { key: 'login_hero_bg', label: 'Login page photo', section: 'Account Pages', imageUrl: 'https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?auto=format&fit=crop&w=1400&q=80' },
    { key: 'register_hero_bg', label: 'Sign-up page photo', section: 'Account Pages', imageUrl: 'https://images.unsplash.com/photo-1571003123894-1f0594d2b5d9?auto=format&fit=crop&w=1400&q=80' },
    { key: 'destinations_hero_bg', label: 'Destinations banner', section: 'Main Pages', imageUrl: 'https://images.unsplash.com/photo-1542224566-6e85f2e6772f?auto=format&fit=crop&w=1920&q=80' },
    { key: 'packages_hero_bg', label: 'Packages banner', section: 'Main Pages', imageUrl: 'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?auto=format&fit=crop&w=1920&q=80' },
    { key: 'customize_hero_bg', label: 'Plan-your-trip banner', section: 'Main Pages', imageUrl: 'https://images.unsplash.com/photo-1637066742971-726bee8d9f56?q=80&w=1920&auto=format&fit=crop' },
    { key: 'experiences_hero_bg', label: 'Experiences banner', section: 'Main Pages', imageUrl: 'https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?q=80&w=1920&auto=format&fit=crop' },
    { key: 'gallery_hero_bg', label: 'Gallery banner', section: 'Main Pages', imageUrl: 'https://images.unsplash.com/photo-1500835556837-99ac94a94552?q=80&w=1920&auto=format&fit=crop' },
    { key: 'about_hero_bg', label: 'About us banner', section: 'Main Pages', imageUrl: 'https://images.unsplash.com/photo-1593693411515-c20261bcad6e?q=80&w=1920&auto=format&fit=crop' },
    { key: 'contact_hero_bg', label: 'Contact banner', section: 'Main Pages', imageUrl: 'https://images.unsplash.com/photo-1506461883276-594a12b11cf3?q=80&w=1920&auto=format&fit=crop' },
    { key: 'category_basic_hero', label: 'Budget stays banner', section: 'Stays by Budget', imageUrl: 'https://images.unsplash.com/photo-1596394516093-501ba68a0ba6?auto=format&fit=crop&w=1920&q=80' },
    { key: 'category_premium_hero', label: 'Comfort stays banner', section: 'Stays by Budget', imageUrl: 'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=1920&q=80' },
    { key: 'category_luxury_hero', label: 'Luxury stays banner', section: 'Stays by Budget', imageUrl: 'https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?auto=format&fit=crop&w=1920&q=80' }
];

// Optional videos, kept in the same collection (the address is stored in imageUrl). There is no
// default: without one the page shows its photo, and the admin can remove the video again.
const VIDEOS = [
    { key: 'home_hero_video', label: 'Home: main banner video', section: 'Home Page' }
];

const isImageUrl = (url) => typeof url === 'string' && (/^https:\/\/\S+$/i.test(url) || /^\/images\/[\w./-]+$/.test(url));

// Only videos uploaded to Cloudinary: the website's security rules let videos play from there alone.
const CLOUDINARY_VIDEO = /^https:\/\/res\.cloudinary\.com\/([\w-]+)\/video\/upload\/(?:v\d+\/)?([\w./-]+)\.(?:mp4|mov|webm|m4v)$/i;

// Deletes a replaced or removed video from Cloudinary (videos are big). Only our own uploads.
const deleteVideo = async (url) => {
    const [, cloud, publicId] = CLOUDINARY_VIDEO.exec(url || '') || [];
    if (!publicId || cloud !== process.env.CLOUDINARY_CLOUD_NAME || !publicId.startsWith(`${UPLOAD_FOLDER}/`)) return;
    try {
        await cloudinary.uploader.destroy(publicId, { resource_type: 'video', invalidate: true });
    } catch (err) {
        console.warn(`Failed to delete the old video from Cloudinary: ${err.message}`);
    }
};


router.get('/', async (req, res) => {
    const content = await SiteContent.find({}).sort({ section: 1, label: 1 });
    res.json(content);
});


// Body: { imageUrl } — the admin's browser has already put the file or the pasted link's picture
// in Cloudinary.
router.put('/:key', adminAuth, async (req, res) => {
    const imageUrl = typeof req.body.imageUrl === 'string' ? req.body.imageUrl.trim() : '';
    const video = VIDEOS.find((item) => item.key === req.params.key);
    if (video ? !CLOUDINARY_VIDEO.test(imageUrl) : !isImageUrl(imageUrl)) {
        return res.status(400).json({ message: video ? 'Please upload a video first.' : 'Please upload an image or paste an image URL first.' });
    }

    let content = await SiteContent.findOne({ key: req.params.key });
    if (!content) {
        const known = video || DEFAULTS.find((item) => item.key === req.params.key);
        if (!known) return res.status(404).json({ message: 'Unknown image slot' });
        content = new SiteContent(known);
    }
    const previous = content.imageUrl;
    content.imageUrl = imageUrl;
    content.updatedAt = Date.now();
    await content.save();
    if (video && previous && previous !== imageUrl) await deleteVideo(previous);

    res.json(content);
});


// Removes a video, so the page shows its photo again. Photos can only be replaced.
router.delete('/:key', adminAuth, async (req, res) => {
    if (!VIDEOS.some((item) => item.key === req.params.key)) {
        return res.status(400).json({ message: 'Only a video can be removed. Upload a new photo to replace an image.' });
    }
    const content = await SiteContent.findOneAndDelete({ key: req.params.key });
    if (!content) return res.status(404).json({ message: 'There is no video to remove.' });
    await deleteVideo(content.imageUrl);
    res.json({ message: 'Video removed' });
});


// Creates any image slots that don't exist yet (existing images are kept).
router.post('/initialize', adminAuth, async (req, res) => {
    let created = 0;
    for (const item of DEFAULTS) {
        const result = await SiteContent.updateOne({ key: item.key }, { $setOnInsert: item }, { upsert: true });
        if (result.upsertedCount) created += 1;
    }
    // Older installs pointed this slot at a path that does not exist in production builds.
    await SiteContent.updateOne({ key: 'home_philosophy_bg', imageUrl: '/assets/philosophy.jpg' }, { imageUrl: '/images/about.jpg' });
    res.json({ message: created ? `Added ${created} image slot(s).` : 'All image slots already exist.' });
});

module.exports = router;
