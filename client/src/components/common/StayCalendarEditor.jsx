import { useState } from 'react';
import { adminAPI, ownerAPI } from '../../utils/api';
import { toast } from '../../utils/toast';
import useAsync from '../../utils/useAsync';
import { daysInRange, formatDate, formatDateRange, monthLabel, plural, shiftMonth, timeAgo, todayInput } from '../../utils/format';

// The stay's calendar, night by night and room type by room type: what is open, booked and on
// hold. The team (admin panel) and the stay's owner (owner portal) change it the same way:
// pick nights, then close them, reopen them or set how many rooms we may sell.

const CALLS = {
  admin: {
    load: ([stayId, month]) => adminAPI.getStayCalendar(stayId, month).then((r) => r.data),
    change: (stayId, change) => adminAPI.changeStayCalendar(stayId, change),
    confirm: (stayId) => adminAPI.confirmStayCalendar(stayId)
  },
  owner: {
    load: ([stayId, month]) => ownerAPI.getCalendar(stayId, month).then((r) => r.data),
    change: (stayId, change) => ownerAPI.changeCalendar(stayId, change),
    confirm: (stayId) => ownerAPI.confirmCalendar(stayId)
  }
};

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const LABEL = 'block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1';
const INPUT = 'w-full px-3 py-2 bg-white border border-gray-200 rounded-lg focus:outline-none focus:border-black transition-colors text-black';
const STATUS = { booked: 'Request', confirmed: 'Confirmed', completed: 'Stayed' };

const STATE_STYLE = {
  closed: 'bg-gray-900 text-white border-gray-900',
  full: 'bg-red-50 text-red-700 border-red-100',
  partly: 'bg-yellow-50 text-black border-yellow-200',
  open: 'bg-white text-black border-gray-200 hover:border-black'
};

// Monday-first position of the month's first day.
const leadingBlanks = (month) => (new Date(`${month}-01T00:00:00Z`).getUTCDay() + 6) % 7;
const unitOf = (day, unitId) => day.units.find((u) => String(u.id) === String(unitId)) || day.units[0];

const stateOf = (day, unit) => {
  if (day.closed || unit.open === 0) return 'closed';
  if (unit.free === 0) return 'full';
  if (unit.booked + unit.held > 0 || unit.open < unit.total) return 'partly';
  return 'open';
};

const cellText = (day, unit, state) => {
  if (state === 'closed') return 'Closed';
  if (state === 'full') return 'Full';
  return `${unit.free} free`;
};

