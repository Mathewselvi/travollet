import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { heroVideo } from './images';

const LESS_MOTION = '(prefers-reduced-motion: reduce)';
const watchLessMotion = (onChange) => {
  const list = window.matchMedia?.(LESS_MOTION);
  list?.addEventListener?.('change', onChange);
  return () => list?.removeEventListener?.('change', onChange);
};
const prefersLessMotion = () => Boolean(window.matchMedia?.(LESS_MOTION).matches);

// Data saver is on, or the connection is 2G.
const savingData = () => {
  const connection = navigator.connection;
  return Boolean(connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType || ''));
};

// The home page banner video (Admin → Site Content). It plays muted on a loop over the banner
// photo and fades in once it is really playing. It only starts loading after the photo has, so the
// page appears as quickly as before. Visitors who prefer reduced motion or save data keep the
// photo, as does anyone whose browser will not play it (or while Cloudinary is still preparing a
// new video). It stops while scrolled out of view, and whenever the visitor presses pause.
export default function useHeroVideo(url) {
  const ref = useRef(null);
  const lessMotion = useSyncExternalStore(watchLessMotion, prefersLessMotion);
  const [phone] = useState(() => Boolean(window.matchMedia?.('(max-width: 767.98px)').matches));
  const [photoReady, setPhotoReady] = useState(false);
  const [failed, setFailed] = useState('');
  const [playing, setPlaying] = useState('');
  const [paused, setPaused] = useState(false);

  const src = url && photoReady && !lessMotion && !savingData() ? heroVideo(url, phone) : '';
  const active = Boolean(src) && failed !== src;

  useEffect(() => {
    const video = ref.current;
    if (!active || !video) return undefined;
    // Set here as well: React does not write the muted attribute, and browsers only start a video
    // by themselves when it is muted.
    video.muted = true;
    let onScreen = true;
    const update = () => {
      if (paused || !onScreen) video.pause();
      else video.play()?.catch(() => {}); // refused (e.g. Low Power Mode on an iPhone): the photo stays
    };
    const observer = typeof IntersectionObserver === 'function'
      ? new IntersectionObserver(([entry]) => {
        onScreen = entry.isIntersecting;
        update();
      })
      : null;
    observer?.observe(video);
    update();
    return () => observer?.disconnect();
  }, [active, src, paused]);

  return {
    // Props for the <video>, or null when there is nothing to play.
    video: active ? { ref, src, onPlaying: () => setPlaying(src), onError: () => setFailed(src) } : null,
    // Shown once it has really started; the pause button appears with it.
    shown: active && playing === src,
    paused,
    togglePaused: () => setPaused((value) => !value),
    // For the photo's onLoad and onError.
    photoReady: () => setPhotoReady(true)
  };
}
