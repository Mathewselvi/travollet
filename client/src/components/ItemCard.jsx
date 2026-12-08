import { Link } from 'react-router-dom';
import { formatMoney, vehicleTypeLabel } from '../utils/format';
import { firstImage, handleImageError } from '../utils/images';

const PinIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
);
const PeopleIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" /></svg>
);
const SwapIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" /></svg>
);
const ClockIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
);

const Line = ({ icon, children }) => (
  <p className="flex items-center gap-2">
    <span className="text-gray-400">{icon}</span> {children}
  </p>
);

// Card for a stay, vehicle or experience (the original category-page card), linking to its page.
// On the search results it also shows a line about the chosen dates (`note`) and a Request
// button (`action`) beside the details link.
const ItemCard = ({ item, type, note, action }) => {
  const kind = type === 'sightseeing' ? 'activity' : type;
  const path = { stay: '/stays', transport: '/transport', activity: '/activity' }[kind];
  const price = {
    stay: `${formatMoney(item.pricePerNight)} / night`,
    transport: `${formatMoney(item.pricePerDay)} / day`,
    activity: `${formatMoney(item.pricePerPerson)} / person`
  }[kind];
  const hasImage = (item.images || []).some((src) => src && src.trim()) || item.image;

  return (
    <div className="group bg-white rounded-xl overflow-hidden shadow-sm hover:shadow-xl transition-all duration-300 border border-gray-100">
      <Link to={`${path}/${item._id}`} className="block h-56 overflow-hidden relative" tabIndex={-1} aria-hidden="true">
        {hasImage ? (
          <img
            src={firstImage(item, 700)}
            alt={item.name}
            loading="lazy"
            decoding="async"
            onError={handleImageError}
            className="w-full h-full object-cover transform group-hover:scale-110 transition-transform duration-700"
          />
        ) : (
          <div className="w-full h-full bg-gray-200 flex items-center justify-center text-gray-400">
            No Image
          </div>
        )}
        <div className="absolute top-4 right-4 bg-white/95 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider shadow-sm text-black">
          {price}
        </div>
      </Link>
      <div className="p-6">
        <h3 className="text-xl font-serif font-bold mb-2 text-black group-hover:text-gray-700 transition-colors">{item.name}</h3>

        <div className="space-y-2 text-sm text-gray-600 mb-6">
          {kind === 'stay' && (
            <>
              {item.location && <Line icon={<PinIcon />}>{item.location}</Line>}
              <Line icon={<PeopleIcon />}>Max {item.maxOccupancy} Guests{item.totalRooms > 1 ? ' per room' : ''}</Line>
            </>
          )}
          {kind === 'transport' && <Line icon={<SwapIcon />}>{vehicleTypeLabel(item.type)}</Line>}
          {kind === 'activity' && (
            <>
              {item.location && <Line icon={<PinIcon />}>{item.location}</Line>}
              {item.duration && <Line icon={<ClockIcon />}>{item.duration}</Line>}
            </>
          )}
          {note && <p className="text-black font-medium">{note}</p>}
        </div>

        {action ? (
          <div className="grid grid-cols-2 gap-3">
            {action}
            <Link
              to={`${path}/${item._id}`}
              className="block w-full text-center py-3 border border-gray-200 rounded-lg text-sm font-medium uppercase tracking-wider text-black hover:bg-black hover:text-white transition-all duration-300"
            >
              Details<span className="sr-only">: {item.name}</span>
            </Link>
          </div>
        ) : (
          <Link
            to={`${path}/${item._id}`}
            className="block w-full text-center py-3 border border-gray-200 rounded-lg text-sm font-medium uppercase tracking-wider text-black hover:bg-black hover:text-white transition-all duration-300"
          >
            View Details<span className="sr-only">: {item.name}</span>
          </Link>
        )}
      </div>
    </div>
  );
};

export default ItemCard;
