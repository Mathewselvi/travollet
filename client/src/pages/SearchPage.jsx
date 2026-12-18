import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import PageHero from '../components/ui/PageHero';
import ItemCard from '../components/ItemCard';
import RequestItemDialog from '../components/RequestItemDialog';
import TripSearchForm from '../components/TripSearchForm';
import SkeletonLoader from '../components/common/SkeletonLoader';
import { useTrip } from '../context/hooks';
import { tourPackageAPI, userAPI } from '../utils/api';
import { activityTotal, addDaysInput, formatDate, formatMoney, nightsBetween, plural, todayInput } from '../utils/format';
import { isWholeBooking, roomsText } from '../utils/stayRooms';
import { knownDates, rememberDates } from '../utils/guestDates';
import { firstImage, handleImageError } from '../utils/images';
import useAsync from '../utils/useAsync';
import usePageMeta from '../utils/usePageMeta';

const HERO_FALLBACK = 'https://images.unsplash.com/photo-1580818135730-ebd11086660b?q=80&w=2314&auto=format&fit=crop';
const MAX_GUESTS = 20;
const MAX_NIGHTS = 30;

const loadResults = ([checkIn, checkOut, guests]) => Promise.all([
  tourPackageAPI.getTourPackages({ checkIn, guests }),
  userAPI.getStays('all', { checkIn, checkOut, guests }),
  userAPI.getSightseeing({ checkIn, checkOut, guests }),
  userAPI.getTransportation({ checkIn, checkOut })
]).then(([packages, stays, experiences, vehicles]) => ({
  packages: packages.data,
  stays: stays.data,
  experiences: experiences.data,
  vehicles: vehicles.data
}));

const packageNights = (pkg) => Math.max(1, pkg.duration?.nights || pkg.duration?.days || 1);

const SectionHeader = ({ title, subtitle }) => (
  <div className="mb-8 mt-16">
    <div className="flex items-center gap-4">
      <h2 className="text-3xl font-serif font-bold text-black">{title}</h2>
      <div className="h-px bg-gray-200 flex-grow"></div>
    </div>
    {subtitle && <p className="text-gray-500 font-light text-lg mt-2">{subtitle}</p>}
  </div>
);

const TabButton = ({ active, onClick, children }) => (
  <button
    type="button"
    role="tab"
    aria-selected={active}
    onClick={onClick}
    className={`pb-4 text-sm font-bold uppercase tracking-widest transition-colors border-b-2 whitespace-nowrap ${active ? 'border-black text-black' : 'border-transparent text-gray-400 hover:text-gray-600'}`}
  >
    {children}
  </button>
);

// A ready-made package on the searched start date, with the total for the group.
const PackageCard = ({ pkg, query, fit, checkIn, guests }) => {
  const nights = packageNights(pkg);
  const available = pkg.availability?.available !== false;
  return (
    <div className="group bg-white rounded-2xl overflow-hidden border border-gray-100 hover:border-gold/50 transition-all duration-500 hover:shadow-2xl hover:shadow-gray-200/50 flex flex-col">
      <Link to={`/packages/${pkg._id}?${query}`} className="block relative h-56 overflow-hidden" tabIndex={-1} aria-hidden="true">
        <img
          src={firstImage(pkg, 800)}
          alt={pkg.title}
          loading="lazy"
          decoding="async"
          onError={handleImageError}
          className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
        />
        <div className="absolute top-4 left-4 bg-black/85 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider text-gold">
          {fit === 'exact' ? 'Matches your dates' : 'Fits inside your dates'}
        </div>
        <div className="absolute top-4 right-4 bg-white/95 px-4 py-1 rounded-full border border-gray-100 shadow-sm">
          <span className="text-gold font-bold text-sm">{pkg.duration?.days} Days</span>
        </div>
      </Link>

      <div className="p-8 flex flex-col flex-grow">
        <h3 className="text-2xl font-bold text-black group-hover:text-gold transition-colors mb-3">{pkg.title}</h3>
        <p className="text-gray-600 mb-4 line-clamp-2 text-sm leading-relaxed">{pkg.description}</p>
        <p className="text-sm text-gray-500 mb-2">
          {formatDate(checkIn, { year: undefined })} – {formatDate(addDaysInput(checkIn, nights), { year: undefined })} · {plural(nights, 'night')}
        </p>
        {available ? (
          <p className="text-sm text-green-600 font-bold flex items-center gap-1 mb-6">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" /></svg>
            Available
          </p>
        ) : (
          <p className="text-sm text-red-600 font-bold mb-6">{pkg.availability?.message || 'Not available on these dates'}</p>
        )}

        <div className="flex items-center justify-between gap-4 mt-auto border-t border-gray-100 pt-6">
          <div>
            <span className="text-xs text-gray-400 uppercase tracking-wider block mb-1">Total for {plural(guests, 'person', 'people')}</span>
            <span className="text-2xl font-bold text-black">{formatMoney(pkg.totalPrice ?? pkg.price)}</span>
          </div>
          <Link
            to={available ? `/packages/${pkg._id}/book?${query}` : `/packages/${pkg._id}?${query}`}
            className="px-6 py-3 bg-black text-white font-medium text-sm tracking-widest uppercase hover:bg-gold hover:text-white transition-all duration-300 rounded-lg text-center whitespace-nowrap"
          >
            {available ? 'Book Now' : 'View Details'}<span className="sr-only">: {pkg.title}</span>
          </Link>
        </div>
      </div>
    </div>
  );
};

