import { GROUPS } from '../../utils/groups';
import { budgetOf } from '../../utils/budgets';
import { formatMoney } from '../../utils/format';

// Everything the admin can add and edit, described once. The list page and the form are
// generated from these descriptions, so every type behaves the same way.
//
// Field types: text, textarea, number, money, select, checkbox, date, coordinates ("lat, lng"),
// list (one item per line), images (several photos), image (one photo), ref (pick one of another
// type), refMulti (pick several), checkboxGroup, duration (days + nights), itinerary (day-by-day
// plan) and rows (a list of small records, such as room types: `fields` describes one record,
// with the types text, textarea, number, money, date, time, select, tags (comma separated),
// images and monthDay ("MM-DD", every year)).
// `full: true` makes a field span the whole row of its form section; `requiredUnless: 'rows field'`
// skips `required` when that list has entries. A section's `note` is shown under its title.
// wholeProperty is a stay's "Can guests book the full property?" with its price and most guests.
// A rows field's `fromItem(item)` gives starting rows when the saved item has none; a resource's
// `check(values)` returns a problem with the form as a whole, or null.
// Column types: name, category, tag, place, money, number, text, truncate, active, checked, ref.

const ACTIVE = { name: 'isActive', label: 'Show on the website', type: 'checkbox', default: true };

const choices = (pairs, empty = 'Not set') => [{ value: '', label: empty }, ...pairs.map(([value, label]) => ({ value, label }))];
const PROPERTY_TYPES = [['homestay', 'Homestay'], ['resort', 'Resort'], ['hotel', 'Hotel'], ['cottage', 'Cottage'], ['villa', 'Villa'], ['tent', 'Tent / camp'], ['treehouse', 'Tree house'], ['bungalow', 'Bungalow']];
const SIGNAL = [['good', 'Good'], ['patchy', 'Patchy'], ['none', 'None']];
const MEAL_PLANS = [{ value: 'breakfast', label: 'Breakfast' }, { value: 'half_board', label: 'Breakfast & dinner' }, { value: 'full_board', label: 'All meals' }];

// The team's own word on a place, shared by stays and experiences.
const OUR_TAKE = [
  { name: 'teamNote', label: 'Our Take', type: 'textarea', rows: 3, placeholder: 'e.g. The best sunrise balcony in Chinnakanal. Rooms are simple but spotless; the host cooks a great appam.', hint: 'Shown on the page as "Checked by Travollet". Be honest: it builds trust.' },
  { name: 'headsUp', label: 'Before You Book', type: 'list', hint: 'One per line, e.g. 60 steps down to the cottages, Power cuts in heavy rain (backup for lights)' },
  { name: 'lastVisitedOn', label: 'We Last Visited On', type: 'date', hint: 'Guests see "Visited by our team in Nov 2026".' }
];

const GUIDE_CATEGORIES = [['viewpoint', 'Viewpoint'], ['waterfall', 'Waterfall'], ['lake_dam', 'Lake & dam'], ['park', 'Park & garden'], ['tea_estate', 'Tea estate'], ['heritage', 'Museum & heritage'], ['restaurant', 'Restaurant'], ['cafe', 'Café'], ['shop', 'Tea & spice shop'], ['activity', 'Activity']];
const GUIDE_CATEGORY_LABEL = Object.fromEntries(GUIDE_CATEGORIES);

const VEHICLE_TYPES = { cab_with_driver: 'Cab with driver', bike_rental: 'Bike rental', scooter_rental: 'Scooter rental' };

