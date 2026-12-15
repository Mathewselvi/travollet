import { useEffect, useMemo } from 'react';
import { Link, Navigate, useLocation, useNavigationType, useSearchParams } from 'react-router-dom';
import { useTrip } from '../context/hooks';
import PageHero from './ui/PageHero';
import ItemCard from './ItemCard';
import CatalogGrid from './CatalogGrid';
import DateBar from './DateBar';
import SkeletonLoader from './common/SkeletonLoader';
import useAsync from '../utils/useAsync';
import usePageMeta from '../utils/usePageMeta';
import { formatDate, nightsBetween, plural } from '../utils/format';
import { datesInAddress, datesQuery, forgetDates, knownDates, rememberDates, sameDates } from '../utils/guestDates';
import { userAPI } from '../utils/api';
import FindStayPicks from './findStay/FindStayPicks';
import { searchFromAddress } from './findStay/useFindStay';
import CustomizeCTA from './CustomizeCTA';

// The AI's picks for a "Find my stay" search (Stays page only).
const loadPicks = (search) => userAPI.findMyStay(search).then((r) => r.data);

// Photo banner, a card that overlaps it, then every item as a card. With `browse` the card takes
// the dates right here: then only what is free for them is listed, with the price, filters,
// sorting and saved items. `load(key)` gets 'all' or { checkIn, checkOut, guests }. Without it
// the card links to the search page.
const Listing = ({ meta, imageKey, fallback, title, subtitle, cta, heading, load, type, loadError, emptyTitle, emptyText = 'Tell us what you need and we\'ll arrange it.', browse = false, dateLabels = {} }) => {
  usePageMeta(...meta);
  const [params, setParams] = useSearchParams();
  const dates = browse ? datesInAddress(params) : null;
  const { data: items, loading, error } = useAsync(dates || 'all', load);
  // A "Find my stay" search in the address: the AI's picks go first, the other stays below them.
  const aiSearch = type === 'stay' ? searchFromAddress(params) : null;
  const picks = useAsync(aiSearch, loadPicks);
  const pickIds = useMemo(() => new Set((picks.data?.picks || []).map((item) => item._id)), [picks.data]);
  const listed = aiSearch && items ? items.filter((item) => !pickIds.has(item._id)) : items;
  const search = (next) => setParams({ checkIn: next.checkIn, checkOut: next.checkOut, guests: String(next.guests) }, { replace: true });
  const clear = () => {
    forgetDates();
    setParams({}, { replace: true });
  };
  const { checkIn, checkOut, guests } = dates || {};
  useEffect(() => {
    rememberDates({ checkIn, checkOut, guests });
  }, [checkIn, checkOut, guests]);

  return (
    <div className="min-h-screen bg-gray-50 pb-20">
      <PageHero imageKey={imageKey} fallback={fallback} title={title} subtitle={subtitle} />

      <div className="max-w-7xl mx-auto px-6 -mt-20 relative z-10">
        {aiSearch ? (
          <FindStayPicks search={aiSearch} picks={picks} />
        ) : browse ? (
          <div className="bg-white rounded-2xl shadow-xl p-6 sm:p-8 mb-12 border border-gray-100">
            <div className="mb-6">
              <h2 className="text-2xl font-serif font-bold mb-2 text-black">{dates ? 'Your Dates' : cta.title}</h2>
              <p className="text-gray-600">{dates ? 'Only what is free on these dates is shown below.' : cta.text}</p>
            </div>
            <DateBar
              key={dates ? `${dates.checkIn}|${dates.checkOut}|${dates.guests}` : 'none'}
              idPrefix={`${type}-dates`}
              checkIn={dates?.checkIn}
              checkOut={dates?.checkOut}
              guests={dates?.guests}
              onSearch={search}
              onClear={clear}
              fromLabel={dateLabels.from}
              toLabel={dateLabels.to}
              guestsLabel={dateLabels.guests}
            />
            {cta.link && (
              <p className="text-sm text-gray-500 mt-4">
                {cta.link.text}{' '}
                <Link to={cta.link.to} className="text-black font-bold border-b border-black hover:text-gold hover:border-gold transition-colors">{cta.link.label}</Link>
              </p>
            )}
          </div>
        ) : (
          <div className="bg-white rounded-2xl shadow-xl p-8 mb-12 flex flex-col md:flex-row items-center justify-between gap-6 border border-gray-100">
            <div>
              <h2 className="text-2xl font-serif font-bold mb-2 text-black">{cta.title}</h2>
              <p className="text-gray-600">{cta.text}</p>
            </div>
            <Link to="/search" className="btn-unified whitespace-nowrap bg-black text-white hover:bg-gray-800">
              Check Availability
            </Link>
          </div>
        )}

        <CustomizeCTA to={`/customize${datesQuery(dates)}`} />

        <div className="flex items-center gap-4 mb-8 mt-16">
          <h2 className="text-3xl font-serif font-bold text-black">{aiSearch ? `More ${heading.charAt(0).toLowerCase()}${heading.slice(1)}` : heading}</h2>
          <div className="h-px bg-gray-200 flex-grow"></div>
        </div>
        {dates && items?.length > 0 && (
          <p className="text-gray-600 -mt-4 mb-6">
            Free on {formatDate(dates.checkIn, { weekday: 'short', year: undefined })} – {formatDate(dates.checkOut, { weekday: 'short', year: undefined })}
            {' · '}{plural(nightsBetween(dates.checkIn, dates.checkOut), type === 'stay' ? 'night' : 'day')} · {plural(dates.guests, type === 'transport' ? 'traveller' : 'guest')}
          </p>
        )}

        {browse ? (
          <CatalogGrid
            type={type}
            items={listed}
            loading={loading}
            error={error}
            dates={dates}
            loadError={loadError}
            emptyTitle={emptyTitle}
            emptyText={emptyText}
          />
        ) : loading && !items ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {[1, 2, 3].map((card) => (
              <div key={card} className="bg-white rounded-xl overflow-hidden shadow-sm border border-gray-100 p-4">
                <SkeletonLoader height="h-48" className="rounded-xl mb-4" />
                <SkeletonLoader height="h-6" width="w-3/4" className="mb-2" />
                <SkeletonLoader height="h-4" width="w-1/2" className="mb-4" />
                <SkeletonLoader height="h-10" width="w-full" className="rounded-lg" />
              </div>
            ))}
          </div>
        ) : error && !items ? (
          <div className="text-center py-20">
            <h3 className="text-2xl text-gray-900 font-medium mb-3">{loadError}</h3>
            <p className="text-gray-500">Please check your connection and refresh the page.</p>
          </div>
        ) : items.length === 0 ? (
          <div className="text-center py-20">
            <h3 className="text-2xl text-gray-900 font-medium mb-3">{emptyTitle}</h3>
            <p className="text-gray-500 mb-8">{emptyText}</p>
            <Link to="/contact" className="btn-unified">Contact Us</Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {items.map((item) => <ItemCard key={item._id} item={item} type={type} />)}
          </div>
        )}
      </div>
    </div>
  );
};

// The Stays, Experiences and Bikes & Vehicles pages. They open with the dates the visitor
// already chose on another page; a visitor coming back after changing them sees the new ones.
const ListingPage = (props) => {
  const { trip } = useTrip();
  const [params] = useSearchParams();
  const { key } = useLocation();
  const back = useNavigationType() === 'POP' && key !== 'default';
  const inAddress = datesInAddress(params);
  const known = props.browse ? knownDates(trip) : null;
  if (known && (!inAddress || (back && !sameDates(inAddress, known)))) {
    // Keep a "Find my stay" search (budget, wishes) when the dates are added.
    const next = new URLSearchParams(datesQuery(known));
    for (const name of ['budget', 'wants']) if (params.get(name)) next.set(name, params.get(name));
    return <Navigate to={`?${next}`} replace />;
  }
  return <Listing {...props} />;
};

export default ListingPage;
