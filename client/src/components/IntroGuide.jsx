import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { motion as Motion, AnimatePresence, MotionConfig } from 'framer-motion';
import { Compass, Map, Package, Sliders, ShieldCheck, Sparkles, X } from 'lucide-react';
import { galleryAPI, userAPI } from '../utils/api';
import { optimizedImage } from '../utils/images';
import { lockScroll, unlockScroll } from '../utils/scroll';
import { useContent } from '../context/hooks';

const INTRO_SEEN_KEY = 'travollet_intro_seen';

// Each step's photo is the admin's "Welcome intro" slot (Admin → Site images) when it is set.
// Otherwise it is a Munnar place or one of our stays, so the tour always looks like Munnar and
// like what we actually sell; the gallery is only a last fallback, and there are no stock photos.
const STEP_KINDS = ['place', 'stay', 'place', 'stay', 'stay', 'place'];
const firstImage = (item) => (Array.isArray(item?.images) ? item.images.find((u) => typeof u === 'string' && u) : null);
const listOf = (response) => {
  const data = response?.data;
  if (Array.isArray(data)) return data;
  return (data && Object.values(data).find(Array.isArray)) || [];
};
const pickIntroPhotos = ({ places = [], stays = [], gallery = [] }) => {
  const pools = { place: places.filter(Boolean), stay: stays.filter(Boolean) };
  const used = { place: 0, stay: 0 };
  return STEP_KINDS.map((kind, i) => {
    const other = kind === 'place' ? 'stay' : 'place';
    const pool = pools[kind].length ? kind : pools[other].length ? other : null;
    if (pool) { const url = pools[pool][used[pool] % pools[pool].length]; used[pool] += 1; return url; }
    return gallery.length ? gallery[i % gallery.length] : null;
  });
};

const introSteps = [
  {
    id: 1,
    icon: Compass,
    title: 'Welcome to Travollet',
    description: 'Step into a world of unparalleled elegance. Let us guide you through a platform designed to seamlessly craft your ultimate luxury adventure.'
  },
  {
    id: 2,
    icon: Map,
    title: 'Explore the Extraordinary',
    description: 'Roam freely through our curated Packages, breathtaking Destinations, and immersive Gallery. Discover journeys tailored to Basic, Premium, or Luxury styles.'
  },
  {
    id: 3,
    icon: Package,
    title: 'Curated Experiences',
    description: 'Browse expertly crafted itineraries. Every package provides a full breakdown of magnificent stays, private transportation, and unique sightseeing activities.'
  },
  {
    id: 4,
    icon: Sliders,
    title: 'Unbound Customization',
    description: "Have a unique vision? The 'Customize Trip' feature empowers you to build a journey from scratch. Tailor every detail exclusively for you."
  },
  {
    id: 5,
    icon: ShieldCheck,
    title: 'Seamless Booking',
    description: 'Request your dream trip in a few clicks, with nothing to pay online. We confirm with you first. Manage your travel details and connect with our dedicated support team from your personalized dashboard.'
  },
  {
    id: 6,
    icon: Sparkles,
    title: 'Your Journey Begins',
    description: 'A world of unforgettable memories awaits. Let the travel begin and turn your grandest travel dreams into reality.'
  }
];

const markSeen = () => {
  try {
    localStorage.setItem(INTRO_SEEN_KEY, 'true');
  } catch {
    // private browsing: the intro may show again next time
  }
};

const hasSeen = () => {
  try {
    return Boolean(localStorage.getItem(INTRO_SEEN_KEY));
  } catch {
    return true;
  }
};

