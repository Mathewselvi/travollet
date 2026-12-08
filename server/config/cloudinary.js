const cloudinary = require('cloudinary').v2;

// Images are uploaded straight from the admin's browser to Cloudinary using a short-lived
// signature from GET /api/admin/upload-signature. They never pass through the server, so
// Vercel's 4.5 MB request limit no longer breaks uploads.
cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
});

const UPLOAD_FOLDER = 'travollet_uploads';
const ALLOWED_FORMATS = 'jpg,jpeg,png,webp';

module.exports = { cloudinary, UPLOAD_FOLDER, ALLOWED_FORMATS };
