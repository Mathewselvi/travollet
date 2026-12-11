import { useState } from 'react';
import CalendarDialog from './CalendarDialog';
import CalendarMonths from './CalendarMonths';
import { loadActivityMonth } from '../../utils/activityInfo';
import { addDaysInput, formatDate, plural, shiftMonth, slotText, todayInput } from '../../utils/format';
import useAsync from '../../utils/useAsync';

const MONTHS_AHEAD = 12;
const FEW = 10;

// The calendar of an experience: places left each day for the group. Tap the day, then the
// start time when there is more than one. Opens on the chosen day, or the trip's first day.
const ActivityDatePicker = ({ activity, guests, isPrivate, date, time, tripStart, onApply, onClose }) => {
  const today = todayInput();
  const thisMonth = today.slice(0, 7);
  const lastMonth = shiftMonth(thisMonth, MONTHS_AHEAD);
  const lastDay = addDaysInput(`${shiftMonth(lastMonth, 1)}-01`, -1);
  const [draft, setDraft] = useState(() => (date && date >= today ? { date, time, entry: null } : { date: '', time: '', entry: null }));
  const [month, setMonth] = useState(() => {
    const start = ([date, tripStart].find((d) => d && d >= today) || today).slice(0, 7);
    return start > lastMonth ? lastMonth : start;
  });
  const first = useAsync([activity._id, month, guests, Boolean(isPrivate)], loadActivityMonth);
  const next = useAsync([activity._id, shiftMonth(month, 1), guests, Boolean(isPrivate)], loadActivityMonth);
  const days = [...(first.data?.days || []), ...(next.data?.days || [])];
  const entryOf = (day) => days.find((d) => d.date === day);

  // The chosen day's start times, even when its month is no longer on screen.
  const chosen = draft.date ? entryOf(draft.date) || draft.entry : null;
  const slots = draft.date ? chosen?.slots || activity.slots || [] : [];

  const pick = (day) => {
    const entry = entryOf(day) || null;
    const free = (entry?.slots || activity.slots || []).filter((s) => s.available !== false);
    const kept = free.find((s) => s.time === draft.time) || free[0];
    setDraft({ date: day, time: kept?.time || '', entry });
  };

  const look = (day) => {
    const info = entryOf(day);
    const past = day < today;
    const tooFar = day > lastDay;
    const open = info ? info.available : true;
    const selected = day === draft.date;
    const off = past || tooFar;
    const few = !off && open && !isPrivate && info && info.left <= FEW;

    let className = 'text-black hover:bg-gray-100';
    let text = few ? `${info.left} left` : undefined;
    let textClass = 'text-[#b7791f]';
    if (!off && !open) {
      className = 'text-[#b5b5b5]';
      textClass = 'text-[#b5b5b5]';
      text = info.closed ? 'Closed' : 'Full';
    }
    if (off) className = 'text-[#d0d0d0]';
    if (selected) {
      className = 'bg-[#153221] text-white shadow-md';
      textClass = 'text-white/75';
    }
    if (day === today && !selected) className += ' ring-1 ring-inset ring-[#153221]/35';

    const parts = [formatDate(day, { weekday: 'long', year: undefined })];
    if (past) parts.push('past');
    else if (tooFar) parts.push('too far ahead');
    else if (!open) parts.push(info.closed ? `closed (${info.closed})` : 'full');
    else parts.push(few ? `${plural(info.left, 'place')} left` : 'open');
    if (selected) parts.push('your day');
    return { className, text, textClass, disabled: off || (!open && !selected), strike: !off && !open && !selected, pressed: selected, label: parts.join(', ') };
  };

  const picked = slots.find((s) => s.time === draft.time);

  return (
    <CalendarDialog
      title="Choose Your Day"
      note={`Places for ${plural(guests, 'person', 'people')}${isPrivate ? ', on a private trip' : ''}.`}
      problem={first.error ? 'We could not load the places left just now. You can still choose your day: we check it for you.' : ''}
      legend={(
        <>
          <li className="flex items-center gap-1.5"><span aria-hidden="true" className="h-3 w-3 rounded bg-[#153221]" />Your day</li>
          <li className="flex items-center gap-1.5"><span aria-hidden="true" className="font-semibold text-[#b7791f]">3 left</span>Few places left</li>
          <li className="flex items-center gap-1.5"><span aria-hidden="true" className="text-gray-400 line-through">12</span>Full or closed</li>
        </>
      )}
      extra={slots.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Start time">
          {slots.map((slot) => {
            const active = slot.time === draft.time;
            return (
              <button
                key={slot.time}
                type="button"
                disabled={slot.available === false}
                aria-pressed={active}
                onClick={() => setDraft((prev) => ({ ...prev, time: slot.time }))}
                className={`h-10 rounded-xl border px-4 text-sm font-medium transition-colors disabled:opacity-40 ${active ? 'border-[#153221] bg-[#153221] text-white' : 'border-gray-200 bg-white text-black hover:border-black disabled:hover:border-gray-200'}`}
              >
                {slotText(slot)}{slot.available === false ? ' (full)' : ''}
              </button>
            );
          })}
        </div>
      )}
      prompt={draft.date
        ? `${formatDate(draft.date, { weekday: 'long' })}${picked ? `, ${slotText(picked)}` : ''}.`
        : 'Tap the day you want to go.'}
      canClear={Boolean(draft.date)}
      onClear={() => setDraft({ date: '', time: '', entry: null })}
      canFinish={Boolean(draft.date) && (!slots.length || Boolean(draft.time))}
      onDone={() => onApply({ date: draft.date, time: draft.time })}
      onClose={onClose}
    >
      <CalendarMonths month={month} onMonth={setMonth} minMonth={thisMonth} maxMonth={lastMonth} loading={[first.loading, next.loading]} look={look} onPick={pick} />
    </CalendarDialog>
  );
};

export default ActivityDatePicker;
