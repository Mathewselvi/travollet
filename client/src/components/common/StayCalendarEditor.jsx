import { useEffect, useState } from 'react';
import { CalendarCheck, ChevronLeft, ChevronRight, Minus, Plus, X } from 'lucide-react';
import { adminAPI, ownerAPI } from '../../utils/api';
import { toast } from '../../utils/toast';
import useAsync from '../../utils/useAsync';
import { daysInRange, formatDate, formatDateRange, monthLabel, plural, shiftMonth, timeAgo, todayInput } from '../../utils/format';

// The stay's calendar, made simple (like Airbnb's): one month, each night says "Open", "2 left",
// "Full" or "Blocked". Tap a night, or two nights for a range, and a small panel opens: switch
// the nights between Open and Blocked, and set how many rooms of each type we may sell. The team
// (admin panel) and the stay's owner (owner portal) use the same calendar.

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
const STATUS = { booked: 'Request', confirmed: 'Confirmed', completed: 'Stayed' };
const GREEN = '#153221';
// Blocked nights are striped grey, as on Airbnb.
const STRIPES = { backgroundImage: 'repeating-linear-gradient(135deg, #f3f4f6 0 6px, #e5e7eb 6px 8px)' };

// Monday-first position of the month's first day.
const leadingBlanks = (month) => (new Date(`${month}-01T00:00:00Z`).getUTCDay() + 6) % 7;

// One night, all room types together. The full property is counted on its own: when it is
// booked the night says "Whole"; a place rented only whole says Open, Whole or Blocked.
const nightOf = (day) => {
  const whole = day.units.find((u) => u.whole);
  const rooms = day.units.filter((u) => !u.whole);
  const wholeTaken = Boolean(whole && whole.booked + whole.held > 0);
  if (!rooms.length) {
    let state = 'open';
    if (day.closed || !whole || whole.open === 0) state = 'blocked';
    else if (wholeTaken) state = 'whole';
    return { state, text: { blocked: 'Blocked', whole: 'Whole', open: 'Open' }[state], free: whole?.free || 0, total: 1, booked: wholeTaken ? 1 : 0, wholeTaken };
  }
  const total = rooms.reduce((sum, u) => sum + u.total, 0);
  const free = rooms.reduce((sum, u) => sum + u.free, 0);
  const booked = rooms.reduce((sum, u) => sum + u.booked + u.held, 0);
  const blocked = day.closed || rooms.every((u) => u.open === 0);
  let state = 'open';
  if (blocked) state = 'blocked';
  else if (wholeTaken) state = 'whole';
  else if (free === 0) state = 'full';
  else if (free < total) state = 'some';
  const text = { blocked: 'Blocked', whole: 'Whole', full: 'Full', some: `${free} left`, open: 'Open' }[state];
  return { state, text, free, total, booked, wholeTaken };
};

// The rooms of one type we may sell on the chosen nights: the same on all of them, or `total`.
const startingRooms = (days, unit) => {
  const counts = new Set(days.filter((d) => !d.closed).map((d) => (d.units.find((u) => String(u.id) === String(unit.id)) || d.units[0]).open));
  return counts.size === 1 ? [...counts][0] : unit.totalRooms;
};

const Stepper = ({ label, value, max, onChange, id }) => (
  <div className="flex items-center justify-between gap-3 py-3">
    <div className="min-w-0">
      <p id={id} className="font-medium text-black">{label}</p>
      <p className="text-xs text-gray-500">{value === 0 ? 'None sold: this room type is closed' : `${value} of ${plural(max, 'room')} open`}</p>
    </div>
    <div className="flex shrink-0 items-center gap-3" role="group" aria-labelledby={id}>
      <button type="button" onClick={() => onChange(Math.max(0, value - 1))} disabled={value <= 0} aria-label={`One room less: ${label}`} className="grid h-9 w-9 place-items-center rounded-full border border-gray-300 text-black transition-colors hover:border-black disabled:opacity-30">
        <Minus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
      </button>
      <span className="w-6 text-center text-lg font-semibold text-black" aria-live="polite">{value}</span>
      <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={`One room more: ${label}`} className="grid h-9 w-9 place-items-center rounded-full border border-gray-300 text-black transition-colors hover:border-black disabled:opacity-30">
        <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
      </button>
    </div>
  </div>
);

