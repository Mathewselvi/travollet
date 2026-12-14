import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Sparkles, X } from 'lucide-react';
import FindStayForm from './FindStayForm';
import useFindStay from './useFindStay';
import { useTrip } from '../../context/hooks';

// Pages where a stay is already chosen or a form is being filled in: no button there.
const HIDDEN = [
  /^\/admin/, /^\/owner/, /^\/login/, /^\/register/, /^\/forgot-password/, /^\/reset-password/, /^\/verify-email/,
  /^\/payment\//, /^\/booking-success\//, /^\/package\//, /^\/review\//, /^\/customize/, /^\/dashboard/, /^\/profile/,
  /^\/stays\/[^/]+/, /^\/packages\/[^/]+\/book/
];

// The panel: the same search as in the home banner. Searching opens the Stays page with the picks.
const Panel = ({ onClose }) => {
  const finder = useFindStay({ onDone: onClose });
  const budgetRef = useRef(null);

  useEffect(() => {
    // On phones the keyboard would cover the panel: only laptops start in the budget box.
    if (window.matchMedia('(pointer: fine)').matches) budgetRef.current?.focus({ preventScroll: true });
    const onKey = (event) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    document.body.dataset.modal = 'open';
    return () => {
      window.removeEventListener('keydown', onKey);
      delete document.body.dataset.modal;
    };
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="find-stay-panel-title"
      className="mb-4 flex max-h-[calc(100svh-6rem)] w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-2xl animate-fade-in-up sm:w-[400px] lg:max-h-[calc(100svh-8rem)]"
    >
      <div className="flex items-start justify-between gap-3 bg-[#153221] p-4 text-white">
        <div>
          <h2 id="find-stay-panel-title" className="flex items-center gap-2 text-sm font-bold">
            <Sparkles className="h-4 w-4 text-[#f8c96c]" strokeWidth={2} aria-hidden="true" />
            Find my stay
          </h2>
          <p className="mt-0.5 text-[11px] text-white/75">Your budget and wishes in, our AI&apos;s best 3 stays out</p>
        </div>
        <button type="button" onClick={onClose} className="text-white/70 hover:text-white" aria-label="Close Find my stay">
          <X className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto p-4" data-lenis-prevent>
        <FindStayForm finder={finder} idPrefix="findstay-panel" variant="panel" budgetRef={budgetRef} />
      </div>
    </div>
  );
};

// "Find my stay", always at hand: a button in the bottom-left corner of every page where no stay
// is chosen yet (the chat button has the right corner). Where the page has its own Find my stay
// (the home banner, the AI picks on the Stays page) it takes guests there, and hides while that
// is on screen.
const FindStayLauncher = () => {
  const { pathname, search } = useLocation();
  const { trip } = useTrip();
  // The page the panel was opened on: it closes when the guest goes to another page.
  const [openOn, setOpenOn] = useState(null);
  const [inView, setInView] = useState(false);
  const open = openOn === pathname;
  const [onPage, setOnPage] = useState(false);
  const sectionInView = onPage && inView;
  const hidden = HIDDEN.some((pattern) => pattern.test(pathname)) || Boolean(trip.stay);
  const close = useCallback(() => setOpenOn(null), []);

  // This page's own Find my stay, if it has one. Pages that load on demand (Stays) appear a
  // moment after the address changes, so it is looked for until it shows, for a few seconds.
  useEffect(() => {
    let observer = null;
    let tries = 0;
    let timer = null;
    const look = () => {
      const section = document.getElementById('find-my-stay');
      if (!section) {
        setOnPage(false);
        if (tries < 20) { tries += 1; timer = setTimeout(look, 150); }
        return;
      }
      setOnPage(true);
      if (!('IntersectionObserver' in window)) return;
      observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.15 });
      observer.observe(section);
    };
    look();
    return () => {
      clearTimeout(timer);
      if (observer) observer.disconnect();
    };
  }, [pathname, search]);

  if (hidden) return null;

  const launch = () => {
    if (document.getElementById('find-my-stay')) {
      document.getElementById('find-my-stay').scrollIntoView({ behavior: 'smooth', block: 'start' });
      window.dispatchEvent(new Event('findstay:focus'));
      return;
    }
    setOpenOn(pathname);
  };

  return (
    <div
      className="no-print find-stay-launcher fixed bottom-6 left-4 z-[9998] flex flex-col items-start sm:left-6"
      style={{ marginBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      {open && <Panel onClose={close} />}
      {!open && (
        <button
          type="button"
          onClick={launch}
          aria-label="Find my stay with AI"
          className={`group flex h-14 items-center gap-2.5 rounded-full bg-[#153221] pl-4 pr-5 text-white shadow-lg ring-1 ring-[#f8c96c]/40 transition-all duration-300 hover:scale-105 hover:bg-[#1f4a31] ${sectionInView ? 'pointer-events-none translate-y-4 opacity-0' : 'opacity-100'}`}
          tabIndex={sectionInView ? -1 : undefined}
        >
          <Sparkles className="h-5 w-5 text-[#f8c96c]" strokeWidth={2} aria-hidden="true" />
          <span className="text-sm font-semibold">Find my stay</span>
          <span className="rounded-full bg-[#f8c96c] px-1.5 py-0.5 text-[10px] font-bold uppercase leading-none tracking-wider text-[#153221]">AI</span>
        </button>
      )}
    </div>
  );
};

export default FindStayLauncher;
