import { useEffect, useRef, useState } from 'react';
import { Images } from 'lucide-react';
import { handleImageError, optimizedImage, srcSetFor } from '../../utils/images';
import useAutoSlide from '../../utils/useAutoSlide';

const MOST = 5;

// The photos on a room's card: the first few pass by themselves, and can be swiped; tap one to see
// them all.
const RoomPhotos = ({ photos, name, dimmed, onOpen }) => {
  const [at, setAt] = useState(0);
  const trackRef = useRef(null);
  const settled = useRef(0);
  const shown = photos.slice(0, MOST);
  const count = shown.length;
  // The first photo again at the end: the row slides on to it, then starts over without a jump.
  const reel = count > 1 ? [...shown, shown[0]] : shown;

  const placeOf = (el) => Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
  const restart = (el) => el.scrollTo({ left: 0, behavior: 'instant' });

  const { hold, seen } = useAutoSlide(trackRef, () => {
    const el = trackRef.current;
    if (placeOf(el) >= count) restart(el);
    const next = placeOf(el) + 1;
    // On a slow connection it waits for the next photo to arrive.
    if (el.children[next]?.querySelector('img')?.complete) el.scrollTo({ left: next * el.clientWidth, behavior: 'smooth' });
  }, count > 1);

  const moved = (event) => {
    const el = event.currentTarget;
    setAt(placeOf(el) % count);
    window.clearTimeout(settled.current);
    settled.current = window.setTimeout(() => placeOf(el) >= count && restart(el), 150);
  };
  useEffect(() => () => window.clearTimeout(settled.current), []);

  return (
    <div className="group relative h-44 overflow-hidden bg-gray-100 sm:h-48">
      <div
        ref={trackRef}
        onScroll={count > 1 ? moved : undefined}
        onTouchStart={hold}
        onTouchEnd={hold}
        onWheel={(event) => Math.abs(event.deltaX) > Math.abs(event.deltaY) && hold()}
        className="hide-scrollbar flex h-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain"
      >
        {reel.map((src, i) => (
          <button
            key={i < count ? src : 'again'}
            type="button"
            onClick={() => onOpen(i % count)}
            tabIndex={i ? -1 : 0}
            aria-hidden={i > 0 || undefined}
            aria-label={i ? undefined : `See photos of the ${name}`}
            className="block h-full w-full shrink-0 snap-center overflow-hidden"
          >
            <img src={optimizedImage(src, 600)} srcSet={srcSetFor(src, [300, 600, 900]) || undefined} sizes="100vw" alt={i === 0 ? name : ''} loading={seen && i <= at + 1 ? 'eager' : 'lazy'} decoding="async" draggable={false} onError={handleImageError} className={`h-full w-full object-cover transition-transform duration-700 group-hover:scale-105 ${dimmed ? 'grayscale opacity-70' : ''}`} />
          </button>
        ))}
      </div>
      {count > 1 && (
        <>
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/40 to-transparent" />
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center gap-1.5">
            {shown.map((src, i) => <span key={src} className={`h-1.5 rounded-full transition-all duration-300 ${i === at ? 'w-4 bg-white' : 'w-1.5 bg-white/60'}`} />)}
          </div>
          <span className="pointer-events-none absolute bottom-3 right-3 flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-xs font-medium text-white">
            <Images size={13} aria-hidden="true" /> {photos.length}
          </span>
        </>
      )}
    </div>
  );
};

export default RoomPhotos;
