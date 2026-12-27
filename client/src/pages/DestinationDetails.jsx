import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import ItemCard from '../components/ItemCard';
import { DetailNotFound, DetailSkeleton } from '../components/DetailLayout';
import { userAPI } from '../utils/api';
import { handleImageError, hideBrokenImage, optimizedImage, preloadImage, srcSetFor } from '../utils/images';
import useAsync from '../utils/useAsync';
import useAutoSlide from '../utils/useAutoSlide';
import usePageMeta from '../utils/usePageMeta';
import useJsonLd, { SITE_URL } from '../utils/useJsonLd';

const NO_PHOTOS = [];
const loadDestination = (id) => userAPI.getDestination(id).then((r) => r.data);

// A place to visit: photos, description, best time to go and the experiences there. Same look
// as a stay's page.
const DestinationDetails = () => {
  const { id } = useParams();
  const { data, loading, error } = useAsync(id, loadDestination);
  // `from` is the photo before: it stays underneath while the next one fades in.
  const [view, setView] = useState({ index: 0, from: 0 });
  const heroRef = useRef(null);
  const place = data?.destination;
  const photos = place?.images?.filter((src) => src && src.trim()) || NO_PHOTOS;
  const count = photos.length;
  const show = (index) => setView((now) => (index === now.index ? now : { index, from: now.index }));
  const { hold } = useAutoSlide(heroRef, () => show((view.index + 1) % count), count > 1);
  const following = count > 1 ? photos[(view.index + 1) % count] : '';
  useEffect(() => {
    if (following) preloadImage(optimizedImage(following, 1200));
  }, [following]);
  usePageMeta(place?.name || 'Destination', place?.description?.slice(0, 155), photos[0] || null);
  useJsonLd(place ? {
    '@context': 'https://schema.org',
    '@type': 'TouristAttraction',
    name: place.name,
    description: place.description,
    image: photos.slice(0, 3).map((u) => optimizedImage(u, 1200)),
    url: `${SITE_URL}/destinations/${place._id}`,
    address: { '@type': 'PostalAddress', addressLocality: place.location || 'Munnar', addressRegion: 'Kerala', addressCountry: 'IN' }
  } : null);
  useJsonLd(place ? {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: 'Destinations', item: `${SITE_URL}/destinations` },
      { '@type': 'ListItem', position: 3, name: place.name, item: `${SITE_URL}/destinations/${place._id}` }
    ]
  } : null);

  if (loading) return <DetailSkeleton />;
  if (error || !place) return <DetailNotFound title="Destination Not Found" backTo="/destinations" backLabel="All Destinations" />;

  return (
    <div className="min-h-screen bg-white">
      {/* The title sits at the bottom of the photo; on short screens (landscape phones) the photo grows
          rather than pushing a long title up under the menu bar. */}
      <div ref={heroRef} className="min-h-[60vh] md:min-h-[70vh] relative bg-gray-900 flex flex-col justify-end">
        {count > 0 && [...new Set([view.from, view.index])].map((index) => {
          const photoSrcSet = srcSetFor(photos[index], [600, 900, 1200, 1800]) || undefined;
          return (
            <img
              key={index}
              src={optimizedImage(photos[index], 1200)}
              srcSet={photoSrcSet}
              sizes={photoSrcSet ? '100vw' : undefined}
              alt={index === view.index ? place.name : ''}
              fetchPriority="high"
              onError={hideBrokenImage}
              className={`absolute inset-0 w-full h-full object-cover ${index === view.index && view.from !== view.index ? 'animate-photo-in' : ''}`}
            />
          );
        })}
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent"></div>
        <div className="relative p-8 md:p-16 pt-[calc(7rem+env(safe-area-inset-top,0px))] md:pt-[calc(7rem+env(safe-area-inset-top,0px))] text-white">
          <div className="max-w-7xl mx-auto">
            {place.type && (
              <div className="inline-block px-3 py-1 bg-white/25 lg:bg-white/20 lg:backdrop-blur-md rounded-full text-xs font-bold uppercase tracking-wider mb-4 border border-white/30">
                {place.type}
              </div>
            )}
            <h1 className="text-[32px] min-[360px]:text-4xl md:text-6xl font-serif font-bold mb-4 break-words">{place.name}</h1>
            <p className="text-xl md:text-2xl font-light opacity-90 flex items-center gap-2">
              <span><svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg></span> {place.location || 'Munnar, Kerala'}
            </p>
          </div>
        </div>
      </div>

      {count > 1 && (
        <div className="bg-black py-4 overflow-x-auto" data-lenis-prevent>
          <div className="max-w-7xl mx-auto px-6 flex gap-4">
            {photos.map((img, idx) => (
              <button
                key={img}
                type="button"
                onClick={() => { hold(); show(idx); }}
                aria-label={`Show photo ${idx + 1}`}
                aria-pressed={view.index === idx}
                className={`flex-shrink-0 w-24 h-16 md:w-32 md:h-20 border-2 rounded-lg overflow-hidden transition-all ${view.index === idx ? 'border-white opacity-100' : 'border-transparent opacity-60 hover:opacity-100'}`}
              >
                <img src={optimizedImage(img, 300)} alt="" loading="lazy" decoding="async" onError={handleImageError} className="w-full h-full object-cover" />
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="max-w-7xl mx-auto px-6 py-12 md:py-20 grid grid-cols-1 lg:grid-cols-3 gap-12">
        <div className="lg:col-span-2">
          <h2 className="text-3xl font-serif font-bold mb-6 text-black">About {place.name}</h2>
          <p className="text-gray-600 leading-relaxed text-lg whitespace-pre-line">{place.description}</p>
        </div>

        <div className="lg:col-span-1">
          <div className="sticky top-24 bg-white border border-gray-200 rounded-2xl p-8 shadow-xl">
            {place.bestTimeToVisit && (
              <div className="mb-6 border-b border-gray-100 pb-6">
                <span className="text-sm text-gray-500 uppercase tracking-wider block mb-1">Best Time to Visit</span>
                <span className="text-xl font-bold text-black">{place.bestTimeToVisit}</span>
              </div>
            )}
            <p className="text-gray-600 mb-6">Want to include {place.name} in your journey? Build your trip and tell us when you plan to come.</p>
            <Link
              to="/customize"
              className="block w-full text-center py-4 bg-black text-white font-bold uppercase tracking-widest hover:bg-gold hover:text-black hover:border-gold border border-black transition-all rounded-lg shadow-lg hover:shadow-xl transform hover:-translate-y-1"
            >
              Plan Your Journey
            </Link>
          </div>
        </div>
      </div>

      {data.experiences?.length > 0 && (
        <div className="bg-gray-50 py-16">
          <div className="max-w-7xl mx-auto px-6">
            <div className="flex items-center gap-4 mb-8">
              <h2 className="text-3xl font-serif font-bold text-black">Things to Do Here</h2>
              <div className="h-px bg-gray-200 flex-grow"></div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              {data.experiences.map((activity) => <ItemCard key={activity._id} item={activity} type="activity" />)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DestinationDetails;
