import { useState } from 'react';
import { adminAPI, ownerAPI } from '../../utils/api';
import { leadingDays } from '../../utils/calendar';
import { confirmDialog } from '../../utils/confirm';
import { toast } from '../../utils/toast';
import useAsync from '../../utils/useAsync';
import { daysInRange, formatDate, formatDateRange, monthLabel, plural, shiftMonth, timeAgo, todayInput } from '../../utils/format';

// The calendar of a bike, scooty or cab we rent out: how many are free each day. The rental
// agency (owner portal) and the team (admin panel) keep it the same way: pick the days, then
// note down the agency's own booking, or close the days.

const CALLS = { admin: adminAPI.vehicles, owner: ownerAPI.vehicles };
const loadMonth = ([audience, id, month]) => CALLS[audience].getCalendar(id, month).then((r) => r.data);

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const LABEL = 'block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1';
const INPUT = 'w-full px-2 sm:px-3 py-2 bg-white border border-gray-200 rounded-lg focus:outline-none focus:border-black transition-colors text-black text-base md:text-sm';
const STATUS = { booked: 'Request', confirmed: 'Confirmed', completed: 'Done' };

const STATE_STYLE = {
  closed: 'bg-gray-900 text-white border-gray-900',
  out: 'bg-red-50 text-red-700 border-red-100',
  partly: 'bg-yellow-50 text-black border-yellow-200',
  open: 'bg-white text-black border-gray-200 hover:border-black'
};

// Words that differ between the agency and our team.
const WORDS = {
  owner: {
    theirs: 'Your own bookings',
    ours: 'Travollet bookings',
    add: 'Add our own booking',
    addHint: 'For a customer who booked with you directly, or a bike in the workshop. We stop offering it on these days.',
    note: 'Name or note (only you and Travollet see it)',
    clash: 'We will call you about them.'
  },
  admin: {
    theirs: "The agency's own bookings",
    ours: 'Our bookings',
    add: "Add the agency's booking",
    addHint: 'When the agency tells you some are out with its own customers, or in the workshop. Guests no longer see them on these days.',
    note: 'Note (optional)',
    clash: 'Call the agency, or move these guests to another bike in Bookings.'
  }
};

const stateOf = (day) => {
  if (day.closed) return 'closed';
  if (day.free <= 0) return 'out';
  return day.out + day.booked + day.held > 0 ? 'partly' : 'open';
};

