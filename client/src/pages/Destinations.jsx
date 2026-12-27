import { Link } from 'react-router-dom';
import PageHero from '../components/ui/PageHero';
import SkeletonLoader from '../components/common/SkeletonLoader';
import { userAPI } from '../utils/api';
import { handleImageError, optimizedImage, srcSetFor } from '../utils/images';
import useAsync from '../utils/useAsync';
import usePageMeta from '../utils/usePageMeta';
import { useCatalog } from '../context/hooks';
import CustomizeCTA from '../components/CustomizeCTA';

const loadDestinations = () => userAPI.getDestinations().then((r) => r.data);

const PinIcon = ({ className = 'w-5 h-5', strokeWidth = 2 }) => (
  <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={strokeWidth} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={strokeWidth} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
);

const Destinations = () => {
  usePageMeta('Places to visit in Munnar', 'Viewpoints, tea estates, waterfalls and quiet villages in and around Munnar.');
  const { data: destinations, loading, error } = useAsync('all', loadDestinations);
  const { has } = useCatalog();

  if (loading && !destinations) {
    return (
      <div className="min-h-screen bg-white text-black">
        <div className="relative h-[60vh] flex items-center justify-center bg-gray-100">
          <div className="text-center px-6 w-full max-w-4xl flex flex-col items-center">
            <SkeletonLoader height="h-16" width="w-3/4 md:w-1/2" className="mb-6 bg-gray-200" />
            <SkeletonLoader height="h-6" width="w-full md:w-2/3" className="bg-gray-200" />
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-6 py-24">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-12">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i}>
                <SkeletonLoader height="h-[400px]" className="rounded-2xl mb-6 bg-gray-200" />
                <SkeletonLoader height="h-8" width="w-3/4" className="mb-2 bg-gray-200" />
                <SkeletonLoader height="h-4" width="w-1/4" className="mb-4 bg-gray-200" />
                <SkeletonLoader height="h-4" width="w-full" className="mb-2 bg-gray-200" />
                <SkeletonLoader height="h-4" width="w-5/6" className="bg-gray-200" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const list = destinations || [];

  return (
    <div className="min-h-screen bg-white text-black">
      <PageHero
        imageKey="destinations_hero_bg"
        fallback="https://images.unsplash.com/photo-1542224566-6e85f2e6772f?ixlib=rb-4.0.3&auto=format&fit=crop&w=1976&q=80"
        title={<>Explore <span className="text-gold">Munnar</span></>}
        subtitle="Uncover the hidden gems and iconic vistas of this misty paradise."
      />

      <div className="max-w-7xl mx-auto px-6 py-24">
        <CustomizeCTA className="mb-16" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-12">
          {list.map((place) => {
            const rawImg = (place.images || []).find((s) => s && s.trim()) || place.image || null;
            return (
            <Link key={place._id} to={`/destinations/${place._id}`} className="group cursor-pointer block">
              <div className="relative h-[400px] rounded-2xl overflow-hidden mb-6 shadow-md hover:shadow-xl transition-shadow duration-300 bg-gray-200">
                <div className="absolute inset-0 bg-black/20 z-10 group-hover:bg-black/0 transition-colors duration-500"></div>
                <img
                  src={rawImg ? optimizedImage(rawImg, 800) : undefined}
                  srcSet={rawImg ? (srcSetFor(rawImg, [400, 800, 1200]) || undefined) : undefined}
                  sizes="(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw"
                  alt={place.name}
                  loading="lazy"
                  decoding="async"
                  onError={handleImageError}
                  className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
                />
                <div className="absolute bottom-0 left-0 right-0 p-8 z-20 bg-gradient-to-t from-black via-black/70 to-transparent">
                  <h2 className="text-[26px] min-[360px]:text-3xl font-bold text-white mb-2 break-words">{place.name}</h2>
                  <div className="flex items-center gap-2 text-gold">
                    <PinIcon />
                    <span className="text-sm font-medium tracking-wider">{place.location || 'Munnar, Kerala'}</span>
                  </div>
                </div>
              </div>
              <p className="text-gray-600 line-clamp-2 px-2 group-hover:text-black transition-colors">{place.description}</p>
            </Link>
            );
          })}
        </div>

        {error && !destinations && (
          <div className="text-center py-20">
            <h2 className="text-2xl text-gray-900 font-medium mb-3">We couldn&apos;t load the destinations</h2>
            <p className="text-gray-500">Please check your connection and refresh the page.</p>
          </div>
        )}

        {!error && list.length === 0 && (
          <div className="text-center py-20">
            <PinIcon className="w-16 h-16 text-gray-300 mx-auto mb-6" strokeWidth={1} />
            <h2 className="text-2xl text-gray-900 font-medium mb-3">No Destinations Found</h2>
            <p className="text-gray-500">
              New places are being added.{' '}
              {has.packages
                ? <>Meanwhile, see our <Link to="/packages" className="underline hover:text-black">packages</Link>.</>
                : <>Meanwhile, browse our <Link to="/stays" className="underline hover:text-black">stays</Link> or <Link to="/experiences" className="underline hover:text-black">experiences</Link>.</>}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default Destinations;
