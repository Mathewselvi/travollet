import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth, useSettings } from '../context/hooks';
import GuestDetails from './GuestDetails';
import { packageAPI, userAPI } from '../utils/api';
import { addDaysInput, formatDate, formatMoney, mealLabel, nightsBetween, plural, slotText } from '../utils/format';
import { isValidPhone, PHONE_HINT } from '../utils/contact';
import { EMPTY_GUEST, guestPayload, guestProblem } from '../utils/guest';
import { extraBedsFor, extraBedText, mostInRoom, roomsText, sleepsText } from '../utils/stayRooms';
import { visitSource } from '../utils/visitSource';
import { messageFrom, toast } from '../utils/toast';
import { trackLead } from '../utils/analytics';

const fieldClass = 'w-full p-4 rounded-xl border border-gray-200 focus:border-black outline-none transition-colors text-lg';
const labelClass = 'block text-sm font-bold uppercase text-gray-500 mb-3';

const range = (from, to) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

// Request one thing on its own for the searched dates: a stay (room type and meals), an
// experience on one day (start time, shared or private), or vehicles for the whole trip. Same
// request as a full trip (the team confirms, nothing is paid online), with or without an
// account. `initial` carries choices already made on the page: { roomTypeId, mealPlan, rooms,
// day, time, private, count }.
const RequestItemDialog = ({ type, item, search, onClose, initial = {} }) => {
  const { checkIn, checkOut, guests } = search;
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated, user } = useAuth();
  const { settings } = useSettings();
  const headingRef = useRef(null);
  const nights = nightsBetween(checkIn, checkOut);

  const roomTypes = item.roomTypes || [];
  const [roomTypeId, setRoomTypeId] = useState(() => initial.roomTypeId || item.quote?.roomTypeId || roomTypes[0]?._id || '');
  const roomType = roomTypes.find((r) => String(r._id) === String(roomTypeId));
  const perRoom = roomType?.maxOccupancy || item.maxOccupancy || 1;
  const roomsNeeded = Math.max(1, Math.ceil(guests / (roomType ? mostInRoom(roomType) : perRoom)));
  const [rooms, setRooms] = useState(() => Math.max(initial.rooms || item.roomsNeeded || 1, roomsNeeded));
  const [mealPlan, setMealPlan] = useState(initial.mealPlan || '');
  const [day, setDay] = useState(() => initial.day || (item.availableDays || [])[0] || checkIn);
  const slots = item.slots || [];
  const [time, setTime] = useState(() => initial.time || slots[0]?.time || '');
  const canGoPrivate = typeof item.privatePrice === 'number';
  const [isPrivate, setPrivate] = useState(() => Boolean(item.privateOnly || (canGoPrivate && initial.private)));
  const [count, setCount] = useState(initial.count || 1);
  const [phone, setPhone] = useState('');
  const [guest, setGuest] = useState(EMPTY_GUEST);
  const [notes, setNotes] = useState('');
  const [sending, setSending] = useState(false);

  const payload = useMemo(() => {
    if (type === 'stay') {
      return {
        stayId: item._id,
        roomTypeId: roomTypeId || undefined,
        mealPlan: mealPlan || undefined,
        numberOfRooms: rooms,
        numberOfPeople: guests,
        checkInDate: checkIn,
        checkOutDate: checkOut
      };
    }
    if (type === 'activity') {
      return {
        sightseeingSchedule: [{ sightseeing: item._id, date: day, time: time || undefined, private: isPrivate || undefined }],
        numberOfPeople: guests,
        checkInDate: day,
        checkOutDate: addDaysInput(day, 1)
      };
    }
    return { transportationId: item._id, vehicleCount: count, numberOfPeople: guests, checkInDate: checkIn, checkOutDate: checkOut };
  }, [type, item._id, roomTypeId, mealPlan, rooms, day, time, isPrivate, count, guests, checkIn, checkOut]);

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
      trackLead({ type: 'booking-request', value: data.package?.pricing?.grandTotal });
      navigate(`/booking-success/${data.package._id}`, { state: { booking: data.package } });
    } catch (error) {
      toast.error(error);
      setSending(false);
    }
    return undefined;
  };

  const quotedType = !roomTypes.length || String(item.quote?.roomTypeId || '') === String(roomTypeId);
  const maxRooms = Math.min(10, (quotedType ? item.freeRooms : roomType?.totalRooms) ?? 10);
  const nightsVary = (price.data?.breakdown?.nights || []).filter((n) => n.label);
  const changeRoomType = (id) => {
    setRoomTypeId(id);
    const next = roomTypes.find((r) => String(r._id) === String(id));
    setRooms(Math.max(1, Math.ceil(guests / mostInRoom(next))));
  };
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
          {type === 'stay' && roomTypes.length > 0 && (
            <div>
              <label htmlFor="request-room-type" className={labelClass}>Room</label>
              <select id="request-room-type" value={roomTypeId} onChange={(e) => changeRoomType(e.target.value)} className={`${fieldClass} bg-white`}>
                {roomTypes.map((r) => <option key={r._id} value={r._id}>{r.name} ({sleepsText(r)})</option>)}
              </select>
            </div>
          )}

          {type === 'stay' && roomType?.whole && (
            <p className="text-sm text-gray-500">The whole place, just for your group of {plural(guests, 'guest')} (up to {roomType.maxOccupancy}).</p>
          )}

          {type === 'stay' && !roomType?.whole && (
            <div>
              <label htmlFor="request-rooms" className={labelClass}>Rooms</label>
              <select id="request-rooms" value={rooms} onChange={(e) => setRooms(Number(e.target.value))} className={`${fieldClass} bg-white`}>
                {range(roomsNeeded, Math.max(roomsNeeded, maxRooms)).map((n) => <option key={n} value={n}>{roomsText({ numberOfRooms: n, extraBeds: extraBedsFor(roomType, guests, n) })}</option>)}
              </select>
              <p className="text-sm text-gray-400 mt-2">Sleeps {perRoom} per room.{roomType?.maxExtraBeds ? ` ${extraBedText(roomType)}.` : ''}</p>
            </div>
          )}

          {type === 'stay' && item.mealPlans?.length > 0 && (
            <div>
              <label htmlFor="request-meals" className={labelClass}>Meals</label>
              <select id="request-meals" value={mealPlan} onChange={(e) => setMealPlan(e.target.value)} className={`${fieldClass} bg-white`}>
                <option value="">{item.breakfastIncluded ? 'Breakfast only (included)' : 'Room only'}</option>
                {item.mealPlans.map((m) => <option key={m.plan} value={m.plan}>{mealLabel(m.plan)} (+{formatMoney(m.pricePerPerson)} a guest a night)</option>)}
              </select>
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

          {type === 'activity' && slots.length > 0 && (
            <div>
              <label htmlFor="request-time" className={labelClass}>Start time</label>
              <select id="request-time" value={time} onChange={(e) => setTime(e.target.value)} className={`${fieldClass} bg-white`}>
                {slots.map((slot) => <option key={slot.time} value={slot.time}>{slotText(slot)}</option>)}
              </select>
            </div>
          )}

          {type === 'activity' && canGoPrivate && (
            item.privateOnly ? (
              <p className="text-sm text-gray-500">A private trip just for your group: {formatMoney(item.privatePrice)} per group{item.privateGroupSize ? ` of up to ${item.privateGroupSize}` : ''}.</p>
            ) : (
              <div>
                <label htmlFor="request-private" className={labelClass}>Shared or private?</label>
                <select id="request-private" value={isPrivate ? 'private' : 'shared'} onChange={(e) => setPrivate(e.target.value === 'private')} className={`${fieldClass} bg-white`}>
                  <option value="shared">Shared ({formatMoney(item.pricePerPerson)} a person)</option>
                  <option value="private">Private, just your group ({formatMoney(item.privatePrice)}{item.privateGroupSize ? ` per ${item.privateGroupSize}` : ''})</option>
                </select>
              </div>
            )
          )}

          {type === 'transport' && (
            <div>
              <label htmlFor="request-count" className={labelClass}>How many?</label>
              <select id="request-count" value={count} onChange={(e) => setCount(Number(e.target.value))} className={`${fieldClass} bg-white`}>
                {range(1, Math.max(1, maxVehicles, initial.count || 1)).map((n) => <option key={n} value={n}>{n} × {item.name}</option>)}
              </select>
              <p className="text-sm text-gray-400 mt-2">Pickup {formatDate(checkIn, { weekday: 'short', year: undefined })}, return {formatDate(checkOut, { weekday: 'short', year: undefined })}.</p>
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
              placeholder={type === 'transport' ? 'Pickup time and place, licence questions…' : 'Pickup place, elderly travellers…'}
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
            {!priceLoading && price.data && (
              <div className="text-sm text-gray-500 space-y-1 -mt-3 mb-6">
                {nightsVary.length > 0 && <p>Includes {nightsVary.map((n) => `${formatDate(n.date, { weekday: 'short', year: undefined })} (${n.label})`).join(', ')} at a higher rate.</p>}
                {price.data.pricing.mealsTotal > 0 && <p>Meals included: {formatMoney(price.data.pricing.mealsTotal)}.</p>}
                {price.data.advance > 0 && <p>Nothing is paid online. After we confirm, you pay us an advance of <strong className="text-black">{formatMoney(price.data.advance)}</strong> directly (UPI or cash).</p>}
              </div>
            )}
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
