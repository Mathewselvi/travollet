import { useState } from 'react';
import { Link } from 'react-router-dom';
import SkeletonLoader from './common/SkeletonLoader';
import { handleImageError, hideBrokenImage, optimizedImage } from '../utils/images';

// Some older items stored lists as one comma-separated string; show them as separate items.
const cleanList = (items) => (Array.isArray(items) ? items : [])
  .flatMap((item) => (typeof item === 'string' && item.includes(',') ? item.split(',') : [item]))
  .map((item) => (typeof item === 'string' ? item.trim() : ''))
  .filter(Boolean);

const CheckIcon = () => (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" /></svg>
);
const StarIcon = () => (
  <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true"><path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" /></svg>
);

const ListSection = ({ title, items, style = 'grid' }) => {
  const list = cleanList(items);
  if (!list.length) return null;
  return (
    <div>
      <h3 className="text-2xl font-serif font-bold mb-6 text-black">{title}</h3>
      {style === 'stars' && (
        <ul className="space-y-4">
          {list.map((item) => (
            <li key={item} className="flex items-start gap-3">
              <span className="mt-1"><StarIcon /></span>
              <span className="text-gray-700 text-lg">{item}</span>
            </li>
          ))}
        </ul>
      )}
      {style === 'green' && (
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {list.map((item) => (
            <li key={item} className="flex items-center gap-3 p-4 bg-green-50 rounded-xl border border-green-100">
              <span className="text-green-600"><CheckIcon /></span>
              <span className="text-gray-700 font-medium">{item}</span>
            </li>
          ))}
        </ul>
      )}
      {style === 'grid' && (
        <ul className="grid grid-cols-2 md:grid-cols-3 gap-4">
          {list.map((item) => (
            <li key={item} className="flex items-center gap-3 p-4 bg-gray-50 rounded-xl border border-gray-100">
              <span><CheckIcon /></span>
              <span className="text-gray-700 font-medium">{item}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

// Loading state of a stay, vehicle or experience page (the original skeleton).
export const DetailSkeleton = () => (
  <div className="min-h-screen bg-white">
    <div className="h-[60vh] md:h-[70vh] bg-gray-200 animate-pulse relative">
      <div className="absolute bottom-0 left-0 right-0 p-8 md:p-16">
        <div className="max-w-7xl mx-auto">
          <SkeletonLoader height="h-16" width="w-3/4" className="mb-4 bg-gray-300" />
          <SkeletonLoader height="h-8" width="w-1/3" className="bg-gray-300" />
        </div>
      </div>
    </div>
    <div className="max-w-7xl mx-auto px-6 py-12 md:py-20 grid grid-cols-1 lg:grid-cols-3 gap-12">
      <div className="lg:col-span-2 space-y-12">
        <div>
          <SkeletonLoader height="h-10" width="w-48" className="mb-6" />
          <SkeletonLoader height="h-4" width="w-full" className="mb-2" />
          <SkeletonLoader height="h-4" width="w-full" className="mb-2" />
          <SkeletonLoader height="h-4" width="w-2/3" />
        </div>
        <div>
          <SkeletonLoader height="h-8" width="w-32" className="mb-6" />
          <div className="grid grid-cols-3 gap-4">
            {[1, 2, 3, 4, 5, 6].map((i) => <SkeletonLoader key={i} height="h-12" className="rounded-xl" />)}
          </div>
        </div>
      </div>
      <div className="lg:col-span-1">
        <SkeletonLoader height="h-64" className="rounded-2xl" />
      </div>
    </div>
  </div>
);

// "Not found" state of a detail page.
export const DetailNotFound = ({ title, backTo, backLabel }) => (
  <div className="min-h-screen flex flex-col items-center justify-center bg-white text-black px-6 text-center">
    <h1 className="text-2xl font-serif font-bold mb-4">{title}</h1>
    <Link to={backTo} className="btn-unified">{backLabel}</Link>
  </div>
);

// The original page for a stay, a vehicle or an experience: big photo with the name, a strip
// of thumbnails, the description and lists, and a sticky price card with "Add to Your Trip".
const DetailLayout = ({
  images, title, badge, subtitle, overviewTitle, description, lists = [],
  priceLabel, price, priceAside, children, inTrip, onAdd, onRemove, addLabel = 'Add to Your Trip', note
}) => {
  const photos = (images || []).filter((src) => src && src.trim());
  const [activeImage, setActiveImage] = useState(0);

  return (
    <div className="min-h-screen bg-white">
      {/* The title sits at the bottom of the photo; on short screens (landscape phones) the photo grows
          rather than pushing a long title up under the menu bar. */}
      <div className="min-h-[60vh] md:min-h-[70vh] relative bg-gray-900 flex flex-col justify-end">
        {photos.length > 0 && (
          <img
            key={photos[activeImage]}
            src={optimizedImage(photos[activeImage], 2000)}
            alt={title}
            fetchPriority="high"
            onError={hideBrokenImage}
            className="absolute inset-0 w-full h-full object-cover"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent"></div>
        <div className="relative p-8 md:p-16 pt-[calc(7rem+env(safe-area-inset-top,0px))] md:pt-[calc(7rem+env(safe-area-inset-top,0px))] text-white">
          <div className="max-w-7xl mx-auto">
            {badge && (
              <div className="inline-block px-3 py-1 bg-white/25 lg:bg-white/20 lg:backdrop-blur-md rounded-full text-xs font-bold uppercase tracking-wider mb-4 border border-white/30">
                {badge}
              </div>
            )}
            <h1 className="text-[32px] min-[360px]:text-4xl md:text-6xl font-serif font-bold mb-4 break-words">{title}</h1>
            {subtitle}
          </div>
        </div>
      </div>

      {photos.length > 1 && (
        <div className="bg-black py-4 overflow-x-auto" data-lenis-prevent>
          <div className="max-w-7xl mx-auto px-6 flex gap-4">
            {photos.map((img, idx) => (
              <button
                key={img}
                type="button"
                onClick={() => setActiveImage(idx)}
                aria-label={`Show photo ${idx + 1}`}
                aria-pressed={activeImage === idx}
                className={`flex-shrink-0 w-24 h-16 md:w-32 md:h-20 border-2 rounded-lg overflow-hidden transition-all ${activeImage === idx ? 'border-white opacity-100' : 'border-transparent opacity-60 hover:opacity-100'}`}
              >
                <img src={optimizedImage(img, 300)} alt="" loading="lazy" decoding="async" onError={handleImageError} className="w-full h-full object-cover" />
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="max-w-7xl mx-auto px-6 py-12 md:py-20 grid grid-cols-1 lg:grid-cols-3 gap-12">
        <div className="lg:col-span-2 space-y-12">
          <div>
            <h2 className="text-3xl font-serif font-bold mb-6 text-black">{overviewTitle}</h2>
            <p className="text-gray-600 leading-relaxed text-lg whitespace-pre-line">{description}</p>
          </div>
          {lists.map((list) => <ListSection key={list.title} {...list} />)}
        </div>

        <div className="lg:col-span-1">
          <div className="sticky top-24 bg-white border border-gray-200 rounded-2xl p-8 shadow-xl">
            <div className="flex justify-between items-end mb-6 border-b border-gray-100 pb-6">
              <div>
                <span className="text-sm text-gray-500 uppercase tracking-wider block mb-1">{priceLabel}</span>
                <span className="text-3xl font-bold text-black">{price}</span>
              </div>
              {priceAside}
            </div>

            {children}

            {inTrip ? (
              <div className="space-y-3">
                <p className="flex items-center justify-center gap-2 text-green-700 font-bold uppercase tracking-widest text-sm py-2">
                  <CheckIcon /> In Your Trip
                </p>
                <Link
                  to="/customize"
                  className="block w-full text-center py-4 bg-black text-white font-bold uppercase tracking-widest hover:bg-gold hover:text-black hover:border-gold border border-black transition-all rounded-lg shadow-lg hover:shadow-xl transform hover:-translate-y-1"
                >
                  Continue Planning
                </Link>
                {onRemove && (
                  <button type="button" onClick={onRemove} className="w-full text-sm text-gray-500 underline hover:text-black">Remove from trip</button>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={onAdd}
                className="w-full py-4 bg-black text-white font-bold uppercase tracking-widest hover:bg-gold hover:text-black hover:border-gold border border-black transition-all rounded-lg shadow-lg hover:shadow-xl transform hover:-translate-y-1"
              >
                {addLabel}
              </button>
            )}

            {note && <p className="text-xs text-center text-gray-400 mt-4">{note}</p>}
          </div>
        </div>
      </div>
    </div>
  );
};

export default DetailLayout;
