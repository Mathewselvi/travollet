const { checkAvailability, dayNumber, dayToDate, DAY_MS } = require('./availability');
const { buildPackageSchedule } = require('./pricing');

// A "3 Days / 2 Nights" package checks out after 2 nights, not 3.
const packageNights = (tourPackage) => Math.max(1, tourPackage.duration?.nights || tourPackage.duration?.days || 1);

// Rooms, dates, activity days and availability for a tour package (with stayId,
// transportationId and sightseeingIds populated) on a start date for N travellers.
const planPackage = async (tourPackage, checkInDate, guests, excludePackageId) => {
  const stay = tourPackage.stayId;
  if (!stay || !stay._id) {
    return { available: false, message: 'This package is missing its accommodation. Please contact us.' };
  }
  const start = dayToDate(dayNumber(checkInDate));
  const nights = packageNights(tourPackage);
  const end = new Date(start.getTime() + nights * DAY_MS);
  const rooms = Math.ceil(guests / Math.max(1, stay.maxOccupancy || 1));
  const plan = {
    checkInDate: start,
    checkOutDate: end,
    nights,
    rooms,
    schedule: buildPackageSchedule(tourPackage.sightseeingIds, start, nights),
    totalPrice: tourPackage.price * guests
  };

  if (!stay.isActive) return { ...plan, available: false, message: 'This package is not available right now.' };
  if (rooms > (stay.totalRooms || 1)) {
    const maxGuests = (stay.totalRooms || 1) * Math.max(1, stay.maxOccupancy || 1);
    return { ...plan, available: false, message: `This package fits up to ${maxGuests} travellers. Please contact us for bigger groups.` };
  }

  const result = await checkAvailability({
    stayId: stay._id,
    numberOfRooms: rooms,
    transportationId: tourPackage.transportationId?._id,
    schedule: plan.schedule,
    checkInDate: start,
    checkOutDate: end,
    numberOfPeople: guests,
    excludePackageId
  });
  return { ...plan, ...result };
};

module.exports = { planPackage, packageNights };
