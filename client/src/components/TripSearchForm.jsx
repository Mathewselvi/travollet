import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar, ChevronDown, Search, Users } from 'lucide-react';
import { addDaysInput, nightsBetween, todayInput } from '../utils/format';
import { toast } from '../utils/toast';

const MAX_SEARCH_GUESTS = 20;
const MAX_NIGHTS = 30;
const GUEST_OPTIONS = Array.from({ length: MAX_SEARCH_GUESTS }, (_, i) => i + 1);

// One field of the home search card: an icon, then the label above the value. On laptops the
// fields sit in one row, split by short vertical lines. The tap area is the whole field.
const fieldBox = (extra) => `relative flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors has-[:focus-visible]:bg-black/[0.04] lg:px-5 ${extra}`;
// The short line on a field's left (written out in full so the stylesheet includes it).
const LINE_BEFORE = "before:absolute before:left-0 before:top-1/2 before:h-9 before:w-px before:-translate-y-1/2 before:bg-[#e4dfd7] before:content-['']";
const LINE_BEFORE_MD = "md:before:absolute md:before:left-0 md:before:top-1/2 md:before:h-9 md:before:w-px md:before:-translate-y-1/2 md:before:bg-[#e4dfd7] md:before:content-['']";
// On the narrowest phones (under 360px) the icons step aside so a chosen date fits beside its
// neighbour in full.
const FIELD_ICON = 'hidden h-5 w-5 shrink-0 text-[#1b1f1c] min-[360px]:block';
const fieldLabel = 'block text-[13px] font-medium leading-tight text-[#202322] lg:text-xs lg:font-normal lg:text-[#7d7f7f]';
const fieldInput = 'bare-field block h-8 w-full border-0 p-0 text-base font-medium text-[#141414] focus:outline-none lg:h-7 lg:text-[15px]';

const DateField = ({ id, label, value, min, onChange, extra = '' }) => (
  <div className={fieldBox(extra)}>
    <Calendar className={FIELD_ICON} strokeWidth={1.7} aria-hidden="true" />
    <div className="min-w-0 flex-1">
      <label htmlFor={id} className={fieldLabel}>{label}</label>
      <div className="relative">
        <input
          id={id}
          type="date"
          min={min}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`peer date-field ${fieldInput} ${value ? '' : 'date-empty'}`}
          required
        />
        {!value && (
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 flex items-center text-[15px] text-[#6b6d6f] peer-focus:hidden lg:text-[#1b1b1b]">
            dd/mm/yyyy
          </span>
        )}
      </div>
    </div>
  </div>
);

