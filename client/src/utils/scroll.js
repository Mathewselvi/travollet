// The smooth-scroll instance (public pages, mouse or trackpad only; otherwise null), so route
// changes can jump to the top.
let smoothScroller = null;
let locks = 0;

export const setSmoothScroller = (instance) => {
  smoothScroller = instance;
  if (instance && locks > 0) instance.stop();
};

export const scrollToTop = () => {
  if (smoothScroller) smoothScroller.scrollTo(0, { immediate: true });
  else window.scrollTo(0, 0);
};

// Glides to an element; offset leaves room for the fixed menu bar at the top.
export const scrollToElement = (element, offset = -90) => {
  if (!element) return;
  if (smoothScroller) {
    smoothScroller.scrollTo(element, { offset });
    return;
  }
  const top = element.getBoundingClientRect().top + window.scrollY + offset;
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: Math.max(0, top), behavior: reduceMotion ? 'auto' : 'smooth' });
};

// Stops the page behind a full-screen layer (menu, intro) from scrolling. Call unlockScroll once
// for every lockScroll.
export const lockScroll = () => {
  locks += 1;
  document.body.style.overflow = 'hidden';
  smoothScroller?.stop();
};

export const unlockScroll = () => {
  locks = Math.max(0, locks - 1);
  if (locks > 0) return;
  document.body.style.overflow = '';
  smoothScroller?.start();
};
