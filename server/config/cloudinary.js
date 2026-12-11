const cloudinary = require('cloudinary').v2;

// Images are uploaded straight from the admin's browser to Cloudinary using a short-lived
// signature from GET /api/admin/upload-signature. They never pass through the server, so
// Vercel's 4.5 MB request limit no longer breaks uploads. A pasted image URL goes the same way:
// Cloudinary copies that picture into our storage.
cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
});

const UPLOAD_FOLDER = 'travollet_uploads';
const ALLOWED_FORMATS = 'jpg,jpeg,png,webp,avif';

// The home page banner video (GET /api/admin/upload-signature?kind=video). Cloudinary's free plan
// only converts videos under 40 MB on request, so the two sizes the website plays are made in the
// background straight after the upload instead: a full HD one for laptops and a 720p one for
// phones, both MP4 without sound. The website asks for exactly these (heroVideo in
// client/src/utils/images.js), so the two lists must stay the same.
const VIDEO_FORMATS = 'mp4,mov,webm,m4v';
const HERO_VIDEO_WIDTHS = [1920, 1280];
const VIDEO_EAGER = cloudinary.utils.build_eager(HERO_VIDEO_WIDTHS.map((width) => ({
    audio_codec: 'none', crop: 'limit', quality: 'auto', video_codec: 'auto', width, format: 'mp4'
})));

module.exports = { cloudinary, UPLOAD_FOLDER, ALLOWED_FORMATS, VIDEO_FORMATS, VIDEO_EAGER };
