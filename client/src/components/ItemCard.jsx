import { Link } from 'react-router-dom';
import Stars from './common/Stars';
import SaveButton from './details/SaveButton';
import { formatMoney, plural, vehicleTypeLabel } from '../utils/format';
import { handleImageError, optimizedImage, srcSetFor } from '../utils/images';
import { vehicleLine } from '../utils/vehicleInfo';
import { wholeOf } from '../utils/stayRooms';

const PinIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
);
const PeopleIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" /></svg>
);
const SwapIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" /></svg>
);
const CheckIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" /></svg>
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
// Each gets a heart to save it; stays and experiences also their guest rating, and a line when
// our team has been there. On the search results and list pages with dates it also shows a line
// about the chosen dates (`note`) and a Request button (`action`) beside the details link, and
// passes the dates on in that link (`query`), so the item's page does not ask for them again.
const ItemCard = ({ item, type, note, action, query = '' }) => {
  const kind = type === 'sightseeing' ? 'activity' : type;
  const link = `${{ stay: '/stays', transport: '/transport', activity: '/activity' }[kind]}/${item._id}${query}`;
  const price = {
    stay: `${(item.roomTypes || []).length > 1 ? 'From ' : ''}${formatMoney(item.pricePerNight)} / night`,
    transport: `${formatMoney(item.pricePerDay)} / day`,
    activity: item.privateOnly && typeof item.privatePrice === 'number'
      ? `${formatMoney(item.privatePrice)} / group`
      : `${formatMoney(item.pricePerPerson)} / person`
  }[kind];
  const rawImg = (item.images || []).find((src) => src && src.trim()) || item.image || null;
  const hasImage = Boolean(rawImg);
  const whole = kind === 'stay' ? wholeOf(item) : null;
  const wholeOnly = Boolean(whole) && !(item.roomTypes || []).some((room) => !room.whole);
  const checked = kind !== 'transport' && (item.teamNote || item.lastVisitedOn);
  const ride = kind === 'transport' ? vehicleLine(item) : '';

  return (
    <div className="group bg-white rounded-xl overflow-hidden shadow-sm hover:shadow-xl transition-all duration-300 border border-gray-100">
      <div className="relative">
        <Link to={link} className="block h-56 overflow-hidden relative" tabIndex={-1} aria-hidden="true">
          {hasImage ? (
            <img
              src={optimizedImage(rawImg, 600)}
              srcSet={srcSetFor(rawImg, [300, 600, 900]) || undefined}
              sizes="(min-width: 1280px) 25vw, (min-width: 768px) 50vw, 100vw"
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
        <SaveButton type={kind} item={item} light className="absolute top-3 left-3" />
      </div>
      <div className="p-6">
        <h3 className="text-xl font-serif font-bold mb-2 text-black group-hover:text-gray-700 transition-colors">{item.name}</h3>
        {item.reviewCount > 0 && (
          <p className="flex items-center gap-2 text-sm text-gray-600 mb-3">
            <Stars value={item.rating} size={14} />
            <span><span className="font-bold text-black">{Number(item.rating).toFixed(1)}</span> ({plural(item.reviewCount, 'review')})</span>
          </p>
        )}

        <div className="space-y-2 text-sm text-gray-600 mb-6">
          {kind === 'stay' && (
            <>
              {item.location && <Line icon={<PinIcon />}>{item.location}</Line>}
              {wholeOnly
                ? <Line icon={<PeopleIcon />}>Full Property for up to {whole.maxOccupancy} Guests</Line>
                : <Line icon={<PeopleIcon />}>Max {item.maxOccupancy} Guests{item.totalRooms > 1 ? ' per room' : ''}{whole ? ` · Full Property for ${whole.maxOccupancy}` : ''}</Line>}
            </>
          )}
          {kind === 'transport' && (
            <>
              <Line icon={<SwapIcon />}>{vehicleTypeLabel(item.type)}</Line>
              {ride && <Line icon={<CheckIcon />}>{ride}</Line>}
            </>
          )}
          {kind === 'activity' && (
            <>
              {item.location && <Line icon={<PinIcon />}>{item.location}</Line>}
              {item.duration && <Line icon={<ClockIcon />}>{item.duration}</Line>}
            </>
          )}
          {checked && <Line icon={<CheckIcon />}>Checked by our team</Line>}
          {note && <p className="text-black font-medium">{note}</p>}
        </div>

        {action ? (
          <div className="grid grid-cols-2 gap-3">
            {action}
            <Link
              to={link}
              className="block w-full text-center py-3 border border-gray-200 rounded-lg text-sm font-medium uppercase tracking-wider text-black hover:bg-black hover:text-white transition-all duration-300"
            >
              Details<span className="sr-only">: {item.name}</span>
            </Link>
          </div>
        ) : (
          <Link
            to={link}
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
