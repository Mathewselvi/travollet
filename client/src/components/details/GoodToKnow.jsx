import {
  Baby, Banknote, Car, Clock, Coffee, Cog, Droplets, Flame, Fuel, Gauge, House, IdCard, KeyRound, Mountain, Route, ShieldCheck,
  Signal, Sun, Sunrise, Umbrella, Users, Wifi
} from 'lucide-react';
import { formatMoney, plural, slotText } from '../../utils/format';
import { isCab } from '../../utils/vehicleInfo';

// The things guests ask before booking in the hills, answered on the page: how cold the nights
// are, whether the car reaches the door, if the phone works, what a bike's deposit is. Only what
// the team has filled in.

const PROPERTY = { homestay: 'Homestay', resort: 'Resort', hotel: 'Hotel', cottage: 'Cottage', villa: 'Villa', tent: 'Tent / camp', treehouse: 'Tree house', bungalow: 'Bungalow' };
const HEATER = { in_room: 'Heater in the room', on_request: 'Heater on request', none: 'No room heater (warm blankets)' };
const HOT_WATER = { always: 'Hot water all day', fixed_hours: 'Hot water at set hours', none: 'No hot water' };
const ROAD = { car_to_door: 'A car reaches the door', short_walk: 'A short walk from the road', jeep_only: 'Jeep only for the last stretch (we arrange it)' };
const SIGNAL = { good: 'Good', patchy: 'Patchy', none: 'None' };
const DIFFICULTY = { easy: 'Easy, for everyone', moderate: 'Moderate, some walking or bumpy roads', challenging: 'Challenging, for fit travellers' };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthDay = (value) => {
  const [m, d] = String(value || '').split('-').map(Number);
  return m && d ? `${d} ${MONTHS[m - 1]}` : value;
};

const Fact = ({ icon, label, children }) => {
  const Icon = icon;
  return (
    <li className="flex items-start gap-3">
      <Icon size={20} strokeWidth={1.6} className="mt-0.5 shrink-0 text-[#153221]" aria-hidden="true" />
      <span>
        <span className="block text-sm text-gray-500">{label}</span>
        <span className="font-medium text-gray-800">{children}</span>
      </span>
    </li>
  );
};

const Bullets = ({ title, items }) => (items?.length ? (
  <div>
    <h4 className="font-bold text-black mb-3">{title}</h4>
    <ul className="space-y-2 text-gray-700">
      {items.map((item) => <li key={item} className="flex gap-2"><span className="text-gold" aria-hidden="true">•</span>{item}</li>)}
    </ul>
  </div>
) : null);

const Section = ({ subtitle, facts, children }) => {
  const shown = facts.filter(Boolean);
  if (!shown.length && !children) return null;
  return (
    <section aria-labelledby="good-to-know">
      <h3 id="good-to-know" className="text-2xl font-serif font-bold mb-2 text-black">Good to Know</h3>
      <p className="text-gray-500 mb-6">{subtitle}</p>
      {shown.length > 0 && <ul className="grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">{shown}</ul>}
      {children}
    </section>
  );
};

export const StayGoodToKnow = ({ stay }) => {
  const drive = stay.driveMinutes ? `${stay.driveMinutes} min drive${stay.distanceKm ? ` (${stay.distanceKm} km)` : ''}` : (stay.distanceKm ? `${stay.distanceKm} km` : '');
  const times = [stay.checkInTime && `Check-in ${stay.checkInTime}`, stay.checkOutTime && `check-out ${stay.checkOutTime}`].filter(Boolean).join(', ');
  const facts = [
    stay.propertyType && <Fact key="type" icon={House} label="Type of stay">{PROPERTY[stay.propertyType] || stay.propertyType}</Fact>,
    drive && <Fact key="drive" icon={Car} label="From Munnar town">{drive}</Fact>,
    stay.view && <Fact key="view" icon={Mountain} label="The view">{stay.view}</Fact>,
    times && <Fact key="times" icon={Clock} label="Timings">{times}</Fact>,
    stay.heater && <Fact key="heater" icon={Flame} label="Cold nights">{HEATER[stay.heater]}</Fact>,
    stay.hotWater && <Fact key="water" icon={Droplets} label="Hot water">{HOT_WATER[stay.hotWater]}</Fact>,
    stay.roadAccess && <Fact key="road" icon={Route} label="Getting there">{ROAD[stay.roadAccess]}</Fact>,
    stay.mobileSignal && <Fact key="signal" icon={Signal} label="Mobile signal">{SIGNAL[stay.mobileSignal]}</Fact>,
    stay.wifi && <Fact key="wifi" icon={Wifi} label="WiFi">{SIGNAL[stay.wifi]}</Fact>,
    stay.breakfastIncluded && <Fact key="breakfast" icon={Coffee} label="Meals">Breakfast included</Fact>,
    stay.childPolicy && <Fact key="children" icon={Baby} label="Children">{stay.childPolicy}</Fact>
  ];
  const rules = stay.houseRules?.length > 0;
  return (
    <Section subtitle="Hill-station essentials, checked by our team." facts={facts}>
      {rules && <div className="mt-8"><Bullets title="House rules" items={stay.houseRules} /></div>}
    </Section>
  );
};

