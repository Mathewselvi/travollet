import { useEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { BedDouble, CarFront, ChevronRight, Map as MapIcon, MapPin, Motorbike, Pause, Play, Sparkles } from 'lucide-react';
import FindStayForm from '../components/findStay/FindStayForm';
import useFindStay from '../components/findStay/useFindStay';
import StoryPhoto from '../components/common/StoryPhoto';
import { useCatalog, useContent, useSettings } from '../context/hooks';
import { hideBrokenImage, optimizedImage, srcSetFor } from '../utils/images';
import useHeroVideo from '../utils/useHeroVideo';
import useMovingRow from '../utils/useMovingRow';
import usePageMeta from '../utils/usePageMeta';
import useJsonLd, { SITE_URL } from '../utils/useJsonLd';
import { budgetRange } from '../utils/budgets';
import CustomizeCTA from '../components/CustomizeCTA';

const HOME_FAQ = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: [
    {
      '@type': 'Question',
      name: 'Do I pay online to book a stay through Travollet?',
      acceptedAnswer: { '@type': 'Answer', text: 'No. We confirm availability and price with you first. Payment is made directly to our team after confirmation — never online.' }
    },
    {
      '@type': 'Question',
      name: 'How do I book a stay or experience in Munnar?',
      acceptedAnswer: { '@type': 'Answer', text: 'Send a request on the website. Our team checks availability and calls or WhatsApps you to confirm within a few hours.' }
    },
    {
      '@type': 'Question',
      name: 'Can you arrange the whole Munnar trip — stays, driver and sightseeing?',
      acceptedAnswer: { '@type': 'Answer', text: 'Yes. Use the trip planner to add a stay, vehicle and activities, then send us one request. We coordinate everything and confirm with one message.' }
    },
    {
      '@type': 'Question',
      name: 'What is the best time to visit Munnar?',
      acceptedAnswer: { '@type': 'Answer', text: 'October to May is the clearest season. December and January are peak with cooler temperatures. June to September is the monsoon — fewer tourists, lush green hills and lower prices.' }
    }
  ]
};

const unsplash = (photo) => `https://images.unsplash.com/photo-${photo}?q=80&w=1200&auto=format&fit=crop`;

// "Plan Your Perfect Munnar Trip". Each photo can be replaced in Admin → Site images (`key`);
// `focus` keeps the subject of the built-in photo in view on short, wide cards.
const SERVICES = [
  { key: 'home_service_stays', title: 'Stays', text: 'Resorts, Homestays & Unique Stays', to: '/stays', Icon: BedDouble, photo: '1578683010236-d716f9a3f461', focus: '50% 60%' },
  { key: 'home_service_jeep', title: 'Jeep Safaris', text: 'Explore the hills with thrill', to: '/experiences', Icon: CarFront, photo: '1652885363231-b0cb27a13197', focus: '50% 80%' },
  { key: 'home_service_packages', title: 'Packages', text: 'Curated trips for every traveller', to: '/packages', Icon: MapIcon, photo: '1637066742971-726bee8d9f56', focus: '50% 50%' },
  { key: 'home_service_bikes', title: 'Bike Rentals', text: 'Ride through Munnar', to: '/vehicles', Icon: Motorbike, photo: '1689600615622-0e6aa9f1a949', focus: '50% 62%' }
];

const CREAM = 'bg-[#f7f2ec]';

// Pause and play for the banner video, once it is playing.
const VideoToggle = ({ paused, onToggle, className = '' }) => (
  <button
    type="button"
    onClick={onToggle}
    aria-label={paused ? 'Play the background video' : 'Pause the background video'}
    className={`grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/60 bg-black/25 text-white transition-colors hover:bg-black/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${className}`}
  >
    {paused
      ? <Play className="ml-0.5 h-3.5 w-3.5 fill-current" strokeWidth={1.5} aria-hidden="true" />
      : <Pause className="h-3.5 w-3.5 fill-current" strokeWidth={1.5} aria-hidden="true" />}
  </button>
);

