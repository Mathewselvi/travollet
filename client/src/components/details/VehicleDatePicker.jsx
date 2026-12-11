import RangeDatePicker from './RangeDatePicker';
import { formatDate, timeAgo } from '../../utils/format';
import { loadVehicleMonth, vehicleWords } from '../../utils/vehicleInfo';

const FEW = 2;
const WORDS = {
  from: 'pickup',
  to: 'return',
  unit: 'day',
  full: (day) => `They are all out on ${day}, so return it by then.`
};

// What an open day shows: how many are left when there are only a few.
const describe = (day) => ({
  text: day.free > 0 && day.free <= FEW ? `${day.free} left` : '',
  textClass: 'text-[#b7791f]',
  label: day.free > 0 ? `${day.free} free` : ''
});
const noHint = () => '';

// The availability calendar of a bike or cab: the days they are all out are struck through.
// Tap the pickup day, then the return day.
const VehicleDatePicker = ({ vehicle, count, from, to, onApply, onClose }) => (
  <RangeDatePicker
    id={vehicle._id}
    forCount={count}
    load={loadVehicleMonth}
    from={from}
    to={to}
    words={WORDS}
    describe={describe}
    title="Choose Your Days"
    note={(updatedAt) => (
      <>
        Days with {vehicleWords(vehicle, count)} free{vehicle.rentalDay ? `. One day means ${vehicle.rentalDay}` : ''}.
        {updatedAt && <span className="text-green-700"> Checked {timeAgo(updatedAt)}.</span>}
      </>
    )}
    problem="We could not load the calendar just now. You can still choose your days: we check them for you."
    legend={(
      <>
        <li className="flex items-center gap-1.5"><span aria-hidden="true" className="h-3 w-3 rounded bg-[#153221]" />Your days</li>
        <li className="flex items-center gap-1.5"><span aria-hidden="true" className="font-semibold text-[#b7791f]">2 left</span>Only a few left</li>
        <li className="flex items-center gap-1.5"><span aria-hidden="true" className="text-gray-400 line-through">{formatDate('2026-01-12', { month: undefined, year: undefined })}</span>All out</li>
      </>
    )}
    hint={noHint}
    onApply={onApply}
    onClose={onClose}
  />
);

export default VehicleDatePicker;
