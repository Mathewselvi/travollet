import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useAuth, useTrip } from '../context/hooks';
import { lockScroll, unlockScroll } from '../utils/scroll';
import logo from '../assets/logo.png';
import { homePath } from '../utils/authRedirect';

// Pages that open with a full-width photo (or the black legal banner): the bar starts transparent with white text there.
const PHOTO_HERO = [/^\/$/, /^\/packages$/, /^\/destinations(\/[^/]+)?$/, /^\/experiences$/, /^\/gallery$/,
  /^\/customize$/, /^\/category\/[^/]+$/, /^\/stays(\/[^/]+)?$/, /^\/vehicles$/, /^\/transport\/[^/]+$/, /^\/activity\/[^/]+$/, /^\/about$/, /^\/contact$/, /^\/faq$/,
  /^\/privacy$/, /^\/terms$/, /^\/cancellation-policy$/, /^\/search$/];
// Sign-in pages: photo on the left half (large screens), white form on the right.
const SPLIT = [/^\/login$/, /^\/register$/, /^\/forgot-password$/, /^\/reset-password\/[^/]+$/, /^\/verify-email\/[^/]+$/];

const LINKS = [
  { to: '/', label: 'Home' },
  { to: '/destinations', label: 'Destinations' },
  { to: '/stays', label: 'Stays' },
  { to: '/packages', label: 'Packages' },
  { to: '/experiences', label: 'Experiences' }
];

const mobileLink = 'text-2xl text-white font-medium uppercase tracking-widest hover:text-gold transition-colors';

