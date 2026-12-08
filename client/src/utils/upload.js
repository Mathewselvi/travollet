import { adminAPI } from './api';

const MAX_BYTES = 10 * 1024 * 1024; // Cloudinary's free plan limit per image
const MAX_SIDE = 2400;

// Large phone photos are scaled down in the browser first: faster uploads on mobile data.
const shrinkIfLarge = async (file) => {
  if (!file.type.startsWith('image/') || typeof createImageBitmap !== 'function') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 3 * 1024 * 1024) {
      bitmap.close();
      return file;
    }
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' }) : file;
  } catch {
    return file;
  }
};

// The file plus every setting the server signed, exactly as signed.
const NOT_SIGNED = ['signature', 'apiKey', 'cloudName'];
const signedForm = (file, signed) => {
  const form = new FormData();
  form.append('file', file);
  form.append('api_key', signed.apiKey);
  form.append('signature', signed.signature);
  Object.entries(signed).forEach(([key, value]) => {
    if (!NOT_SIGNED.includes(key)) form.append(key, value);
  });
  return form;
};

// Uploads image files straight from the browser to Cloudinary (never through our server, so
// there is no size limit from Vercel). Resolves to [{ imageUrl, publicId }].
export const uploadImages = async (fileList, onProgress) => {
  const files = Array.from(fileList || []);
  if (!files.length) return [];

  const allowed = ['image/jpeg', 'image/png', 'image/webp'];
  const bad = files.find((f) => !allowed.includes(f.type));
  if (bad) throw new Error(`${bad.name} is not a JPG, PNG or WEBP image.`);

  const { data: signed } = await adminAPI.getUploadSignature();
  const results = [];
  for (let i = 0; i < files.length; i += 1) {
    onProgress?.(i, files.length);
    const file = await shrinkIfLarge(files[i]);
    if (file.size > MAX_BYTES) throw new Error(`${files[i].name} is larger than 10 MB.`);

    const response = await fetch(`https://api.cloudinary.com/v1_1/${signed.cloudName}/image/upload`, { method: 'POST', body: signedForm(file, signed) });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error?.message || `Upload failed for ${files[i].name}.`);
    results.push({ imageUrl: body.secure_url, publicId: body.public_id });
  }
  onProgress?.(files.length, files.length);
  return results;
};

const VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm', 'video/x-m4v'];
const MAX_VIDEO_BYTES = 100 * 1024 * 1024; // Cloudinary's free plan limit per video

// Uploads the home page banner video straight from the browser to Cloudinary, which then makes the
// sizes the website plays. A video can take minutes on a slow connection, so onProgress gets the
// share sent so far (0 to 1). Resolves to { videoUrl, publicId }.
export const uploadVideo = async (file, onProgress) => {
  if (!VIDEO_TYPES.includes(file.type) && !/\.(mp4|mov|webm|m4v)$/i.test(file.name)) {
    throw new Error(`${file.name} is not an MP4, MOV or WEBM video.`);
  }
  if (file.size > MAX_VIDEO_BYTES) throw new Error(`${file.name} is larger than 100 MB. Please export a shorter or smaller video.`);

  const { data: signed } = await adminAPI.getUploadSignature('video');
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', `https://api.cloudinary.com/v1_1/${signed.cloudName}/video/upload`);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(event.loaded / event.total);
    };
    request.onload = () => {
      let body = {};
      try {
        body = JSON.parse(request.responseText);
      } catch {
        // not JSON: reported below
      }
      if (request.status >= 200 && request.status < 300 && body.secure_url) resolve({ videoUrl: body.secure_url, publicId: body.public_id });
      else reject(new Error(body.error?.message || `Upload failed for ${file.name}.`));
    };
    request.onerror = () => reject(new Error('The upload stopped. Please check the internet connection and try again.'));
    request.send(signedForm(file, signed));
  });
};
