import { Link } from 'react-router-dom';
import PageHero from '../components/ui/PageHero';
import SkeletonLoader from '../components/common/SkeletonLoader';
import { tourPackageAPI } from '../utils/api';
import { formatMoney } from '../utils/format';
import { firstImage, handleImageError } from '../utils/images';
import useAsync from '../utils/useAsync';
import usePageMeta from '../utils/usePageMeta';
import CustomizeCTA from '../components/CustomizeCTA';

const loadPackages = () => tourPackageAPI.getTourPackages().then((response) => response.data);

const Packages = () => {
  usePageMeta('Munnar tour packages', 'Ready-made Munnar trips with stay, transport and sightseeing. See live availability and the total for your group.');
  const { data: packages, loading, error } = useAsync('packages', loadPackages);

  if (loading && !packages) {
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
              <div key={i} className="bg-white rounded-2xl overflow-hidden border border-gray-100 p-4 shadow-sm">
                <SkeletonLoader height="h-64" className="rounded-t-2xl mb-4 bg-gray-200" />
                <SkeletonLoader height="h-8" width="w-3/4" className="mb-4 bg-gray-200" />
                <SkeletonLoader height="h-4" width="w-full" className="mb-2 bg-gray-200" />
                <SkeletonLoader height="h-4" width="w-5/6" className="mb-6 bg-gray-200" />
                <div className="flex justify-between items-center mt-4">
                  <SkeletonLoader height="h-8" width="w-1/3" className="bg-gray-200" />
                  <SkeletonLoader height="h-10" width="w-1/3" className="rounded-full bg-gray-200" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const list = packages || [];

  return (
    <div className="min-h-screen bg-white text-black">
      <PageHero
        imageKey="packages_hero_bg"
        fallback="https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?ixlib=rb-4.0.3&auto=format&fit=crop&w=2021&q=80"
        title={<>Curated <span className="text-gold">Journeys</span></>}
        subtitle="Ready-made Munnar trips with stay, transport and sightseeing. See the full price before you request."
      />

      {/* Packages Grid */}
      <div className="max-w-7xl mx-auto px-6 py-24">
        <CustomizeCTA className="mb-16" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-12">
          {list.map((pkg) => {
            const stops = pkg.destinations?.length || 1;
            return (
              <div key={pkg._id} className="group bg-white rounded-2xl overflow-hidden border border-gray-100 hover:border-gold/50 transition-all duration-500 hover:shadow-2xl hover:shadow-gray-200/50">
                {/* Image */}
                <Link to={`/packages/${pkg._id}`} className="block relative h-64 overflow-hidden" tabIndex={-1} aria-hidden="true">
                  <img
                    src={firstImage(pkg, 800)}
                    alt={pkg.title}
                    loading="lazy"
                    decoding="async"
                    onError={handleImageError}
                    className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
                  />
                  <div className="absolute top-4 right-4 bg-white/95 px-4 py-1 rounded-full border border-gray-100 shadow-sm">
                    <span className="text-gold font-bold text-sm">{pkg.duration?.days} Days</span>
                  </div>
                </Link>

                <div className="p-8">
                  <div className="flex justify-between items-start mb-4">
                    <h2 className="text-2xl font-bold text-black group-hover:text-gold transition-colors">{pkg.title}</h2>
                  </div>
                  <p className="text-gray-600 mb-6 line-clamp-2 text-sm leading-relaxed">{pkg.description}</p>

                  <div className="flex items-center gap-6 mb-8 text-sm text-gray-500 border-t border-gray-100 pt-6">
                    <div className="flex items-center gap-2">
                      <svg className="w-5 h-5 text-gold" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
                      <span>{stops} {stops === 1 ? 'Stop' : 'Stops'}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <svg className="w-5 h-5 text-gold" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                      <span>Full Support</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-xs text-gray-400 uppercase tracking-wider block mb-1">Starting From</span>
                      <span className="text-2xl font-bold text-black">{formatMoney(pkg.price)}</span>
                    </div>
                    <Link
                      to={`/packages/${pkg._id}`}
                      className="px-6 py-3 bg-black text-white font-medium text-sm tracking-widest uppercase hover:bg-gold hover:text-white transition-all duration-300 rounded-lg text-center whitespace-nowrap"
                    >
                      View Details<span className="sr-only">: {pkg.title}</span>
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {error && !packages && (
          <div className="text-center py-20">
            <h2 className="text-2xl text-gray-900 font-medium mb-3">We couldn&apos;t load the packages</h2>
            <p className="text-gray-500">Please check your connection and refresh the page.</p>
          </div>
        )}

        {!error && list.length === 0 && (
          <div className="text-center py-20">
            <svg className="w-16 h-16 text-gray-300 mx-auto mb-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1" d="M20 12H4M12 20V4" /></svg>
            <h2 className="text-2xl text-gray-900 font-medium mb-3">Packages coming soon</h2>
            <p className="text-gray-500 mb-6">We are putting together new curated journeys. In the meantime, you can build your own trip.</p>
            <div className="flex flex-wrap justify-center gap-4">
              <Link to="/customize" className="btn-primary">Plan My Trip</Link>
              <Link to="/stays" className="btn-secondary">Browse Stays</Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default Packages;
