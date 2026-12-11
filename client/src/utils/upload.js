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

// Sends one picture (a file, or the address of a picture on the internet, which Cloudinary then
// copies). Resolves to { imageUrl, publicId }.
const sendImage = async (file, signed, name) => {
  const response = await fetch(`https://api.cloudinary.com/v1_1/${signed.cloudName}/image/upload`, { method: 'POST', body: signedForm(file, signed) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error?.message || `Upload failed for ${name}.`);
  return { imageUrl: body.secure_url, publicId: body.public_id };
};

// How many pictures are on their way, so a form is not saved without them.
let running = 0;
export const imagesUploading = () => running > 0;
const whileRunning = async (work) => {
  running += 1;
  try {
    return await work();
  } finally {
    running -= 1;
  }
};

// Uploads image files straight from the browser to Cloudinary (never through our server, so
// there is no size limit from Vercel). Resolves to [{ imageUrl, publicId }].
export const uploadImages = (fileList, onProgress) => whileRunning(async () => {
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

    results.push(await sendImage(file, signed, files[i].name));
  }
  onProgress?.(files.length, files.length);
  return results;
});

export const MAX_LINKS = 20;

// The address of the picture itself, from what people paste: a picture's address, a Google Drive
// or Dropbox share link, a Google Images result, or the picture as text ("data:image…", which
// Google Images gives for its small previews). '' when it is none of these.
const pictureAddress = (pasted) => {
  const text = pasted.trim();
  if (/^data:image\/(jpe?g|png|webp|avif);base64,/i.test(text)) return text;
  let url;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return '';
  }
  if (!url.hostname.includes('.')) return '';
  if (url.hostname === 'drive.google.com') {
    const id = (/\/file\/d\/([\w-]+)/.exec(url.pathname) || [])[1] || url.searchParams.get('id');
    return id ? `https://lh3.googleusercontent.com/d/${id}=w2400` : '';
  }
  if (/^(www\.)?google\./.test(url.hostname)) return url.searchParams.get('imgurl') || '';
  if (/(^|\.)dropbox\.com$/.test(url.hostname)) {
    url.searchParams.delete('dl');
    url.searchParams.set('raw', '1');
  }
  return url.href;
};

// Whether the address really shows a picture here, on our website.
const showsPicture = (address) => new Promise((resolve) => {
  const image = new Image();
  const timer = setTimeout(() => resolve(false), 15000);
  const finish = (ok) => () => {
    clearTimeout(timer);
    resolve(ok);
  };
  image.onload = finish(true);
  image.onerror = finish(false);
  image.src = address;
});

// Copies the picture into our own storage, so it stays when the other website removes it. When
// that website does not let us copy it but the picture shows, its address is used as it is
// (`linked`). Resolves to { imageUrl, publicId, linked }, or null when it is not a picture.
const addLink = async (pasted, signed) => {
  const address = pictureAddress(pasted);
  if (!address) return null;
  if (signed && !address.startsWith(`https://res.cloudinary.com/${signed.cloudName}/`)) {
    try {
      return await sendImage(address, signed, 'the link');
    } catch (error) {
      if (/too large/i.test(error.message)) return null;
    }
  }
  if (!address.startsWith('https://') || !await showsPicture(address)) return null;
  return { imageUrl: address, linked: !signed || !address.startsWith(`https://res.cloudinary.com/${signed.cloudName}/`) };
};

// Adds pictures from their addresses, one per line. Resolves to { images, failed } (`failed` is
// the links that are not pictures).
export const addImageLinks = (text) => whileRunning(async () => {
  const links = String(text || '').split(/\s+/).filter(Boolean);
  if (!links.length) throw new Error('Paste an image URL first.');
  if (links.length > MAX_LINKS) throw new Error(`Please add up to ${MAX_LINKS} links at a time.`);
  // Without our storage the pictures are shown from their own website.
  const signed = await adminAPI.getUploadSignature().then((r) => r.data).catch(() => null);
  const images = [];
  const failed = [];
  for (const link of links) {
    const image = await addLink(link, signed);
    if (image) images.push(image);
    else failed.push(link);
  }
  return { images, failed };
});

// What to tell the admin about links that are not pictures.
export const linkProblem = (failed) => `${failed.length === 1 ? 'That link does not open a picture' : `${failed.length} of the links do not open a picture`}, or it is larger than 10 MB. Press and hold the photo (or right-click it), choose "Copy image address" and paste that.`;
export const LINKED_NOTE = 'Added, but the other website did not let us keep a copy. If they remove the photo, it disappears from your website too.';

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
