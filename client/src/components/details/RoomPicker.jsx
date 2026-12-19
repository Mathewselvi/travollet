import { useState } from 'react';
import { Check, Users } from 'lucide-react';
import RoomDetailsDialog from './RoomDetailsDialog';
import RoomPhotos from './RoomPhotos';
import { formatMoney, plural } from '../../utils/format';
import { roomAmenities, roomHighlights } from '../../utils/stayInfo';
import { extraBedText, roomsText } from '../../utils/stayRooms';

const availability = (option, guests) => {
  if (!option) return null;
  if (!option.fits) return { text: option.whole ? `Takes up to ${option.maxOccupancy} guests` : `Too small for ${guests} guests`, className: 'text-red-600' };
  if (!option.available) return { text: option.whole ? 'Not free as a whole on your dates' : 'Full on your dates', className: 'text-red-600' };
  if (!option.whole && option.freeRooms - option.roomsNeeded <= 1) return { text: `Only ${plural(option.freeRooms, 'room')} left`, className: 'text-amber-700', ok: true };
  return { text: 'Available on your dates', className: 'text-green-700', ok: true };
};

// "Sleeps 2 · King Bed · Extra bed ₹800/night", or "Up to 25 guests · All 6 rooms".
const factsOf = (room) => (room.whole
  ? [`Up to ${room.maxOccupancy} guests`, room.rooms > 1 && `All ${room.rooms} rooms`]
  : [`Sleeps ${room.maxOccupancy}`, room.bed, extraBedText(room)]
).filter(Boolean).join(' · ');

// The price a night or, with dates, for the group and the nights.
const Price = ({ room, option, nights }) => (
  <p className="flex min-w-0 flex-wrap items-baseline gap-x-2">
    <span className="text-xl font-bold leading-tight text-black">{formatMoney(option?.fits ? option.total : room.pricePerNight)}</span>
    <span className="text-xs text-gray-500">
      {option?.fits
        ? `${room.whole ? 'Whole place' : roomsText({ numberOfRooms: option.roomsNeeded, extraBeds: option.extraBeds })} · ${plural(nights, 'night')}`
        : `${room.whole ? 'whole place, ' : ''}per night`}
    </span>
  </p>
);

const button = 'flex h-11 items-center justify-center gap-1.5 rounded-xl border px-4 text-sm font-semibold transition-colors duration-300';

const ChooseButton = ({ room, selected, unavailable, onChoose }) => (
  <button
    type="button"
    onClick={onChoose}
    disabled={unavailable}
    aria-pressed={selected}
    aria-label={`${selected ? 'Selected' : 'Choose'}: ${room.name}`}
    className={`${button} ${selected ? 'border-[#153221] bg-[#153221]/10 text-[#153221]' : 'border-[#153221] bg-[#153221] text-white hover:bg-[#1f4a31]'} disabled:border-gray-200 disabled:bg-gray-100 disabled:text-gray-400`}
  >
    {selected ? <><Check size={16} aria-hidden="true" /> Selected</> : 'Choose'}
  </button>
);