const GridSkeleton = () => (
  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8" aria-hidden="true">
    {[1, 2, 3].map((card) => (
      <div key={card} className="bg-white rounded-xl overflow-hidden shadow-sm border border-gray-100 p-4">
        <SkeletonLoader height="h-48" className="rounded-xl mb-4" />
        <SkeletonLoader height="h-6" width="w-3/4" className="mb-2" />
        <SkeletonLoader height="h-4" width="w-full" className="mb-1" />
        <SkeletonLoader height="h-4" width="w-1/2" className="mb-4" />
        <SkeletonLoader height="h-10" width="w-full" className="rounded-lg" />
      </div>
    ))}
  </div>
);

const requestButton = (onClick, name) => (
  <button
    type="button"
    onClick={onClick}
    className="block w-full text-center py-3 bg-black text-white rounded-lg text-sm font-medium uppercase tracking-wider hover:bg-gold hover:text-black transition-all duration-300"
  >
    Request<span className="sr-only">: {name}</span>
  </button>
);

// Results for "check-in, check-out, travellers": ready-made packages that fit the dates,
// a way into the trip builder with the dates filled in, and stays, experiences and vehicles
// that can be requested on their own.
const SearchPage = () => {
  const [searchParams] = useSearchParams();
  const checkIn = searchParams.get('checkIn') || '';
  const checkOut = searchParams.get('checkOut') || '';
  const guests = Math.min(MAX_GUESTS, Math.max(1, Math.floor(Number(searchParams.get('guests'))) || 2));
  const nights = nightsBetween(checkIn, checkOut);
  const valid = Boolean(checkIn && checkOut && checkIn >= todayInput() && nights >= 1 && nights <= MAX_NIGHTS);
  const query = new URLSearchParams({ checkIn, checkOut, guests: String(guests) }).toString();

  usePageMeta('Your Munnar trip', 'Packages, stays, experiences and vehicles available for your dates in Munnar.');
  const { data, loading, error } = useAsync(valid ? [checkIn, checkOut, String(guests)] : null, loadResults);
  const { trip } = useTrip();
  // The stays, bikes and experiences pages open with these dates from now on.
  useEffect(() => {
    if (valid) rememberDates({ checkIn, checkOut, guests });
  }, [valid, checkIn, checkOut, guests]);
  const [tab, setTab] = useState('stays');
  const [requesting, setRequesting] = useState(null);
  const closeRequest = useCallback(() => setRequesting(null), []);

  const packages = (data?.packages || [])
    .map((pkg) => ({ pkg, nights: packageNights(pkg) }))
    .filter(({ nights: n }) => n <= nights)
    .sort((a, b) => Number(b.nights === nights) - Number(a.nights === nights)
      || Number(b.pkg.availability?.available !== false) - Number(a.pkg.availability?.available !== false)
      || b.nights - a.nights);
  const longer = (data?.packages || []).filter((pkg) => packageNights(pkg) > nights).length;
  const stays = data?.stays || [];
  const experiences = data?.experiences || [];
  const vehicles = data?.vehicles || [];

  const tabs = [
    { id: 'stays', label: 'Stays', items: stays, type: 'stay', empty: 'No stays have rooms for your group on these dates.' },
    { id: 'experiences', label: 'Experiences', items: experiences, type: 'activity', empty: 'No experiences have places left on these dates.' },
    { id: 'vehicles', label: 'Vehicles', items: vehicles, type: 'transport', empty: 'No vehicles are free on these dates.' }
  ];
  const current = tabs.find((t) => t.id === tab) || tabs[0];

  const noteFor = (type, item) => {
    if (type === 'stay') {
      const rooms = item.quote?.rooms || item.roomsNeeded || 1;
      const total = item.quote?.total ?? item.pricePerNight * nights * rooms;
      return `${formatMoney(total)} for ${plural(nights, 'night')} · ${roomsText({ ...item.quote, rooms })}${item.quote?.roomTypeName && !isWholeBooking(item.quote) ? ` (${item.quote.roomTypeName})` : ''}`;
    }
    if (type === 'activity') return `${formatMoney(activityTotal(item, guests))} for ${plural(guests, 'traveller')}`;
    return `${formatMoney(item.pricePerDay * nights)} for ${plural(nights, 'day')}${item.freeCount ? ` · ${item.freeCount} free` : ''}`;
  };

  return (
    <div className="min-h-screen bg-gray-50 pb-20">
      <PageHero
        imageKey="home_hero_bg"
        fallback={HERO_FALLBACK}
        title={<>Your Munnar <span className="text-gold">Trip</span></>}
        subtitle={valid
          ? `${formatDate(checkIn, { weekday: 'short', year: undefined })} – ${formatDate(checkOut, { weekday: 'short', year: undefined })} · ${plural(nights, 'night')} · ${plural(guests, 'traveller')}`
          : 'Tell us your dates and group to see what is available.'}
      />

      <div className="max-w-7xl mx-auto px-4 md:px-6 -mt-20 relative z-10">
        <div className="bg-white rounded-2xl shadow-xl p-6 md:p-8 mb-12 border border-gray-100">
          <h2 className="text-2xl font-serif font-bold mb-6 text-black">{valid ? 'Change Your Search' : 'Plan Your Trip'}</h2>
          <TripSearchForm key={query} variant="card" idPrefix="results" initial={valid ? { checkIn, checkOut, guests } : knownDates(trip) || {}} />
        </div>

        {valid && (
          error && !data ? (
            <div className="text-center py-20">
              <h2 className="text-2xl text-gray-900 font-medium mb-3">We couldn&apos;t load what&apos;s available</h2>
              <p className="text-gray-500">Please check your connection and refresh the page.</p>
            </div>
          ) : (
            <>
              <SectionHeader title="Packages for Your Dates" subtitle={`Ready-made trips starting ${formatDate(checkIn, { weekday: 'short', year: undefined })}, priced for ${plural(guests, 'traveller')}.`} />
              {loading && !data ? <GridSkeleton /> : packages.length === 0 ? (
                <p className="text-center py-12 text-gray-500 italic">
                  No ready-made package fits {plural(nights, 'night')}. Build your own trip below, or pick a single stay or experience.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                  {packages.map(({ pkg, nights: n }) => (
                    <PackageCard key={pkg._id} pkg={pkg} query={query} checkIn={checkIn} guests={guests} fit={n === nights ? 'exact' : 'inside'} />
                  ))}
                </div>
              )}
              {longer > 0 && (
                <p className="text-sm text-gray-500 mt-6">
                  {plural(longer, 'more package')} {longer === 1 ? 'needs' : 'need'} a longer stay than your dates.{' '}
                  <Link to="/packages" className="text-black font-bold border-b border-black hover:text-gold hover:border-gold transition-colors">See all packages</Link>
                </p>
              )}

              <div className="bg-black text-white rounded-2xl p-8 md:p-12 mt-16 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
                <div>
                  <span className="text-gold text-xs font-bold uppercase tracking-[0.2em] block mb-3">Custom Trip</span>
                  <h2 className="text-3xl font-serif font-bold mb-2">Build Your Own Trip</h2>
                  <p className="text-gray-400 max-w-xl">Pick your stay, vehicle and experiences for these dates, and see the price as you go.</p>
                </div>
                <Link
                  to={`/customize?${query}`}
                  className="px-8 py-4 border-2 border-white text-white text-sm font-bold uppercase tracking-widest hover:bg-gold hover:border-gold hover:text-black transition-all duration-300 whitespace-nowrap"
                >
                  Start Planning
                </Link>
              </div>

              <SectionHeader title="Book Just One Thing" subtitle="Only need a room, a jeep safari or a scooter? Request it on its own." />
              <div className="flex gap-8 border-b border-gray-200 mb-8 overflow-x-auto hide-scrollbar" role="tablist" aria-label="Book one thing">
                {tabs.map((t) => (
                  <TabButton key={t.id} active={t.id === current.id} onClick={() => setTab(t.id)}>
                    {t.label}{data ? ` (${t.items.length})` : ''}
                  </TabButton>
                ))}
              </div>
              <div role="tabpanel" aria-label={current.label}>
                {loading && !data ? <GridSkeleton /> : current.items.length === 0 ? (
                  <p className="text-center py-12 text-gray-500 italic">
                    {current.empty} <Link to="/contact" className="underline hover:text-black">Ask us</Link>.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                    {current.items.map((item) => (
                      <ItemCard
                        key={item._id}
                        item={item}
                        type={current.type}
                        query={`?${query}`}
                        note={noteFor(current.type, item)}
                        action={requestButton(() => setRequesting({ type: current.type, item }), item.name)}
                      />
                    ))}
                  </div>
                )}
              </div>
            </>
          )
        )}
      </div>

      {requesting && (
        <RequestItemDialog
          type={requesting.type}
          item={requesting.item}
          search={{ checkIn, checkOut, guests }}
          onClose={closeRequest}
        />
      )}
    </div>
  );
};

export default SearchPage;
