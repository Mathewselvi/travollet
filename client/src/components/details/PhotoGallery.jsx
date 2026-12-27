import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import SlideShowButton from '../common/SlideShowButton';
import { handleImageError, optimizedImage, preloadImage } from '../../utils/images';
import { lockScroll, unlockScroll } from '../../utils/scroll';
import useAutoSlide, { lessMotion } from '../../utils/useAutoSlide';

// All the photos of a stay, one at a time over the whole screen. They move on by themselves (with a
// button to pause); arrows, the arrow keys or a swipe move between them, and the thumbnails jump to one.
const PhotoGallery = ({ photos, start = 0, title, onClose }) => {
  const count = photos.length;
  const [index, setIndex] = useState(() => Math.min(Math.max(0, start), count - 1));
  const dialogRef = useRef(null);
  const thumbsRef = useRef(null);
  const photoRef = useRef(null);
  const touchX = useRef(null);
  const canPlay = count > 1 && !lessMotion();
  const [playing, setPlaying] = useState(canPlay);
  const { hold } = useAutoSlide(photoRef, () => setIndex((i) => (i + 1) % count), playing);
  const show = (next) => {
    hold();
    setIndex(next);
  };
  const go = (by) => show((i) => (i + by + count) % count);

  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const opener = document.activeElement;
    dialogRef.current?.focus();
    const onKey = (event) => {
      if (event.key === 'Escape') closeRef.current();
      const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!by) return;
      hold();
      setIndex((i) => (i + by + count) % count);
    };
    window.addEventListener('keydown', onKey);
    document.body.dataset.modal = 'open';
    lockScroll();
    return () => {
      window.removeEventListener('keydown', onKey);
      delete document.body.dataset.modal;
      unlockScroll();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [count, hold]);

  // Keep the current thumbnail in sight, and have the next photo ready.
  useEffect(() => {
    thumbsRef.current?.children[index]?.scrollIntoView({ block: 'nearest', inline: 'center' });
    if (count > 1) preloadImage(optimizedImage(photos[(index + 1) % count], 1600));
  }, [index, count, photos]);

  const swipeEnd = (event) => {
    if (touchX.current === null) return;
    const moved = event.changedTouches[0].clientX - touchX.current;
    touchX.current = null;
    if (Math.abs(moved) > 40) go(moved < 0 ? 1 : -1);
  };

  const arrow = 'absolute top-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/25';

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={`Photos of ${title}`}
      className="fixed inset-0 z-[90] flex flex-col bg-[#07110b] text-white outline-none"
      data-lenis-prevent
    >
      <div className="flex shrink-0 items-center justify-between gap-4 px-4 pb-2 pt-[calc(0.75rem+env(safe-area-inset-top,0px))] md:px-8">
        <p className="min-w-0 truncate text-sm font-medium text-white/80">
          <span className="font-semibold text-white">{title}</span> · <span aria-live={playing ? 'off' : 'polite'}>{index + 1} / {count}</span>
        </p>
        <div className="flex gap-2">
          {canPlay && <SlideShowButton playing={playing} onToggle={() => setPlaying(!playing)} />}
          <button type="button" onClick={onClose} aria-label="Close photos" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 transition-colors hover:bg-white/25">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div
        ref={photoRef}
        className="relative flex min-h-0 flex-1 items-center justify-center px-3 md:px-20"
        onTouchStart={(e) => { hold(); touchX.current = e.touches[0].clientX; }}
        onTouchEnd={swipeEnd}
      >
        <img
          key={photos[index]}
          src={optimizedImage(photos[index], 1600)}
          alt={`${title}, photo ${index + 1} of ${count}`}
          onError={handleImageError}
          className="animate-photo-in max-h-full max-w-full rounded-xl object-contain"
        />
        {count > 1 && (
          <>
            <button type="button" onClick={() => go(-1)} aria-label="Previous photo" className={`${arrow} left-2 md:left-6`}>
              <ChevronLeft className="h-6 w-6" aria-hidden="true" />
            </button>
            <button type="button" onClick={() => go(1)} aria-label="Next photo" className={`${arrow} right-2 md:right-6`}>
              <ChevronRight className="h-6 w-6" aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      {count > 1 && (
        <div className="shrink-0 overflow-x-auto px-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-3 hide-scrollbar">
          <div ref={thumbsRef} className="mx-auto flex w-max gap-2">
            {photos.map((src, i) => (
              <button
                key={src}
                type="button"
                onClick={() => show(i)}
                aria-label={`Show photo ${i + 1}`}
                aria-current={i === index}
                className={`h-14 w-20 shrink-0 overflow-hidden rounded-lg border-2 transition-opacity md:h-16 md:w-24 ${i === index ? 'border-white opacity-100' : 'border-transparent opacity-50 hover:opacity-90'}`}
              >
                <img src={optimizedImage(src, 240)} alt="" loading="lazy" decoding="async" onError={handleImageError} className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default PhotoGallery;
