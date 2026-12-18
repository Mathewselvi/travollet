const { checkAvailability } = require('./availability');
const { dayNumber, dayToDate, DAY_MS } = require('./dates');
const { buildPackageSchedule } = require('./pricing');
const { unitFor } = require('./stayRates');

// A "3 Days / 2 Nights" package checks out after 2 nights, not 3.
const packageNights = (tourPackage) => Math.max(1, tourPackage.duration?.nights || tourPackage.duration?.days || 1);

// Rooms, dates, activity days and availability for a tour package (with stayId,
// transportationId and sightseeingIds populated) on a start date for N travellers.
// Packages use the stay's first room type, without extra beds: their price is per person.
const planPackage = async (tourPackage, checkInDate, guests, excludePackageId) => {
  const stay = tourPackage.stayId;
  if (!stay || !stay._id) {
    return { available: false, message: 'This package is missing its accommodation. Please contact us.' };
  }
  const unit = unitFor(stay);
  const start = dayToDate(dayNumber(checkInDate));
  const nights = packageNights(tourPackage);
  const end = new Date(start.getTime() + nights * DAY_MS);
  const rooms = Math.ceil(guests / unit.maxOccupancy);
  const plan = {
    checkInDate: start,
    checkOutDate: end,
    nights,
    rooms,
    roomTypeId: unit.id || undefined,
    roomTypeName: unit.name || undefined,
    schedule: buildPackageSchedule(tourPackage.sightseeingIds, start, nights),
    totalPrice: tourPackage.price * guests
  };

  if (!stay.isActive) return { ...plan, available: false, message: 'This package is not available right now.' };
  if (rooms > unit.totalRooms) {
    const maxGuests = unit.totalRooms * unit.maxOccupancy;
    return { ...plan, available: false, message: `This package fits up to ${maxGuests} travellers. Please contact us for bigger groups.` };
  }

  const result = await checkAvailability({
    stayId: stay._id,
    roomTypeId: plan.roomTypeId,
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
