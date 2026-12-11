import { Link, useSearchParams } from 'react-router-dom';
import PageHero from './ui/PageHero';
import ItemCard from './ItemCard';
import CatalogGrid from './CatalogGrid';
import DateBar from './DateBar';
import SkeletonLoader from './common/SkeletonLoader';
import useAsync from '../utils/useAsync';
import usePageMeta from '../utils/usePageMeta';
import { formatDate, nightsBetween, plural, todayInput } from '../utils/format';

const MAX_NIGHTS = 30;
const MAX_GUESTS = 20;

// Dates in the address (?checkIn=…&checkOut=…&guests=…), so a list with prices can be shared.
const datesFrom = (params) => {
  const checkIn = params.get('checkIn') || '';
  const checkOut = params.get('checkOut') || '';
  const guests = Math.min(MAX_GUESTS, Math.max(1, Math.floor(Number(params.get('guests'))) || 2));
  const nights = nightsBetween(checkIn, checkOut);
  return checkIn && checkOut && checkIn >= todayInput() && nights >= 1 && nights <= MAX_NIGHTS
    ? { checkIn, checkOut, guests }
    : null;
};

// The Stays, Experiences and Bikes & Vehicles pages: photo banner, a card that overlaps it,
// then every item as a card. With `browse` the card takes the dates
// right here, and the list gets filters, sorting, saved items and the price for those dates;
// `load(key)` gets 'all' or { checkIn, checkOut, guests }. Without it the card links to the
// search page.
const ListingPage = ({ meta, imageKey, fallback, title, subtitle, cta, heading, load, type, loadError, emptyTitle, emptyText = 'Tell us what you need and we\'ll arrange it.', browse = false, dateLabels = {} }) => {
  usePageMeta(...meta);
  const [params, setParams] = useSearchParams();
  const dates = browse ? datesFrom(params) : null;
  const { data: items, loading, error } = useAsync(dates || 'all', load);
  const search = (next) => setParams({ checkIn: next.checkIn, checkOut: next.checkOut, guests: String(next.guests) }, { replace: true });
  const clear = () => setParams({}, { replace: true });

  return (
    <div className="min-h-screen bg-gray-50 pb-20">
      <PageHero imageKey={imageKey} fallback={fallback} title={title} subtitle={subtitle} />

      <div className="max-w-7xl mx-auto px-6 -mt-20 relative z-10">
        {browse ? (
          <div className="bg-white rounded-2xl shadow-xl p-6 sm:p-8 mb-12 border border-gray-100">
            <div className="mb-6">
              <h2 className="text-2xl font-serif font-bold mb-2 text-black">{cta.title}</h2>
              <p className="text-gray-600">{cta.text}</p>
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

        <div className="flex items-center gap-4 mb-8 mt-16">
          <h2 className="text-3xl font-serif font-bold text-black">{heading}</h2>
          <div className="h-px bg-gray-200 flex-grow"></div>
        </div>
        {dates && (
          <p className="text-gray-600 -mt-4 mb-6">
            Prices for {formatDate(dates.checkIn, { weekday: 'short', year: undefined })} – {formatDate(dates.checkOut, { weekday: 'short', year: undefined })}
            {' · '}{plural(nightsBetween(dates.checkIn, dates.checkOut), type === 'stay' ? 'night' : 'day')} · {plural(dates.guests, type === 'transport' ? 'traveller' : 'guest')}
          </p>
        )}

        {browse ? (
          <CatalogGrid
            type={type}
            items={items}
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

export default ListingPage;
