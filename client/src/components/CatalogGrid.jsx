import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSettings } from '../context/hooks';
import ItemCard from './ItemCard';
import RequestItemDialog from './RequestItemDialog';
import SkeletonLoader from './common/SkeletonLoader';
import { whatsappLink } from '../utils/contact';
import { datedNote } from '../utils/datedNote';
import { activityTotal, formatDate, plural } from '../utils/format';
import { datesQuery } from '../utils/guestDates';
import { useSavedList } from '../utils/saved';

// The cards of the Stays, Experiences and Bikes & Vehicles pages, with filters, sorting and the visitor's saved
// ones. With dates the list holds only what is free for them: each card shows the price, has a
// Request button, and opens its page with the dates filled in.

const STAY_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'basic', label: 'Basic', test: (s) => s.category === 'basic' },
  { id: 'premium', label: 'Premium', test: (s) => s.category === 'premium' },
  { id: 'luxury', label: 'Luxury', test: (s) => s.category === 'luxury' }
];
const ACTIVITY_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'short', label: 'Under 3 hours', test: (a) => a.durationHours > 0 && a.durationHours < 3 },
  { id: 'half', label: 'Half day', test: (a) => a.durationHours >= 3 && a.durationHours <= 6 },
  { id: 'full', label: 'Full day', test: (a) => a.durationHours > 6 },
  { id: 'private', label: 'Private trips', test: (a) => typeof a.privatePrice === 'number' },
  { id: 'kids', label: 'Good with kids', test: (a) => !a.minAge || a.minAge <= 6 }
];
const VEHICLE_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'scooty', label: 'Scooty', test: (v) => v.type === 'scooter_rental' },
  { id: 'bike', label: 'Bike', test: (v) => v.type === 'bike_rental' },
  { id: 'cab', label: 'Cab with driver', test: (v) => v.type === 'cab_with_driver' }
];
const FILTERS = { stay: STAY_FILTERS, activity: ACTIVITY_FILTERS, transport: VEHICLE_FILTERS };
const SORTS = [
  { id: 'recommended', label: 'Recommended' },
  { id: 'price-low', label: 'Price: low to high' },
  { id: 'price-high', label: 'Price: high to low' },
  { id: 'rating', label: 'Top rated', types: ['stay', 'activity'] }
];

const priceOf = (type, item, guests) => ({
  stay: () => item.quote?.total ?? item.pricePerNight,
  transport: () => item.pricePerDay,
  activity: () => activityTotal(item, guests)
}[type]() || 0);

const Chip = ({ active, onClick, children }) => (
  <button
    type="button"
    aria-pressed={active}
    onClick={onClick}
    className={`px-4 py-2 rounded-full text-sm font-medium border transition-colors whitespace-nowrap ${active ? 'bg-black text-white border-black' : 'bg-white text-gray-700 border-gray-200 hover:border-black'}`}
  >
    {children}
  </button>
);

const GridSkeleton = () => (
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
);

const NONE_FREE = {
  stay: 'No stays are free for your dates and group',
  transport: 'Nothing is free on your dates',
  activity: 'Nothing has places left for your dates and group'
};

