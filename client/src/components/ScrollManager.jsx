import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import Lenis from 'lenis';
import { scrollToTop, setSmoothScroller } from '../utils/scroll';
import { trackPageView } from '../utils/analytics';

const matches = (query) => Boolean(window.matchMedia?.(query).matches);

// Smooth wheel scrolling on the public site, and a jump to the top of the page on every route
// change. The glide is only for a mouse wheel or trackpad: phones and tablets keep their own
// touch scrolling, which already has momentum and keeps moving even while the page is busy.
// Not in admin, and not for people who prefer reduced motion.
const ScrollManager = () => {
  const { pathname } = useLocation();
  const isAdmin = pathname.startsWith('/admin');

  useEffect(() => {
    if (isAdmin || matches('(prefers-reduced-motion: reduce)') || !matches('(hover: hover) and (pointer: fine)')) return undefined;

    // Each frame covers a tenth of the distance left: the page follows the wheel closely and
    // settles softly. (A fixed 1.2-second glide after every wheel tick felt like lag on trackpads.)
    const lenis = new Lenis({ lerp: 0.1, smoothWheel: true });
    setSmoothScroller(lenis);
    let frame = requestAnimationFrame(function raf(time) {
      lenis.raf(time);
      frame = requestAnimationFrame(raf);
    });
    return () => {
      cancelAnimationFrame(frame);
      setSmoothScroller(null);
      lenis.destroy();
    };
  }, [isAdmin]);

  useEffect(() => {
    scrollToTop();
    trackPageView(pathname);
  }, [pathname]);

  return null;
};

export default ScrollManager;