// On phones and tablets the cards are drawn twice in one row that slides left and can be dragged
// (see useMovingRow), so the second set (`copy`) is only there to close the loop: hidden from screen
// readers and the keyboard, and from laptops, which show the four cards without motion.
const ServiceCard = ({ service, image, copy }) => {
  const { title, text, to, Icon, photo, focus } = service;
  return (
    <Link
      to={to}
      tabIndex={copy ? -1 : undefined}
      aria-hidden={copy || undefined}
      data-copy={copy || undefined}
      className={`group relative mr-4 block h-[208px] w-[78vw] max-w-[320px] shrink-0 overflow-hidden rounded-2xl bg-[#1c3326] shadow-[0_14px_30px_-16px_rgba(16,36,24,0.55)] sm:h-[220px] lg:mr-0 lg:aspect-[7/6] lg:h-auto lg:w-auto lg:max-w-none ${copy ? 'lg:hidden' : ''}`}
    >
      <img
        src={optimizedImage(image, 600)}
        srcSet={srcSetFor(image, [300, 600, 900]) || undefined}
        sizes="(min-width: 1024px) 25vw, min(320px, 78vw)"
        alt=""
        loading="lazy"
        decoding="async"
        onError={hideBrokenImage}
        className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
        style={image.includes(photo) ? { objectPosition: focus } : undefined}
      />
      <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-black/0" />
      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-5">
        <div className="min-w-0">
          <Icon className="mb-2 h-8 w-8 text-white" strokeWidth={1.5} aria-hidden="true" />
          <h3 className="text-xl font-bold leading-tight text-white">{title}</h3>
          <p className="mt-1 max-w-[12.5rem] text-sm leading-snug text-white/90">{text}</p>
        </div>
        <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-full border-[1.5px] border-white/90 bg-black/20 text-white transition-colors duration-300 group-hover:bg-white group-hover:text-black">
          <ChevronRight className="h-[18px] w-[18px]" strokeWidth={2} />
        </span>
      </div>
    </Link>
  );
};

const CATEGORIES = [
  {
    id: 'basic',
    tag: budgetRange('basic'),
    title: 'Budget Stays',
    text: 'Homestays and cosy cottages for travellers who spend on experiences. Simple, clean and real.',
    cta: 'See Budget Stays',
    image: 'home_category_basic',
    fallback: 'https://images.unsplash.com/photo-1629813538702-64c925934e19?q=80&w=4000&auto=format&fit=crop'
  },
  {
    id: 'premium',
    tag: budgetRange('premium'),
    title: 'Comfort Stays',
    text: 'The sweet spot: resorts and cottages with views, good rooms and more on site, at a fair price.',
    cta: 'See Comfort Stays',
    image: 'home_category_premium',
    fallback: 'https://images.unsplash.com/photo-1686376351261-7a1d6e6e2939?q=80&w=1335&auto=format&fit=crop'
  },
  {
    id: 'luxury',
    tag: budgetRange('luxury'),
    title: 'Luxury Stays',
    text: 'Pools, villas and the best views in Munnar, with service to match. For a trip to remember.',
    cta: 'See Luxury Stays',
    image: 'home_category_luxury',
    fallback: 'https://images.unsplash.com/photo-1663597676642-6a3d7afdbff3?q=80&w=1287&auto=format&fit=crop'
  }
];

