import {
  Armchair, Baby, Bath, BedDouble, Bike, Car, Check, Coffee, ConciergeBell, Droplets, Dumbbell, Flame,
  Gamepad2, Leaf, Mountain, Music, PawPrint, Refrigerator, Route, Snowflake, Sparkles, SquareParking, Tent, Trees, Tv,
  UtensilsCrossed, WashingMachine, Waves, Wifi, Zap
} from 'lucide-react';
import { cleanList, splitIntro } from './itemText';

// What the stay page says at a glance, all from what the team filled in: the line under the
// name, three highlights on the photo, and the amenities with an icon each.

const AMENITY_ICONS = [
  [/wi-?fi|internet/i, Wifi],
  [/park/i, SquareParking],
  [/breakfast|coffee|kettle|tea maker|tea\/coffee/i, Coffee],
  [/restaurant|dining|food|meal|kitchen|cafe|barbecue|bbq/i, UtensilsCrossed],
  [/pool|swim/i, Waves],
  [/spa|massage|ayurved/i, Sparkles],
  [/\ba\/?c\b|air.?con/i, Snowflake],
  [/heater|fire|bonfire|campfire/i, Flame],
  [/hot water|geyser|shower/i, Droplets],
  [/garden|lawn|tree|plantation|estate|forest/i, Trees],
  [/\btv\b|television/i, Tv],
  [/power|backup|generator|inverter/i, Zap],
  [/gym|fitness/i, Dumbbell],
  [/bath|tub|jacuzzi/i, Bath],
  [/laundry|washing/i, WashingMachine],
  [/kid|child|play/i, Baby],
  [/\bpets?\b|dog/i, PawPrint],
  [/view|valley|mountain|hill/i, Mountain],
  [/trek|walk|hike/i, Route],
  [/bike|cycl/i, Bike],
  [/camp|tent/i, Tent],
  [/room service|reception|front desk|concierge|24/i, ConciergeBell],
  [/music|\bdj\b/i, Music],
  [/game|indoor/i, Gamepad2],
  [/car\b|taxi|pickup|pick-up|transfer|drop/i, Car],
  [/balcony|sit-?out|terrace|patio/i, Armchair]
];
const SPELLINGS = [[/^a\/?c$/i, 'AC'], [/^wi-?fi$/i, 'Wi-Fi'], [/^tv$/i, 'TV']];
const tidy = (name) => (SPELLINGS.find(([pattern]) => pattern.test(name)) || [null, name.charAt(0).toUpperCase() + name.slice(1)])[1];

// Each amenity once, neatly written, with its icon.
const withIcons = (items) => [...new Set(cleanList(items).map((name) => tidy(name.replace(/\.$/, ''))))]
  .map((name) => ({ name, icon: (AMENITY_ICONS.find(([pattern]) => pattern.test(name)) || [null, Check])[1] }));
const AT_EXTRA_COST = /additional charge|extra charge|extra cost|chargeable|\bpaid\b/i;

// What guests look for first; the page shows the first few of a long list.
const LOOKED_FOR = [/pool(?!.*towel)/i, /view/i, /restaurant|dining/i, /wi-?fi/i, /parking/i, /balcony/i, /\ba\/?c\b|air.?con/i, /bonfire|campfire/i, /^heater|room heater/i, /breakfast/i, /power backup/i];
const lookedFor = ({ name }) => {
  if (AT_EXTRA_COST.test(name)) return LOOKED_FOR.length + 1;
  const place = LOOKED_FOR.findIndex((pattern) => pattern.test(name));
  return place < 0 ? LOOKED_FOR.length : place;
};
export const stayAmenities = (stay) => withIcons(stay.amenities).sort((a, b) => lookedFor(a) - lookedFor(b));

// All of a room's amenities: the ones in the price, and the ones guests pay extra for.
export const roomAmenities = (room) => {
  const all = withIcons(room.features);
  return {
    count: all.length,
    included: all.filter(({ name }) => !AT_EXTRA_COST.test(name)),
    extra: all.filter(({ name }) => AT_EXTRA_COST.test(name))
      .map((item) => ({ ...item, name: item.name.replace(/\s*\((?:additional charge|extra charge|extra cost|chargeable|paid)\)/i, '') }))
  };
};

// What sells a room in the hills, best first, with a short name for its card.
const ROOM_HIGHLIGHTS = [
  [/bath ?tub|jacuzzi/i, 'Bathtub', Bath],
  [/private pool|plunge pool|infinity/i, 'Pool', Waves],
  [/balcony|sit-?out|terrace|patio/i, 'Balcony', Armchair],
  [/\ba\/?c\b|air.?con/i, 'AC', Snowflake],
  [/view/i, 'Scenic view', Mountain],
  [/kitchen/i, 'Kitchen', UtensilsCrossed],
  [/^heater|room heater|fireplace/i, 'Heater', Flame],
  [/wi-?fi/i, 'Wi-Fi', Wifi],
  [/\btv\b|television/i, 'TV', Tv],
  [/kettle|coffee/i, 'Kettle', Coffee],
  [/fridge|refrigerator/i, 'Mini fridge', Refrigerator],
  [/hot water|hot (?:&|and) cold|geyser|water heater/i, 'Hot water', Droplets],
  [/power backup|generator/i, 'Power backup', Zap],
  [/parking/i, 'Parking', SquareParking],
  [/room service/i, 'Room service', ConciergeBell]
];
const NOT_IN_THE_ROOM = /\bcommon\b|\bshared\b|some rooms/i;

// The few amenities on a room's card. Never one that costs extra or isn't the room's own.
export const roomHighlights = (room, count = 3) => {
  const own = roomAmenities(room).included.filter(({ name }) => !NOT_IN_THE_ROOM.test(name));
  const best = ROOM_HIGHLIGHTS
    .filter(([pattern]) => own.some(({ name }) => pattern.test(name)))
    .map(([, name, icon]) => ({ name, icon }));
  const others = own.filter(({ name }) => name.length <= 22 && !ROOM_HIGHLIGHTS.some(([pattern]) => pattern.test(name)));
  return [...best, ...others].slice(0, count);
};

const placeName = (location) => {
  const text = String(location || '').trim();
  return !text || /munnar/i.test(text) ? 'Munnar' : text;
};

// The line under the stay's name, and what is left to say in "About this Stay".
export const stayIntro = (stay) => splitIntro(stay.description, `Experience comfort amidst the serene hills of ${placeName(stay.location)}.`);

const ROOMS = { luxury: 'Luxury Rooms', premium: 'Comfortable Rooms', basic: 'Cosy Rooms' };

// Three highlights on the photo, from what the stay really has.
export const stayHighlights = (stay) => {
  const list = [];
  if (stay.view) list.push({ key: 'view', icon: Mountain, label: 'Scenic Views' });
  list.push({ key: 'rooms', icon: BedDouble, label: ROOMS[stay.category] || 'Comfy Rooms' });
  if (stay.breakfastIncluded) list.push({ key: 'breakfast', icon: Coffee, label: 'Breakfast Included' });
  if (stay.roadAccess === 'car_to_door') list.push({ key: 'car', icon: Car, label: 'Car to the Door' });
  if (stay.heater === 'in_room') list.push({ key: 'heater', icon: Flame, label: 'Room Heater' });
  if (stay.wifi === 'good') list.push({ key: 'wifi', icon: Wifi, label: 'Good Wi-Fi' });
  list.push({ key: 'peace', icon: Leaf, label: 'Peaceful Stay' });
  return list.slice(0, 3);
};