const Navbar = () => {
  const { isAuthenticated, loading: restoringSession, user, logout } = useAuth();
  const { itemCount } = useTrip();
  const { pathname } = useLocation();
  const [menuPath, setMenuPath] = useState(null);
  const [isScrolled, setIsScrolled] = useState(false);

  // The menu closes by itself when the page changes.
  const isMenuOpen = menuPath === pathname;
  const overPhoto = !isScrolled && PHOTO_HERO.some((pattern) => pattern.test(pathname));
  const split = !isScrolled && !overPhoto && SPLIT.some((pattern) => pattern.test(pathname));
  // On every other page the bar is white from the start, so the links never disappear.
  const light = overPhoto;
  // The home page shows the logo larger, lined up with the headline below it.
  const homeTop = overPhoto && pathname === '/';
  const dashboardPath = homePath(user);
  // Signed in, the bar has three more items (Dashboard, the name, Logout), so it needs a wider
  // screen before the links fit in one row; below that the round menu button is used. A saved
  // sign-in being restored counts as signed in, so the bar doesn't change shape a moment later.
  const wideBar = isAuthenticated || restoringSession;
  const barShown = wideBar ? 'hidden xl:flex' : 'hidden lg:flex';
  const menuOnly = wideBar ? 'xl:hidden' : 'lg:hidden';

  useEffect(() => {
    const handleScroll = () => setIsScrolled(window.scrollY > 50);
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (!isMenuOpen) return undefined;
    lockScroll();
    return unlockScroll;
  }, [isMenuOpen]);

  const closeMenu = () => setMenuPath(null);
  const handleLogout = () => {
    logout();
    closeMenu();
  };

  let barClass = 'bg-white shadow-md';
  let logoClass = 'h-20 -mt-3';
  if (homeTop) {
    barClass = 'bg-transparent';
    logoClass = 'h-[188px] -mt-8 -ml-[22px] lg:h-[200px] lg:-ml-6 brightness-0 invert';
  } else if (overPhoto) {
    barClass = 'bg-transparent';
    logoClass = 'h-40 -mt-3 brightness-0 invert';
  } else if (split) {
    barClass = 'bg-white shadow-md lg:bg-transparent lg:shadow-none';
    logoClass = 'h-20 -mt-3 lg:h-40 lg:brightness-0 lg:invert';
  }
  // Keeps the links and the menu button level with the middle of the larger home logo.
  const level = homeTop ? '-mt-[29px]' : '';

  const isActive = (to) => (to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`));
  const linkClass = (to) => {
    const active = Boolean(to) && isActive(to);
    const tone = light ? (active ? 'text-white' : 'text-white/90') : (active ? 'text-black' : 'text-black/75');
    const bar = active ? `after:absolute after:inset-x-0 after:-bottom-1 after:h-0.5 after:rounded-full after:content-[''] ${light ? 'after:bg-white/85' : 'after:bg-black'}` : '';
    return `relative py-1 text-[15px] whitespace-nowrap transition-colors duration-300 hover:text-gold ${active ? 'font-semibold' : 'font-normal'} ${tone} ${bar}`;
  };
  const pillClass = `inline-flex items-center gap-2 whitespace-nowrap rounded-full border-[1.5px] px-5 py-2.5 text-[15px] font-medium transition-colors duration-300 ${light
    ? 'border-white/85 text-white hover:bg-white hover:text-black'
    : 'border-black text-black hover:bg-black hover:text-white'}`;

  return (
    <nav
      className={`no-print fixed top-0 left-0 w-full z-50 transition-all duration-300 py-0 ${barClass}`}
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
    >
      <div className="max-w-7xl mx-auto px-6 flex justify-between items-center">
        <Link to="/" onClick={closeMenu} className="group" aria-label="Travollet home">
          <img
            src={logo}
            alt="Travollet"
            width="160"
            height="160"
            className={`${logoClass} w-auto max-w-none transition-all duration-300 transform group-hover:scale-105`}
          />
        </Link>

        <div className={`${barShown} items-center gap-5 xl:gap-9 ${level}`}>
          {LINKS.map((link) => (
            <Link key={link.to} to={link.to} className={linkClass(link.to)}>{link.label}</Link>
          ))}
          {itemCount > 0 && (
            <Link to="/customize" className={linkClass('/customize')}>
              Your Trip <span className="ml-1 inline-flex items-center justify-center min-w-5 h-5 px-1 rounded-full bg-gold text-black text-xs font-bold">{itemCount}</span>
            </Link>
          )}

          {!isAuthenticated ? (
            <div className="flex items-center gap-5 xl:gap-9">
              <Link to="/login" className={linkClass('/login')}>Login</Link>
              <Link to="/register" className={pillClass}>
                Start Journey <ArrowRight className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
              </Link>
            </div>
          ) : (
            <div className="flex items-center gap-5">
              <Link to={dashboardPath} className={linkClass(dashboardPath)}>Dashboard</Link>
              <Link
                to="/profile"
                title="Your profile"
                className={`max-w-[8rem] truncate text-[15px] font-medium border-l pl-4 hover:text-gold transition-colors ${light ? 'text-white border-white/40' : 'text-black border-gray-300'}`}
              >
                {user?.name}
              </Link>
              <button type="button" onClick={handleLogout} className={pillClass}>Logout</button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMenuPath(isMenuOpen ? null : pathname)}
          className={`${menuOnly} grid h-11 w-11 place-items-center rounded-full border transition-colors duration-300 focus:outline-none ${light ? 'bg-white/15 border-white/25' : 'bg-black/[0.04] border-black/10'} ${level}`}
          aria-label="Open menu"
          aria-expanded={isMenuOpen}
          aria-controls="mobile-menu"
        >
          <span className="flex w-5 flex-col gap-[5px]">
            <span className={`block h-0.5 w-full rounded-full transition-colors duration-300 ${light ? 'bg-white' : 'bg-black'}`}></span>
            <span className={`block h-0.5 w-full rounded-full transition-colors duration-300 ${light ? 'bg-white' : 'bg-black'}`}></span>
            <span className={`block h-0.5 w-full rounded-full transition-colors duration-300 ${light ? 'bg-white' : 'bg-black'}`}></span>
          </span>
        </button>
      </div>

      <div
        id="mobile-menu"
        inert={!isMenuOpen}
        data-lenis-prevent
        className={`${menuOnly} fixed inset-0 bg-black/95 z-40 flex flex-col justify-center items-center overflow-y-auto transition-[opacity,visibility] duration-300 ${isMenuOpen ? 'opacity-100 visible pointer-events-auto' : 'opacity-0 invisible pointer-events-none'}`}
      >
        <button
          type="button"
          onClick={closeMenu}
          aria-label="Close menu"
          className="absolute top-8 right-8 text-white text-4xl font-light hover:text-gold transition-colors"
        >
          &times;
        </button>

        <div className="flex flex-col space-y-7 text-center py-16">
          {LINKS.map((link) => (
            <Link key={link.to} to={link.to} onClick={closeMenu} className={mobileLink}>{link.label}</Link>
          ))}
          {itemCount > 0 && (
            <Link to="/customize" onClick={closeMenu} className={mobileLink}>
              Your Trip ({itemCount})
            </Link>
          )}

          {!isAuthenticated ? (
            <>
              <Link to="/login" onClick={closeMenu} className="text-xl text-gray-300 hover:text-white transition-colors mt-8">Login</Link>
              <Link to="/register" onClick={closeMenu} className="text-xl text-gold hover:text-white transition-colors">Start Journey</Link>
            </>
          ) : (
            <>
              <Link to={dashboardPath} onClick={closeMenu} className="text-2xl text-gold font-medium uppercase tracking-widest hover:text-white transition-colors mt-4">Dashboard</Link>
              <Link to="/profile" onClick={closeMenu} className="text-xl text-gray-300 hover:text-white transition-colors">{user?.name || 'Profile'}</Link>
              <button type="button" onClick={handleLogout} className="text-xl text-gray-400 hover:text-white transition-colors mt-8">Logout</button>
            </>
          )}
        </div>
      </div>
    </nav>
  );
};

export default Navbar;