// "Your Journey Style" card. On phones the three are drawn twice in one row that slides left and can
// be dragged, like the service cards; the second set (`copy`) is hidden from screen readers and the
// keyboard, and from tablets and laptops, which show the three side by side.
const StyleCard = ({ category, image, index, copy }) => (
  <Link
    to={`/category/${category.id}`}
    tabIndex={copy ? -1 : undefined}
    aria-hidden={copy || undefined}
    data-copy={copy || undefined}
    className={`flex-none w-[85vw] mr-6 md:mr-0 md:w-auto motion-reduce:snap-center group cursor-pointer relative h-[450px] md:h-[500px] overflow-hidden rounded-[30px] md:rounded-[40px] reveal-on-scroll transition-all duration-500 hover:shadow-2xl bg-gray-900 ${copy ? 'md:hidden' : ''}`}
    style={index && !copy ? { transitionDelay: `${index * 100}ms` } : undefined}
  >
    <div className="absolute inset-0">
      <img
        src={optimizedImage(image, 800)}
        srcSet={srcSetFor(image, [400, 800, 1200]) || undefined}
        sizes="(min-width: 768px) 33vw, 85vw"
        alt={category.title}
        loading="lazy"
        decoding="async"
        onError={hideBrokenImage}
        className="w-full h-full object-cover transition-transform duration-1000 group-hover:scale-110"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent opacity-80 group-hover:opacity-60 transition-opacity duration-500"></div>
    </div>
    <div className="absolute bottom-0 left-0 p-8 md:p-6 lg:p-10 w-full text-white transform transition-transform duration-500 translate-y-8 group-hover:translate-y-0">
      <span className="text-gold text-xs font-bold uppercase tracking-[0.2em] mb-3 block">{category.tag}</span>
      <h3 className="text-3xl md:text-2xl lg:text-4xl font-bold mb-3 md:mb-4 font-serif">{category.title}</h3>
      <p className="text-gray-200 text-sm md:text-base mb-6 md:mb-8 opacity-100 md:pointer-fine:opacity-0 group-hover:opacity-100 transition-opacity duration-500 delay-100 leading-relaxed font-light">
        {category.text}
      </p>
      <div className="flex items-center space-x-3 text-sm font-medium opacity-100 md:pointer-fine:opacity-0 group-hover:opacity-100 transition-opacity duration-500 delay-200">
        <span className="uppercase tracking-widest border-b border-transparent group-hover:border-white transition-all pb-1">{category.cta}</span>
        <span>&rarr;</span>
      </div>
    </div>
  </Link>
);

// Map each service card's route to the has-key that guards it; Stays has no guard.
const SERVICE_HAS = { '/experiences': 'experiences', '/packages': 'packages', '/vehicles': 'vehicles' };
// Map each budget category id to its has-key.
const CATEGORY_HAS = { basic: 'stayBasic', premium: 'stayPremium', luxury: 'stayLuxury' };

