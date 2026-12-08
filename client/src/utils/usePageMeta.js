import { useEffect } from 'react';

const SITE = 'Travollet';
const DEFAULT_DESCRIPTION = 'Munnar trips planned by locals: handpicked stays, registered local drivers and sightseeing in one request. No online payment, pay after we confirm.';

const setMeta = (selector, attribute, value) => {
  const tag = document.head.querySelector(selector);
  if (tag) tag.setAttribute(attribute, value);
};

// Sets the browser tab title and the description search engines and link previews read.
const usePageMeta = (title, description = DEFAULT_DESCRIPTION) => {
  useEffect(() => {
    const fullTitle = title ? `${title} | ${SITE} Munnar` : `${SITE} | Munnar trips, stays & local drivers`;
    document.title = fullTitle;
    setMeta('meta[name="description"]', 'content', description);
    setMeta('meta[property="og:title"]', 'content', fullTitle);
    setMeta('meta[property="og:description"]', 'content', description);
  }, [title, description]);
};

export default usePageMeta;
