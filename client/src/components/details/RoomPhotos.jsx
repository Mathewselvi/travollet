import { useState } from 'react';
import { Images } from 'lucide-react';
import { handleImageError, optimizedImage } from '../../utils/images';

const MOST = 5;

// The photos on a room's card: swipe through the first few, tap one to see them all.
const RoomPhotos = ({ photos, name, dimmed, onOpen }) => {
  const [at, setAt] = useState(0);
  const shown = photos.slice(0, MOST);
  const moved = (event) => setAt(Math.round(event.currentTarget.scrollLeft / Math.max(1, event.currentTarget.clientWidth)));

  return (
    <div className="group relative h-44 overflow-hidden bg-gray-100 sm:h-48">
      <div onScroll={moved} className="hide-scrollbar flex h-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain">
        {shown.map((src, i) => (
          <button
            key={src}
            type="button"
            onClick={() => onOpen(i)}
            tabIndex={i ? -1 : 0}
            aria-hidden={i > 0 || undefined}
            aria-label={i ? undefined : `See photos of the ${name}`}
            className="block h-full w-full shrink-0 snap-center overflow-hidden"
          >
            <img src={optimizedImage(src, 800)} alt="" loading="lazy" decoding="async" draggable={false} onError={handleImageError} className={`h-full w-full object-cover transition-transform duration-700 group-hover:scale-105 ${dimmed ? 'grayscale opacity-70' : ''}`} />
          </button>
        ))}
      </div>
      {photos.length > 1 && (
        <>
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/40 to-transparent" />
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center gap-1.5">
            {shown.map((src, i) => <span key={src} className={`h-1.5 rounded-full transition-all duration-300 ${i === at ? 'w-4 bg-white' : 'w-1.5 bg-white/60'}`} />)}
          </div>
          <span className="pointer-events-none absolute bottom-3 right-3 flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-xs font-medium text-white">
            <Images size={13} aria-hidden="true" /> {photos.length}
          </span>
        </>
      )}
    </div>
  );
};

export default RoomPhotos;
