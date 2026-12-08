import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth, useSettings } from '../context/hooks';
import GuestDetails from './GuestDetails';
import { packageAPI, userAPI } from '../utils/api';
import { addDaysInput, formatDate, formatMoney, nightsBetween, plural } from '../utils/format';
import { isValidPhone, PHONE_HINT } from '../utils/contact';
import { EMPTY_GUEST, guestPayload, guestProblem } from '../utils/guest';
import { visitSource } from '../utils/visitSource';
import { messageFrom, toast } from '../utils/toast';

const fieldClass = 'w-full p-4 rounded-xl border border-gray-200 focus:border-black outline-none transition-colors text-lg';
const labelClass = 'block text-sm font-bold uppercase text-gray-500 mb-3';

const range = (from, to) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

// Request one thing on its own for the searched dates: a stay, an experience on one day, or
// vehicles for the whole trip. Same request as a full trip (the team confirms, nothing is paid
// online), with or without an account.
const RequestItemDialog = ({ type, item, search, onClose }) => {
  const { checkIn, checkOut, guests } = search;
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated, user } = useAuth();
  const { settings } = useSettings();
  const headingRef = useRef(null);
  const nights = nightsBetween(checkIn, checkOut);

  const [rooms, setRooms] = useState(item.roomsNeeded || 1);
  const [day, setDay] = useState(() => (item.availableDays || [])[0] || checkIn);
  const [count, setCount] = useState(1);
  const [phone, setPhone] = useState('');
  const [guest, setGuest] = useState(EMPTY_GUEST);
  const [notes, setNotes] = useState('');
  const [sending, setSending] = useState(false);

  const payload = useMemo(() => {
    if (type === 'stay') {
      return { stayId: item._id, numberOfRooms: rooms, numberOfPeople: guests, checkInDate: checkIn, checkOutDate: checkOut };
    }
    if (type === 'activity') {
      return { sightseeingSchedule: [{ sightseeing: item._id, date: day }], numberOfPeople: guests, checkInDate: day, checkOutDate: addDaysInput(day, 1) };
    }
    return { transportationId: item._id, vehicleCount: count, numberOfPeople: guests, checkInDate: checkIn, checkOutDate: checkOut };
  }, [type, item._id, rooms, day, count, guests, checkIn, checkOut]);

  // Live price from the server, the same calculation as the request.
  const priceKey = JSON.stringify(payload);
  const [price, setPrice] = useState({ key: null, data: null, error: '' });
  const priceLoading = price.key !== priceKey;
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      userAPI.calculatePrice(JSON.parse(priceKey))
        .then((r) => active && setPrice({ key: priceKey, data: r.data, error: '' }))
        .catch((e) => active && setPrice({ key: priceKey, data: null, error: messageFrom(e) }));
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [priceKey]);

  // Focus the title once when it opens; Escape closes it.
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  // The floating chat button would sit on top of the form on phones: hide it while open.
  useEffect(() => {
    headingRef.current?.focus();
    const onKey = (event) => event.key === 'Escape' && closeRef.current();
    window.addEventListener('keydown', onKey);
    document.body.dataset.modal = 'open';
    return () => {
      window.removeEventListener('keydown', onKey);
      delete document.body.dataset.modal;
    };
  }, []);

  const needsPhone = isAuthenticated && !user?.phone;
  const holdHours = isAuthenticated ? settings.requestHoldHours || 48 : Math.min(settings.requestHoldHours || 48, 24);
  const when = type === 'activity'
    ? formatDate(day, { weekday: 'short' })
    : `${formatDate(checkIn, { year: undefined })} – ${formatDate(checkOut)} · ${plural(nights, type === 'stay' ? 'night' : 'day')}`;

  const submit = async (event) => {
    event.preventDefault();
    if (price.error) return toast.error(price.error);
    if (needsPhone && !isValidPhone(phone)) return toast.error(`Please add your phone number: ${PHONE_HINT}.`);
    const guestError = isAuthenticated ? '' : guestProblem(guest);
    if (guestError) return toast.error(guestError);

    setSending(true);
    try {
      const { data } = await packageAPI.requestTrip({
        ...payload,
        phone: needsPhone ? phone : undefined,
        customer: isAuthenticated ? undefined : guestPayload(guest),
        specialRequests: notes.trim() || undefined,
        attribution: visitSource()
      });
      navigate(`/booking-success/${data.package._id}`, { state: { booking: data.package } });
    } catch (error) {
      toast.error(error);
      setSending(false);
    }
    return undefined;
  };

  const maxRooms = Math.min(10, item.freeRooms ?? 10);
  const maxVehicles = Math.min(10, item.freeCount ?? 1);

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/50 flex items-end sm:items-center justify-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      data-lenis-prevent
    >
      <form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="request-item-title"
        className="bg-white w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl shadow-2xl"
      >
        <div className="bg-black p-6 md:p-8 text-center relative">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute top-3 right-3 w-9 h-9 flex items-center justify-center rounded-full text-gray-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
          <span className="text-gold text-xs font-bold uppercase tracking-[0.2em] block mb-2">Request</span>
          <h2 id="request-item-title" ref={headingRef} tabIndex={-1} className="text-2xl md:text-3xl font-serif font-bold text-white mb-2 outline-none">{item.name}</h2>
          <p className="text-gray-400">{when} · {plural(guests, 'traveller')}</p>
        </div>

        <div className="p-6 md:p-8 space-y-6">
          {type === 'stay' && (
            <div>
              <label htmlFor="request-rooms" className={labelClass}>Rooms</label>
              <select id="request-rooms" value={rooms} onChange={(e) => setRooms(Number(e.target.value))} className={`${fieldClass} bg-white`}>
                {range(item.roomsNeeded || 1, Math.max(item.roomsNeeded || 1, maxRooms)).map((n) => <option key={n} value={n}>{plural(n, 'room')}</option>)}
              </select>
              <p className="text-sm text-gray-400 mt-2">Sleeps {item.maxOccupancy} per room.</p>
            </div>
          )}

          {type === 'activity' && (
            <div>
              <label htmlFor="request-day" className={labelClass}>Which day?</label>
              <select id="request-day" value={day} onChange={(e) => setDay(e.target.value)} className={`${fieldClass} bg-white`}>
                {(item.availableDays || [day]).map((d) => <option key={d} value={d}>{formatDate(d, { weekday: 'short' })}</option>)}
              </select>
              {item.duration && <p className="text-sm text-gray-400 mt-2">Takes about {item.duration}.</p>}
            </div>
          )}

          {type === 'transport' && (
            <div>
              <label htmlFor="request-count" className={labelClass}>How many?</label>
              <select id="request-count" value={count} onChange={(e) => setCount(Number(e.target.value))} className={`${fieldClass} bg-white`}>
                {range(1, Math.max(1, maxVehicles)).map((n) => <option key={n} value={n}>{n} × {item.name}</option>)}
              </select>
              <p className="text-sm text-gray-400 mt-2">From {formatDate(checkIn, { year: undefined })} to {formatDate(checkOut, { year: undefined })}.</p>
            </div>
          )}

          {needsPhone && (
            <div>
              <label htmlFor="request-phone" className={labelClass}>Your phone (WhatsApp)</label>
              <input id="request-phone" type="tel" autoComplete="tel" placeholder="98470 12345" value={phone} onChange={(e) => setPhone(e.target.value)} className={fieldClass} />
              <p className="text-sm text-gray-400 mt-2">So we can confirm your trip with you.</p>
            </div>
          )}

          {!isAuthenticated && (
            <GuestDetails
              value={guest}
              onChange={setGuest}
              idPrefix="request-guest"
              labelClass={labelClass}
              fieldClass={fieldClass}
              loginState={{ from: { pathname: location.pathname, search: location.search } }}
            />
          )}

          <div>
            <label htmlFor="request-notes" className={labelClass}>
              Anything we should know? <span className="normal-case font-normal text-gray-400">(optional)</span>
            </label>
            <textarea
              id="request-notes"
              rows="2"
              maxLength={1000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={type === 'transport' ? 'Pickup place, licence questions…' : 'Pickup place, elderly travellers…'}
              className={fieldClass}
            />
          </div>

          <div className="pt-6 border-t border-gray-100">
            <div className="flex justify-between items-center mb-6">
              <span className="text-gray-500 text-lg">Total Price</span>
              <span className="text-3xl font-bold text-black" aria-live="polite">
                {priceLoading ? '…' : price.data ? formatMoney(price.data.pricing.grandTotal) : '–'}
              </span>
            </div>
            {!priceLoading && price.error && <p className="text-sm text-red-600 font-bold mb-4" role="alert">{price.error}</p>}
            <button
              type="submit"
              disabled={sending || priceLoading || Boolean(price.error)}
              className={`w-full py-5 rounded-xl font-bold uppercase tracking-widest text-lg transition-all shadow-lg hover:shadow-xl ${sending || priceLoading || price.error
                ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                : 'bg-black text-white hover:bg-gold hover:text-black transform hover:-translate-y-1'}`}
            >
              {sending ? 'Sending Request...' : 'Send Request'}
            </button>
            <p className="text-xs text-center text-gray-400 mt-4 leading-relaxed">
              Nothing to pay online. We confirm within {holdHours} hours by phone or WhatsApp, then you pay us directly.
              {' '}<Link to="/cancellation-policy" className="underline hover:text-black">Cancellation policy</Link>
            </p>
          </div>
        </div>
      </form>
    </div>
  );
};

export default RequestItemDialog;
