import { formatMoney, plural } from './format';

// What the whole property, booked by one group, is called (the server uses the same name).
export const WHOLE_NAME = 'Full Property';

// A booking, quote or price for the full property rather than rooms.
export const isWholeBooking = (item) => Boolean(item && (item.whole || item.roomTypeName === WHOLE_NAME));

// "2 rooms", "1 room + 1 extra bed", or "Full Property".
export const roomsText = (item) => (isWholeBooking(item)
  ? WHOLE_NAME
  : `${plural(item?.numberOfRooms || item?.rooms || 1, 'room')}${item?.extraBeds > 0 ? ` + ${plural(item.extraBeds, 'extra bed')}` : ''}`);

// The most guests one room takes, with its extra beds.
export const mostInRoom = (room) => (room?.maxOccupancy || 1) + (room?.maxExtraBeds || 0);

// The extra beds a group needs in that many rooms (the server counts them the same way).
export const extraBedsFor = (room, guests, rooms) => (room?.maxExtraBeds
  ? Math.min(Math.max(0, guests - room.maxOccupancy * rooms), room.maxExtraBeds * rooms)
  : 0);

// "sleeps 2", "sleeps 2, 3 with an extra bed", or "up to 25 guests" for the full property.
export const sleepsText = (room) => {
  if (room.whole) return `up to ${room.maxOccupancy} guests`;
  const beds = room.maxExtraBeds || 0;
  return `sleeps ${room.maxOccupancy}${beds ? `, ${mostInRoom(room)} with ${beds === 1 ? 'an extra bed' : 'extra beds'}` : ''}`;
};

// "Extra bed ₹800/night", when the room takes one.
export const extraBedText = (room) => {
  if (!room.maxExtraBeds) return '';
  return room.extraBedPrice > 0 ? `Extra bed ${formatMoney(room.extraBedPrice)}/night` : 'Extra bed free';
};

// The stay's full property, when it can be booked whole.
export const wholeOf = (stay) => (stay?.roomTypes || []).find((room) => room.whole) || null;

// How many guests the stay can take at most: all its rooms full, or the full property.
export const stayCapacity = (stay) => {
  const rooms = (stay?.roomTypes || []).filter((room) => !room.whole);
  const inRooms = rooms.length
    ? rooms.reduce((sum, room) => sum + mostInRoom(room) * (room.totalRooms || 1), 0)
    : (wholeOf(stay) ? 0 : (stay?.maxOccupancy || 1) * (stay?.totalRooms || 1));
  return Math.max(inRooms, wholeOf(stay)?.maxOccupancy || 0, 1);
};