// Full-screen welcome tour, shown once on a visitor's first visit to the home page.
const IntroGuide = () => {
  const location = useLocation();
  const [isVisible, setIsVisible] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [photos, setPhotos] = useState([]);
  const { content } = useContent();
  const dialogRef = useRef(null);

  useEffect(() => {
    // Only on the home page, and only if they haven't seen it yet
    if (hasSeen() || location.pathname !== '/') return undefined;
    let active = true;
    Promise.allSettled([userAPI.getDestinations(), userAPI.getStays('all'), galleryAPI.getAllImages()])
      .then(([dest, stays, gallery]) => {
        if (!active) return;
        const value = (r) => (r.status === 'fulfilled' ? listOf(r.value) : []);
        const picked = pickIntroPhotos({
          places: value(dest).map(firstImage),
          stays: value(stays).map(firstImage),
          gallery: value(gallery).map((g) => g?.imageUrl).filter(Boolean)
        }).map((url) => (url ? optimizedImage(url, 1920) : null));
        setPhotos(picked);
        // Warm the browser cache so each step's photo is ready when it is shown.
        picked.forEach((url) => { if (url) { const img = new Image(); img.src = url; } });
      });
    const timer = setTimeout(() => setIsVisible(true), 800);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [location.pathname]);

  // Warm the cache for the admin's intro photos too, once the intro is about to show.
  useEffect(() => {
    if (!isVisible) return;
    for (let i = 1; i <= 6; i += 1) {
      const url = content?.[`intro_photo_${i}`];
      if (url) { const img = new Image(); img.src = optimizedImage(url, 1920); }
    }
  }, [isVisible, content]);

  const handleComplete = () => {
    setIsVisible(false);
    markSeen();
  };

  useEffect(() => {
    if (!isVisible) return undefined;
    lockScroll();
    dialogRef.current?.focus({ preventScroll: true });
    const onKey = (event) => {
      if (event.key === 'Escape') {
        setIsVisible(false);
        markSeen();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      unlockScroll();
    };
  }, [isVisible]);

  const handleNext = () => {
    if (currentStep < introSteps.length - 1) {
      setCurrentStep((prev) => prev + 1);
    } else {
      handleComplete();
    }
  };

  if (!isVisible) return null;

  const StepIcon = introSteps[currentStep].icon;
  const slot = content?.[`intro_photo_${currentStep + 1}`];
  const bgImage = (slot && optimizedImage(slot, 1920)) || photos[currentStep] || null;

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {isVisible && (
          <Motion.div
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="intro-title"
            data-lenis-prevent
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1 }}
            className="fixed inset-0 z-[9999] flex flex-col justify-end md:justify-center items-center bg-black overflow-hidden font-sans outline-none"
          >
            {/* Immersive Background Images */}
            <div className="absolute inset-0 w-full h-full bg-gradient-to-br from-[#23523a] to-[#0f2418]">
              <AnimatePresence>
                {bgImage && <Motion.img
                  key={currentStep}
                  src={bgImage}
                  initial={{ opacity: 0, scale: 1.1 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 1.5, ease: 'easeInOut' }}
                  className="absolute inset-0 w-full h-full object-cover"
                  alt=""
                />}
              </AnimatePresence>
              {/* Dark overlay for perfect text legibility */}
              <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/40 to-black/30 md:bg-black/40 transition-all duration-1000" />
            </div>

            {/* Skip Button */}
            <button
              type="button"
              onClick={handleComplete}
              className="absolute top-8 right-6 md:right-10 z-50 px-6 py-3 bg-white/10 hover:bg-white/20 backdrop-blur-xl border border-white/20 text-white text-xs md:text-sm font-bold tracking-[0.2em] uppercase rounded-full transition-all duration-500 flex items-center group shadow-2xl overflow-hidden"
            >
              <span className="relative z-10 transition-transform duration-300 group-hover:-translate-x-1">Skip Intro</span>
              <X className="w-4 h-4 ml-2 opacity-50 group-hover:opacity-100 transition-all duration-300 relative z-10 transform translate-x-2 group-hover:translate-x-0" aria-hidden="true" />
            </button>

            {/* Progress Indicator (Top thin line) */}
            <div className="absolute top-0 left-0 w-full h-1.5 bg-white/10 z-50">
              <Motion.div
                className="h-full bg-white shadow-[0_0_15px_rgba(255,255,255,0.7)]"
                initial={{ width: 0 }}
                animate={{ width: `${((currentStep + 1) / introSteps.length) * 100}%` }}
                transition={{ duration: 0.6, ease: 'easeInOut' }}
              />
            </div>

            {/* Main Content */}
            <Motion.div
              initial={{ y: 80, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ duration: 1, delay: 0.3, type: 'spring', stiffness: 50 }}
              className="relative z-10 max-w-3xl p-4 md:p-6 w-11/12 md:w-full mb-8 md:mb-0"
            >
              <div className="bg-transparent p-6 md:p-10 overflow-hidden relative group">
                <AnimatePresence mode="wait">
                  <Motion.div
                    key={currentStep}
                    initial={{ opacity: 0, y: 30 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -30 }}
                    transition={{ duration: 0.6, ease: 'easeOut' }}
                    className="relative z-20"
                    aria-live="polite"
                  >
                    <div className="inline-flex items-center justify-center p-3 md:p-4 bg-white/5 rounded-2xl border border-white/10 mb-6 md:mb-8 shadow-inner">
                      <StepIcon className="w-6 h-6 md:w-8 md:h-8 text-white" strokeWidth={1.5} aria-hidden="true" />
                    </div>

                    <h2 id="intro-title" className="text-3xl md:text-5xl lg:text-5xl font-serif font-bold text-white mb-4 md:mb-6 leading-tight tracking-tight drop-shadow-xl">
                      {introSteps[currentStep].title}
                    </h2>

                    <p className="text-gray-300 text-base md:text-xl leading-relaxed max-w-3xl font-light drop-shadow-md">
                      {introSteps[currentStep].description}
                    </p>
                  </Motion.div>
                </AnimatePresence>

                <div className="mt-8 md:mt-12 flex flex-col md:flex-row items-center justify-between gap-6 relative z-20 border-t border-white/10 pt-6 md:pt-8">
                  {/* Step dots */}
                  <div className="flex space-x-3 w-full md:w-auto justify-center" aria-hidden="true">
                    {introSteps.map((step, idx) => (
                      <div
                        key={step.id}
                        className={`h-1.5 rounded-full transition-all duration-700 ${idx === currentStep ? 'w-12 bg-white shadow-[0_0_10px_rgba(255,255,255,1)]' : 'w-2 bg-white/20'}`}
                      />
                    ))}
                  </div>

                  {/* Next / Start Button */}
                  <button
                    type="button"
                    onClick={handleNext}
                    className="px-8 py-3 md:px-10 md:py-4 bg-transparent border-2 border-white text-white font-bold tracking-[0.2em] uppercase text-xs md:text-sm hover:bg-white hover:text-black transition-colors duration-300 w-full md:w-auto mt-4 md:mt-0"
                  >
                    {currentStep === introSteps.length - 1 ? 'Start Exploring' : 'Continue'}
                  </button>
                </div>
              </div>
            </Motion.div>
          </Motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
};

export default IntroGuide;