// Check-in, check-out and travellers: the one question every visitor answers first. Opens the
// results page with matching packages, "build your own trip", and single stays, experiences
// and vehicles. `variant="hero"` is the card on the home photo (one bar on laptops);
// `variant="card"` sits in the white card on the results page.
const TripSearchForm = ({ initial = {}, variant = 'hero', idPrefix = 'search' }) => {
  const navigate = useNavigate();
  const [checkIn, setCheckIn] = useState(initial.checkIn || '');
  const [checkOut, setCheckOut] = useState(initial.checkOut || '');
  const [guests, setGuests] = useState(String(Math.min(MAX_SEARCH_GUESTS, initial.guests || 2)));

  const changeCheckIn = (value) => {
    setCheckIn(value);
    if (value && (!checkOut || checkOut <= value)) setCheckOut(addDaysInput(value, 2));
  };

  const submit = (event) => {
    event.preventDefault();
    if (!checkIn || checkIn < todayInput()) return toast.error('Please choose a check-in date from today onwards.');
    if (!checkOut || checkOut <= checkIn) return toast.error('Check-out must be after check-in.');
    if (nightsBetween(checkIn, checkOut) > MAX_NIGHTS) return toast.error(`For trips longer than ${MAX_NIGHTS} nights, please message us for a custom quote.`);
    navigate(`/search?${new URLSearchParams({ checkIn, checkOut, guests })}`);
    return undefined;
  };

  const checkOutMin = checkIn ? addDaysInput(checkIn, 1) : todayInput();

  if (variant === 'hero') {
    return (
      <form
        onSubmit={submit}
        aria-label="Search your trip"
        className="grid w-full grid-cols-2 gap-y-1.5 rounded-[22px] bg-[#faf6f1] p-4 text-left shadow-[0_24px_60px_-18px_rgba(0,0,0,0.55)] md:grid-cols-3 lg:flex lg:items-center lg:gap-0 lg:rounded-2xl lg:p-2"
      >
        <DateField id={`${idPrefix}-checkin`} label="Check-in" value={checkIn} min={todayInput()} onChange={changeCheckIn} extra="lg:flex-1" />
        <DateField id={`${idPrefix}-checkout`} label="Check-out" value={checkOut} min={checkOutMin} onChange={setCheckOut} extra={`lg:flex-1 ${LINE_BEFORE}`} />
        <div className={fieldBox(`col-span-2 md:col-span-1 lg:flex-1 ${LINE_BEFORE_MD}`)}>
          <Users className={FIELD_ICON} strokeWidth={1.7} aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <label htmlFor={`${idPrefix}-guests`} className={`sr-only md:not-sr-only ${fieldLabel}`}>Travellers</label>
            <select
              id={`${idPrefix}-guests`}
              value={guests}
              onChange={(e) => setGuests(e.target.value)}
              className={`${fieldInput} cursor-pointer pr-8`}
            >
              {GUEST_OPTIONS.map((n) => (
                <option key={n} value={n}>{n} Traveller{n > 1 ? 's' : ''}</option>
              ))}
            </select>
          </div>
          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#1b1f1c] lg:right-5" strokeWidth={2} aria-hidden="true" />
        </div>
        <button
          type="submit"
          className="col-span-2 mt-1.5 flex h-12 items-center justify-center gap-2.5 rounded-xl bg-[#153221] px-10 text-base font-semibold text-white transition-colors duration-300 hover:bg-[#1f4a31] md:col-span-3 lg:mt-0 lg:ml-2 lg:h-[52px] lg:shrink-0 lg:rounded-full"
        >
          <Search className="h-5 w-5" strokeWidth={2.2} aria-hidden="true" />
          Search
        </button>
      </form>
    );
  }

  const label = 'block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2';
  const field = 'w-full h-12 px-3 md:px-4 bg-white border border-gray-300 text-black rounded-lg focus:outline-none focus:border-black focus:ring-1 focus:ring-black transition-colors';

  return (
    <form onSubmit={submit} aria-label="Search your trip" className="grid grid-cols-2 md:grid-cols-[1fr_1fr_1fr_auto] gap-3 md:gap-6 items-end text-left">
      <div>
        <label htmlFor={`${idPrefix}-checkin`} className={label}>Check-in</label>
        <input id={`${idPrefix}-checkin`} type="date" min={todayInput()} value={checkIn} onChange={(e) => changeCheckIn(e.target.value)} className={field} required />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-checkout`} className={label}>Check-out</label>
        <input id={`${idPrefix}-checkout`} type="date" min={checkOutMin} value={checkOut} onChange={(e) => setCheckOut(e.target.value)} className={field} required />
      </div>
      <div className="col-span-2 md:col-span-1">
        <label htmlFor={`${idPrefix}-guests`} className={label}>Travellers</label>
        <select id={`${idPrefix}-guests`} value={guests} onChange={(e) => setGuests(e.target.value)} className={field}>
          {GUEST_OPTIONS.map((n) => (
            <option key={n} value={n}>{n} Traveller{n > 1 ? 's' : ''}</option>
          ))}
        </select>
      </div>
      <button
        type="submit"
        className="col-span-2 md:col-span-1 px-8 bg-black text-white text-sm font-bold uppercase tracking-widest hover:bg-gold hover:text-black transition-all duration-300 h-12 rounded-lg"
      >
        Update
      </button>
    </form>
  );
};

export default TripSearchForm;
