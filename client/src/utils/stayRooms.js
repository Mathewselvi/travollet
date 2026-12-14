import { plural } from './format';

// What the whole property, booked by one group, is called (the server uses the same name).
export const WHOLE_NAME = 'Full Property';

// A booking, quote or price for the full property rather than rooms.
export const isWholeBooking = (item) => Boolean(item && (item.whole || item.roomTypeName === WHOLE_NAME));

// "2 rooms", or "Full Property".
export const roomsText = (item) => (isWholeBooking(item) ? WHOLE_NAME : plural(item?.numberOfRooms || item?.rooms || 1, 'room'));

// The stay's full property, when it can be booked whole.
export const wholeOf = (stay) => (stay?.roomTypes || []).find((room) => room.whole) || null;

// How many guests the stay can take at most: all its rooms full, or the full property.
export const stayCapacity = (stay) => {
  const rooms = (stay?.roomTypes || []).filter((room) => !room.whole);
  const inRooms = rooms.length
    ? rooms.reduce((sum, room) => sum + (room.maxOccupancy || 1) * (room.totalRooms || 1), 0)
    : (wholeOf(stay) ? 0 : (stay?.maxOccupancy || 1) * (stay?.totalRooms || 1));
  return Math.max(inRooms, wholeOf(stay)?.maxOccupancy || 0, 1);
};