const StayCalendarEditor = ({ stayId, audience = 'admin', onChanged }) => {
  const calls = CALLS[audience];
  const today = todayInput();
  const [month, setMonth] = useState(today.slice(0, 7));
  const { data, loading, error, reload } = useAsync(stayId ? [stayId, month] : null, calls.load);
  const [unitPick, setUnitPick] = useState(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [rooms, setRooms] = useState('');
  const [saving, setSaving] = useState(false);
  const [clashes, setClashes] = useState([]);
  const [checkedNow, setCheckedNow] = useState(null);

  if (error && !data) {
    return (
      <div className="text-center py-10">
        <p className="text-gray-600 mb-4">The calendar could not be loaded.</p>
        <button type="button" onClick={reload} className="px-5 py-2 border border-gray-300 rounded-lg text-sm font-bold hover:bg-gray-50">Try again</button>
      </div>
    );
  }
  if (!data) return <div className="py-16 text-center text-gray-400 text-sm" role="status">Loading the calendar…</div>;

  const units = data.stay?.rooms || [];
  const hasRoomTypes = units.length > 0 && units[0].id !== null;
  const unit = units.find((u) => String(u.id) === String(unitPick)) || units[0];
  const updatedAt = checkedNow || data.stay?.availabilityUpdatedAt || data.availabilityUpdatedAt;
  const updatedBy = checkedNow ? audience : data.stay?.availabilityUpdatedBy;
  const shownMonth = data.month || month;
  const days = data.days || [];
  const last = to || from;
  const selected = (date) => Boolean(from) && date >= from && date <= last;
  const nights = from ? daysInRange(from, last).length : 0;

  const pick = (date) => {
    setClashes([]);
    if (!from || from !== last || date < from) {
      setFrom(date);
      setTo(date);
      return;
    }
    setTo(date);
  };

  const save = async (change) => {
    if (!from) {
      toast.error('Choose the nights first: tap the first night, then the last night.');
      return;
    }
    if (last < from) {
      toast.error('The last night must be on or after the first.');
      return;
    }
    setSaving(true);
    try {
      const { data: result } = await calls.change(stayId, { from, to: last, ...change });
      setClashes(result.clashes || []);
      toast.success(result.message || 'Calendar saved');
      setCheckedNow(new Date().toISOString());
      reload();
      onChanged?.();
    } catch (err) {
      toast.error(err);
    } finally {
      setSaving(false);
    }
  };

  const setRoomsOpen = (count) => save({ roomType: unit.id ?? undefined, rooms: count });

  const confirm = async () => {
    setSaving(true);
    try {
      const { data: result } = await calls.confirm(stayId);
      setCheckedNow(new Date().toISOString());
      toast.success(result.message);
      onChanged?.();
    } catch (err) {
      toast.error(err);
    } finally {
      setSaving(false);
    }
  };

  const roomsValue = rooms === '' ? '' : Math.min(Number(rooms), unit.totalRooms);
  const thisMonth = today.slice(0, 7);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gray-50 border border-gray-100 rounded-xl p-4">
        <p className="text-sm text-gray-600">
          {updatedAt
            ? <>Last updated <strong className="text-black">{timeAgo(updatedAt)}</strong>{updatedBy ? ` by ${updatedBy === audience ? 'you' : updatedBy === 'owner' ? 'the owner' : 'the Travollet team'}` : ''}. Guests see when it was last checked.</>
            : 'Not checked yet. Guests see when the calendar was last checked.'}
        </p>
        <button type="button" onClick={confirm} disabled={saving} className="shrink-0 px-4 py-2 bg-black text-white rounded-lg text-xs font-bold uppercase tracking-wider hover:bg-gold hover:text-black transition-colors disabled:opacity-50">
          Mark as checked today
        </button>
      </div>

      {hasRoomTypes && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Room type">
          {units.map((u) => (
            <button
              key={u.id}
              type="button"
              aria-pressed={String(u.id) === String(unit.id)}
              onClick={() => { setUnitPick(u.id); setRooms(''); setClashes([]); }}
              className={`px-4 py-2 rounded-full text-sm font-medium border transition-colors ${String(u.id) === String(unit.id) ? 'bg-black text-white border-black' : 'bg-white text-gray-700 border-gray-200 hover:border-black'}`}
            >
              {u.name} <span className="opacity-60">({u.totalRooms})</span>
            </button>
          ))}
        </div>
      )}

      <div>
        <div className="flex items-center justify-between mb-3">
          <button type="button" onClick={() => setMonth(shiftMonth(month, -1))} disabled={month <= thisMonth} className="px-3 py-2 rounded-lg text-sm font-bold hover:bg-gray-100 disabled:opacity-30" aria-label="Previous month">←</button>
          <h3 className="font-bold text-black" aria-live="polite">{monthLabel(month)}</h3>
          <button type="button" onClick={() => setMonth(shiftMonth(month, 1))} disabled={month >= shiftMonth(thisMonth, 18)} className="px-3 py-2 rounded-lg text-sm font-bold hover:bg-gray-100 disabled:opacity-30" aria-label="Next month">→</button>
        </div>
        <div className={`grid grid-cols-7 gap-1 sm:gap-1.5 transition-opacity ${loading ? 'opacity-50' : ''}`}>
          {WEEKDAYS.map((d) => <div key={d} className="text-center text-[10px] font-bold text-gray-400 uppercase tracking-wider pb-1" aria-hidden="true">{d}</div>)}
          {Array.from({ length: leadingBlanks(shownMonth) }, (_, i) => <div key={`blank-${i}`} aria-hidden="true" />)}
          {days.map((day) => {
            const u = unitOf(day, unit.id);
            const state = stateOf(day, u);
            const used = u.booked + u.held;
            const over = u.booked > u.open;
            const text = cellText(day, u, state);
            const label = `${formatDate(day.date, { weekday: 'short', year: undefined })}: ${text}${day.closed ? '' : `, ${u.open} of ${u.total} rooms open`}${used ? `, ${u.booked} booked${u.held ? `, ${u.held} on hold` : ''}` : ''}${over ? ', more booked than open' : ''}`;
            return (
              <button
                key={day.date}
                type="button"
                disabled={day.past}
                onClick={() => pick(day.date)}
                aria-pressed={selected(day.date)}
                aria-label={label}
                title={label}
                className={`relative min-h-[52px] sm:min-h-[64px] rounded-lg border p-1 sm:p-1.5 text-left flex flex-col justify-between transition-colors ${STATE_STYLE[state]} ${day.past ? 'opacity-35 cursor-not-allowed' : 'cursor-pointer'} ${selected(day.date) ? 'ring-2 ring-gold ring-offset-1' : ''}`}
              >
                <span className="text-xs font-bold leading-none">{Number(day.date.slice(8, 10))}</span>
                <span className="text-[10px] sm:text-[11px] leading-tight font-medium">{text}</span>
                {used > 0 && state !== 'closed' && <span className="hidden sm:block text-[10px] leading-tight opacity-70">{u.booked} booked{u.held ? ` · ${u.held} held` : ''}</span>}
                {u.custom && !day.closed && <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-gold" aria-hidden="true" />}
                {over && <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center" aria-hidden="true">!</span>}
              </button>
            );
          })}
        </div>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 mt-3 text-xs text-gray-500" aria-label="What the colours mean">
          <li className="flex items-center gap-1.5"><span className="w-3 h-3 rounded border border-gray-300 bg-white" aria-hidden="true" /> All rooms free</li>
          <li className="flex items-center gap-1.5"><span className="w-3 h-3 rounded border border-yellow-200 bg-yellow-50" aria-hidden="true" /> Some booked or fewer open</li>
          <li className="flex items-center gap-1.5"><span className="w-3 h-3 rounded border border-red-100 bg-red-50" aria-hidden="true" /> Full</li>
          <li className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-gray-900" aria-hidden="true" /> Closed</li>
          <li className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-gold" aria-hidden="true" /> Fewer rooms than usual</li>
        </ul>
      </div>

      <div className="border border-gray-200 rounded-xl p-4 sm:p-5 space-y-4">
        <p className="text-sm text-gray-600">
          Tap the first night, then the last night{hasRoomTypes ? `, for ${unit.name}` : ''}. Or type the dates:
        </p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor={`cal-from-${stayId}`} className={LABEL}>First night</label>
            <input id={`cal-from-${stayId}`} type="date" min={today} value={from} onChange={(e) => { setFrom(e.target.value); if (!to || to < e.target.value) setTo(e.target.value); setClashes([]); }} className={INPUT} />
          </div>
          <div>
            <label htmlFor={`cal-to-${stayId}`} className={LABEL}>Last night</label>
            <input id={`cal-to-${stayId}`} type="date" min={from || today} value={to} onChange={(e) => { setTo(e.target.value); setClashes([]); }} className={INPUT} />
          </div>
        </div>
        {from && (
          <p className="text-sm font-medium text-black">
            {from === last ? formatDate(from, { weekday: 'short' }) : formatDateRange(from, last)} · {plural(nights, 'night')}
          </p>
        )}

        <div className="grid sm:grid-cols-2 gap-3">
          <button type="button" onClick={() => save({ close: true })} disabled={saving || !from} className="py-2.5 bg-black text-white rounded-lg text-sm font-bold hover:bg-gray-800 transition-colors disabled:opacity-40">
            {saving ? 'Saving…' : hasRoomTypes ? 'Close the whole stay' : 'Close these nights'}
          </button>
          <button type="button" onClick={() => save({ close: false })} disabled={saving || !from} className="py-2.5 border border-gray-300 rounded-lg text-sm font-bold text-black hover:bg-gray-50 transition-colors disabled:opacity-40">
            Open these nights again
          </button>
        </div>

        <div className="pt-4 border-t border-gray-100">
          <label htmlFor={`cal-rooms-${stayId}`} className={LABEL}>{hasRoomTypes ? `${unit.name}: rooms we may sell` : 'Rooms we may sell'} (of {unit.totalRooms})</label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input id={`cal-rooms-${stayId}`} type="number" inputMode="numeric" min="0" max={unit.totalRooms} step="1" value={roomsValue} onChange={(e) => setRooms(e.target.value)} placeholder={`0 to ${unit.totalRooms}`} className={`${INPUT} sm:w-36`} />
            <button type="button" onClick={() => (rooms === '' ? toast.error('How many rooms may we sell on these nights?') : setRoomsOpen(Number(rooms)))} disabled={saving || !from} className="px-4 py-2 bg-black text-white rounded-lg text-sm font-bold hover:bg-gray-800 transition-colors disabled:opacity-40">
              Save rooms
            </button>
            <button type="button" onClick={() => setRoomsOpen(null)} disabled={saving || !from} className="px-4 py-2 border border-gray-300 rounded-lg text-sm font-bold text-black hover:bg-gray-50 transition-colors disabled:opacity-40">
              Back to all {unit.totalRooms}
            </button>
          </div>
          <p className="mt-2 text-xs text-gray-400">For your own guests or repairs: we only sell the rooms you leave open. Set 0 to close just this room type.</p>
        </div>

        {clashes.length > 0 && (
          <div className="bg-red-50 border border-red-100 rounded-lg p-4 text-sm text-red-800" role="alert">
            <p className="font-bold mb-2">These nights have more confirmed rooms than are now open:</p>
            <ul className="space-y-1">
              {clashes.slice(0, 8).map((c) => (
                <li key={`${c.date}-${c.roomType || ''}`}>{formatDate(c.date, { weekday: 'short' })}{c.roomType ? ` (${c.roomType})` : ''}: {plural(c.booked, 'room')} booked, {c.open} open</li>
              ))}
              {clashes.length > 8 && <li>…and {plural(clashes.length - 8, 'more night')}</li>}
            </ul>
            <p className="mt-2">Those bookings stay on. {audience === 'owner' ? 'We will call you about them.' : 'Call the owner, or move these guests.'}</p>
          </div>
        )}
      </div>

      {audience === 'admin' && (
        <div>
          <h3 className="font-bold text-sm text-black mb-2">Bookings and requests in {monthLabel(shownMonth)}</h3>
          {(data.bookings || []).length === 0 ? <p className="text-xs text-gray-400 italic">None this month.</p> : (
            <ul className="divide-y divide-gray-100 border border-gray-100 rounded-lg">
              {data.bookings.map((b) => (
                <li key={b._id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                  <span className="font-medium text-black">{b.name || 'Guest'}</span>
                  <span className="text-gray-600">{formatDateRange(b.checkInDate, b.checkOutDate)} · {b.rooms}</span>
                  <span className={`px-2 py-0.5 rounded text-xs font-bold ${b.status === 'booked' ? 'bg-yellow-50 text-yellow-800' : 'bg-green-50 text-green-700'}`}>{STATUS[b.status] || b.status}</span>
                </li>
              ))}
            </ul>
          )}
          {data.stay?.owners?.length > 0
            ? <p className="mt-3 text-xs text-gray-500">Owner portal: {data.stay.owners.map((o) => o.name).join(', ')} can change this calendar too.</p>
            : <p className="mt-3 text-xs text-gray-500">No owner account yet. Add one under Owners so they can keep this calendar up to date themselves.</p>}
        </div>
      )}
    </div>
  );
};

export default StayCalendarEditor;
