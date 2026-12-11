import {
  BatteryCharging, Bike, Bluetooth, BriefcaseMedical, Check, CircleParking, Cog, Fuel, Gauge, Headset, House, Luggage,
  MapPinned, Package, ShieldCheck, Shirt, Snowflake, Sparkles, Star, Users, Wrench
} from 'lucide-react';
import { userAPI } from './api';
import { rememberDays } from './calendar';
import { plural } from './format';
import { cleanList, splitIntro } from './itemText';

// What a bike's, scooty's or cab's page says at a glance, all from what the team filled in.

const FEATURE_ICONS = [
  [/helmet|insur|safe|abs|brake/i, ShieldCheck],
  [/fuel|petrol|diesel|mileage|kmpl/i, Fuel],
  [/electric|battery|charg|usb/i, BatteryCharging],
  [/bluetooth|music|speaker/i, Bluetooth],
  [/unlimited|kilomet|\bkms?\b|speed/i, Gauge],
  [/stay|door|deliver|doorstep|pick-?up|drop/i, House],
  [/rain|jacket|glove|poncho/i, Shirt],
  [/luggage|carrier|bag|saddle/i, Luggage],
  [/box|storage|boot/i, Package],
  [/first.?aid/i, BriefcaseMedical],
  [/roadside|support|help|24/i, Headset],
  [/service|tool|maint|puncture/i, Wrench],
  [/gear|automatic|manual|engine|\bcc\b/i, Cog],
  [/a\/?c\b|air.?con/i, Snowflake],
  [/parking/i, CircleParking],
  [/toll|map|gps|guide|local|driver/i, MapPinned],
  [/seat|people|person|pillion/i, Users],
  [/clean|sanit/i, Sparkles],
  [/new|best|top/i, Star]
];
const tidy = (name) => name.charAt(0).toUpperCase() + name.slice(1);

// Each feature once, neatly written, with its icon.
export const vehicleFeatures = (vehicle) => [...new Set(cleanList(vehicle.features).map(tidy))]
  .map((name) => ({ name, icon: (FEATURE_ICONS.find(([pattern]) => pattern.test(name)) || [null, Check])[1] }));

export const isCab = (vehicle) => vehicle.type === 'cab_with_driver';

// "scooty", "bike" or "cab", for sentences about it.
export const vehicleWord = (vehicle) => ({ scooter_rental: 'scooty', bike_rental: 'bike' }[vehicle.type] || 'cab');
export const vehicleWords = (vehicle, count) => plural(count, vehicleWord(vehicle), vehicleWord(vehicle) === 'scooty' ? 'scooties' : undefined);

// The line under the name, and what is left to say in "About".
export const vehicleIntro = (vehicle) => splitIntro(vehicle.description, isCab(vehicle)
  ? 'A local driver who knows every turn of the Munnar hills.'
  : 'Ride the tea-covered hills of Munnar at your own pace.');

const GEAR = { automatic: 'No Gears', manual: 'With Gears' };

// Up to three facts under the name: no gears, 110 cc, two helmets.
export const vehicleFacts = (vehicle) => [
  vehicle.gear && { key: 'gear', icon: Cog, label: GEAR[vehicle.gear] },
  vehicle.engineCc > 0 && { key: 'engine', icon: Bike, label: `${vehicle.engineCc} cc` },
  vehicle.helmets > 0 && { key: 'helmets', icon: ShieldCheck, label: plural(vehicle.helmets, 'Helmet') },
  ['to_stay', 'both'].includes(vehicle.handover) && { key: 'stay', icon: House, label: 'Brought to Your Stay' },
  isCab(vehicle) && vehicle.seats > 0 && { key: 'seats', icon: Users, label: `Seats ${vehicle.seats}` }
].filter(Boolean).slice(0, 3);

// The short line on a vehicle's card: "110 cc · no gears · 2 helmets".
export const vehicleLine = (vehicle) => [
  vehicle.engineCc > 0 && `${vehicle.engineCc} cc`,
  vehicle.gear && GEAR[vehicle.gear].toLowerCase(),
  vehicle.helmets > 0 && plural(vehicle.helmets, 'helmet'),
  isCab(vehicle) && vehicle.seats > 0 && `seats ${vehicle.seats}`
].filter(Boolean).join(' · ');

// A month of how many are free each day: { days: [{ date, available, free }], updatedAt }.
export const loadVehicleMonth = ([id, month, count]) => userAPI.getVehicleCalendar(id, { month, count }).then((r) => {
  rememberDays(id, count, r.data?.days);
  return r.data;
});

// Whether `count` of them are free for the dates (`free` is how many there are), in one line.
export const vehicleAvailability = (vehicle, free, count) => {
  if (free === undefined) return null;
  if (free <= 0) return { ok: false, text: 'All out on your dates. Try other dates in the calendar.' };
  if (free < count) return { ok: false, text: `Only ${vehicleWords(vehicle, free)} of this kind free on your dates.` };
  return { ok: true, text: `Available for your dates${free <= 2 ? `: only ${free} left` : ''}` };
};
