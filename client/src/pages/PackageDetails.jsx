import { useEffect } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useSettings, useTrip } from '../context/hooks';
import PageLoader from '../components/ui/PageLoader';
import { tourPackageAPI } from '../utils/api';
import { formatMoney, vehicleTypeLabel } from '../utils/format';
import { knownDates } from '../utils/guestDates';
import { firstImage, handleImageError, optimizedImage } from '../utils/images';
import useAsync from '../utils/useAsync';
import usePageMeta from '../utils/usePageMeta';
import useJsonLd, { SITE_URL } from '../utils/useJsonLd';
import { trackViewContent } from '../utils/analytics';

const GROUP_LABELS = { couple: 'Couples', family: 'Families', friends: 'Friends', solo: 'Solo travellers' };

const loadPackage = (id) => tourPackageAPI.getTourPackage(id).then((response) => response.data);

const Check = () => (
  <svg className="w-5 h-5 text-gold shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" /></svg>
);

const PackageDetails = () => {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const { settings } = useSettings();
  const { trip } = useTrip();
  const { data: pkg, loading, error } = useAsync(id, loadPackage);
  usePageMeta(pkg?.title || 'Tour package', pkg?.description?.slice(0, 155), pkg?.images?.[0] || null);
  useJsonLd(pkg ? {
    '@context': 'https://schema.org',
    '@type': 'TouristTrip',
    name: pkg.title,
    description: pkg.description,
    image: pkg.image ? [optimizedImage(pkg.image, 1200)] : undefined,
    url: `${SITE_URL}/packages/${pkg._id}`,
    offers: { '@type': 'Offer', price: pkg.price, priceCurrency: 'INR', availability: 'https://schema.org/InStock' },
    touristType: pkg.suitableFor?.length ? pkg.suitableFor.map((g) => GROUP_LABELS[g] || g).join(', ') : 'All travellers'
  } : null);
  useJsonLd(pkg ? {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: 'Packages', item: `${SITE_URL}/packages` },
      { '@type': 'ListItem', position: 3, name: pkg.title, item: `${SITE_URL}/packages/${pkg._id}` }
    ]
  } : null);

  useEffect(() => {
    if (pkg) trackViewContent({ id: pkg._id, name: pkg.title, category: 'package', price: pkg.price });
  }, [pkg?._id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) return <PageLoader />;

  if (error || !pkg) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="text-2xl font-bold">{error?.response?.status === 404 || !pkg ? 'Package not found' : 'Failed to load package details.'}</h1>
        <Link to="/packages" className="border-b-2 border-black">Back to Packages</Link>
      </div>
    );
  }

  const itinerary = [...(pkg.itinerary || [])].sort((a, b) => (a.day || 0) - (b.day || 0));
  // The next step starts with the date and travellers they already chose.
  const known = searchParams.get('checkIn') ? null : knownDates(trip);
  const carried = new URLSearchParams();
  ['checkIn', 'guests'].forEach((key) => {
    const value = searchParams.get(key) || known?.[key];
    if (value) carried.set(key, value);
  });
  const bookQuery = carried.toString() ? `?${carried}` : '';

  return (
    <div className="min-h-screen bg-white text-black pt-24 pb-12 px-4 md:px-8">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <Link to="/packages" className="text-gray-500 hover:text-black py-2 -mt-2 mb-2 inline-block text-sm uppercase tracking-widest">
            ← Back to Packages
          </Link>
          <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
            <div>
              <h1 className="text-4xl md:text-5xl font-serif font-bold mb-2">{pkg.title}</h1>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-600">
                <span>{pkg.duration?.days} Days / {pkg.duration?.nights} Nights</span>
                {pkg.destinations?.length > 0 && (
                  <>
                    <span aria-hidden="true">•</span>
                    <span>{pkg.destinations.join(', ')}</span>
                  </>
                )}
              </div>
              {pkg.suitableFor?.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-3">
                  {pkg.suitableFor.map((g) => (
                    <span key={g} className="text-xs bg-gray-100 px-3 py-1 rounded-full text-gray-600">{GROUP_LABELS[g] || g}</span>
                  ))}
                </div>
              )}
            </div>
            <div className="md:text-right">
              <p className="text-3xl font-bold text-gold">{formatMoney(pkg.price)}</p>
              <p className="text-sm text-gray-500">per person</p>
            </div>
          </div>
        </div>

        {/* Main Image */}
        <div className="h-[400px] md:h-[500px] rounded-2xl overflow-hidden mb-12 shadow-lg bg-gray-100">
          <img
            src={optimizedImage(pkg.image, 1600)}
            alt={pkg.title}
            fetchPriority="high"
            onError={handleImageError}
            className="w-full h-full object-cover hover:scale-105 transition-transform duration-700"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">
          {/* Left Column - Details */}
          <div className="lg:col-span-2 space-y-12">
            {/* Description */}
            <div>
              <h2 className="text-2xl font-serif font-bold mb-4">About this Trip</h2>
              <p className="text-gray-600 leading-relaxed text-lg whitespace-pre-line">{pkg.description}</p>
            </div>

            {itinerary.length > 0 && (
              <div>
                <h2 className="text-2xl font-serif font-bold mb-6">Day by Day</h2>
                <ol className="space-y-6">
                  {itinerary.map((item, index) => (
                    <li key={`${item.day}-${index}`} className="flex gap-4 p-4 rounded-xl border border-gray-100">
                      <div className="w-14 h-14 shrink-0 rounded-lg bg-black text-white flex flex-col items-center justify-center">
                        <span className="text-[11px] uppercase tracking-widest text-gray-400">Day</span>
                        <span className="text-lg font-bold leading-none">{item.day}</span>
                      </div>
                      <div>
                        <h3 className="font-bold text-lg">{item.title}</h3>
                        {item.description && <p className="text-sm text-gray-600 mt-1 leading-relaxed whitespace-pre-line">{item.description}</p>}
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {/* Inclusions */}
            <div>
              <h2 className="text-2xl font-serif font-bold mb-6">What&apos;s Included</h2>
              <div className="space-y-6">
                {pkg.stayId && (
                  <Link to={`/stays/${pkg.stayId._id}`} className="flex gap-4 p-4 rounded-xl border border-gray-100 hover:shadow-md transition-shadow">
                    <div className="w-24 h-24 shrink-0 bg-gray-100 rounded-lg overflow-hidden">
                      <img src={firstImage(pkg.stayId, 300)} className="w-full h-full object-cover" alt="Stay" loading="lazy" decoding="async" onError={handleImageError} />
                    </div>
                    <div>
                      <p className="text-xs font-bold uppercase text-gold mb-1">Accommodation</p>
                      <h3 className="font-bold text-lg">{pkg.stayId.name}</h3>
                      <p className="text-sm text-gray-600">{pkg.stayId.location}</p>
                      {pkg.stayId.description && (
                        <p className="text-xs text-gray-400 mt-2">{pkg.stayId.description.length > 100 ? `${pkg.stayId.description.substring(0, 100)}...` : pkg.stayId.description}</p>
                      )}
                    </div>
                  </Link>
                )}

                {pkg.transportationId && (
                  <Link to={`/transport/${pkg.transportationId._id}`} className="flex gap-4 p-4 rounded-xl border border-gray-100 hover:shadow-md transition-shadow">
                    <div className="w-24 h-24 shrink-0 bg-gray-100 rounded-lg overflow-hidden">
                      <img src={firstImage(pkg.transportationId, 300)} className="w-full h-full object-cover" alt="Transport" loading="lazy" decoding="async" onError={handleImageError} />
                    </div>
                    <div>
                      <p className="text-xs font-bold uppercase text-gold mb-1">Transportation</p>
                      <h3 className="font-bold text-lg">{pkg.transportationId.name}</h3>
                      <p className="text-sm text-gray-600">{vehicleTypeLabel(pkg.transportationId.type)}</p>
                    </div>
                  </Link>
                )}

                {pkg.sightseeingIds?.length > 0 && (
                  <div className="border border-gray-100 rounded-xl p-4">
                    <p className="text-xs font-bold uppercase text-gold mb-4">Experiences</p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {pkg.sightseeingIds.map((sight) => (
                        <Link key={sight._id} to={`/activity/${sight._id}`} className="flex gap-3 items-center group">
                          <img src={firstImage(sight, 160)} className="w-12 h-12 rounded-lg object-cover" alt={sight.name} loading="lazy" decoding="async" onError={handleImageError} />
                          <div>
                            <h3 className="font-bold text-sm group-hover:text-gold transition-colors">{sight.name}</h3>
                            <p className="text-xs text-gray-500">{sight.duration}</p>
                          </div>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}

                {(pkg.inclusions?.length > 0 || pkg.exclusions?.length > 0) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 border border-gray-100 rounded-xl p-4">
                    {pkg.inclusions?.length > 0 && (
                      <div>
                        <p className="text-xs font-bold uppercase text-gold mb-4">Included</p>
                        <ul className="space-y-3">
                          {pkg.inclusions.map((item) => (
                            <li key={item} className="flex items-start gap-3 text-sm text-gray-600"><Check />{item}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {pkg.exclusions?.length > 0 && (
                      <div>
                        <p className="text-xs font-bold uppercase text-gray-400 mb-4">Not Included</p>
                        <ul className="space-y-3">
                          {pkg.exclusions.map((item) => (
                            <li key={item} className="flex items-start gap-3 text-sm text-gray-600">
                              <svg className="w-5 h-5 text-gray-300 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
                              {item}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right Column - Booking Card */}
          <div className="lg:col-span-1">
            <div className="sticky top-24 bg-white p-6 rounded-2xl shadow-xl border border-gray-100">
              <h2 className="text-xl font-serif font-bold mb-6">Book this Package</h2>

              <div className="flex justify-between items-end mb-6">
                <div>
                  <p className="text-gray-500 text-sm">Starting from</p>
                  <p className="text-3xl font-bold text-black">{formatMoney(pkg.price)}</p>
                </div>
                <span className="text-sm bg-gray-100 px-3 py-1 rounded-full text-gray-600">per person</span>
              </div>

              <ul className="space-y-4 mb-8">
                <li className="flex items-center gap-3 text-sm text-gray-600"><Check />Nothing to Pay Online</li>
                <li className="flex items-center gap-3 text-sm text-gray-600"><Check />Customizable Date</li>
                <li className="flex items-center gap-3 text-sm text-gray-600"><Check />Confirmed by Our Team Within {settings.requestHoldHours || 48} Hours</li>
              </ul>

              <Link
                to={`/packages/${pkg._id}/book${bookQuery}`}
                className="w-full py-4 bg-black text-white hover:bg-gold hover:text-black rounded-xl font-bold uppercase tracking-widest transition-all shadow-lg hover:shadow-xl transform hover:-translate-y-1 block text-center"
              >
                Book Now
              </Link>
              <p className="text-xs text-center text-gray-400 mt-4">{bookQuery ? 'Your dates are carried to the next step' : 'Select dates on next step'}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PackageDetails;
