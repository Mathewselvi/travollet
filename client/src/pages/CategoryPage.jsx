import { Link, Navigate, useParams } from 'react-router-dom';
import { useContent, useTrip } from '../context/hooks';
import ItemCard from '../components/ItemCard';
import SkeletonLoader from '../components/common/SkeletonLoader';
import { userAPI } from '../utils/api';
import { datedNote } from '../utils/datedNote';
import { formatDateRange, formatMoney, plural } from '../utils/format';
import { datesQuery, knownDates } from '../utils/guestDates';
import { hideBrokenImage, optimizedImage } from '../utils/images';
import useAsync from '../utils/useAsync';
import usePageMeta from '../utils/usePageMeta';

const CATEGORY_INFO = {
  basic: {
    name: 'Basic Collection',
    budget: 'Under ₹1,500 / night',
    description: 'Essential comfort for the budget-conscious traveler.',
    image: 'https://images.unsplash.com/photo-1596394516093-501ba68a0ba6?ixlib=rb-4.0.3&auto=format&fit=crop&w=1920&q=80'
  },
  premium: {
    name: 'Premium Collection',
    budget: '₹1,500 - ₹3,000 / night',
    description: 'Elevated experiences with superior amenities and style.',
    image: 'https://images.unsplash.com/photo-1566073771259-6a8506099945?ixlib=rb-4.0.3&auto=format&fit=crop&w=1920&q=80'
  },
  luxury: {
    name: 'Luxury Collection',
    budget: '₹3,000+ / night',
    description: 'Unparalleled opulence and world-class service.',
    image: 'https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?ixlib=rb-4.0.3&auto=format&fit=crop&w=1920&q=80'
  }
};

// With the visitor's dates, only what is free for them.
const loadCategory = ([category, dates]) => Promise.all([
  userAPI.getStays(category, dates || undefined),
  userAPI.getTransportation(dates ? { checkIn: dates.checkIn, checkOut: dates.checkOut } : undefined),
  userAPI.getSightseeing(dates || undefined)
]).then(([stays, transportation, sightseeing]) => ({
  stays: stays.data,
  transportation: transportation.data,
  sightseeing: sightseeing.data
}));

// "₹1,200 - ₹2,800 / night" from the stays actually listed, so the range is always right.
const budgetRange = (stays, fallback) => {
  const prices = (stays || []).map((s) => Number(s.pricePerNight)).filter((p) => p > 0);
  if (!prices.length) return fallback;
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  return low === high ? `${formatMoney(low)} / night` : `${formatMoney(low)} - ${formatMoney(high)} / night`;
};

const SectionHeader = ({ title }) => (
  <div className="flex items-center gap-4 mb-8 mt-16">
    <h2 className="text-3xl font-serif font-bold text-black">{title}</h2>
    <div className="h-px bg-gray-200 flex-grow"></div>
  </div>
);

const Section = ({ title, items, type, dates, empty }) => (
  <>
    <SectionHeader title={title} />
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
      {items.length === 0 ? (
        <p className="col-span-full text-center py-12 text-gray-500 italic">{dates ? 'Nothing here is free on your dates.' : empty}</p>
      ) : (
        items.map((item) => <ItemCard key={item._id} item={item} type={type} query={datesQuery(dates)} note={dates ? datedNote(type, item, dates) : null} />)
      )}
    </div>
  </>
);

