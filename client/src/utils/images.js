// Shown when an item has no photo or a photo fails to load. Served from /public, so it never breaks.
export const PLACEHOLDER_IMAGE = '/images/placeholder.svg';

// Smaller, modern-format versions of Cloudinary and Unsplash photos, sized for where they are
// shown. Saves a lot of data on mobile. Other URLs are returned unchanged.
export const optimizedImage = (url, width = 1200) => {
  if (!url || typeof url !== 'string') return PLACEHOLDER_IMAGE;
  if (url.includes('res.cloudinary.com') && url.includes('/upload/') && !/\/upload\/[^/]*(w_|f_auto)/.test(url)) {
    return url.replace('/upload/', `/upload/f_auto,q_auto,c_limit,w_${width}/`);
  }
  if (url.includes('images.unsplash.com')) {
    try {
      const parsed = new URL(url);
      parsed.searchParams.set('w', String(width));
      parsed.searchParams.set('auto', 'format');
      parsed.searchParams.set('q', '75');
      return parsed.toString();
    } catch {
      return url;
    }
  }
  return url;
};

// Builds a srcset string for Cloudinary and Unsplash URLs so browsers pick the right size.
// Returns '' for other URLs (use as `srcSet={srcSetFor(...) || undefined}` to omit the attr).
export const srcSetFor = (url, widths = [400, 800, 1200]) => {
  if (!url || typeof url !== 'string') return '';
  if (url.includes('res.cloudinary.com') && url.includes('/upload/') && !/\/upload\/[^/]*(w_|f_auto)/.test(url)) {
    return widths.map((w) => `${url.replace('/upload/', `/upload/f_auto,q_auto,c_limit,w_${w}/`)} ${w}w`).join(', ');
  }
  if (url.includes('images.unsplash.com')) {
    try {
      return widths.map((w) => {
        const parsed = new URL(url);
        parsed.searchParams.set('w', String(w));
        parsed.searchParams.set('auto', 'format');
        parsed.searchParams.set('q', '75');
        return `${parsed.toString()} ${w}w`;
      }).join(', ');
    } catch {
      return '';
    }
  }
  return '';
};

// Gets a photo ready before it is shown (the next one of a slide show).
export const preloadImage = (src) => {
  if (src) new Image().src = src;
};

export const firstImage = (item, width) => optimizedImage(item?.images?.find((src) => src && src.trim()) || item?.image, width);

// onError handler for <img>: swap to the placeholder once.
export const handleImageError = (event) => {
  const img = event.currentTarget;
  if (img.dataset.fallback) return;
  img.dataset.fallback = '1';
  img.src = PLACEHOLDER_IMAGE;
};

// For large banner photos: if one fails to load, hide it so the dark background behind it shows
// (a "photo coming soon" picture would sit behind the headline).
export const hideBrokenImage = (event) => {
  event.currentTarget.style.visibility = 'hidden';
};

// The home page banner video at one of the two sizes Cloudinary made when it was uploaded
// (VIDEO_EAGER in server/config/cloudinary.js, which must list the same ones): full HD, or 720p
// for phones. MP4 without sound.
export const heroVideo = (url, phone = false) => {
  if (typeof url !== 'string' || !url.includes('res.cloudinary.com') || !url.includes('/video/upload/')) return url;
  const size = `ac_none,c_limit,q_auto,vc_auto,w_${phone ? 1280 : 1920}`;
  return url.replace('/video/upload/', `/video/upload/${size}/`).replace(/\.\w+$/, '.mp4');
};
