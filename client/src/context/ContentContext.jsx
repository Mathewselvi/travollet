import { useCallback, useEffect, useMemo, useState } from 'react';
import { contentAPI } from '../utils/api';
import { ContentContext } from './contexts';

// Older installs stored paths that only work in development; map them to files that exist.
const LEGACY_URLS = {
  '/assets/philosophy.jpg': '/images/about.jpg'
};

const toMap = (items) => Object.fromEntries(items.map((item) => {
  let url = item.imageUrl || '';
  if (url.includes('http://localhost:5001')) url = url.replace('http://localhost:5001', '');
  return [item.key, LEGACY_URLS[url] || url];
}));

// Images the owner can replace in Admin → Site images, keyed like "home_hero_bg".
export const ContentProvider = ({ children }) => {
  const [content, setContent] = useState({});
  const [loading, setLoading] = useState(true);

  const refreshContent = useCallback(async () => {
    try {
      const response = await contentAPI.getAllContent();
      setContent(toMap(response.data));
    } catch {
      // Pages fall back to their built-in images.
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    contentAPI.getAllContent()
      .then((response) => {
        if (active) setContent(toMap(response.data));
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const value = useMemo(() => ({ content, loading, refreshContent }), [content, loading, refreshContent]);
  return <ContentContext.Provider value={value}>{children}</ContentContext.Provider>;
};
