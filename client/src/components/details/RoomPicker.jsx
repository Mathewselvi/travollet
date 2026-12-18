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

// The price on the left, the button on the right: at the bottom of a room's card and of its
// amenities. With dates it is the price for the group and the nights.
const PriceAndButton = ({ room, option, nights, selected, unavailable, onChoose }) => (
  <div className="flex items-center justify-between gap-3">
    <p className="min-w-0">
      <span className="block text-xl font-bold leading-tight text-black">{formatMoney(option?.fits ? option.total : room.pricePerNight)}</span>
      <span className="block text-xs text-gray-500">
        {option?.fits
          ? `${room.whole ? 'Whole place' : roomsText({ numberOfRooms: option.roomsNeeded, extraBeds: option.extraBeds })} · ${plural(nights, 'night')}`
          : `${room.whole ? 'whole place, ' : ''}per night`}
      </span>
    </p>
    <button
      type="button"
      onClick={onChoose}
      disabled={unavailable}
      aria-pressed={selected}
      aria-label={`${selected ? 'Selected' : 'Choose'}: ${room.name}`}
      className={`flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border px-5 text-sm font-semibold transition-colors duration-300 ${selected ? 'border-[#153221] bg-[#153221] text-white' : 'border-[#153221] text-[#153221] hover:bg-[#153221] hover:text-white'} disabled:border-gray-200 disabled:bg-gray-100 disabled:text-gray-400`}
    >
      {selected ? <><Check size={16} aria-hidden="true" /> Selected</> : 'Choose'}
    </button>
  </div>
);

// The stay's kinds of room as small cards: photos to swipe, the best of what the room has (the
// rest one tap away), and the price with the button; with dates, what is free and the price for
// the nights. The full property, when the stay rents it whole, is the last card.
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
  const open = rooms.find((room) => room._id === detailsOf);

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
          const own = (room.images || []).filter((src) => src && src.trim());
          const photos = [...new Set(own.length ? own : (stay.images || []).filter((src) => src && src.trim()).slice(0, room.whole ? undefined : 1))];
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
                  <div className="border-t border-gray-100 pt-4"><PriceAndButton {...price} /></div>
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
          amenities={roomAmenities(open)}
          onClose={() => setDetailsOf(null)}
          footer={<PriceAndButton {...priceOf(open, () => { setDetailsOf(null); onSelect(open._id); })} />}
        />
      )}
    </section>
  );
};

export default RoomPicker;