const CatalogGrid = ({ type, items, loading, error, dates, loadError, emptyTitle, emptyText }) => {
  const { settings } = useSettings();
  const saved = useSavedList();
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('recommended');
  const [requesting, setRequesting] = useState(null);
  const closeRequest = useCallback(() => setRequesting(null), []);
  const filters = FILTERS[type].filter((f) => !f.test || (items || []).some(f.test));
  // The saved ones in this list.
  const listed = new Set((items || []).map((item) => item._id));
  const savedIds = new Set(saved.filter((s) => s.type === type && listed.has(s.id)).map((s) => s.id));
  const dated = Boolean(dates?.checkIn);
  const guests = dates?.guests || 1;

  if (loading && !items) return <GridSkeleton />;
  if (error && !items) {
    return (
      <div className="text-center py-20">
        <h3 className="text-2xl text-gray-900 font-medium mb-3">{loadError}</h3>
        <p className="text-gray-500">Please check your connection and refresh the page.</p>
      </div>
    );
  }
  if (!items.length) {
    const ask = dated ? whatsappLink(settings.whatsappNumber, `Hi! I am looking for ${{ stay: 'a stay', transport: 'a bike or cab', activity: 'something to do' }[type]} in Munnar on ${formatDate(dates.checkIn)} – ${formatDate(dates.checkOut)} for ${plural(guests, 'person', 'people')}. What do you have?`) : null;
    return (
      <div className="text-center py-20">
        <h3 className="text-2xl text-gray-900 font-medium mb-3">{dated ? NONE_FREE[type] : emptyTitle}</h3>
        <p className="text-gray-500 mb-8">{dated ? 'Try other dates above, or ask us: we may still find something for you.' : emptyText}</p>
        {ask
          ? <a href={ask} target="_blank" rel="noopener noreferrer" className="btn-unified">Ask Us on WhatsApp</a>
          : <Link to="/contact" className="btn-unified">Contact Us</Link>}
      </div>
    );
  }

  // Back to "All" when the last saved card is un-hearted, or the chosen filter no longer applies.
  const active = (filter === 'saved' ? savedIds.size > 0 : filters.some((f) => f.id === filter)) ? filter : 'all';
  const current = active === 'saved' ? { test: (item) => savedIds.has(item._id) } : filters.find((f) => f.id === active) || filters[0];
  const shown = items.filter((item) => !current.test || current.test(item));
  const sorted = [...shown].sort((a, b) => {
    if (sort === 'price-low') return priceOf(type, a, guests) - priceOf(type, b, guests);
    if (sort === 'price-high') return priceOf(type, b, guests) - priceOf(type, a, guests);
    if (sort === 'rating') return (b.rating || 0) - (a.rating || 0) || (b.reviewCount || 0) - (a.reviewCount || 0);
    return 0;
  });

  return (
    <>
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-8">
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" role="group" aria-label="Filter" data-lenis-prevent>
          {filters.map((f) => <Chip key={f.id} active={active === f.id} onClick={() => setFilter(f.id)}>{f.label}</Chip>)}
          {savedIds.size > 0 && <Chip active={active === 'saved'} onClick={() => setFilter('saved')}>♥ Saved ({savedIds.size})</Chip>}
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <label htmlFor={`${type}-sort`} className="text-sm text-gray-500 whitespace-nowrap">Sort by</label>
          <select id={`${type}-sort`} value={sort} onChange={(e) => setSort(e.target.value)} className="px-3 py-2 bg-white border border-gray-200 rounded-lg text-base md:text-sm text-black focus:outline-none focus:border-black">
            {SORTS.filter((s) => !s.types || s.types.includes(type)).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </div>
      </div>

      {sorted.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-2xl border border-gray-100">
          <p className="text-gray-600 mb-4">{active === 'saved' ? 'Nothing saved here yet. Tap the heart on a card to save it.' : 'Nothing matches this filter.'}</p>
          <Link to="/contact" className="underline text-black">Tell us what you need</Link>
        </div>
      ) : (
        <div className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 transition-opacity ${loading ? 'opacity-60' : ''}`}>
          {sorted.map((item) => (
            <ItemCard
              key={item._id}
              item={item}
              type={type}
              query={datesQuery(dates)}
              note={dated ? datedNote(type, item, dates) : null}
              action={dated ? (
                <button
                  type="button"
                  onClick={() => setRequesting(item)}
                  className="block w-full text-center py-3 bg-black text-white rounded-lg text-sm font-medium uppercase tracking-wider hover:bg-gold hover:text-black transition-all duration-300"
                >
                  Request<span className="sr-only">: {item.name}</span>
                </button>
              ) : null}
            />
          ))}
        </div>
      )}

      {requesting && (
        <RequestItemDialog
          type={type}
          item={requesting}
          search={{ checkIn: dates.checkIn, checkOut: dates.checkOut, guests: dates.guests }}
          onClose={closeRequest}
        />
      )}
    </>
  );
};

export default CatalogGrid;