// In sidebar order.
export const RESOURCES = [
  {
    path: 'stays',
    label: 'Stay',
    navLabel: 'Stays',
    icon: 'stays',
    heading: 'Manage Stays',
    subtitle: 'Create and manage accommodation options',
    addLabel: 'Add New Stay',
    createText: 'Create a new accommodation listing.',
    editText: 'Update existing accommodation details.',
    emoji: '🏨',
    emptyTitle: 'No Stays Added',
    emptyText: 'Start by adding new accommodation options.',
    titleField: 'name',
    availability: true,
    calendar: 'stay',
    check: (values) => (!values.wholeProperty?.offered && !values.roomTypes.some((row) => String(row.name || '').trim() || row.pricePerNight)
      ? 'Add at least one room, or choose Yes for the full property.'
      : null),
    active: { title: 'Available for Booking', text: 'Unchecking this removes the stay from customer search results.' },
    columns: [
      { key: 'name', label: 'Property', type: 'name', image: 'images', subFormat: (item) => [item.displayName && `Guests see "${item.displayName}"`, item.location].filter(Boolean).join(' · ') },
      { key: 'category', label: 'Budget', type: 'category', value: (item) => budgetOf(item.pricePerNight) },
      { key: 'pricePerNight', label: 'Price', type: 'money', unit: 'night', costKey: 'costPerNight' },
      { key: 'totalRooms', label: 'Rooms', type: 'number' },
      { key: 'availabilityUpdatedAt', label: 'Calendar', type: 'checked' },
      { key: 'isActive', label: 'Status', type: 'active' }
    ],
    sections: [
      { title: 'Basic Information', cols: 2, fields: ['name', 'displayName', 'propertyType', 'location', 'distanceKm', 'driveMinutes'] },
      { title: 'Property Details', cols: 1, fields: ['description', 'amenities', 'images'] },
      { title: 'Full Property', cols: 1, note: 'Some places rent the whole property to one group (all rooms, extra beds included). Choose No if they only rent rooms.', fields: ['wholeProperty'] },
      { title: 'Rooms', cols: 1, note: 'One card for each kind of room, with how many rooms of that kind there are: for example Deluxe Room × 4 and Superior Room × 2. Guests pick the room, and the calendar keeps track of each kind. If a room takes an extra bed, add its price: a bigger group gets it added by itself. Leave the rooms empty if the place is only rented as a full property.', fields: ['roomTypes'] },
      { title: 'Meals, Weekends & Seasons', cols: 1, note: 'These apply to the rooms and to the full property.', fields: ['breakfastIncluded', 'weekendPercent', 'mealPlans', 'seasons'] },
      { title: 'Good to Know', cols: 2, note: 'What guests ask before booking a hill stay. Shown on the stay page.', fields: ['checkInTime', 'checkOutTime', 'view', 'heater', 'hotWater', 'roadAccess', 'mobileSignal', 'wifi', 'houseRules', 'childPolicy'] },
      { title: 'Our Take', cols: 1, note: 'Your honest word on the place. Big booking sites only have strangers\' reviews: this is what makes Travollet different.', fields: ['teamNote', 'headsUp', 'lastVisitedOn'] },
      { title: 'Private: Location & Owner', cols: 2, note: 'Only you see these. Guests get the real name, address, map and arrival note once you confirm, and the front desk phone from the day before check-in. Owners never see guest contacts or your prices.', fields: ['address', 'mapLink', 'coordinates', 'arrivalNote', 'frontDeskPhone', 'ownerName', 'ownerPhone', 'ownerWhatsapp', 'payoutDetails'] }
    ],
    fields: [
      { name: 'name', label: 'Property Name', type: 'text', required: true, full: true, placeholder: 'e.g. Tea Valley Resort', hint: 'The real name. Guests see it once their booking is confirmed.' },
      { name: 'displayName', label: 'Name Guests See', type: 'text', full: true, placeholder: 'e.g. Misty Valley Cottages, Chinnakanal', hint: 'Optional. Shown instead of the real name until you confirm, so guests can\'t look the owner up and book around you.' },
      { name: 'propertyType', label: 'Property Type', type: 'select', options: choices(PROPERTY_TYPES) },
      { name: 'location', label: 'Location', type: 'text', required: true, placeholder: 'e.g. Chithirapuram, Munnar', hint: 'The area guests see. Keep the exact address for the private section.' },
      { name: 'distanceKm', label: 'Distance from Munnar Town (km)', type: 'number', decimals: true, max: 500, placeholder: 'e.g. 12' },
      { name: 'driveMinutes', label: 'Drive from Munnar Town (minutes)', type: 'number', max: 1440, placeholder: 'e.g. 35', hint: 'Hill roads are slow: guests plan by minutes, not km.' },
      { name: 'wholeProperty', label: 'Can guests book the full property?', type: 'wholeProperty', full: true },
      { name: 'weekendPercent', label: 'Weekend Extra (%)', type: 'number', max: 500, placeholder: 'e.g. 20', hint: 'Added to Friday and Saturday nights. Season prices below replace it.' },
      { name: 'breakfastIncluded', label: 'Breakfast included', type: 'checkbox', hint: 'The prices already have breakfast in them.' },
      {
        name: 'roomTypes',
        label: 'Rooms',
        itemLabel: 'Room',
        addLabel: 'Add a Room',
        type: 'rows',
        full: true,
        cols: 4,
        emptyText: 'No rooms added. Add one card for each kind of room.',
        titleOf: (row) => row.name,
        check: (row) => (String(row.extraBedPrice ?? '') === '' && (Number(row.maxExtraBeds) > 0 || Number(row.extraBedCost) > 0)
          ? 'add the extra bed price, or leave all the extra bed boxes empty.'
          : null),
        // A stay from before rooms existed: its own price becomes its first room, so saving the
        // form keeps selling it the same way.
        fromItem: (item) => (item && !item.roomTypes?.length && !item.wholeProperty && typeof item.pricePerNight === 'number'
          ? [{ name: 'Standard Room', pricePerNight: item.pricePerNight, costPerNight: item.costPerNight, maxOccupancy: item.maxOccupancy, totalRooms: item.totalRooms }]
          : null),
        fields: [
          { name: 'name', label: 'Name', type: 'text', required: true, placeholder: 'e.g. Deluxe Room', wide: true },
          { name: 'pricePerNight', label: 'Price / night', type: 'money', required: true },
          { name: 'costPerNight', label: 'Your cost / night', type: 'money' },
          { name: 'maxOccupancy', label: 'Guests per room', type: 'number', required: true, min: 1, default: 2, hint: 'Without extra beds' },
          { name: 'totalRooms', label: 'How many rooms', type: 'number', required: true, min: 1, default: 1 },
          { name: 'bed', label: 'Beds', type: 'text', placeholder: 'e.g. 1 king bed' },
          { name: 'extraBedPrice', label: 'Extra bed price / night', type: 'money', placeholder: 'e.g. 800', hint: 'Leave empty if the room takes none' },
          { name: 'extraBedCost', label: 'Your cost / extra bed', type: 'money', placeholder: 'e.g. 600' },
          { name: 'maxExtraBeds', label: 'Extra beds per room', type: 'number', max: 5, placeholder: 'e.g. 1' },
          { name: 'features', label: 'Features (comma separated)', type: 'tags', placeholder: 'Balcony, Valley view, Bathtub', wide: true },
          { name: 'images', label: 'Room photos', type: 'images', wide: true, hint: 'Optional. The stay photos are used when empty.' }
        ]
      },
      {
        name: 'mealPlans',
        label: 'Meal Plans',
        itemLabel: 'Meal plan',
        addLabel: 'Add a Meal Plan',
        type: 'rows',
        full: true,
        cols: 3,
        unique: 'plan',
        uniqueLabel: 'meal plan',
        hint: 'Optional meals guests can add, priced per guest per night.',
        fields: [
          { name: 'plan', label: 'Meals', type: 'select', required: true, default: 'breakfast', options: MEAL_PLANS },
          { name: 'pricePerPerson', label: 'Price / guest / night', type: 'money', required: true },
          { name: 'costPerPerson', label: 'Your cost / guest / night', type: 'money' }
        ]
      },
      {
        name: 'seasons',
        label: 'Season Prices',
        itemLabel: 'Season',
        addLabel: 'Add a Season',
        type: 'rows',
        full: true,
        cols: 4,
        hint: 'Christmas, Onam, summer holidays: a percentage on top of the room price (and of your cost). Use a minus for a discount, e.g. -15 in the monsoon.',
        titleOf: (row) => row.label,
        check: (row) => (row.from && row.to && row.to < row.from ? 'the last day is before the first.' : null),
        fields: [
          { name: 'label', label: 'Name', type: 'text', placeholder: 'e.g. Christmas & New Year' },
          { name: 'from', label: 'First night', type: 'date', required: true },
          { name: 'to', label: 'Last night', type: 'date', required: true },
          { name: 'percent', label: '% on top', type: 'number', required: true, min: -90, max: 500, placeholder: 'e.g. 40' }
        ]
      },
      { name: 'description', label: 'Description', type: 'textarea', rows: 4, placeholder: 'Describe the property...' },
      { name: 'amenities', label: 'Amenities', type: 'list', hint: 'One per line, e.g. WiFi, Hot water, Breakfast' },
      { name: 'images', label: 'Photos', type: 'images', required: true, hint: '3+ photos look best.' },
      { name: 'checkInTime', label: 'Check-in Time', type: 'text', placeholder: 'e.g. 12:00 PM' },
      { name: 'checkOutTime', label: 'Check-out Time', type: 'text', placeholder: 'e.g. 11:00 AM' },
      { name: 'view', label: 'View', type: 'text', placeholder: 'e.g. Tea gardens and Anamudi peak' },
      { name: 'heater', label: 'Room Heater', type: 'select', options: choices([['in_room', 'Heater in the room'], ['on_request', 'Heater on request'], ['none', 'No heater']]) },
      { name: 'hotWater', label: 'Hot Water', type: 'select', options: choices([['always', 'All day'], ['fixed_hours', 'At set hours'], ['none', 'No hot water']]) },
      { name: 'roadAccess', label: 'Road to the Door', type: 'select', options: choices([['car_to_door', 'A car reaches the door'], ['short_walk', 'Short walk from the road'], ['jeep_only', 'Jeep only for the last stretch']]) },
      { name: 'mobileSignal', label: 'Mobile Signal', type: 'select', options: choices(SIGNAL) },
      { name: 'wifi', label: 'WiFi', type: 'select', options: choices(SIGNAL) },
      { name: 'houseRules', label: 'House Rules', type: 'list', hint: 'One per line, e.g. No loud music after 10 PM' },
      { name: 'childPolicy', label: 'Children', type: 'textarea', rows: 2, placeholder: 'e.g. Children under 5 stay free without an extra bed.' },
      ...OUR_TAKE,
      { name: 'address', label: 'Full Address', type: 'textarea', rows: 2 },
      { name: 'mapLink', label: 'Google Maps Link', type: 'text', placeholder: 'https://maps.app.goo.gl/…', hint: 'Its position is used for the map when the next field is empty.' },
      { name: 'coordinates', label: 'Exact Position', type: 'coordinates', hint: 'Guests only see the area (about 1 km) until you confirm.' },
      { name: 'frontDeskPhone', label: 'Front Desk Phone', type: 'text', placeholder: 'e.g. 94470 12345', hint: 'Sent to confirmed guests from the day before check-in.' },
      { name: 'arrivalNote', label: 'Arrival Note', type: 'textarea', rows: 3, full: true, placeholder: 'e.g. Turn left after the Lockhart tea factory gate; park near the blue shed. Ask for Biju.', hint: 'Sent to guests once you confirm.' },
      { name: 'ownerName', label: 'Owner Name', type: 'text' },
      { name: 'ownerPhone', label: 'Owner Phone', type: 'text' },
      { name: 'ownerWhatsapp', label: 'Owner WhatsApp', type: 'text', hint: 'For the "Ask the owner" button on bookings. The phone is used when empty.' },
      { name: 'payoutDetails', label: 'How You Pay the Owner', type: 'text', placeholder: 'e.g. UPI owner@okbank, or bank account details' },
      ACTIVE
    ]
  },
  {
    path: 'transportation',
    label: 'Vehicle',
    navLabel: 'Transport',
    icon: 'transport',
    heading: 'Manage Transportation',
    subtitle: 'Scooties, bikes and cabs, priced per day',
    addLabel: 'Add New Vehicle',
    createText: 'Add a new vehicle to the fleet.',
    editText: 'Update vehicle details.',
    emoji: '🚗',
    emptyTitle: 'No Transportation Added',
    emptyText: 'Start by adding new vehicle options.',
    titleField: 'name',
    availability: true,
    calendar: 'vehicle',
    active: { title: 'Available for Booking', text: 'Unchecking this removes the vehicle from customer search results.' },
    columns: [
      { key: 'name', label: 'Vehicle', type: 'name', image: 'images', subFormat: (item) => `${VEHICLE_TYPES[item.type] || item.type} · ${item.totalQuantity || 1} in total` },
      { key: 'pricePerDay', label: 'Price/Day', type: 'money', costKey: 'costPerDay' },
      { key: 'agency', label: 'Agency', type: 'truncate', format: (v) => v?.name },
      { key: 'availabilityUpdatedAt', label: 'Calendar', type: 'checked' },
      { key: 'isActive', label: 'Status', type: 'active' }
    ],
    sections: [
      { title: 'Vehicle Information', cols: 3, fields: ['name', 'type', 'pricePerDay', 'costPerDay', 'totalQuantity', 'agency'] },
      { title: 'Details & Media', cols: 1, fields: ['images', 'description', 'features'] },
      { title: 'Good to Know', cols: 2, note: 'What riders ask before renting. Shown on its page; leave out what you don\'t know.', fields: ['engineCc', 'gear', 'seats', 'helmets', 'rentalDay', 'handover', 'kmPerDay', 'extraKmPrice', 'deposit', 'minAge', 'fuelNote', 'documents'] },
      { title: 'Our Take', cols: 1, note: 'Your honest word on it, shown on its page.', fields: ['teamNote', 'headsUp'] },
      { title: 'For Confirmed Guests', cols: 1, fields: ['handoverNote'] }
    ],
    fields: [
      { name: 'name', label: 'Vehicle Name', type: 'text', required: true, full: true, placeholder: 'e.g. Royal Enfield Classic 350' },
      { name: 'type', label: 'Type', type: 'select', required: true, default: 'cab_with_driver', options: Object.entries(VEHICLE_TYPES).map(([value, label]) => ({ value, label })) },
      { name: 'pricePerDay', label: 'Price per Day', type: 'money', required: true },
      { name: 'costPerDay', label: 'Your Cost per Day', type: 'money', hint: 'What the agency or driver charges you. Only you see this.' },
      { name: 'totalQuantity', label: 'How Many They Have', type: 'number', required: true, min: 1, default: 1, hint: 'All of this model, free or not. The calendar keeps track of which are out.' },
      { name: 'agency', label: 'Bike Agency', type: 'ref', resource: 'agencies', hint: 'Who it comes from. Only you see this. Two agencies have the same model? Add it once for each.' },
      { name: 'features', label: 'Features', type: 'list', hint: 'One per line, e.g. Helmet included, Phone holder, Rain jacket' },
      { name: 'description', label: 'Description', type: 'textarea', rows: 4, placeholder: 'Vehicle condition, rules, etc.' },
      { name: 'images', label: 'Images', type: 'images', hint: '3+ photos look best.' },
      { name: 'engineCc', label: 'Engine (cc)', type: 'number', max: 3000, placeholder: 'e.g. 110' },
      { name: 'gear', label: 'Gears', type: 'select', options: choices([['automatic', 'Automatic (no gears)'], ['manual', 'Manual gears']]) },
      { name: 'seats', label: 'Seats', type: 'number', min: 1, max: 60, placeholder: 'e.g. 2' },
      { name: 'helmets', label: 'Helmets Given', type: 'number', max: 10, placeholder: 'e.g. 2' },
      { name: 'rentalDay', label: 'One Day Means', type: 'text', placeholder: 'e.g. 24 hours, or 8 AM to 8 PM' },
      { name: 'handover', label: 'Getting the Keys', type: 'select', options: choices([['to_stay', "Brought to the guest's stay"], ['collect', 'Guest collects it in Munnar'], ['both', 'Either way']]) },
      { name: 'kmPerDay', label: 'Kilometres per Day', type: 'number', max: 2000, placeholder: 'Empty when there is no limit' },
      { name: 'extraKmPrice', label: 'Price per Extra Km', type: 'money' },
      { name: 'deposit', label: 'Refundable Deposit', type: 'money', hint: 'Guests give it in person when they get the keys.' },
      { name: 'minAge', label: "Rider's Minimum Age", type: 'number', max: 99, placeholder: 'e.g. 18' },
      { name: 'fuelNote', label: 'Fuel', type: 'text', placeholder: 'e.g. Return with the same fuel' },
      { name: 'documents', label: 'What Guests Must Bring', type: 'list', hint: 'One per line, e.g. Driving licence, Aadhaar or passport' },
      ...OUR_TAKE.filter((f) => f.name !== 'lastVisitedOn'),
      { name: 'handoverNote', label: 'Pickup Note', type: 'textarea', rows: 3, placeholder: 'e.g. Biju brings it to your stay by 9 AM. Keep your licence ready.', hint: 'Sent to guests once you confirm.' },
      ACTIVE
    ]
  },
  {
    path: 'sightseeing',
    label: 'Activity',
    navLabel: 'Sightseeing',
    icon: 'ticket',
    heading: 'Manage Sightseeing',
    subtitle: 'Create and manage activities & tours',
    addLabel: 'Add New Activity',
    createText: 'Create a new tour or sightseeing activity.',
    editText: 'Update tour or activity details.',
    emoji: '🎭',
    emptyTitle: 'No Activities Added',
    emptyText: 'Start by adding new sightseeing options.',
    titleField: 'name',
    availability: true,
    active: { title: 'Available for Booking', text: 'Unchecking this removes the activity from the website.' },
    columns: [
      { key: 'name', label: 'Activity', type: 'name', image: 'images', sub: 'location' },
      { key: 'duration', label: 'Duration', type: 'text' },
      { key: 'pricePerPerson', label: 'Price', format: (v, item) => item.privateOnly ? `${formatMoney(item.privatePrice)} / trip` : `${formatMoney(v)} / person` },
      { key: 'maxSlotsPerDay', label: 'Places/Day', type: 'number', wideOnly: true, format: (v, item) => (item.privateOnly ? '—' : item.slots?.length ? item.slots.reduce((sum, s) => sum + s.capacity, 0) : v) },
      { key: 'isActive', label: 'Status', type: 'active' }
    ],
    check: (values) => {
      if (values.privateOnly) {
        if (values.privatePrice === '' || values.privatePrice === null || values.privatePrice === undefined) return 'Enter the price for a private trip.';
        if (!values.privateGroupSize) return 'Enter the group size (seats in the vehicle).';
      } else if (values.pricePerPerson === '' || values.pricePerPerson === null || values.pricePerPerson === undefined) {
        return 'Price per Person is required.';
      }
      return null;
    },
    sections: [
      { title: 'Activity Information', cols: 2, fields: ['name', 'duration', 'durationHours', 'location', 'difficulty', 'minAge'] },
      { title: 'Pricing', cols: 2, note: 'Tick "Private trips only" if guests book the whole vehicle or guide — not sharing with others.', fields: ['privateOnly', 'pricePerPerson', 'costPerPerson', 'privatePrice', 'privateCost', 'privateGroupSize'] },
      { title: 'Details & Media', cols: 1, fields: ['description', 'highlights', 'included', 'notIncluded', 'images'] },
      { title: 'Availability', cols: 1, showWhen: (v) => !v.privateOnly, note: 'How many people can book each day. Add start times when guests should pick a slot.', fields: ['maxSlotsPerDay', 'slots'] },
      { title: 'The Plan, Stop by Stop', cols: 1, fields: ['timeline'] },
      { title: 'Good to Know', cols: 2, fields: ['whatToBring', 'notSuitableFor', 'hotelPickup', 'pickupNote', 'bestTime', 'rainPlan', 'closedSeasons'] },
      { title: 'Our Take', cols: 1, note: 'Your honest word on the experience: when to go, what to skip, what surprised you.', fields: ['teamNote', 'headsUp', 'lastVisitedOn'] },
      { title: 'Private: Meeting Point & Operator', cols: 2, note: 'Only you see these. Confirmed guests get the meeting point and the map.', fields: ['meetingPoint', 'coordinates', 'operatorName', 'operatorPhone'] }
    ],
    fields: [
      { name: 'name', label: 'Activity Name', type: 'text', required: true, full: true, placeholder: 'e.g. Kolukkumalai Jeep Safari' },
      { name: 'duration', label: 'Duration', type: 'text', required: true, placeholder: 'e.g. 2 hours' },
      { name: 'durationHours', label: 'Duration in Hours', type: 'number', decimals: true, max: 72, placeholder: 'e.g. 2.5', hint: 'For sorting and filters.' },
      { name: 'location', label: 'Location', type: 'text', required: true, placeholder: 'The area, e.g. Suryanelli', hint: 'The exact meeting point goes in the private section.' },
      { name: 'difficulty', label: 'Difficulty', type: 'select', options: choices([['easy', 'Easy'], ['moderate', 'Moderate'], ['challenging', 'Challenging']]) },
      { name: 'minAge', label: 'Minimum Age', type: 'number', max: 99, placeholder: 'e.g. 6' },
      { name: 'privateOnly', label: 'Private trips only', type: 'checkbox', hint: 'The whole jeep or guide is booked for one group at a fixed price.' },
      { name: 'pricePerPerson', label: 'Price per Person', type: 'money', showWhen: (v) => !v.privateOnly },
      { name: 'costPerPerson', label: 'Your Cost per Person', type: 'money', showWhen: (v) => !v.privateOnly, hint: 'What the operator charges you. Only you see this.' },
      { name: 'privatePrice', label: 'Price per Trip', type: 'money', showWhen: (v) => !!v.privateOnly, hint: 'One flat price for the whole group.' },
      { name: 'privateCost', label: 'Your Cost per Trip', type: 'money', showWhen: (v) => !!v.privateOnly, hint: 'Only you see this.' },
      { name: 'privateGroupSize', label: 'Group Size', type: 'number', min: 1, max: 100, showWhen: (v) => !!v.privateOnly, placeholder: 'e.g. 6', hint: 'Max people the vehicle or guide takes. Bigger groups pay for two.' },
      { name: 'description', label: 'Description', type: 'textarea', required: true, rows: 4, placeholder: 'Detailed description of the activity...' },
      { name: 'highlights', label: 'Highlights', type: 'list', hint: 'One per line, e.g. Sunrise views' },
      { name: 'included', label: "What's Included", type: 'list', hint: 'One per line, e.g. Guide, Entry tickets' },
      { name: 'notIncluded', label: 'Not Included', type: 'list', hint: 'One per line, e.g. Breakfast, Camera fee' },
      { name: 'images', label: 'Images', type: 'images', hint: '3+ photos look best.' },
      { name: 'maxSlotsPerDay', label: 'Daily Capacity', type: 'number', min: 1, default: 20, hint: 'Max people per day (when there are no start times)' },
      {
        name: 'slots',
        label: 'Start Times',
        itemLabel: 'Start time',
        addLabel: 'Add a Start Time',
        type: 'rows',
        full: true,
        cols: 3,
        unique: 'time',
        uniqueLabel: 'start time',
        emptyText: 'No start times: guests just pick the day.',
        fields: [
          { name: 'time', label: 'Starts at', type: 'time', required: true },
          { name: 'label', label: 'Name (optional)', type: 'text', placeholder: 'e.g. Sunrise' },
          { name: 'capacity', label: 'Places', type: 'number', required: true, min: 1, default: 12 }
        ]
      },
      {
        name: 'timeline',
        label: 'Stops',
        itemLabel: 'Stop',
        addLabel: 'Add a Stop',
        type: 'rows',
        full: true,
        cols: 3,
        emptyText: 'No stops added.',
        fields: [
          { name: 'time', label: 'Time', type: 'text', placeholder: 'e.g. 05:30' },
          { name: 'title', label: 'What happens', type: 'text', required: true, placeholder: 'e.g. Jeep leaves Suryanelli', wide: false },
          { name: 'description', label: 'Details', type: 'text', placeholder: 'Optional' }
        ]
      },
      { name: 'whatToBring', label: 'What to Bring', type: 'list', hint: 'One per line, e.g. A warm jacket, Cash for tea' },
      { name: 'notSuitableFor', label: 'Not Suitable For', type: 'list', hint: 'One per line, e.g. Back problems, Pregnant travellers' },
      { name: 'hotelPickup', label: 'Pickup from the stay', type: 'checkbox', hint: 'We pick guests up from where they stay.' },
      { name: 'pickupNote', label: 'Pickup Note', type: 'text', placeholder: 'e.g. Free within 10 km of Munnar town' },
      { name: 'bestTime', label: 'Best Time', type: 'text', placeholder: 'e.g. September to February, clear mornings' },
      { name: 'rainPlan', label: 'If It Rains', type: 'textarea', rows: 2, placeholder: 'e.g. Jeeps run in light rain; in heavy rain we move you to another day or refund.' },
      {
        name: 'closedSeasons',
        label: 'Closed Every Year',
        itemLabel: 'Closed season',
        addLabel: 'Add a Closed Season',
        type: 'rows',
        full: true,
        cols: 3,
        hint: 'e.g. Eravikulam closes for the Nilgiri tahr calving season, 1 Feb to 31 Mar.',
        emptyText: 'Open all year.',
        fields: [
          { name: 'from', label: 'From', type: 'monthDay', required: true },
          { name: 'to', label: 'Until', type: 'monthDay', required: true },
          { name: 'reason', label: 'Why', type: 'text', placeholder: 'e.g. Calving season' }
        ]
      },
      ...OUR_TAKE,
      { name: 'meetingPoint', label: 'Exact Meeting Point', type: 'textarea', rows: 2, full: true, placeholder: 'e.g. Suryanelli junction, in front of the KSEB office' },
      { name: 'coordinates', label: 'Meeting Point Position', type: 'coordinates', hint: 'Or paste a Google Maps link.' },
      { name: 'operatorName', label: 'Operator Name', type: 'text' },
      { name: 'operatorPhone', label: 'Operator Phone', type: 'text' },
      ACTIVE
    ]
  },
  {
    path: 'destinations',
    label: 'Place',
    navLabel: 'Destinations',
    icon: 'pin',
    heading: 'Manage Destinations',
    subtitle: 'Showcase places like "Popular Spots" or "Hidden Gems"',
    addLabel: 'Add New Place',
    createText: 'Add a place to the Destinations page.',
    editText: 'Update the details of this place.',
    emoji: '🌄',
    emptyTitle: 'No Places Added',
    emptyText: 'Start adding destinations to showcase.',
    titleField: 'name',
    active: { title: 'Visible to Users', text: 'Unchecking this hides the place from the Destinations page.', on: 'Visible', off: 'Hidden' },
    columns: [
      { key: 'name', label: 'Place', type: 'name', image: 'images' },
      { key: 'type', label: 'Type', type: 'place' },
      { key: 'location', label: 'Location', type: 'text' },
      { key: 'isActive', label: 'Status', type: 'active' }
    ],
    sections: [
      { title: 'Place Information', cols: 2, fields: ['name', 'type', 'location', 'bestTimeToVisit'] },
      { title: 'Details & Media', cols: 1, fields: ['description', 'images'] },
      { title: 'Map Position', cols: 1, note: 'Optional. With a map position, the virtual guide suggests this place to guests staying nearby.', fields: ['coordinates'] }
    ],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true, placeholder: 'e.g. Top Station' },
      { name: 'type', label: 'Type', type: 'select', default: 'Popular Spot', options: ['Popular Spot', 'Hidden Gem', 'Must Visit', 'Nature', 'Adventure'].map((v) => ({ value: v, label: v })) },
      { name: 'location', label: 'Location', type: 'text', required: true, placeholder: 'Specific region in Munnar' },
      { name: 'bestTimeToVisit', label: 'Best Time To Visit', type: 'text', placeholder: 'e.g. September to March' },
      { name: 'description', label: 'Description', type: 'textarea', required: true, rows: 4 },
      { name: 'images', label: 'Images', type: 'images', required: true },
      { name: 'coordinates', label: 'Map Position', type: 'coordinates', full: true, placeholder: 'Paste a Google Maps link, or 10.1183, 77.2447' },
      ACTIVE
    ]
  },
  {
    path: 'guide-places',
    label: 'Guide Place',
    navLabel: 'Guide Places',
    icon: 'pin',
    heading: 'Virtual Guide Places',
    subtitle: 'What to see, where to eat and what to do near each stay. The guide only suggests places from this list.',
    addLabel: 'Add New Place',
    createText: 'Add a place the virtual guide can suggest.',
    editText: 'Update this place.',
    emoji: '🧭',
    emptyTitle: 'No Guide Places Yet',
    emptyText: 'Add viewpoints, restaurants and cafés near your stays.',
    titleField: 'name',
    active: { title: 'Use in the Guide', text: 'Unchecking this stops the guide from suggesting this place.', on: 'In guide', off: 'Hidden' },
    columns: [
      { key: 'name', label: 'Place', type: 'name', image: 'image', sub: 'area' },
      { key: 'category', label: 'Type', type: 'text', value: (item) => GUIDE_CATEGORY_LABEL[item.category] || item.category },
      { key: 'isActive', label: 'Status', type: 'active' }
    ],
    sections: [
      { title: 'The Place', cols: 2, fields: ['name', 'category', 'area', 'coordinates'] },
      { title: 'What Guests Should Know', cols: 1, note: 'Only facts you know. The AI writes its short note from these, and never adds its own.', fields: ['description', 'tip'] },
      { title: 'For Restaurants & Cafés', cols: 3, fields: ['foodType', 'priceLevel', 'openHours'] },
      { title: 'Photo', cols: 1, fields: ['image'] }
    ],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true, placeholder: 'e.g. Saravana Bhavan' },
      { name: 'category', label: 'Type', type: 'select', required: true, default: 'restaurant', options: GUIDE_CATEGORIES.map(([value, label]) => ({ value, label })) },
      { name: 'area', label: 'Area', type: 'text', placeholder: 'e.g. Munnar town, near the bus stand' },
      { name: 'coordinates', label: 'Map Position', type: 'coordinates', required: true, placeholder: 'Paste a Google Maps link, or 10.0889, 77.0595', hint: 'Used to work out the distance from each stay. Guests never see a stay\'s exact location.' },
      { name: 'description', label: 'Description', type: 'textarea', required: true, rows: 3, placeholder: 'e.g. Vegetarian South Indian meals and dosas, busy at lunch. Clean and quick.' },
      { name: 'tip', label: 'Our Tip', type: 'textarea', rows: 2, placeholder: 'e.g. Try the ghee roast. Go before 12:30 to skip the queue.' },
      { name: 'foodType', label: 'Food', type: 'text', placeholder: 'e.g. Kerala meals, veg & non-veg' },
      { name: 'priceLevel', label: 'Price', type: 'select', options: choices([['budget', 'Budget'], ['mid', 'Mid-range'], ['premium', 'Premium']]) },
      { name: 'openHours', label: 'Open', type: 'text', placeholder: 'e.g. 7 am – 10 pm' },
      { name: 'image', label: 'Photo', type: 'image' },
      ACTIVE
    ]
  },
  {
    path: 'airport-transfers',
    label: 'Vehicle',
    navLabel: 'Airport Transfer',
    icon: 'plane',
    heading: 'Manage Airport Transfers',
    subtitle: 'Vehicles for airport and railway station pickups & drops (priced per vehicle)',
    addLabel: 'Add New Vehicle',
    createText: 'Add a vehicle for airport or station pickups and drops.',
    editText: 'Update this pickup vehicle.',
    emoji: '✈️',
    emptyTitle: 'No Vehicles Added',
    emptyText: 'Add the cars you use for airport and station pickups.',
    titleField: 'vehicleType',
    active: { title: 'Active', text: 'Unchecking this hides the vehicle from the trip planner.' },
    columns: [
      { key: 'vehicleType', label: 'Vehicle Type', type: 'name', image: 'images' },
      { key: 'price', label: 'Price', type: 'money', costKey: 'cost' },
      { key: 'maxPassengers', label: 'Max Passengers', type: 'number' },
      { key: 'isActive', label: 'Status', type: 'active' }
    ],
    sections: [
      { title: 'Vehicle Information', cols: 3, fields: ['vehicleType', 'price', 'cost', 'maxPassengers'] },
      { title: 'Details & Media', cols: 1, fields: ['description', 'images'] }
    ],
    fields: [
      { name: 'vehicleType', label: 'Vehicle Type', type: 'text', required: true, full: true, placeholder: 'e.g. Innova (7 seats)' },
      { name: 'price', label: 'Price', type: 'money', required: true, hint: 'Per vehicle' },
      { name: 'cost', label: 'Your Cost', type: 'money', hint: 'What the driver charges you per vehicle. Only you see this.' },
      { name: 'maxPassengers', label: 'Max Passengers', type: 'number', required: true, min: 1, default: 4 },
      { name: 'description', label: 'Description', type: 'textarea', rows: 3 },
      { name: 'images', label: 'Vehicle Images', type: 'images' },
      ACTIVE
    ]
  },
  {
    path: 'tour-packages',
    label: 'Package',
    navLabel: 'Packages',
    icon: 'box',
    heading: 'Package Management',
    subtitle: 'Create and manage predefined tour packages',
    addLabel: 'Add New Package',
    createText: 'Create a ready-made trip customers can request in one step.',
    editText: 'Update this package.',
    emoji: '🧳',
    emptyTitle: 'No Packages Added',
    emptyText: 'Create ready-made trips customers can request in one step.',
    titleField: 'title',
    layout: 'cards',
    active: { title: 'Active (Visible to users)', text: 'Unchecking this hides the package from the website.' },
    columns: [
      { key: 'title', label: 'Package', type: 'name', image: 'image' },
      { key: 'price', label: 'Per person', type: 'money' },
      { key: 'isActive', label: 'Status', type: 'active' }
    ],
    sections: [
      { title: 'Basic Information', cols: 2, fields: ['title', 'description', 'price', 'costPerPerson', 'duration'] },
      { title: 'Package Image', cols: 1, fields: ['image'] },
      { title: 'Included Services', cols: 2, fields: ['stayId', 'transportationId', 'sightseeingIds'] },
      { title: 'Trip Details', cols: 3, fields: ['suitableFor', 'destinations', 'inclusions', 'exclusions', 'itinerary'] }
    ],
    fields: [
      { name: 'title', label: 'Package Title', type: 'text', required: true, full: true, placeholder: 'e.g. Munnar Couple Escape' },
      { name: 'description', label: 'Description', type: 'textarea', required: true, full: true, rows: 5 },
      { name: 'price', label: 'Price per Person', type: 'money', required: true },
      { name: 'costPerPerson', label: 'Your Cost per Person', type: 'money', hint: 'Leave empty to add up the costs of the stay, vehicle and experiences. Only you see this.' },
      { name: 'duration', label: 'Duration', type: 'duration', required: true },
      { name: 'image', label: 'Image', type: 'image', required: true },
      { name: 'stayId', label: 'Included Stay', type: 'ref', resource: 'stays', required: true, hint: 'Needed to accept bookings' },
      { name: 'transportationId', label: 'Included Transportation', type: 'ref', resource: 'transportation' },
      { name: 'sightseeingIds', label: 'Included Sightseeing', type: 'refMulti', resource: 'sightseeing', full: true },
      { name: 'suitableFor', label: 'Best For', type: 'checkboxGroup', full: true, options: GROUPS.map((g) => ({ value: g.id, label: g.label })) },
      { name: 'destinations', label: 'Destinations', type: 'list', hint: 'One per line, e.g. Top Station' },
      { name: 'inclusions', label: "What's Included", type: 'list', hint: 'One per line, e.g. Breakfast every day' },
      { name: 'exclusions', label: 'Not Included', type: 'list', hint: 'One per line, e.g. Entry tickets' },
      { name: 'itinerary', label: 'Day-by-Day Plan', type: 'itinerary', full: true },
      ACTIVE
    ]
  }
];