const CategoryPage = () => {
  const { content, loading: contentLoading } = useContent();
  const { category } = useParams();
  const categoryInfo = CATEGORY_INFO[category];
  const { trip } = useTrip();
  const dates = knownDates(trip);
  const { data, loading, error } = useAsync(categoryInfo ? [category, dates] : null, loadCategory);
  usePageMeta(categoryInfo ? `${categoryInfo.name} stays` : 'Stays', categoryInfo?.description);

  if (!categoryInfo) return <Navigate to="/customize" replace />;

  if (loading && !data) {
    return (
      <div className="min-h-screen bg-gray-50 pb-20">
        <div className="relative h-[60vh] bg-black flex items-center justify-center">
          <div className="text-center w-full max-w-4xl flex flex-col items-center px-6">
            <SkeletonLoader height="h-4" width="w-48" className="mb-4 bg-gray-800" />
            <SkeletonLoader height="h-16" width="w-3/4" className="mb-6 bg-gray-800" />
            <SkeletonLoader height="h-6" width="w-1/2" className="mb-8 bg-gray-800" />
            <SkeletonLoader height="h-10" width="w-64" className="rounded-full bg-gray-800" />
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-6 -mt-20 relative z-10">
          <div className="bg-white rounded-2xl shadow-xl p-8 mb-12 border border-gray-100 h-32 flex items-center justify-between">
            <div className="flex-1">
              <SkeletonLoader height="h-8" width="w-1/3" className="mb-2" />
              <SkeletonLoader height="h-4" width="w-2/3" />
            </div>
            <SkeletonLoader height="h-12" width="w-48" className="rounded-none" />
          </div>

          {[1, 2, 3].map((section) => (
            <div key={section} className="mb-12">
              <div className="flex items-center gap-4 mb-8 mt-16">
                <SkeletonLoader height="h-8" width="w-64" />
                <div className="h-px bg-gray-200 flex-grow"></div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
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
            </div>
          ))}
        </div>
      </div>
    );
  }

  const lists = data || { stays: [], transportation: [], sightseeing: [] };
  const heroImage = contentLoading ? null : optimizedImage(content[`category_${category}_hero`] || categoryInfo.image, 2000);

  return (
    <div className="min-h-screen bg-gray-50 pb-20">
      <div className="relative min-h-[60vh] bg-black">
        {heroImage && (
          <img
            src={heroImage}
            alt={categoryInfo.name}
            fetchPriority="high"
            onError={hideBrokenImage}
            className="absolute inset-0 w-full h-full object-cover opacity-60"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent"></div>
        {/* Room above for the logo and below for the card that overlaps the photo (the text stays where it
            was on laptops); on short screens the photo grows rather than hiding the title or the budget. */}
        <div className="relative z-10 min-h-[60vh] flex flex-col justify-center items-center text-center text-white px-6 pt-[calc(9.5rem+env(safe-area-inset-top,0px))] pb-24">
          <span className="text-sm font-bold uppercase tracking-[0.3em] mb-4">Curated Collection</span>
          <h1 className="text-5xl md:text-7xl font-serif font-bold mb-6">{categoryInfo.name}</h1>
          <p className="text-xl md:text-2xl font-light opacity-90 max-w-2xl mx-auto mb-8 font-serif italic">
            &quot;{categoryInfo.description}&quot;
          </p>
          <div className="inline-block px-6 py-2 border border-white/30 rounded-full bg-white/10 lg:bg-transparent lg:backdrop-blur-md text-sm">
            Budget Range: {budgetRange(data?.stays, categoryInfo.budget)}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 -mt-20 relative z-10">
        <div className="bg-white rounded-2xl shadow-xl p-8 mb-12 flex flex-col md:flex-row items-center justify-between gap-6 border border-gray-100">
          <div>
            <h2 className="text-2xl font-serif font-bold mb-2 text-black">Ready to design your journey?</h2>
            <p className="text-gray-600">Combine these exclusive stays and activities into a custom itinerary.</p>
          </div>
          <Link to={`/customize?category=${category}`} className="btn-unified whitespace-nowrap bg-black text-white hover:bg-gray-800">
            Start Customizing Now
          </Link>
        </div>

        {error && !data ? (
          <div className="text-center py-20">
            <h2 className="text-2xl text-gray-900 font-medium mb-3">We couldn&apos;t load this collection</h2>
            <p className="text-gray-500">Please check your connection and refresh the page.</p>
          </div>
        ) : (
          <>
            {dates && (
              <p className="text-gray-600 -mb-8">
                Free on {formatDateRange(dates.checkIn, dates.checkOut)} · {plural(dates.guests, 'guest')}.{' '}
                <Link to="/stays" className="underline underline-offset-4 hover:text-black">Change dates</Link>
              </p>
            )}
            <Section title="Exclusive Stays" items={lists.stays} type="stay" dates={dates} empty="No stays available in this collection yet." />
            <Section title="Premium Transportation" items={lists.transportation} type="transport" dates={dates} empty="No transportation options available in this collection yet." />
            <Section title="Curated Experiences" items={lists.sightseeing} type="activity" dates={dates} empty="No curated experiences available in this collection yet." />
          </>
        )}
      </div>
    </div>
  );
};

export default CategoryPage;
