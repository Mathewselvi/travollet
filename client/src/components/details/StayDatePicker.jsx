import RangeDatePicker from './RangeDatePicker';
import { userAPI } from '../../utils/api';
import { rememberDays } from '../../utils/calendar';
import { formatMoney, plural, timeAgo } from '../../utils/format';

const loadMonth = ([stayId, month, guests]) => userAPI.getStayCalendar(stayId, { month, guests }).then((r) => {
  rememberDays(stayId, guests, r.data?.days);
  return r.data;
});

const WORDS = {
  from: 'check-in',
  to: 'check-out',
  unit: 'night',
  full: (day) => `The night of ${day} is full, so check out by then.`
};
const shortMoney = (n) => (n >= 10000 ? `₹${Math.round(n / 100) / 10}k` : `₹${Math.round(n).toLocaleString('en-IN')}`);

// What an open night shows: its price, and a dot where only a few rooms are left.
const describe = (night) => ({
  text: night.price ? shortMoney(night.price) : '',
  textClass: night.label ? 'text-[#b7791f]' : '',
  label: night.price ? `${night.whole ? `${formatMoney(night.price)} for the full property` : `from ${formatMoney(night.price)} a room`}${night.label ? `, ${night.label}` : ''}` : '',
  dot: night.fewLeft ? 'few rooms left' : ''
});

const totalHint = (nights) => {
  if (!nights.every((night) => night?.available && night.price)) return '';
  const total = formatMoney(nights.reduce((sum, night) => sum + night.price, 0));
  return nights.every((night) => night.whole) ? `${total} for the full property for your nights.` : `From ${total} a room for your nights.`;
};

// The stay's availability calendar: every night's price for one room that fits the group (or for
// the full property, when only that fits), and the full nights struck through. Tap check-in, then
// check-out.
const StayDatePicker = ({ stayId, guests, checkIn, checkOut, fullProperty = false, onApply, onClose }) => (
  <RangeDatePicker
    id={stayId}
    forCount={guests}
    load={loadMonth}
    from={checkIn}
    to={checkOut}
    words={WORDS}
    describe={describe}
    title="Check Availability"
    note={(updatedAt) => (
      <>
        Prices are for {fullProperty ? 'one room (or the full property, when your group needs it)' : 'one room'} a night, for {plural(guests, 'guest')}.
        {updatedAt && <span className="text-green-700"> Checked {timeAgo(updatedAt)}.</span>}
      </>
    )}
    problem="We could not load the prices just now. You can still choose your dates: we check them for you."
    legend={(
      <>
        <li className="flex items-center gap-1.5"><span aria-hidden="true" className="h-3 w-3 rounded bg-[#153221]" />Your dates</li>
        <li className="flex items-center gap-1.5"><span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#e8833a]" />Few rooms left</li>
        <li className="flex items-center gap-1.5"><span aria-hidden="true" className="font-semibold text-[#b7791f]">₹</span>Weekend or festival price</li>
        <li className="flex items-center gap-1.5"><span aria-hidden="true" className="text-gray-400 line-through">12</span>Full</li>
      </>
    )}
    hint={totalHint}
    onApply={({ from, to }) => onApply({ checkIn: from, checkOut: to })}
    onClose={onClose}
  />
);

export default StayDatePicker;