const GEAR = { automatic: 'Automatic (no gears)', manual: 'Manual gears' };
const HANDOVER = {
  to_stay: 'We bring it to your stay',
  collect: 'You collect it in Munnar (we share the place once confirmed)',
  both: 'Brought to your stay, or collect it in Munnar'
};

export const VehicleGoodToKnow = ({ vehicle }) => {
  const cab = isCab(vehicle);
  const engine = [vehicle.engineCc > 0 && `${vehicle.engineCc} cc`, GEAR[vehicle.gear]].filter(Boolean).join(' · ');
  const kilometres = vehicle.kmPerDay > 0
    ? `${vehicle.kmPerDay} km a day${vehicle.extraKmPrice > 0 ? `, then ${formatMoney(vehicle.extraKmPrice)} a km` : ''}`
    : '';
  const facts = [
    vehicle.rentalDay && <Fact key="day" icon={Clock} label="One day means">{vehicle.rentalDay}</Fact>,
    vehicle.handover && <Fact key="handover" icon={cab ? Car : KeyRound} label={cab ? 'Pickup' : 'Getting the keys'}>{HANDOVER[vehicle.handover]}</Fact>,
    engine && <Fact key="engine" icon={Cog} label="Engine and gears">{engine}</Fact>,
    vehicle.seats > 0 && <Fact key="seats" icon={Users} label="Seats">{plural(vehicle.seats, 'person', 'people')}</Fact>,
    vehicle.helmets > 0 && <Fact key="helmets" icon={ShieldCheck} label="Helmets">{`${plural(vehicle.helmets, 'helmet')} with each`}</Fact>,
    kilometres && <Fact key="km" icon={Gauge} label="Kilometres">{kilometres}</Fact>,
    vehicle.fuelNote && <Fact key="fuel" icon={Fuel} label="Fuel">{vehicle.fuelNote}</Fact>,
    vehicle.deposit > 0 && <Fact key="deposit" icon={Banknote} label="Refundable deposit">{`${formatMoney(vehicle.deposit)}, given in person and returned with the vehicle`}</Fact>,
    vehicle.minAge > 0 && <Fact key="age" icon={IdCard} label={cab ? 'Age' : "Rider's age"}>{`${plural(vehicle.minAge, 'year')} and over`}</Fact>
  ];
  return (
    <Section subtitle={cab ? 'What to know before you book your cab.' : 'What to know before you ride.'} facts={facts}>
      {vehicle.documents?.length > 0 && <div className="mt-8"><Bullets title="What to bring" items={vehicle.documents} /></div>}
    </Section>
  );
};

export const ActivityGoodToKnow = ({ activity }) => {
  const facts = [
    activity.difficulty && <Fact key="difficulty" icon={Mountain} label="How hard">{DIFFICULTY[activity.difficulty]}</Fact>,
    activity.minAge ? <Fact key="age" icon={Users} label="Age">{`${plural(activity.minAge, 'year')} and over`}</Fact> : null,
    activity.slots?.length > 0 && <Fact key="times" icon={Sunrise} label="Start times">{activity.slots.map(slotText).join(', ')}</Fact>,
    activity.hotelPickup && <Fact key="pickup" icon={Car} label="Pickup">{activity.pickupNote || 'We pick you up from your stay'}</Fact>,
    activity.bestTime && <Fact key="best" icon={Sun} label="Best time">{activity.bestTime}</Fact>,
    activity.rainPlan && <Fact key="rain" icon={Umbrella} label="If it rains">{activity.rainPlan}</Fact>,
    ...(activity.closedSeasons || []).map((season) => (
      <Fact key={`closed-${season.from}`} icon={Clock} label="Closed every year">{`${monthDay(season.from)} to ${monthDay(season.to)}${season.reason ? `: ${season.reason}` : ''}`}</Fact>
    ))
  ];
  const lists = [
    { title: 'What to bring', items: activity.whatToBring },
    { title: 'Not suitable for', items: activity.notSuitableFor }
  ].filter((list) => list.items?.length);
  return (
    <Section subtitle="What to expect on the day, from people who have done it." facts={facts}>
      {lists.length > 0 && (
        <div className="grid sm:grid-cols-2 gap-8 mt-8">
          {lists.map((list) => <Bullets key={list.title} {...list} />)}
        </div>
      )}
    </Section>
  );
};