// Whether the full property may be booked on the chosen nights (only when every room is free).
const WholeSwitch = ({ on, onChange }) => (
  <div className="flex items-center justify-between gap-3 py-3">
    <div className="min-w-0">
      <p id="whole-switch-label" className="font-medium text-black">Full property</p>
      <p className="text-xs text-gray-500">{on ? 'One group can book the whole place, when every room is free' : 'Not rented whole on these nights'}</p>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-labelledby="whole-switch-label"
      onClick={() => onChange(on ? 0 : 1)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? 'bg-[#153221]' : 'bg-gray-300'}`}
    >
      <span aria-hidden="true" className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? 'left-6' : 'left-1'}`} />
    </button>
  </div>
);

// The panel for the chosen nights: Open / Blocked, rooms per type, Save.
const NightsPanel = ({ range, days, units, saving, onSave, onClose }) => {
  const hasRoomTypes = units.length > 0 && units[0].id !== null;
  const nights = daysInRange(range.from, range.to).length;
  const allBlocked = days.length > 0 && days.every((d) => nightOf(d).state === 'blocked');
  const booked = days.reduce((sum, d) => sum + (nightOf(d).wholeTaken ? 0 : nightOf(d).booked), 0);
  const wholeBooked = days.some((d) => nightOf(d).wholeTaken);
  const starting = Object.fromEntries(units.map((u) => [String(u.id), startingRooms(days, u)]));
  const [mode, setMode] = useState(allBlocked ? 'blocked' : 'open');
  const [rooms, setRooms] = useState(starting);

  const save = () => onSave({ mode, rooms, starting, allBlocked, anyBlocked: days.some((d) => d.closed) });

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-lg font-semibold text-black">{range.from === range.to ? formatDate(range.from, { weekday: 'short' }) : formatDateRange(range.from, range.to)}</p>
          <p className="text-sm text-gray-500">{plural(nights, 'night')}</p>
        </div>
        <button type="button" onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-black" aria-label="Close without saving">
          <X className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
        </button>
      </div>

      <div className="grid grid-cols-2 rounded-xl bg-gray-100 p-1" role="radiogroup" aria-label="These nights are">
        {[['open', 'Open'], ['blocked', 'Blocked']].map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={mode === value}
            onClick={() => setMode(value)}
            className={`rounded-lg py-2.5 text-sm font-semibold transition-colors ${mode === value ? 'bg-white text-black shadow-sm' : 'text-gray-500 hover:text-black'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="-mt-2 text-sm text-gray-600">
        {mode === 'blocked'
          ? 'Guests can’t book these nights. Use it when you are full with your own guests, or closed.'
          : 'Guests can book these nights. Lower the rooms if some are taken by your own guests or under repair.'}
      </p>

      {mode === 'open' && (
        <div className="divide-y divide-gray-100 border-y border-gray-100">
          {units.map((u, i) => (u.whole ? (
            <WholeSwitch
              key={String(u.id)}
              on={rooms[String(u.id)] > 0}
              onChange={(value) => setRooms((current) => ({ ...current, [String(u.id)]: value }))}
            />
          ) : (
            <Stepper
              key={String(u.id)}
              id={`rooms-label-${i}`}
              label={hasRoomTypes ? u.name : 'Rooms'}
              value={rooms[String(u.id)]}
              max={u.totalRooms}
              onChange={(value) => setRooms((current) => ({ ...current, [String(u.id)]: value }))}
            />
          )))}
        </div>
      )}

      {booked > 0 && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Guests already have {plural(booked, 'room')} on these nights. Their bookings stay on whatever you choose here.
        </p>
      )}
      {wholeBooked && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          A group has the full property booked on {days.length > 1 ? 'some of these nights' : 'this night'}. Their booking stays on whatever you choose here.
        </p>
      )}

      <button
        type="button"
        onClick={save}
        disabled={saving}
        className="flex h-12 w-full items-center justify-center rounded-xl bg-[#153221] text-base font-semibold text-white transition-colors hover:bg-[#1f4a31] disabled:opacity-60"
      >
        {saving ? 'Saving…' : 'Save'}
      </button>
    </div>
  );
};

const StayCalendarEditor = ({ stayId, audience = 'admin', onChanged }) => {
  const calls = CALLS[audience];
  const today = todayInput();
  const thisMonth = today.slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const { data, loading, error, reload } = useAsync(stayId ? [stayId, month] : null, calls.load);
  const [range, setRange] = useState(null); // { from, to } nights, both included
  const [sheetOpen, setSheetOpen] = useState(false); // phones: the panel, over the calendar
  const [saving, setSaving] = useState(false);
  const [clashes, setClashes] = useState([]);
  const [checkedNow, setCheckedNow] = useState(null);

  // On phones the bar (and then the panel) sits at the bottom: keep the chat buttons out of its way.
  useEffect(() => {
    if (!range || !window.matchMedia('(max-width: 1023.98px)').matches) return undefined;
    document.body.dataset.modal = 'open';
    return () => { delete document.body.dataset.modal; };
  }, [range]);

  if (error && !data) {
    return (
      <div className="py-10 text-center">
        <p className="mb-4 text-gray-600">The calendar could not be loaded.</p>
        <button type="button" onClick={reload} className="rounded-lg border border-gray-300 px-5 py-2 text-sm font-bold hover:bg-gray-50">Try again</button>
      </div>
    );
  }
  if (!data) return <div className="py-16 text-center text-sm text-gray-400" role="status">Loading the calendar…</div>;

  const units = data.stay?.rooms || [];
  const updatedAt = checkedNow || data.stay?.availabilityUpdatedAt || data.availabilityUpdatedAt;
  const updatedBy = checkedNow ? audience : data.stay?.availabilityUpdatedBy;
  const shownMonth = data.month || month;
  const days = data.days || [];
  const inRange = (date) => Boolean(range) && date >= range.from && date <= range.to;
  const chosenDays = days.filter((d) => inRange(d.date));

  // Tap a night: it is chosen. Tap a later night: the nights in between too. Tap again: start over.
  const tap = (date) => {
    setClashes([]);
    setSheetOpen(false);
    if (range && range.from === range.to && date === range.from) return setRange(null);
    if (range && range.from === range.to && date > range.from) return setRange({ from: range.from, to: date });
    return setRange({ from: date, to: date });
  };

  const send = async (change) => {
    const { data: result } = await calls.change(stayId, { from: range.from, to: range.to, ...change });
    return result;
  };

  const save = async ({ mode, rooms, starting, allBlocked, anyBlocked }) => {
    const changes = [];
    if (mode === 'blocked') {
      if (!allBlocked) changes.push({ close: true });
    } else {
      if (anyBlocked) changes.push({ close: false });
      for (const unit of units) {
        const key = String(unit.id);
        if (rooms[key] !== starting[key] || allBlocked) {
          changes.push({ roomType: unit.id ?? undefined, rooms: rooms[key] === unit.totalRooms ? null : rooms[key] });
        }
      }
    }
    if (!changes.length) {
      toast.success('Nothing to change: these nights are already like that.');
      setRange(null);
      setSheetOpen(false);
      return;
    }
    setSaving(true);
    try {
      let found = [];
      for (const change of changes) {
        const result = await send(change);
        found = [...found, ...(result.clashes || [])];
      }
      setClashes(found);
      toast.success(found.length ? 'Saved. Some nights already have confirmed guests: their bookings stay on.' : 'Calendar saved');
      setCheckedNow(new Date().toISOString());
      setRange(null);
      setSheetOpen(false);
      reload();
      onChanged?.();
    } catch (err) {
      toast.error(err);
    } finally {
      setSaving(false);
    }
  };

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

  const panel = range && (
    <NightsPanel
      key={`${range.from}|${range.to}|${shownMonth}`}
      range={range}
      days={chosenDays}
      units={units}
      saving={saving}
      onSave={save}
      onClose={() => { setRange(null); setSheetOpen(false); }}
    />
  );

  return (
    <div className={`space-y-6 ${range ? 'pb-24 lg:pb-0' : ''}`}>
      <div className="flex flex-col gap-3 rounded-xl border border-gray-100 bg-gray-50 p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-gray-600">
          {updatedAt
            ? <>Last updated <strong className="text-black">{timeAgo(updatedAt)}</strong>{updatedBy ? ` by ${updatedBy === audience ? 'you' : updatedBy === 'owner' ? 'the owner' : 'the Travollet team'}` : ''}. Guests see this, so check it every week.</>
            : 'Not checked yet. Guests see when the calendar was last checked.'}
        </p>
        <button
          type="button"
          onClick={confirm}
          disabled={saving}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full border border-[#153221] px-4 py-2 text-sm font-semibold text-[#153221] transition-colors hover:bg-[#153221] hover:text-white disabled:opacity-50"
        >
          <CalendarCheck className="h-4 w-4" strokeWidth={2} aria-hidden="true" /> My calendar is up to date
        </button>
      </div>

      <div className="lg:flex lg:items-start lg:gap-8">
        <div className="min-w-0 flex-1">
          <p className="mb-4 text-sm text-gray-600">Tap a date to block it or change the rooms. Tap two dates to change all the nights in between.</p>
          <div className="mb-4 flex items-center justify-between">
            <button type="button" onClick={() => setMonth(shiftMonth(month, -1))} disabled={month <= thisMonth} className="grid h-10 w-10 place-items-center rounded-full border border-gray-200 text-black transition-colors hover:border-black disabled:opacity-30" aria-label="Previous month">
              <ChevronLeft className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
            </button>
            <h3 className="text-lg font-semibold text-black" aria-live="polite">{monthLabel(month)}</h3>
            <button type="button" onClick={() => setMonth(shiftMonth(month, 1))} disabled={month >= shiftMonth(thisMonth, 18)} className="grid h-10 w-10 place-items-center rounded-full border border-gray-200 text-black transition-colors hover:border-black disabled:opacity-30" aria-label="Next month">
              <ChevronRight className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
            </button>
          </div>

          <div className={`grid grid-cols-7 gap-1 transition-opacity sm:gap-1.5 ${loading ? 'opacity-50' : ''}`}>
            {WEEKDAYS.map((d) => <div key={d} className="pb-1 text-center text-xs font-medium text-gray-500" aria-hidden="true">{d}</div>)}
            {Array.from({ length: leadingBlanks(shownMonth) }, (_, i) => <div key={`blank-${i}`} aria-hidden="true" />)}
            {days.map((day) => {
              const night = nightOf(day);
              const chosen = inRange(day.date);
              const edge = chosen && (day.date === range.from || day.date === range.to);
              let look = 'border-gray-200 bg-white text-black hover:border-black';
              if (night.state === 'full' || night.state === 'whole') look = 'border-gray-200 bg-gray-100 text-gray-700 hover:border-black';
              if (night.state === 'blocked') look = 'border-gray-200 text-gray-500 hover:border-black';
              if (chosen) look = edge ? 'border-transparent text-white' : 'border-transparent text-black';
              const label = `${formatDate(day.date, { weekday: 'long', year: undefined })}: ${night.wholeTaken ? 'booked as a full property' : `${night.text}${night.booked ? `, ${plural(night.booked, 'room')} booked` : ''}`}`;
              return (
                <button
                  key={day.date}
                  type="button"
                  data-date={day.date}
                  disabled={day.past}
                  onClick={() => tap(day.date)}
                  aria-pressed={chosen}
                  aria-label={label}
                  title={label}
                  className={`flex aspect-square min-h-[46px] flex-col justify-between rounded-xl border p-1.5 text-left transition-colors sm:aspect-auto sm:min-h-[76px] sm:p-2 ${day.past ? 'cursor-not-allowed border-transparent text-gray-300' : `cursor-pointer ${look}`}`}
                  style={day.past ? undefined : {
                    ...(night.state === 'blocked' && !chosen ? STRIPES : {}),
                    ...(chosen ? { backgroundColor: edge ? GREEN : '#e3ebe6' } : {})
                  }}
                >
                  <span className={`text-sm font-semibold leading-none sm:text-base ${night.state === 'blocked' && !chosen && !day.past ? 'line-through' : ''} ${day.date === today ? 'underline underline-offset-4' : ''}`}>
                    {Number(day.date.slice(8, 10))}
                  </span>
                  {!day.past && (
                    <span className={`text-[10px] font-medium leading-tight sm:text-xs ${!chosen && night.state === 'open' ? 'text-green-700' : ''} ${!chosen && night.state === 'some' ? 'text-amber-700' : ''}`}>
                      {night.text}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-gray-600" aria-label="What the dates show">
            <li className="flex items-center gap-1.5"><span className="h-3.5 w-3.5 rounded border border-gray-300 bg-white" aria-hidden="true" /> <span className="font-medium text-green-700">Open</span>: all rooms free</li>
            <li className="flex items-center gap-1.5"><span className="h-3.5 w-3.5 rounded border border-gray-300 bg-white" aria-hidden="true" /> <span className="font-medium text-amber-700">2 left</span>: some rooms booked</li>
            <li className="flex items-center gap-1.5"><span className="h-3.5 w-3.5 rounded border border-gray-200 bg-gray-100" aria-hidden="true" /> Full</li>
            {units.some((u) => u.whole) && <li className="flex items-center gap-1.5"><span className="h-3.5 w-3.5 rounded border border-gray-200 bg-gray-100" aria-hidden="true" /> Whole: booked as a full property</li>}
            <li className="flex items-center gap-1.5"><span className="h-3.5 w-3.5 rounded border border-gray-200" style={STRIPES} aria-hidden="true" /> Blocked: guests can&apos;t book</li>
          </ul>

          {clashes.length > 0 && (
            <div className="mt-5 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-800" role="alert">
              <p className="mb-2 font-semibold">These nights have more confirmed rooms than are now open:</p>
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

        {/* Laptops: the panel beside the month. Phones: it slides up from the bottom. */}
        <aside className="hidden w-80 shrink-0 rounded-2xl border border-gray-200 p-5 lg:sticky lg:top-28 lg:block">
          {panel || (
            <div className="py-6 text-center text-sm text-gray-500">
              <CalendarCheck className="mx-auto mb-3 h-8 w-8 text-gray-300" strokeWidth={1.5} aria-hidden="true" />
              Tap a date in the calendar to open or block it, or to change how many rooms we may sell.
            </div>
          )}
        </aside>
      </div>

      {/* Phones: the chosen nights in a bar at the bottom (more dates can still be tapped), and
          the panel once they tap Change. */}
      {range && !sheetOpen && (
        <div className="fixed inset-x-0 bottom-0 z-[10000] border-t border-gray-200 bg-white px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] shadow-[0_-8px_24px_-12px_rgba(0,0,0,0.25)] lg:hidden">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate font-semibold text-black">{range.from === range.to ? formatDate(range.from, { weekday: 'short', year: undefined }) : formatDateRange(range.from, range.to)}</p>
              <p className="text-xs text-gray-500">{range.from === range.to ? 'Tap another date to add more nights' : plural(daysInRange(range.from, range.to).length, 'night')}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button type="button" onClick={() => setRange(null)} className="px-2 py-2 text-sm font-medium text-gray-600 underline underline-offset-4">Clear</button>
              <button type="button" onClick={() => setSheetOpen(true)} className="rounded-xl bg-[#153221] px-5 py-2.5 text-sm font-semibold text-white">Change</button>
            </div>
          </div>
        </div>
      )}
      {range && sheetOpen && (
        <div className="fixed inset-0 z-[10000] flex items-end bg-black/30 lg:hidden" onClick={() => setSheetOpen(false)}>
          <div
            role="dialog"
            aria-label="Change these nights"
            className="max-h-[85svh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shadow-2xl animate-fade-in-up"
            onClick={(event) => event.stopPropagation()}
            data-lenis-prevent
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-gray-300" aria-hidden="true" />
            {panel}
          </div>
        </div>
      )}

      {audience === 'admin' && (
        <div>
          <h3 className="mb-2 text-sm font-bold text-black">Bookings and requests in {monthLabel(shownMonth)}</h3>
          {(data.bookings || []).length === 0 ? <p className="text-xs italic text-gray-400">None this month.</p> : (
            <ul className="divide-y divide-gray-100 rounded-lg border border-gray-100">
              {data.bookings.map((b) => (
                <li key={b._id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                  <span className="font-medium text-black">{b.name || 'Guest'}</span>
                  <span className="text-gray-600">{formatDateRange(b.checkInDate, b.checkOutDate)} · {b.rooms}</span>
                  <span className={`rounded px-2 py-0.5 text-xs font-bold ${b.status === 'booked' ? 'bg-yellow-50 text-yellow-800' : 'bg-green-50 text-green-700'}`}>{STATUS[b.status] || b.status}</span>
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
