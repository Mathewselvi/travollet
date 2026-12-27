import { useEffect, useRef, useState } from 'react';
import SlideShowButton from '../components/common/SlideShowButton';
import { useContent } from '../context/hooks';
import { galleryAPI } from '../utils/api';
import { handleImageError, hideBrokenImage, optimizedImage, preloadImage, srcSetFor } from '../utils/images';
import { lockScroll, unlockScroll } from '../utils/scroll';
import useAsync from '../utils/useAsync';
import useAutoSlide, { lessMotion } from '../utils/useAutoSlide';
import usePageMeta from '../utils/usePageMeta';

const HERO_IMAGE = 'https://images.unsplash.com/photo-1500835556837-99ac94a94552?q=80&w=2000&auto=format&fit=crop';
const loadImages = () => galleryAPI.getAllImages().then((r) => r.data);

const Chevron = ({ d }) => (
  <svg className="w-8 h-8 md:w-12 md:h-12" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d={d} /></svg>
);

const GalleryPage = () => {
  usePageMeta('Gallery', 'A curated collection of moments from our travellers\' journeys in Munnar: tea hills, misty mornings, waterfalls and stays.');
  const { content, loading: contentLoading } = useContent();
  const { data: images, loading, error } = useAsync('all', loadImages);
  const [openIndex, setOpenIndex] = useState(null);
  const closeRef = useRef(null);
  const openerRef = useRef(null);
  const count = images?.length || 0;
  const isOpen = openIndex !== null;
  // The open photo moves on to the next by itself, until paused.
  const photoRef = useRef(null);
  const [playing, setPlaying] = useState(true);
  const { hold } = useAutoSlide(photoRef, () => setOpenIndex((i) => (i + 1) % count), isOpen && playing && count > 1);
  useEffect(() => {
    if (isOpen && count > 1) preloadImage(optimizedImage(images[(openIndex + 1) % count].imageUrl, 1800));
  }, [isOpen, openIndex, images, count]);

  // Keyboard controls, no page scrolling behind the viewer, and focus back on the photo it was opened from.
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') setOpenIndex(null);
      const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!by) return;
      hold();
      setOpenIndex((i) => (i + by + count) % count);
    };
    lockScroll();
    window.addEventListener('keydown', onKey);
    closeRef.current?.focus();
    return () => {
      unlockScroll();
      window.removeEventListener('keydown', onKey);
      openerRef.current?.focus();
    };
  }, [isOpen, count, hold]);

  const openPhoto = (event, index) => {
    openerRef.current = event.currentTarget;
    setPlaying(true);
    setOpenIndex(index);
  };
  const step = (event, delta) => {
    event.stopPropagation();
    hold();
    setOpenIndex((i) => (i + delta + count) % count);
  };

  const open = images && isOpen ? images[openIndex] : null;
  const heroRaw = content.gallery_hero_bg || HERO_IMAGE;
  const heroImage = contentLoading ? null : optimizedImage(heroRaw, 1200);
  const heroSrcSet = !contentLoading ? (srcSetFor(heroRaw, [600, 900, 1200, 1800]) || undefined) : undefined;

  return (
    <div className="min-h-screen bg-white">
      <div className="relative min-h-[60vh] md:min-h-[70vh] w-full overflow-hidden flex items-center justify-center bg-black">
        <div className="absolute inset-0 z-0">
          {heroImage && <img src={heroImage} srcSet={heroSrcSet} sizes={heroSrcSet ? '100vw' : undefined} alt="" fetchPriority="high" onError={hideBrokenImage} className="w-full h-full object-cover" />}
          <div className="absolute inset-0 bg-black/50"></div>
        </div>

        <div className="relative z-10 max-w-[1400px] mx-auto px-6 py-[calc(7rem+env(safe-area-inset-top,0px))] text-center text-white">
          <span className="text-sm font-bold text-gold uppercase tracking-[0.2em] mb-4 block">Visual Stories</span>
          <h1 className="text-5xl md:text-7xl font-bold font-serif mb-6">Our Gallery</h1>
          <p className="text-gray-200 text-xl font-light max-w-2xl mx-auto">
            Photos from our guests&apos; trips to Munnar: tea hills, misty mornings, waterfalls and stays.
          </p>
        </div>
      </div>

      <div className="max-w-[1400px] mx-auto px-6 py-16">
        {loading ? (
          <div className="text-center py-20 text-xl font-light text-gray-400 tracking-[0.2em] animate-pulse" role="status">
            LOADING MOMENTS...
          </div>
        ) : error ? (
          <div className="text-center py-20">
            <p className="text-gray-400 text-lg">We couldn&apos;t load the gallery. Please refresh the page.</p>
          </div>
        ) : count === 0 ? (
          <div className="text-center py-20">
            <p className="text-gray-400 text-lg">No images in our gallery yet. Check back soon!</p>
          </div>
        ) : (
          <div className="columns-1 md:columns-2 lg:columns-3 gap-8 space-y-8">
            {images.map((image, index) => (
              <button
                key={image._id}
                type="button"
                onClick={(event) => openPhoto(event, index)}
                className="block w-full break-inside-avoid group relative rounded-2xl overflow-hidden cursor-zoom-in"
                aria-label={`Open photo${image.caption ? `: ${image.caption}` : ` ${index + 1}`}`}
              >
                <img
                  src={optimizedImage(image.imageUrl, 600)}
                  srcSet={srcSetFor(image.imageUrl, [300, 600, 900]) || undefined}
                  sizes="(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw"
                  alt=""
                  loading="lazy"
                  decoding="async"
                  onError={handleImageError}
                  className="w-full h-auto object-cover transition-transform duration-700 group-hover:scale-105"
                />
                <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-300 flex items-end p-6">
                  {image.caption && (
                    <span className="text-left text-white font-medium text-lg transform translate-y-4 group-hover:translate-y-0 group-focus-visible:translate-y-0 transition-transform duration-300">
                      {image.caption}
                    </span>
                  )}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {open && (
        <div
          className="fixed inset-0 z-[80] bg-black/95 backdrop-blur-sm flex items-center justify-center p-4 md:p-8"
          role="dialog"
          aria-modal="true"
          aria-label="Photo viewer"
          onClick={() => setOpenIndex(null)}
          data-lenis-prevent
        >
          <button
            ref={closeRef}
            type="button"
            className="absolute top-6 right-6 text-white/50 hover:text-white transition-colors z-[60]"
            onClick={() => setOpenIndex(null)}
            aria-label="Close"
          >
            <svg className="w-10 h-10" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>

          {count > 1 && !lessMotion() && (
            <SlideShowButton playing={playing} onToggle={(event) => { event.stopPropagation(); setPlaying(!playing); }} className="absolute right-20 top-6 z-[60]" />
          )}

          {count > 1 && (
            <>
              <button
                type="button"
                className="absolute left-4 md:left-8 top-1/2 -translate-y-1/2 text-white/50 hover:text-white transition-colors bg-black/20 hover:bg-black/40 p-2 rounded-full backdrop-blur-md z-[60]"
                onClick={(event) => step(event, -1)}
                aria-label="Previous photo"
              >
                <Chevron d="M15 19l-7-7 7-7" />
              </button>
              <button
                type="button"
                className="absolute right-4 md:right-8 top-1/2 -translate-y-1/2 text-white/50 hover:text-white transition-colors bg-black/20 hover:bg-black/40 p-2 rounded-full backdrop-blur-md z-[60]"
                onClick={(event) => step(event, 1)}
                aria-label="Next photo"
              >
                <Chevron d="M9 5l7 7-7 7" />
              </button>
            </>
          )}

          <figure ref={photoRef} className="relative max-w-full max-h-full flex flex-col items-center justify-center" onClick={(event) => event.stopPropagation()}>
            <img
              key={open._id}
              src={optimizedImage(open.imageUrl, 1800)}
              alt={open.caption || `Photo ${openIndex + 1} of ${count}`}
              onError={handleImageError}
              className="animate-photo-in max-w-full max-h-[85vh] object-contain rounded-lg shadow-2xl"
            />
            {open.caption && (
              <figcaption className="text-white/90 text-lg md:text-xl font-light mt-6 text-center max-w-2xl leading-relaxed">{open.caption}</figcaption>
            )}
            <p className="text-white/40 text-sm mt-2 font-mono">{openIndex + 1} / {count}</p>
          </figure>
        </div>
      )}
    </div>
  );
};

export default GalleryPage;