// The stay's kinds of room as small cards: photos to swipe, the best of what the room has, the
// price, and buttons for all its details and to choose it; with dates, what is free and the
// price for the nights. The full property, when the stay rents it whole, is the last card.
// `onPhotos(photos, name, start)` opens the photos.
const RoomPicker = ({ stay, options, guests, nights, selectedId, onSelect, onPhotos }) => {
  const [detailsOf, setDetailsOf] = useState(null);
  const rooms = stay.roomTypes || [];
  if (!rooms.length) return null;

  const priceOf = (room, onChoose) => {
    const option = options?.find((o) => String(o.roomTypeId) === String(room._id));
    return {
      room,
      option,
      nights,
      selected: String(selectedId) === String(room._id),
      unavailable: Boolean(option && (!option.fits || !option.available)),
      onChoose
    };
  };
  const photosOf = (room) => {
    const real = (list) => (list || []).filter((src) => src && src.trim());
    const own = real(room.images);
    return [...new Set(own.length ? own : real(stay.images).slice(0, room.whole ? undefined : 1))];
  };
  const open = rooms.find((room) => room._id === detailsOf);
  const openPrice = open && priceOf(open, () => { setDetailsOf(null); onSelect(open._id); });

  return (
    <section aria-labelledby="rooms-title">
      <h3 id="rooms-title" className="text-2xl font-serif font-bold mb-2 text-black">{rooms.length > 1 ? 'Choose Your Room' : rooms[0].whole ? 'The Full Property' : 'Your Room'}</h3>
      <p className="text-gray-500 mb-6">
        {options ? `Prices for ${plural(nights, 'night')} and ${plural(guests, 'guest')}.` : 'Choose your dates to see what is free and the price for your nights.'}
      </p>
      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-5 sm:gap-6">
        {rooms.map((room) => {
          const price = priceOf(room, () => onSelect(room._id));
          const state = availability(price.option, guests);
          const photos = photosOf(room);
          const highlights = roomHighlights(room);
          const more = roomAmenities(room).count - highlights.length;
          return (
            <li key={room._id} className={`flex flex-col overflow-hidden rounded-2xl border bg-white transition-shadow duration-300 hover:shadow-lg ${price.selected ? 'border-[#153221] ring-1 ring-[#153221]' : 'border-gray-200'}`}>
              {photos.length > 0 && <RoomPhotos photos={photos} name={room.name} dimmed={price.unavailable} onOpen={(start) => onPhotos(photos, room.name, start)} />}
              <div className="flex flex-1 flex-col p-4 sm:p-5">
                <h4 className="break-words text-[17px] font-semibold leading-snug text-black">{room.name}</h4>
                <p className="mt-1 text-[13px] text-gray-500">{factsOf(room)}</p>
                {(highlights.length > 0 || room.whole) && (
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-gray-700">
                    {room.whole && <span className="flex items-center gap-1.5"><Users className="h-4 w-4 text-[#153221]" strokeWidth={1.7} aria-hidden="true" /> The whole place, just for your group</span>}
                    {highlights.map(({ name, icon }) => {
                      const Icon = icon;
                      return <span key={name} className="flex items-center gap-1.5"><Icon className="h-4 w-4 text-[#153221]" strokeWidth={1.7} aria-hidden="true" /> {name}</span>;
                    })}
                    {more > 0 && (
                      <button type="button" onClick={() => setDetailsOf(room._id)} aria-label={`See everything in the ${room.name}`} className="font-medium text-[#153221] underline underline-offset-4 hover:text-black">
                        +{more} more
                      </button>
                    )}
                  </div>
                )}
                {state && (
                  <p className={`mt-3 flex items-center gap-1.5 text-[13px] font-medium ${state.className}`}>
                    {state.ok && <Check className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />} {state.text}
                  </p>
                )}
                <div className="mt-auto pt-4">
                  <div className="border-t border-gray-100 pt-4">
                    <Price {...price} />
                    <div className="mt-3 grid grid-cols-2 gap-3">
                      <button type="button" onClick={() => setDetailsOf(room._id)} className={`${button} border-gray-300 text-black hover:border-black`}>
                        View Details<span className="sr-only">: {room.name}</span>
                      </button>
                      <ChooseButton {...price} />
                    </div>
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {open && (
        <RoomDetailsDialog
          name={open.name}
          facts={factsOf(open)}
          photos={photosOf(open)}
          onPhotos={(start) => { setDetailsOf(null); onPhotos(photosOf(open), open.name, start); }}
          // The full property comes with every room (extra beds in the price) and all the stay has.
          rooms={open.whole && open.rooms > 1 ? rooms.filter((room) => !room.whole).map((room) => ({
            id: room._id,
            name: `${room.totalRooms || 1} × ${room.name}`,
            facts: factsOf({ ...room, maxExtraBeds: 0 })
          })) : []}
          amenities={roomAmenities(open.whole ? { features: stay.amenities } : open)}
          onClose={() => setDetailsOf(null)}
          footer={<div className="flex items-center justify-between gap-3"><Price {...openPrice} /><ChooseButton {...openPrice} /></div>}
        />
      )}
    </section>
  );
};

export default RoomPicker;
