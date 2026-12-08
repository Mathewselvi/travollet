import { Link } from 'react-router-dom';
import PageHero from './ui/PageHero';
import ItemCard from './ItemCard';
import SkeletonLoader from './common/SkeletonLoader';
import useAsync from '../utils/useAsync';
import usePageMeta from '../utils/usePageMeta';

// The Stays and Bikes & Vehicles pages, laid out like the Experiences page: photo banner, a card
// that overlaps it (dates first → the search page), then every item as a card.
const ListingPage = ({ meta, imageKey, fallback, title, subtitle, cta, heading, load, type, loadError, emptyTitle }) => {
  usePageMeta(...meta);
  const { data: items, loading, error } = useAsync('all', load);

  return (
    <div className="min-h-screen bg-gray-50 pb-20">
      <PageHero imageKey={imageKey} fallback={fallback} title={title} subtitle={subtitle} />

      <div className="max-w-7xl mx-auto px-6 -mt-20 relative z-10">
        <div className="bg-white rounded-2xl shadow-xl p-8 mb-12 flex flex-col md:flex-row items-center justify-between gap-6 border border-gray-100">
          <div>
            <h2 className="text-2xl font-serif font-bold mb-2 text-black">{cta.title}</h2>
            <p className="text-gray-600">{cta.text}</p>
          </div>
          <Link to="/search" className="btn-unified whitespace-nowrap bg-black text-white hover:bg-gray-800">
            Check Availability
          </Link>
        </div>

        <div className="flex items-center gap-4 mb-8 mt-16">
          <h2 className="text-3xl font-serif font-bold text-black">{heading}</h2>
          <div className="h-px bg-gray-200 flex-grow"></div>
        </div>

        {loading && !items ? (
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
            <p className="text-gray-500 mb-8">Tell us what you need and we&apos;ll arrange it.</p>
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
