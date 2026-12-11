import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSettings } from '../context/hooks';
import ItemCard from './ItemCard';
import RequestItemDialog from './RequestItemDialog';
import SkeletonLoader from './common/SkeletonLoader';
import { whatsappLink } from '../utils/contact';
import { activityTotal, daysInRange, formatDate, formatMoney, plural } from '../utils/format';
import { useSavedList } from '../utils/saved';

// The cards of the Stays, Experiences and Bikes & Vehicles pages, with filters, sorting and the visitor's saved
// ones. With dates, each card shows the price and what is free for them, with a Request
// button; full ones stay in the list (greyed, at the end) with "ask us for similar", so
// guests never hit a dead end.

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

const CatalogGrid = ({ type, items, loading, error, dates, loadError, emptyTitle, emptyText }) => {
  const { settings } = useSettings();
  const saved = useSavedList();
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('recommended');
  const [requesting, setRequesting] = useState(null);
  const closeRequest = useCallback(() => setRequesting(null), []);
  const filters = FILTERS[type].filter((f) => !f.test || (items || []).some(f.test));
  const savedIds = new Set(saved.filter((s) => s.type === type).map((s) => s.id));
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
  if (!items.length && !dated) {
    return (
      <div className="text-center py-20">
        <h3 className="text-2xl text-gray-900 font-medium mb-3">{emptyTitle}</h3>
        <p className="text-gray-500 mb-8">{emptyText}</p>
        <Link to="/contact" className="btn-unified">Contact Us</Link>
      </div>
    );
  }

  // Back to "All" when the last saved card is un-hearted, or the chosen filter no longer applies.
  const active = (filter === 'saved' ? savedIds.size > 0 : filters.some((f) => f.id === filter)) ? filter : 'all';
  const current = active === 'saved' ? { test: (item) => savedIds.has(item._id) } : filters.find((f) => f.id === active) || filters[0];
  const shown = items.filter((item) => !current.test || current.test(item));
  const sorted = [...shown].sort((a, b) => {
    const open = Number(b.available !== false) - Number(a.available !== false);
    if (open) return open;
    if (sort === 'price-low') return priceOf(type, a, guests) - priceOf(type, b, guests);
    if (sort === 'price-high') return priceOf(type, b, guests) - priceOf(type, a, guests);
    if (sort === 'rating') return (b.rating || 0) - (a.rating || 0) || (b.reviewCount || 0) - (a.reviewCount || 0);
    return 0;
  });

  const noteFor = (item) => {
    if (!dated) return null;
    if (type === 'stay') {
      if (item.available === false) return `No rooms left for ${plural(guests, 'guest')} on these dates`;
      const q = item.quote || {};
      const few = item.freeRooms !== undefined && item.freeRooms - (item.roomsNeeded || 1) <= 1 ? ` · only ${item.freeRooms} left` : '';
      return `${formatMoney(q.total ?? item.pricePerNight)} for ${plural(q.nights || 1, 'night')} · ${plural(item.roomsNeeded || 1, 'room')}${q.roomTypeName ? ` (${q.roomTypeName})` : ''}${few}`;
    }
    if (type === 'transport') {
      if (item.available === false) return 'All out on your dates';
      const few = item.freeCount <= 2 ? ` · only ${item.freeCount} left` : '';
      return `${formatMoney(item.quote?.total ?? item.pricePerDay)} for ${plural(item.quote?.days || 1, 'day')}${few}`;
    }
    if (item.available === false) return 'No places left on your dates';
    const days = item.availableDays?.length || 0;
    const tripDays = daysInRange(dates.checkIn, dates.checkOut).length;
    const open = days >= tripDays ? 'open every day of your trip' : `open on ${days} of your ${tripDays} days`;
    return `${formatMoney(activityTotal(item, guests))} for ${plural(guests, 'traveller')} · ${open}`;
  };

  const actionFor = (item) => {
    if (!dated) return null;
    if (item.available === false) {
      const link = whatsappLink(settings.whatsappNumber, `Hi! ${item.name} is full on ${formatDate(dates.checkIn)} – ${formatDate(dates.checkOut)} for ${plural(dates.guests, type === 'transport' ? 'person' : 'guest', type === 'transport' ? 'people' : undefined)}. Can you suggest something similar?`);
      return link ? (
        <a href={link} target="_blank" rel="noopener noreferrer" className="block w-full text-center py-3 border border-gray-200 rounded-lg text-sm font-medium uppercase tracking-wider text-black hover:border-black transition-colors">
          Ask for Similar<span className="sr-only">: {item.name}</span>
        </a>
      ) : (
        <Link to="/contact" className="block w-full text-center py-3 border border-gray-200 rounded-lg text-sm font-medium uppercase tracking-wider text-black hover:border-black transition-colors">
          Ask for Similar<span className="sr-only">: {item.name}</span>
        </Link>
      );
    }
    return (
      <button
        type="button"
        onClick={() => setRequesting(item)}
        className="block w-full text-center py-3 bg-black text-white rounded-lg text-sm font-medium uppercase tracking-wider hover:bg-gold hover:text-black transition-all duration-300"
      >
        Request<span className="sr-only">: {item.name}</span>
      </button>
    );
  };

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
          <p className="text-gray-600 mb-4">{active === 'saved' ? 'Nothing saved here yet. Tap the heart on a card to save it.' : dated ? 'Nothing matches for your dates.' : 'Nothing matches this filter.'}</p>
          <Link to="/contact" className="underline text-black">Tell us what you need</Link>
        </div>
      ) : (
        <div className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 transition-opacity ${loading ? 'opacity-60' : ''}`}>
          {sorted.map((item) => (
            <ItemCard key={item._id} item={item} type={type} note={noteFor(item)} action={actionFor(item)} full={dated && item.available === false} />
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