const HomePage = () => {
  usePageMeta('');
  const { content } = useContent();
  const { has } = useCatalog();
  const { settings } = useSettings();
  useJsonLd(useMemo(() => ({
    '@context': 'https://schema.org',
    '@type': 'TravelAgency',
    name: settings.businessName || 'Travollet',
    description: 'Munnar trips planned by locals: handpicked stays, registered local drivers and sightseeing in one request.',
    url: SITE_URL,
    ...(settings.phone ? { telephone: settings.phone } : {}),
    ...(settings.email ? { email: settings.email } : {}),
    address: { '@type': 'PostalAddress', addressLocality: 'Munnar', addressRegion: 'Kerala', addressCountry: 'IN' },
    areaServed: 'Munnar, Kerala, India',
    currenciesAccepted: 'INR',
    priceRange: '₹₹-₹₹₹₹'
  }), [settings.businessName, settings.phone, settings.email]));
  useJsonLd(HOME_FAQ);
  const hero = useHeroVideo(content.home_hero_video);
  const heroBgRaw = content.home_hero_bg || 'https://images.unsplash.com/photo-1580818135730-ebd11086660b?q=80&w=2314&auto=format&fit=crop';
  const heroBgSrcSet = srcSetFor(heroBgRaw, [600, 900, 1200, 1800]) || undefined;

  // Only show service cards that have items; stays always show.
  const visibleServices = useMemo(() => SERVICES.filter((s) => !SERVICE_HAS[s.to] || has[SERVICE_HAS[s.to]]), [has]);
  // Only show budget style cards for groups that have stays.
  const visibleCategories = useMemo(() => CATEGORIES.filter((c) => has[CATEGORY_HAS[c.id]]), [has]);

  // "Find my stay" in the banner: searching opens the Stays page with the AI's picks first.
  const finder = useFindStay();
  const budgetRef = useRef(null);
  // The floating "Find my stay" button on this page brings guests to the box.
  useEffect(() => {
    const focus = () => budgetRef.current?.focus({ preventScroll: true });
    window.addEventListener('findstay:focus', focus);
    return () => window.removeEventListener('findstay:focus', focus);
  }, []);
  const { checkIn, checkOut, guests } = finder.form;
  const tripSearch = checkIn && checkOut ? `/search?${new URLSearchParams({ checkIn, checkOut, guests })}` : '/search';

  // Sliding rows that can also be dragged: the service cards on phones and tablets, the three travel
  // styles on phones (tablets and laptops show them side by side).
  const serviceRow = useRef(null);
  const serviceTrack = useRef(null);
  useMovingRow(serviceRow, serviceTrack, { seconds: 34, query: '(max-width: 1023.98px)' });
  const styleRow = useRef(null);
  const styleTrack = useRef(null);
  useMovingRow(styleRow, styleTrack, { seconds: 30, query: '(max-width: 767.98px)' });

  return (
    <div className="min-h-screen bg-white overflow-x-hidden">
      <section className="relative isolate flex flex-col overflow-hidden bg-[#10241a] text-white lg:min-h-[max(620px,72vh)]">
        <img
          src={optimizedImage(heroBgRaw, 1200)}
          srcSet={heroBgSrcSet}
          sizes={heroBgSrcSet ? '100vw' : undefined}
          alt=""
          fetchPriority="high"
          onLoad={hero.photoReady}
          onError={(event) => {
            hideBrokenImage(event);
            hero.photoReady();
          }}
          className="absolute inset-0 -z-10 h-full w-full object-cover animate-ken-burns"
        />
        {/* The banner video from Admin → Site Content, over the photo (see useHeroVideo). */}
        {hero.video && (
          <video
            {...hero.video}
            autoPlay
            muted
            loop
            playsInline
            disablePictureInPicture
            aria-hidden="true"
            className={`absolute inset-0 -z-10 h-full w-full object-cover transition-opacity duration-1000 ${hero.shown ? 'opacity-100' : 'opacity-0'}`}
          />
        )}
        {/* Darker at the top (logo and menu), behind the text, and at the bottom. */}
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-b from-black/50 via-black/15 to-black/55" />
        <div aria-hidden="true" className="absolute inset-0 -z-10 hidden bg-gradient-to-r from-black/45 via-black/10 to-transparent lg:block" />

        <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-7 pt-[calc(12rem+env(safe-area-inset-top,0px))] pb-24 md:px-10 md:pb-28 lg:px-6 lg:pt-[calc(11.25rem+env(safe-area-inset-top,0px))] lg:pb-16">
          <div className="reveal-on-scroll lg:max-w-[880px]">
            <p className="flex items-center gap-2.5 text-[13px] font-medium uppercase tracking-[0.12em] lg:text-sm">
              <MapPin className="h-[18px] w-[18px] shrink-0 text-[#f8c96c]" strokeWidth={2.4} aria-hidden="true" />
              Munnar, Kerala
              <span aria-hidden="true" className="ml-1 h-px max-w-[150px] flex-1 bg-white/70 lg:max-w-[80px]" />
            </p>
            <h1 className="mt-4 text-[clamp(28px,8.6vw,44px)] font-bold leading-[1.12] tracking-[-0.01em] lg:mt-5 lg:text-[58px] lg:leading-[1.04] xl:text-[64px]">
              Discover Munnar<br />
              with <span className="text-[#c1e7b0]">Travollet</span>
            </h1>
            <p className="mt-4 text-[17px] leading-normal text-white/95 lg:mt-5 lg:text-xl lg:leading-snug">
              <span className="block lg:inline">Stays, jeep safaris, packages</span>{' '}
              and more —<br className="hidden lg:block" />{' '}all in one place.
            </p>
            <div id="find-my-stay" className="-mx-3 mt-8 scroll-mt-28 md:mx-0 lg:mt-9">
              <p className="mb-3 flex items-center gap-2 px-3 text-sm font-medium text-white/95 md:px-0">
                <Sparkles className="h-4 w-4 shrink-0 text-[#f8c96c]" strokeWidth={2} aria-hidden="true" />
                Tell us your budget. Our AI picks your best 3 stays.
              </p>
              <FindStayForm finder={finder} idPrefix="home" variant="hero" budgetRef={budgetRef} />
              <p className="mt-3 px-3 text-sm text-white/90 md:px-0">
                Planning the whole trip?{' '}
                <Link to={tripSearch} className="font-semibold text-white underline underline-offset-4 hover:text-[#f8c96c]">
                  Search packages &amp; experiences
                </Link>
              </p>
            </div>
          </div>
        </div>

        {/* On phones and tablets the photo ends in a soft curve into the next section. */}
        <svg aria-hidden="true" viewBox="0 0 400 28" preserveAspectRatio="none" className="absolute inset-x-0 -bottom-px h-5 w-full text-[#f7f2ec] md:h-7 lg:hidden">
          <path fill="currentColor" d="M0 17C80 25 170 24 250 14C320 6 362 3 400 5V28H0Z" />
        </svg>
        {/* The video's pause button, in the bottom corner in line with the search box. */}
        {hero.shown && (
          <div className="pointer-events-none absolute inset-x-0 bottom-7 md:bottom-10 lg:bottom-8">
            <div className="mx-auto flex max-w-7xl justify-end px-4 md:px-10 lg:px-6">
              <VideoToggle paused={hero.paused} onToggle={hero.togglePaused} className="pointer-events-auto" />
            </div>
          </div>
        )}
      </section>

      <section id="services" className={`${CREAM} px-5 pt-12 pb-16 md:px-10 md:pt-14 lg:px-0 lg:pt-10 lg:pb-20`}>
        <div className="mx-auto max-w-7xl lg:px-6">
          <div className="reveal-on-scroll text-center">
            <p className="inline-flex items-center gap-3 text-xs font-medium uppercase tracking-[0.2em] text-[#1d3a29] md:text-[13px]">
              <span aria-hidden="true" className="h-px w-6 bg-[#1d3a29]/40" />
              Our Services
              <span aria-hidden="true" className="h-px w-6 bg-[#1d3a29]/40" />
            </p>
            <h2 className="mt-2 text-[26px] font-bold leading-[1.15] text-[#0e1f15] md:text-[30px] lg:text-[32px]">
              Plan Your Perfect <br className="sm:hidden" />Munnar Trip
            </h2>
          </div>
          <div ref={serviceRow} className="service-row moving-row reveal-on-scroll -mx-5 mt-6 overflow-hidden md:-mx-10 lg:mx-0 lg:mt-7 lg:overflow-visible">
            <div ref={serviceTrack} className={`service-track moving-track ml-5 flex w-max md:ml-10 lg:ml-0 lg:grid lg:w-auto lg:gap-4 ${visibleServices.length <= 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-4'}`}>
              {[...visibleServices, ...visibleServices].map((service, index) => (
                <ServiceCard
                  key={`${service.key}-${index}`}
                  service={service}
                  image={content[service.key] || unsplash(service.photo)}
                  copy={index >= visibleServices.length}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      {visibleCategories.length > 0 && (
      <section id="journey-style" className="py-24 bg-white">
        <div className="max-w-[1400px] mx-auto px-6">
          <div className="flex justify-between items-end mb-16 reveal-on-scroll">
            <div>
              <h2 className="text-3xl md:text-4xl font-bold text-black mb-2 uppercase tracking-wide">Your Journey Style</h2>
              <p className="text-gray-500 font-light text-lg">Choose the right stay for your Munnar trip.</p>
            </div>
            <div className="hidden md:flex">
              <Link to="/stays" className="btn-unified items-center">
                View All <span className="ml-2">&rarr;</span>
              </Link>
            </div>
          </div>

          <div ref={styleRow} className="style-row moving-row -mx-6 overflow-hidden pb-8 hide-scrollbar motion-reduce:snap-x motion-reduce:snap-mandatory md:mx-0 md:overflow-x-auto md:pb-0">
            <div ref={styleTrack} className={`style-track moving-track ml-6 flex w-max md:ml-0 md:grid md:w-auto md:gap-10 ${visibleCategories.length === 1 ? 'md:grid-cols-1' : visibleCategories.length === 2 ? 'md:grid-cols-2' : 'md:grid-cols-3'}`}>
              {[...visibleCategories, ...visibleCategories].map((category, index) => (
                <StyleCard
                  key={`${category.id}-${index}`}
                  category={category}
                  image={content[category.image] || category.fallback}
                  index={index}
                  copy={index >= visibleCategories.length}
                />
              ))}
            </div>
          </div>

          <div className="mt-12 text-center md:hidden reveal-on-scroll">
            <Link to="/stays" className="btn-unified">
              View All <span className="ml-2">&rarr;</span>
            </Link>
          </div>

          <CustomizeCTA className="mt-12 md:mt-16 reveal-on-scroll" />
        </div>
      </section>
      )}

      {/* Text above the photo on phones and tablets, beside it on laptops. */}
      <section className="py-20 lg:py-32 bg-gray-50 overflow-hidden">
        <div className="max-w-[1400px] mx-auto px-6">
          <div className="flex flex-col lg:flex-row items-center gap-14 lg:gap-20">
            <div className="w-full lg:w-1/2 reveal-on-scroll">
              <span className="text-sm font-bold text-gray-500 uppercase tracking-[0.2em] mb-6 block">Who We Are</span>
              <h2 className="text-4xl lg:text-6xl font-bold text-black mb-8 leading-tight font-serif">
                Munnar Trips,<br />
                <span className="text-gray-400">Planned Properly</span>
              </h2>
              <p className="text-gray-600 text-xl mb-12 leading-relaxed font-light">
                We are a team of locals from Munnar who plan every trip personally — stay, driver, pickups and sightseeing in one request. No guesswork, no call centres.
              </p>
              <div className="flex flex-col sm:flex-row gap-8 sm:gap-16">
                <div>
                  <p className="text-lg font-bold text-black mb-1 font-serif">Local team in Munnar</p>
                  <p className="text-gray-400 text-sm leading-snug">We know the roads, the weather and the stays.</p>
                </div>
                <div>
                  <p className="text-lg font-bold text-black mb-1 font-serif">Confirmed by phone or WhatsApp</p>
                  <p className="text-gray-400 text-sm leading-snug">A real person checks and confirms your booking.</p>
                </div>
                <div>
                  <p className="text-lg font-bold text-black mb-1 font-serif">No online payment</p>
                  <p className="text-gray-400 text-sm leading-snug">Pay only after we confirm everything with you.</p>
                </div>
              </div>
            </div>
            <div className="w-full lg:w-1/2 relative reveal-on-scroll" style={{ transitionDelay: '200ms' }}>
              <div className="absolute -top-12 -left-12 w-24 h-24 bg-gray-200 rounded-full z-0 opacity-50"></div>
              <div className="absolute -bottom-12 -right-12 w-32 h-32 border-2 border-gray-200 rounded-full z-0 opacity-50"></div>
              {content.home_philosophy_bg ? (
                <StoryPhoto
                  src={optimizedImage(content.home_philosophy_bg, 1300)}
                  srcSet={srcSetFor(content.home_philosophy_bg, [600, 900, 1300]) || undefined}
                  sizes="(min-width: 1024px) 50vw, 100vw"
                  alt="Our Story"
                  loading="lazy"
                  decoding="async"
                  onError={hideBrokenImage}
                  className="lg:h-[700px]"
                />
              ) : (
                <StoryPhoto
                  src="/images/about.jpg"
                  srcSet="/images/about.jpg 900w, /images/about-1300.jpg 1300w"
                  sizes="(min-width: 1024px) 50vw, 100vw"
                  alt="Our Story"
                  loading="lazy"
                  decoding="async"
                  className="lg:h-[700px]"
                />
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

export default HomePage;
