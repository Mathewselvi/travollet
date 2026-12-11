import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Images } from 'lucide-react';
import { hideBrokenImage, optimizedImage } from '../../utils/images';

const SECONDS = 5;
const SWIPE = 45;
const WIDTHS = [900, 1400, 2000];

// The photos of a stay or experience as slides behind the top of its page. They move on by themselves once
// through (until the guest takes over), follow a finger on phones, and open full screen on a tap.
// `children` are the small buttons at the bottom.
const PhotoSlides = ({ photos, title, paused, onOpen, children }) => {
  const count = photos.length;
  // Two photos are shown twice in the loop, so there is always one waiting on each side.
  const reel = count === 2 ? [...photos, ...photos] : photos;
  const size = reel.length;
  // `from` is the slide that just left: it and the current one glide, the rest wait out of sight.
  const [view, setView] = useState({ index: 0, from: -1 });
  const [drag, setDrag] = useState(0);
  const [auto, setAuto] = useState(true);
  const touch = useRef(null);
  const swiped = useRef(false);

  const step = (by) => setView(({ index }) => ({ index: (index + by + size) % size, from: index }));
  const go = (by) => {
    setAuto(false);
    step(by);
  };

  useEffect(() => {
    if (count < 2 || !auto || paused || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const timer = window.setInterval(() => {
      if (!document.hidden) setView(({ index }) => ({ index: (index + 1) % size, from: index }));
    }, SECONDS * 1000);
    // Once through all the photos is enough: nothing keeps moving while the guest reads.
    const stop = window.setTimeout(() => setAuto(false), count * SECONDS * 1000 + 500);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(stop);
    };
  }, [auto, count, paused, size]);

  const touchStart = (event) => {
    swiped.current = false;
    touch.current = count > 1 && event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY, dx: 0, sideways: false } : null;
  };
  const touchMove = (event) => {
    const start = touch.current;
    if (!start) return;
    start.dx = event.touches[0].clientX - start.x;
    if (!start.sideways && Math.abs(start.dx) > 8) start.sideways = Math.abs(start.dx) > Math.abs(event.touches[0].clientY - start.y);
    if (!start.sideways) return;
    swiped.current = true;
    setAuto(false);
    setDrag(start.dx);
  };
  const touchEnd = () => {
    const start = touch.current;
    touch.current = null;
    if (!start?.sideways) return;
    const by = start.dx < 0 ? 1 : -1;
    setDrag(0);
    if (Math.abs(start.dx) > SWIPE) go(by);
    else setView(({ index }) => ({ index, from: (index + by + size) % size }));
  };

  const open = () => {
    if (!swiped.current) onOpen(view.index % count);
    swiped.current = false;
  };
  const arrow = 'hidden h-10 w-10 items-center justify-center rounded-full bg-white/95 text-black shadow-sm transition-colors hover:bg-white lg:flex';

  return (
    <div role="region" aria-roledescription="carousel" aria-label={`Photos of ${title}`} className="absolute inset-0 overflow-hidden bg-[#10241a]">
      <div
        className="absolute inset-0 cursor-pointer touch-pan-y"
        onClick={open}
        onTouchStart={touchStart}
        onTouchMove={touchMove}
        onTouchEnd={touchEnd}
        onTouchCancel={touchEnd}
      >
        {reel.map((src, i) => {
          let place = (i - view.index + size) % size;
          if (place > size / 2) place -= size;
          // Only the photo on show and its two neighbours are loaded.
          if (Math.abs(place) > 1) return null;
          const glides = !drag && (i === view.index || i === view.from);
          return (
            <img
              key={`${src}-${i}`}
              src={optimizedImage(src, 1400)}
              srcSet={WIDTHS.map((width) => `${optimizedImage(src, width)} ${width}w`).join(', ')}
              sizes="100vw"
              alt={place === 0 ? `${title}, photo ${(i % count) + 1} of ${count}` : ''}
              aria-hidden={place !== 0}
              draggable={false}
              decoding="async"
              fetchPriority={i === 0 ? 'high' : 'low'}
              onError={hideBrokenImage}
              className={`absolute inset-0 h-full w-full select-none object-cover ${glides ? 'transition-transform duration-700 ease-out motion-reduce:transition-none' : ''}`}
              style={{ transform: `translateX(calc(${place * 100}% + ${drag}px))` }}
            />
          );
        })}
      </div>

      {/* Darker under the menu bar, and on laptops behind the name. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-black/60 to-transparent" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 hidden bg-gradient-to-r from-black/65 via-black/20 to-transparent lg:block" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 hidden h-1/2 bg-gradient-to-t from-black/45 to-transparent lg:block" />

      <div className="pointer-events-none absolute inset-x-0 bottom-0 pb-4 lg:pb-8">
        <div className="mx-auto flex max-w-7xl items-center gap-2 px-6 [&>*]:pointer-events-auto">
          {count > 1 && (
            <>
              <button type="button" onClick={() => go(-1)} aria-label="Previous photo" className={arrow}><ChevronLeft className="h-5 w-5" aria-hidden="true" /></button>
              <button type="button" onClick={() => go(1)} aria-label="Next photo" className={arrow}><ChevronRight className="h-5 w-5" aria-hidden="true" /></button>
              <button type="button" onClick={open} aria-label={`See all ${count} photos`} className="flex h-10 items-center gap-2 rounded-full bg-black/55 px-4 text-sm font-medium tabular-nums text-white transition-colors hover:bg-black/75">
                <Images className="h-4 w-4" aria-hidden="true" /> {(view.index % count) + 1} / {count}
              </button>
            </>
          )}
          <div className="ml-auto flex gap-2 lg:ml-0">{children}</div>
        </div>
      </div>
    </div>
  );
};

export default PhotoSlides;
