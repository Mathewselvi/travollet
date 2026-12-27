import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { handleImageError, optimizedImage } from '../../utils/images';

const isHosted = (url) => !url || url.startsWith('/') || url.includes('res.cloudinary.com') || url.includes('travollet.in');

const HOLD = 220; // ms a finger rests on a photo before it lifts, so the page can still be scrolled by touch
const EDGE = 120; // px from the top or bottom of the screen where the page scrolls by itself during a drag
const SPEED = 16; // px per frame it scrolls at the very edge

const moved = (list, from, to) => {
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
};

// The same photo can be added twice: each copy gets its own key, which stays with it as it moves.
const keysOf = (images) => {
  const seen = {};
  return images.map((src) => {
    seen[src] = (seen[src] || 0) + 1;
    return `${src}#${seen[src]}`;
  });
};

// Where the photo at `index` is shown while another is dragged from one place to another: the ones
// in between each step aside by one.
const placeDuring = ({ from, to }, index) => {
  if (index > from && index <= to) return index - 1;
  if (index < from && index >= to) return index + 1;
  return index;
};

// The photos of a form, with Remove and (for a list of photos) their order: drag a photo to its new
// place with a mouse, or press and hold it on a phone. "Make Cover" moves one to the front, and the
// arrow keys move the selected photo.
const PhotoGrid = ({ images, onChange, sortable }) => {
  const listRef = useRef(null);
  const gesture = useRef(null); // the press or drag going on now
  const [drag, setDrag] = useState(null); // { from, to, dx, dy, slots }
  const [news, setNews] = useState('');
  const canSort = sortable && images.length > 1;

  // A drag lasts longer than one render: it ends with the photos as they are then.
  const latest = useRef({ images, onChange });
  useEffect(() => {
    latest.current = { images, onChange };
  });

  const place = (from, to) => {
    if (from === to) return;
    latest.current.onChange(moved(latest.current.images, from, to));
    setNews(to === 0 ? 'This photo is now the cover.' : `Photo moved to place ${to + 1} of ${latest.current.images.length}.`);
  };

  // Once a photo is lifted the finger moves it, not the page. (React's own touch listeners cannot
  // stop the page from scrolling.) Leaving the page in the middle of a drag ends it.
  useEffect(() => {
    const list = listRef.current;
    const hold = (event) => gesture.current?.lifted && event.preventDefault();
    list.addEventListener('touchmove', hold, { passive: false });
    return () => {
      list.removeEventListener('touchmove', hold);
      gesture.current?.stop();
    };
  }, []);

  const press = (event, from) => {
    if (!canSort || gesture.current || event.button !== 0 || event.target.closest('[data-photo-action]')) return;
    const list = listRef.current;
    const tile = event.currentTarget;
    const { pointerId } = event;
    const touch = event.pointerType === 'touch';
    const at = { x: event.clientX, y: event.clientY };
    const start = { ...at };
    // Measured from the list, so the photo stays under the pointer when the page scrolls.
    const inList = () => {
      const box = list.getBoundingClientRect();
      return { x: at.x - box.left, y: at.y - box.top };
    };
    const origin = inList();
    const listeners = new AbortController();
    const on = (type, run) => window.addEventListener(type, run, { signal: listeners.signal });
    let timer = null;
    let frame = null;
    let now = null;

    const stop = () => {
      listeners.abort();
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      gesture.current = null;
    };

    const follow = () => {
      const { x, y } = inList();
      const dx = x - origin.x;
      const dy = y - origin.y;
      const { slots } = now;
      const away = (slot) => Math.hypot(slot.x - slots[from].x - dx, slot.y - slots[from].y - dy);
      const to = slots.reduce((best, slot, index) => (away(slot) < away(slots[best]) ? index : best), 0);
      now = { ...now, to, dx, dy };
      setDrag(now);
    };

    const scroll = () => {
      // Only once the photo is taken towards that edge: one picked up near it stays still at first.
      const up = at.y < start.y - 10 ? EDGE - at.y : 0;
      const down = at.y > start.y + 10 ? at.y - (window.innerHeight - EDGE) : 0;
      const by = Math.min(1, Math.max(up, down, 0) / EDGE) * SPEED;
      if (by > 0) window.scrollBy(0, up > 0 ? -by : by);
      frame = requestAnimationFrame(scroll);
    };

    const lift = () => {
      const tiles = [...list.querySelectorAll('[data-photo]')];
      now = { from, to: from, dx: 0, dy: 0, slots: tiles.map((el) => ({ x: el.offsetLeft, y: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight })) };
      gesture.current.lifted = true;
      try {
        tile.setPointerCapture(pointerId); // keeps the drag going outside the window
      } catch { /* the pointer has just been released */ }
      on('scroll', follow);
      frame = requestAnimationFrame(scroll);
      follow();
    };

    const end = (drop) => {
      stop();
      if (!now) return;
      const { to, dx, dy, slots } = now;
      const target = drop ? to : from;
      // The photo glides from where it was let go into its place.
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const x = slots[from].x + dx - slots[target].x;
        const y = slots[from].y + dy - slots[target].y;
        tile.animate([{ transform: `translate(${x}px, ${y}px) scale(1.04)`, zIndex: 30 }, { transform: 'none', zIndex: 30 }], { duration: 180, easing: 'ease-out' });
      }
      setDrag(null);
      place(from, target);
    };

    const own = (run) => (e) => e.pointerId === pointerId && run(e);
    on('pointermove', own((e) => {
      at.x = e.clientX;
      at.y = e.clientY;
      if (now) return follow();
      const far = Math.hypot(at.x - start.x, at.y - start.y);
      if (touch && far > 10) return stop(); // scrolling the page, not holding a photo
      if (!touch && far > 4) return lift();
      return undefined;
    }));
    on('pointerup', own(() => end(true)));
    on('pointercancel', own(() => end(false)));
    on('keydown', (e) => e.key === 'Escape' && end(false));
    gesture.current = { touch, lifted: false, stop };
    if (touch) timer = setTimeout(lift, HOLD);
  };

  const keyMove = (event, index) => {
    if (!canSort || drag) return;
    const tiles = [...listRef.current.querySelectorAll('[data-photo]')];
    const perRow = tiles.filter((el) => el.offsetTop === tiles[0].offsetTop).length;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -perRow, ArrowDown: perRow }[event.key];
    if (!step) return;
    event.preventDefault();
    if (images[index + step] !== undefined) place(index, index + step);
  };

  const styleOf = (index) => {
    if (!drag) return undefined;
    if (index === drag.from) return { transform: `translate(${drag.dx}px, ${drag.dy}px) scale(1.04)` };
    const from = drag.slots[index];
    const to = drag.slots[placeDuring(drag, index)];
    return from && to ? { transform: `translate(${to.x - from.x}px, ${to.y - from.y}px)` } : undefined;
  };

  const keys = keysOf(images);
  const gap = drag?.slots[drag.to];

  return (
    <>
      {canSort && (
        <p className="mb-3 text-xs text-gray-500">
          <span className="pointer-coarse:hidden">Drag a photo to its new place.</span>
          <span className="hidden pointer-coarse:inline">Press and hold a photo, then drag it to its new place.</span>
        </p>
      )}
      <ul ref={listRef} className="relative grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 mb-4">
        {images.map((src, index) => {
          const held = drag?.from === index;
          const cover = sortable && (drag ? (held ? drag.to : placeDuring(drag, index)) : index) === 0;
          const photo = <img src={optimizedImage(src, 400)} alt={`Photo ${index + 1}`} draggable={false} className="w-full aspect-[4/3] object-cover" onError={handleImageError} />;
          return (
            <li
              key={keys[index]}
              data-photo
              onPointerDown={(event) => press(event, index)}
              onContextMenu={(event) => gesture.current?.touch && event.preventDefault()}
              style={styleOf(index)}
              className={`relative rounded-lg overflow-hidden border border-gray-200 bg-gray-50 ${canSort ? 'select-none [-webkit-touch-callout:none]' : ''} ${held ? 'z-30 cursor-grabbing shadow-2xl ring-2 ring-black' : drag ? 'z-10 transition-transform duration-200' : ''}`}
            >
              {canSort ? (
                <button
                  type="button"
                  onKeyDown={(event) => keyMove(event, index)}
                  aria-label={`Photo ${index + 1} of ${images.length}: drag it, or press the arrow keys, to move it`}
                  className={`block w-full focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-black ${held ? 'cursor-grabbing' : 'cursor-grab'}`}
                >
                  {photo}
                </button>
              ) : photo}
              {cover && <span className="pointer-events-none absolute top-1 left-1 bg-black text-white text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded">Cover</span>}
              {!isHosted(src) && <span className="pointer-events-none absolute top-1 right-1 bg-amber-500 text-white px-1.5 py-0.5 rounded flex items-center gap-1 text-[10px] font-bold" title="Hosted externally — upload it here so it stays reliably."><AlertTriangle size={10} aria-hidden="true" /> External</span>}
              {/* A narrow photo (on a phone) has a cross in place of the word Remove. */}
              <div className={`@container absolute inset-x-0 bottom-0 flex justify-between bg-black/60 text-white text-xs whitespace-nowrap ${held ? 'invisible' : ''}`}>
                {canSort && index > 0 ? (
                  <button type="button" data-photo-action onClick={() => place(index, 0)} className="px-2 py-1 font-bold" aria-label={`Make photo ${index + 1} the cover`}><span className="hidden @min-[116px]:inline">Make </span>Cover</button>
                ) : <span />}
                <button type="button" data-photo-action onClick={() => onChange(images.filter((_, i) => i !== index))} className="px-2 py-1 font-bold" aria-label={`Remove photo ${index + 1}`}>
                  <span className="hidden @min-[156px]:inline">Remove</span>
                  <X size={16} strokeWidth={3} aria-hidden="true" className="@min-[156px]:hidden" />
                </button>
              </div>
            </li>
          );
        })}
        {gap && <li aria-hidden="true" className="absolute rounded-lg border-2 border-dashed border-gray-400 bg-gray-100" style={{ left: gap.x, top: gap.y, width: gap.width, height: gap.height }} />}
      </ul>
      <p className="sr-only" aria-live="polite">{news}</p>
    </>
  );
};

export default PhotoGrid;
