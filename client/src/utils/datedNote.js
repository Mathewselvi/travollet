import { activityTotal, daysInRange, formatMoney, plural } from './format';
import { WHOLE_NAME, roomsText } from './stayRooms';

// The line on a stay's, bike's or experience's card for the visitor's dates: the price and what is left.
export const datedNote = (type, item, dates) => {
  if (type === 'stay') {
    const q = item.quote || {};
    const few = item.freeRooms !== undefined && item.freeRooms - (item.roomsNeeded || 1) <= 1 ? ` · only ${item.freeRooms} left` : '';
    if (q.roomTypeName === WHOLE_NAME) return `${formatMoney(q.total ?? item.pricePerNight)} for ${plural(q.nights || 1, 'night')} · ${WHOLE_NAME}`;
    return `${formatMoney(q.total ?? item.pricePerNight)} for ${plural(q.nights || 1, 'night')} · ${roomsText({ numberOfRooms: item.roomsNeeded, extraBeds: q.extraBeds })}${q.roomTypeName ? ` (${q.roomTypeName})` : ''}${few}`;
  }
  if (type === 'transport') {
    const few = item.freeCount <= 2 ? ` · only ${item.freeCount} left` : '';
    return `${formatMoney(item.quote?.total ?? item.pricePerDay)} for ${plural(item.quote?.days || 1, 'day')}${few}`;
  }
  const days = item.availableDays?.length || 0;
  const tripDays = daysInRange(dates.checkIn, dates.checkOut).length;
  const open = days >= tripDays ? 'open every day of your trip' : `open on ${days} of your ${tripDays} days`;
  return `${formatMoney(activityTotal(item, dates.guests))} for ${plural(dates.guests, 'traveller')} · ${open}`;
};
