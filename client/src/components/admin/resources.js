import { GROUPS } from '../../utils/groups';

// Everything the admin can add and edit, described once. The list page and the form are
// generated from these descriptions, so every type behaves the same way.
//
// Field types: text, textarea, number, money, select, checkbox, list (one item per line),
// images (several photos), image (one photo), ref (pick one of another type),
// refMulti (pick several), checkboxGroup, duration (days + nights), itinerary (day-by-day plan).
// `full: true` makes a field span the whole row of its form section.
// Column types: name, category, tag, place, money, number, text, truncate, active, ref.

const ACTIVE = { name: 'isActive', label: 'Show on the website', type: 'checkbox', default: true };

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
    active: { title: 'Available for Booking', text: 'Unchecking this removes the stay from customer search results.' },
    columns: [
      { key: 'name', label: 'Property', type: 'name', image: 'images', sub: 'location' },
      { key: 'category', label: 'Category', type: 'category' },
      { key: 'pricePerNight', label: 'Price', type: 'money', unit: 'night', costKey: 'costPerNight' },
      { key: 'totalRooms', label: 'Rooms', type: 'number' },
      { key: 'isActive', label: 'Status', type: 'active' }
    ],
    sections: [
      { title: 'Basic Information', cols: 2, fields: ['name', 'category', 'location'] },
      { title: 'Pricing & Capacity', cols: 2, fields: ['pricePerNight', 'costPerNight', 'maxOccupancy', 'totalRooms'] },
      { title: 'Property Details', cols: 1, fields: ['description', 'amenities', 'images'] }
    ],
    fields: [
      { name: 'name', label: 'Property Name', type: 'text', required: true, full: true, placeholder: 'e.g. Tea Valley Resort' },
      { name: 'category', label: 'Category', type: 'select', required: true, default: 'basic', options: [{ value: 'basic', label: 'Basic' }, { value: 'premium', label: 'Premium' }, { value: 'luxury', label: 'Luxury' }] },
      { name: 'location', label: 'Location', type: 'text', required: true, placeholder: 'e.g. Chithirapuram, Munnar' },
      { name: 'pricePerNight', label: 'Price per Night', type: 'money', required: true, hint: 'For one room' },
      { name: 'costPerNight', label: 'Your Cost per Night', type: 'money', hint: `What the owner charges you for one room, to work out your profit. Only you see this.` },
      { name: 'maxOccupancy', label: 'Guests per Room', type: 'number', required: true, min: 1, default: 2, hint: 'Most guests one room can take' },
      { name: 'totalRooms', label: 'Total Rooms', type: 'number', required: true, min: 1, default: 1, hint: 'Rooms you can sell (total inventory)' },
      { name: 'description', label: 'Description', type: 'textarea', rows: 4, placeholder: 'Describe the property...' },
      { name: 'amenities', label: 'Amenities', type: 'list', hint: 'One per line, e.g. WiFi, Hot water, Breakfast' },
      { name: 'images', label: 'Photos', type: 'images', required: true, hint: '3+ photos look best.' },
      ACTIVE
    ]
  },
  {
    path: 'transportation',
    label: 'Vehicle',
    navLabel: 'Transport',
    icon: 'transport',
    heading: 'Manage Transportation',
    subtitle: 'Add and manage vehicle options (priced per day)',
    addLabel: 'Add New Vehicle',
    createText: 'Add a new vehicle to the fleet.',
    editText: 'Update vehicle details.',
    emoji: '🚗',
    emptyTitle: 'No Transportation Added',
    emptyText: 'Start by adding new vehicle options.',
    titleField: 'name',
    availability: true,
    active: { title: 'Available for Booking', text: 'Unchecking this removes the vehicle from customer search results.' },
    columns: [
      { key: 'name', label: 'Vehicle', type: 'name', image: 'images', subFormat: (item) => `${item.totalQuantity || 1} in your fleet` },
      { key: 'type', label: 'Type', type: 'tag', format: (v) => VEHICLE_TYPES[v] || v },
      { key: 'pricePerDay', label: 'Price/Day', type: 'money', costKey: 'costPerDay' },
      { key: 'features', label: 'Features', type: 'truncate', wideOnly: true, format: (v) => (v || []).join(', ') },
      { key: 'isActive', label: 'Status', type: 'active' }
    ],
    sections: [
      { title: 'Vehicle Information', cols: 3, fields: ['name', 'type', 'pricePerDay', 'costPerDay', 'totalQuantity'] },
      { title: 'Details & Media', cols: 1, fields: ['features', 'description', 'images'] }
    ],
    fields: [
      { name: 'name', label: 'Vehicle Name', type: 'text', required: true, full: true, placeholder: 'e.g. Royal Enfield Classic 350' },
      { name: 'type', label: 'Type', type: 'select', required: true, default: 'cab_with_driver', options: Object.entries(VEHICLE_TYPES).map(([value, label]) => ({ value, label })) },
      { name: 'pricePerDay', label: 'Price per Day', type: 'money', required: true },
      { name: 'costPerDay', label: 'Your Cost per Day', type: 'money', hint: 'What the rental or driver charges you. Only you see this.' },
      { name: 'totalQuantity', label: 'Total Units', type: 'number', required: true, min: 1, default: 1, hint: 'Total fleet size' },
      { name: 'features', label: 'Features', type: 'list', hint: 'One per line, e.g. GPS, Insurance, Helmet included' },
      { name: 'description', label: 'Description', type: 'textarea', rows: 4, placeholder: 'Vehicle condition, rules, etc.' },
      { name: 'images', label: 'Images', type: 'images', hint: '3+ photos look best.' },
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
      { key: 'pricePerPerson', label: 'Price/Person', type: 'money', costKey: 'costPerPerson' },
      { key: 'maxSlotsPerDay', label: 'Places/Day', type: 'number', wideOnly: true },
      { key: 'isActive', label: 'Status', type: 'active' }
    ],
    sections: [
      { title: 'Activity Information', cols: 2, fields: ['name', 'duration', 'pricePerPerson', 'costPerPerson', 'location'] },
      { title: 'Details & Media', cols: 1, fields: ['description', 'highlights', 'included', 'images'] },
      { title: 'Capacity & Availability', cols: 2, fields: ['maxSlotsPerDay'] }
    ],
    fields: [
      { name: 'name', label: 'Activity Name', type: 'text', required: true, full: true, placeholder: 'e.g. Kolukkumalai Jeep Safari' },
      { name: 'duration', label: 'Duration', type: 'text', required: true, placeholder: 'e.g. 2 hours' },
      { name: 'pricePerPerson', label: 'Price per Person', type: 'money', required: true },
      { name: 'costPerPerson', label: 'Your Cost per Person', type: 'money', hint: 'What the operator charges you. Only you see this.' },
      { name: 'location', label: 'Location', type: 'text', required: true, full: true, placeholder: 'Meeting point or area' },
      { name: 'description', label: 'Description', type: 'textarea', required: true, rows: 4, placeholder: 'Detailed description of the activity...' },
      { name: 'highlights', label: 'Highlights', type: 'list', hint: 'One per line, e.g. Sunrise views' },
      { name: 'included', label: "What's Included", type: 'list', hint: 'One per line, e.g. Guide, Entry tickets' },
      { name: 'images', label: 'Images', type: 'images', hint: '3+ photos look best.' },
      { name: 'maxSlotsPerDay', label: 'Daily Capacity', type: 'number', required: true, min: 1, default: 20, hint: 'Max people per day' },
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
      { title: 'Details & Media', cols: 1, fields: ['description', 'images'] }
    ],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true, placeholder: 'e.g. Top Station' },
      { name: 'type', label: 'Type', type: 'select', default: 'Popular Spot', options: ['Popular Spot', 'Hidden Gem', 'Must Visit', 'Nature', 'Adventure'].map((v) => ({ value: v, label: v })) },
      { name: 'location', label: 'Location', type: 'text', required: true, placeholder: 'Specific region in Munnar' },
      { name: 'bestTimeToVisit', label: 'Best Time To Visit', type: 'text', placeholder: 'e.g. September to March' },
      { name: 'description', label: 'Description', type: 'textarea', required: true, rows: 4 },
      { name: 'images', label: 'Images', type: 'images', required: true },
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
