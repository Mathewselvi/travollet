import { BedDouble, Check, Images, Users } from 'lucide-react';
import { formatMoney, plural } from '../../utils/format';
import { handleImageError, optimizedImage } from '../../utils/images';

const availability = (option, guests) => {
  if (!option) return null;
  if (!option.fits) return { text: option.whole ? `Takes up to ${option.maxOccupancy} guests` : `Too small for ${guests} guests`, className: 'text-red-600' };
  if (!option.available) return { text: option.whole ? 'Not free as a whole on your dates' : 'Full on your dates', className: 'text-red-600' };
  if (!option.whole && option.freeRooms - option.roomsNeeded <= 1) return { text: `Only ${plural(option.freeRooms, 'room')} left`, className: 'text-amber-700' };
  return { text: 'Available on your dates', className: 'text-green-700' };
};

// The stay's kinds of room as cards like the ones on the list pages: photos, beds and price,
// and (with dates) what is free and the price for the nights. The full property, when the stay
// rents it whole, is the last card. `onPhotos(photos, name)` opens them.
const RoomPicker = ({ stay, options, guests, nights, selectedId, onSelect, onPhotos }) => {
  const rooms = stay.roomTypes || [];
  if (!rooms.length) return null;
  return (
    <section aria-labelledby="rooms-title">
      <h3 id="rooms-title" className="text-2xl font-serif font-bold mb-2 text-black">{rooms.length > 1 ? 'Choose Your Room' : rooms[0].whole ? 'The Full Property' : 'Your Room'}</h3>
      <p className="text-gray-500 mb-6">
        {options ? `Prices for ${plural(nights, 'night')} and ${plural(guests, 'guest')}.` : 'Choose your dates to see what is free and the price for your nights.'}
      </p>
      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        {rooms.map((room) => {
          const option = options?.find((o) => String(o.roomTypeId) === String(room._id));
          const state = availability(option, guests);
          const selected = String(selectedId) === String(room._id);
          const unavailable = Boolean(option && (!option.fits || !option.available));
          const own = (room.images || []).filter((src) => src && src.trim());
          const photos = own.length ? own : (stay.images || []).slice(0, 1);
          return (
            <li key={room._id} className={`flex flex-col overflow-hidden rounded-xl border bg-white transition-colors ${selected ? 'border-[#153221] ring-1 ring-[#153221]' : 'border-gray-200'}`}>
              {photos.length > 0 && (
                <button type="button" onClick={() => onPhotos(photos, room.name)} aria-label={`See photos of the ${room.name}`} className="group relative block h-52 w-full overflow-hidden bg-gray-100">
                  <img src={optimizedImage(photos[0], 800)} alt="" loading="lazy" decoding="async" onError={handleImageError} className={`h-full w-full object-cover transition-transform duration-700 group-hover:scale-105 ${unavailable ? 'grayscale opacity-70' : ''}`} />
                  {photos.length > 1 && (
                    <span className="absolute bottom-3 right-3 flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-xs font-medium text-white">
                      <Images size={13} aria-hidden="true" /> {photos.length}
                    </span>
                  )}
                </button>
              )}
              <div className="flex flex-1 flex-col p-5">
                <div className="flex items-start justify-between gap-4">
                  <h4 className="min-w-0 break-words text-lg font-bold text-black">{room.name}</h4>
                  <p className="shrink-0 text-right">
                    <span className="block text-lg font-bold leading-tight text-black">{formatMoney(option?.fits ? option.total : room.pricePerNight)}</span>
                    <span className="block text-xs text-gray-500">{option?.fits ? `${room.whole ? 'Whole place' : plural(option.roomsNeeded, 'room')} · ${plural(nights, 'night')}` : 'per night'}</span>
                  </p>
                </div>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-600">
                  <span className="flex items-center gap-1.5"><Users size={15} className="text-gray-400" aria-hidden="true" /> {room.whole ? `Up to ${room.maxOccupancy} guests` : `Sleeps ${room.maxOccupancy}`}</span>
                  {room.bed && <span className="flex items-center gap-1.5"><BedDouble size={15} className="text-gray-400" aria-hidden="true" /> {room.bed}</span>}
                  {room.whole && room.rooms > 0 && <span className="flex items-center gap-1.5"><BedDouble size={15} className="text-gray-400" aria-hidden="true" /> All {plural(room.rooms, 'room')}</span>}
                </div>
                {room.whole && <p className="mt-2 text-sm text-gray-500">The whole place, just for your group</p>}
                {room.features?.length > 0 && <p className="mt-2 text-sm text-gray-500">{room.features.join(' · ')}</p>}
                {state && <p className={`mt-2 text-sm font-medium ${state.className}`}>{state.text}</p>}
                <div className="mt-auto pt-5">
                  <button
                    type="button"
                    onClick={() => onSelect(room._id)}
                    disabled={unavailable}
                    aria-pressed={selected}
                    aria-label={`${selected ? 'Selected' : 'Choose'}: ${room.name}`}
                    className={`flex w-full items-center justify-center gap-2 rounded-lg border py-3 text-sm font-medium uppercase tracking-wider transition-colors duration-300 ${selected ? 'border-[#153221] bg-[#153221] text-white' : 'border-gray-200 text-black hover:bg-black hover:text-white'} disabled:border-gray-200 disabled:bg-gray-100 disabled:text-gray-400`}
                  >
                    {selected ? <><Check size={16} aria-hidden="true" /> Selected</> : room.whole ? 'Choose Full Property' : 'Choose Room'}
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
};

export default RoomPicker;