const VehicleCalendarEditor = ({ vehicleId, audience = 'admin', startDay = '', onChanged }) => {
  const calls = CALLS[audience];
  const words = WORDS[audience];
  const today = todayInput();
  const [month, setMonth] = useState((startDay || today).slice(0, 7));
  const { data, loading, error, reload } = useAsync([audience, vehicleId, month], loadMonth);
  const [from, setFrom] = useState(startDay);
  const [to, setTo] = useState(startDay);
  const [count, setCount] = useState('1');
  const [note, setNote] = useState('');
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

  const { vehicle, holds = [], bookings = [], days = [] } = data;
  const shownMonth = data.month || month;
  const thisMonth = today.slice(0, 7);
  const updatedAt = checkedNow || vehicle.availabilityUpdatedAt;
  const updatedBy = checkedNow ? audience : vehicle.availabilityUpdatedBy;
  const last = to || from;
  const selected = (date) => Boolean(from) && date >= from && date <= last;
  const length = from ? daysInRange(from, last).length : 0;

  const pick = (date) => {
    setClashes([]);
    if (!from || from !== last || date < from) {
      setFrom(date);
      setTo(date);
      return;
    }
    setTo(date);
  };

  // Runs one change; `done` follows when it worked.
  const run = async (action, done) => {
    setSaving(true);
    try {
      const { data: result } = await action();
      setClashes(result.clashes || []);
      toast.success(result.message || 'Calendar saved');
      setCheckedNow(new Date().toISOString());
      done?.();
      reload();
      onChanged?.();
    } catch (err) {
      toast.error(err);
    } finally {
      setSaving(false);
    }
  };

  const daysChosen = () => {
    if (!from) toast.error('Choose the days first: tap the first day, then the last day.');
    else if (last < from) toast.error('The last day must be on or after the first.');
    return Boolean(from) && last >= from;
  };
  const clearDays = () => {
    setFrom('');
    setTo('');
    setCount('1');
    setNote('');
  };

  const addBooking = () => daysChosen() && run(() => calls.addHold(vehicleId, { from, to: last, count: Number(count) || 1, note }), clearDays);
  const closeDays = (close) => daysChosen() && run(() => calls.changeDays(vehicleId, { from, to: last, close }), clearDays);
  const removeBooking = async (hold) => {
    const ok = await confirmDialog({
      title: 'Remove this booking?',
      message: `${plural(hold.count, 'bike')} will be free again on ${hold.from === hold.to ? formatDate(hold.from) : formatDateRange(hold.from, hold.to)}.`,
      confirmText: 'Remove'
    });
    if (ok) run(() => calls.removeHold(vehicleId, hold._id));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gray-50 border border-gray-100 rounded-xl p-4">
        <p className="text-sm text-gray-600">
          {updatedAt
            ? <>Last updated <strong className="text-black">{timeAgo(updatedAt)}</strong>{updatedBy ? ` by ${updatedBy === audience ? 'you' : updatedBy === 'owner' ? 'the agency' : 'the Travollet team'}` : ''}.</>
            : 'Not checked yet.'}
        </p>
        <button type="button" onClick={() => run(() => calls.confirm(vehicleId))} disabled={saving} className="shrink-0 px-4 py-2 bg-black text-white rounded-lg text-xs font-bold uppercase tracking-wider hover:bg-gold hover:text-black transition-colors disabled:opacity-50">
          Mark as checked today
        </button>
      </div>

      <div>
        <div className="flex items-center justify-between mb-3">
          <button type="button" onClick={() => setMonth(shiftMonth(month, -1))} disabled={month <= thisMonth} className="px-3 py-2 rounded-lg text-sm font-bold hover:bg-gray-100 disabled:opacity-30" aria-label="Previous month">←</button>
          <h3 className="font-bold text-black" aria-live="polite">{monthLabel(month)}</h3>
          <button type="button" onClick={() => setMonth(shiftMonth(month, 1))} disabled={month >= shiftMonth(thisMonth, 18)} className="px-3 py-2 rounded-lg text-sm font-bold hover:bg-gray-100 disabled:opacity-30" aria-label="Next month">→</button>
        </div>
        <div className={`grid grid-cols-7 gap-1 sm:gap-1.5 transition-opacity ${loading ? 'opacity-50' : ''}`}>
          {WEEKDAYS.map((d) => <div key={d} className="text-center text-[10px] font-bold text-gray-400 uppercase tracking-wider pb-1" aria-hidden="true">{d}</div>)}
          {Array.from({ length: leadingDays(`${shownMonth}-01`) }, (_, i) => <div key={`blank-${i}`} aria-hidden="true" />)}
          {days.map((day) => {
            const state = stateOf(day);
            const text = { closed: 'Closed', out: 'All out' }[state] || `${day.free} free`;
            const ours = day.booked + day.held;
            const over = !day.closed && day.out + day.booked > day.total;
            const label = `${formatDate(day.date, { weekday: 'short', year: undefined })}: ${text}${day.closed ? '' : ` of ${day.total}`}${day.out ? `, ${day.out} out with the agency` : ''}${day.booked ? `, ${day.booked} booked by us` : ''}${day.held ? `, ${day.held} requested` : ''}${over ? ', more booked than there are' : ''}`;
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
                {!day.closed && (ours > 0 || (day.out > 0 && state !== 'out')) && (
                  <span className="hidden sm:block text-[10px] leading-tight opacity-70">
                    {[day.out && `${day.out} out`, ours && `${ours} Travollet`].filter(Boolean).join(' · ')}
                  </span>
                )}
                {over && <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center" aria-hidden="true">!</span>}
              </button>
            );
          })}
        </div>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 mt-3 text-xs text-gray-500" aria-label="What the colours mean">
          <li className="flex items-center gap-1.5"><span className="w-3 h-3 rounded border border-gray-300 bg-white" aria-hidden="true" /> All {vehicle.total} free</li>
          <li className="flex items-center gap-1.5"><span className="w-3 h-3 rounded border border-yellow-200 bg-yellow-50" aria-hidden="true" /> Some out</li>
          <li className="flex items-center gap-1.5"><span className="w-3 h-3 rounded border border-red-100 bg-red-50" aria-hidden="true" /> All out</li>
          <li className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-gray-900" aria-hidden="true" /> Closed</li>
        </ul>
      </div>

      <div className="border border-gray-200 rounded-xl p-4 sm:p-5 space-y-4">
        <p className="text-sm text-gray-600">Tap the first day, then the last day. Or type the dates:</p>
        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0">
            <label htmlFor={`veh-from-${vehicleId}`} className={LABEL}>First day</label>
            <input id={`veh-from-${vehicleId}`} type="date" min={today} value={from} onChange={(e) => { setFrom(e.target.value); if (!to || to < e.target.value) setTo(e.target.value); setClashes([]); }} className={`date-field ${INPUT}`} />
          </div>
          <div className="min-w-0">
            <label htmlFor={`veh-to-${vehicleId}`} className={LABEL}>Last day</label>
            <input id={`veh-to-${vehicleId}`} type="date" min={from || today} value={to} onChange={(e) => { setTo(e.target.value); setClashes([]); }} className={`date-field ${INPUT}`} />
          </div>
        </div>
        {from && last >= from && (
          <p className="text-sm font-medium text-black">
            {from === last ? formatDate(from, { weekday: 'short' }) : formatDateRange(from, last)} · {plural(length, 'day')}
          </p>
        )}

        <div className="pt-4 border-t border-gray-100 space-y-3">
          <p className="font-bold text-sm text-black">{words.add}</p>
          <p className="text-xs text-gray-500">{words.addHint}</p>
          <div className="grid grid-cols-1 sm:grid-cols-[190px_1fr] gap-3">
            <div>
              <label htmlFor={`veh-count-${vehicleId}`} className={LABEL}>How many are out?</label>
              <select id={`veh-count-${vehicleId}`} value={count} onChange={(e) => setCount(e.target.value)} className={INPUT}>
                {Array.from({ length: vehicle.total }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}{n === vehicle.total && n > 1 ? ' (all)' : ''}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor={`veh-note-${vehicleId}`} className={LABEL}>{words.note}</label>
              <input id={`veh-note-${vehicleId}`} type="text" maxLength={100} value={note} onChange={(e) => setNote(e.target.value)} className={INPUT} />
            </div>
          </div>
          <button type="button" onClick={addBooking} disabled={saving || !from} className="w-full py-3 bg-black text-white rounded-lg text-sm font-bold hover:bg-gray-800 transition-colors disabled:opacity-40">
            {saving ? 'Saving…' : 'Save Booking'}
          </button>
        </div>

        <div className="pt-4 border-t border-gray-100 grid sm:grid-cols-2 gap-3">
          <button type="button" onClick={() => closeDays(true)} disabled={saving || !from} className="py-2.5 border border-gray-300 rounded-lg text-sm font-bold text-black hover:bg-gray-50 transition-colors disabled:opacity-40">
            Close these days (none free)
          </button>
          <button type="button" onClick={() => closeDays(false)} disabled={saving || !from} className="py-2.5 border border-gray-300 rounded-lg text-sm font-bold text-black hover:bg-gray-50 transition-colors disabled:opacity-40">
            Open these days again
          </button>
        </div>

        {clashes.length > 0 && (
          <div className="bg-red-50 border border-red-100 rounded-lg p-4 text-sm text-red-800" role="alert">
            <p className="font-bold mb-2">On these days more are booked than are now left:</p>
            <ul className="space-y-1">
              {clashes.slice(0, 8).map((c) => <li key={c.date}>{formatDate(c.date, { weekday: 'short' })}: {c.booked} booked, {c.open} left</li>)}
              {clashes.length > 8 && <li>…and {plural(clashes.length - 8, 'more day')}</li>}
            </ul>
            <p className="mt-2">Those bookings stay on. {words.clash}</p>
          </div>
        )}
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        <div>
          <h3 className="font-bold text-sm text-black mb-2">{words.theirs} in {monthLabel(shownMonth)}</h3>
          {holds.length === 0 ? <p className="text-xs text-gray-500">None yet.</p> : (
            <ul className="divide-y divide-gray-100 border border-gray-100 rounded-lg">
              {holds.map((hold) => (
                <li key={hold._id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="block font-medium text-black">{hold.from === hold.to ? formatDate(hold.from, { year: undefined }) : formatDateRange(hold.from, hold.to)} · {hold.count} out</span>
                    {hold.note && <span className="block text-xs text-gray-500 break-words">{hold.note}</span>}
                  </span>
                  <button type="button" onClick={() => removeBooking(hold)} disabled={saving} className="shrink-0 px-2 py-2 -my-1 text-xs font-bold text-red-600 hover:underline disabled:opacity-40" aria-label={`Remove the booking from ${formatDate(hold.from)}`}>Remove</button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <h3 className="font-bold text-sm text-black mb-2">{words.ours} in {monthLabel(shownMonth)}</h3>
          {bookings.length === 0 ? <p className="text-xs text-gray-500">None this month.</p> : (
            <ul className="divide-y divide-gray-100 border border-gray-100 rounded-lg">
              {bookings.map((b) => (
                <li key={b._id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="block font-medium text-black">{formatDateRange(b.checkInDate, b.checkOutDate)} · {b.count}</span>
                    <span className="block text-xs text-gray-500">{b.name || 'Customer'} · Ref {b.ref}</span>
                  </span>
                  <span className={`px-2 py-0.5 rounded text-xs font-bold ${b.status === 'booked' ? 'bg-yellow-50 text-yellow-800' : 'bg-green-50 text-green-700'}`}>{STATUS[b.status] || b.status}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};

export default VehicleCalendarEditor;
