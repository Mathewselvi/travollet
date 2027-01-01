import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

const SITE = 'Travollet';
const SITE_URL = 'https://travollet.in';
const DEFAULT_DESCRIPTION = 'Plan your Munnar trip with locals: stays we have visited ourselves, jeep safaris, bike and scooter rentals and pickups. Send one request, pay after we confirm.';
const HOME_TITLE = 'Munnar Trips: Stays, Jeep Safaris & Bike Rentals | Travollet';
const DEFAULT_OG_IMAGE = `${SITE_URL}/images/og-default.jpg`;

// Pages that should not appear in Google search results.
const NOINDEX_PATHS = [
  /^\/login$/,
  /^\/register$/,
  /^\/forgot-password$/,
  /^\/reset-password/,
  /^\/verify-email/,
  /^\/booking-success/,
  /^\/dashboard$/,
  /^\/profile$/,
  /^\/admin/,
  /^\/owner/,
  /^\/search$/,
  /^\/404$/
];

const setMeta = (selector, attribute, value) => {
  const tag = document.head.querySelector(selector);
  if (tag) tag.setAttribute(attribute, value);
};

const ensureMeta = (selector, attrs) => {
  let tag = document.head.querySelector(selector);
  if (!tag) {
    tag = document.createElement('meta');
    Object.entries(attrs).forEach(([k, v]) => tag.setAttribute(k, v));
    document.head.appendChild(tag);
  }
  return tag;
};

// Sets the browser tab title, description, canonical URL, og:url, og:image and twitter:card.
// Pass `image` for pages with a main photo (stay cover, destination photo, etc.).
// Pages that should not appear in Google receive a noindex meta tag.
const usePageMeta = (title, description = DEFAULT_DESCRIPTION, image = null) => {
  const { pathname } = useLocation();

  useEffect(() => {
    const fullTitle = title ? `${title} | ${SITE} Munnar` : HOME_TITLE;

    // Canonical: no trailing slash except home; strip query string.
    const cleanPath = pathname === '/' ? '/' : pathname.replace(/\/$/, '');
    const canonical = `${SITE_URL}${cleanPath}`;

    const ogImage = image || DEFAULT_OG_IMAGE;

    document.title = fullTitle;
    setMeta('meta[name="description"]', 'content', description);
    setMeta('meta[property="og:title"]', 'content', fullTitle);
    setMeta('meta[property="og:description"]', 'content', description);
    setMeta('meta[property="og:url"]', 'content', canonical);
    setMeta('meta[property="og:image"]', 'content', ogImage);
    setMeta('meta[name="twitter:card"]', 'content', 'summary_large_image');

    // Canonical link tag.
    let link = document.head.querySelector('link[rel="canonical"]');
    if (!link) {
      link = document.createElement('link');
      link.setAttribute('rel', 'canonical');
      document.head.appendChild(link);
    }
    link.setAttribute('href', canonical);

    // noindex for private/non-indexable pages.
    const noindex = NOINDEX_PATHS.some((pattern) => pattern.test(pathname));
    let robotsTag = document.head.querySelector('meta[name="robots"]');
    if (noindex) {
      if (!robotsTag) {
        robotsTag = ensureMeta('meta[name="robots"]', { name: 'robots', content: 'noindex' });
      } else {
        robotsTag.setAttribute('content', 'noindex');
      }
    } else if (robotsTag) {
      robotsTag.remove();
    }
  }, [title, description, image, pathname]);
};

export default usePageMeta;
