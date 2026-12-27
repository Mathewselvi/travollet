import { useCallback, useEffect, useRef, useState } from 'react';

const SECONDS = 4; // each photo stays this long
const REST = 6; // after someone moves the photos by hand, seconds before they move on again

export const lessMotion = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

/*
 * Makes the photos in `ref` a slide show: `next` is called every few seconds, round and round,
 * while `on`. They wait while the photos are off screen, the tab is in the background, something
 * is open over them, or a keyboard user is on them; with "reduce motion" on they never move.
 * Returns `hold`, to call when someone moves them by hand (they go on a little later), and `seen`:
 * the photos have been on screen, so it is time to load the ones that come next.
 */
export default function useAutoSlide(ref, next, on = true) {
  const step = useRef(next);
  const heldUntil = useRef(0);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    step.current = next;
  });

  useEffect(() => {
    const el = ref.current;
    if (!on || !el || lessMotion() || typeof IntersectionObserver === 'undefined') return undefined;
    let timer = 0;
    const tick = () => {
      const focus = document.activeElement;
      const wait = document.hidden
        || Date.now() < heldUntil.current
        || (document.body.dataset.modal === 'open' && !el.closest('[role="dialog"]'))
        || (focus !== el && el.contains(focus) && focus.matches(':focus-visible'));
      if (!wait) step.current();
    };
    const io = new IntersectionObserver((entries) => {
      const shows = entries[entries.length - 1].intersectionRatio > 0.35;
      window.clearInterval(timer);
      if (!shows) return;
      setSeen(true);
      timer = window.setInterval(tick, SECONDS * 1000);
    }, { threshold: 0.4 });
    io.observe(el);
    return () => {
      io.disconnect();
      window.clearInterval(timer);
    };
  }, [ref, on]);

  const hold = useCallback(() => {
    heldUntil.current = Date.now() + REST * 1000;
  }, []);
  return { hold, seen };
}
