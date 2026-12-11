import { useState } from 'react';
import CalendarDialog from './CalendarDialog';
import CalendarMonths from './CalendarMonths';
import { leadingDays, seenDay } from '../../utils/calendar';
import { addDaysInput, formatDate, nightsBetween, plural, shiftMonth, todayInput } from '../../utils/format';
import useAsync from '../../utils/useAsync';

const MAX_DAYS = 30;
const MONTHS_AHEAD = 12;

const shortDay = (date) => formatDate(date, { weekday: 'short', year: undefined });

// The pop-up availability calendar of a stay or a bike: tap the first day, then the last.
// A trip cannot run over a full day; the last day itself may be full (guests leave that
// morning). Two months side by side on larger screens.
// - `load([id, month, forCount])` gives { days: [{ date, available, ... }], updatedAt }.
// - `words` is { from, to, unit, full(day), leave } in the item's own words.
// - `describe(day)` says what an open day shows: { text, textClass, dot, label }.
// - `hint(days)` is the line under the prompt once both days are chosen.
const RangeDatePicker = ({ id, forCount, load, from, to, words, describe, title, note, legend, problem, hint, onApply, onClose }) => {
  const today = todayInput();
  const thisMonth = today.slice(0, 7);
  const lastMonth = shiftMonth(thisMonth, MONTHS_AHEAD);
  const lastDay = addDaysInput(`${shiftMonth(lastMonth, 1)}-01`, -1);
  const startValid = Boolean(from && from >= today);
  const [draft, setDraft] = useState(() => ({ from: startValid ? from : '', to: startValid && to > from ? to : '' }));
  const [month, setMonth] = useState(() => {
    const start = (startValid ? from : today).slice(0, 7);
    return start > lastMonth ? lastMonth : start;
  });
  const [preview, setPreview] = useState('');
  const first = useAsync([id, month, forCount], load);
  const next = useAsync([id, shiftMonth(month, 1), forCount], load);

  const known = (date) => seenDay(id, forCount, date);
  const choosingEnd = Boolean(draft.from && !draft.to);

  // The latest last day: the first full day after the start, or the longest trip we take online.
  let limit = '';
  let fullDay = '';
  if (choosingEnd) {
    limit = addDaysInput(draft.from, MAX_DAYS);
    for (let d = addDaysInput(draft.from, 1); d < limit; d = addDaysInput(d, 1)) {
      const info = known(d);
      if (info && !info.available) {
        limit = d;
        fullDay = d;
        break;
      }
    }
  }
  const previewEnd = choosingEnd && preview > draft.from && preview <= limit ? preview : '';
  const rangeEnd = draft.to || previewEnd;

  const look = (date) => {
    const info = known(date);
    const past = date < today;
    const tooFar = date > lastDay;
    const open = info ? info.available : true;
    const isStart = date === draft.from;
    const isEnd = Boolean(rangeEnd) && date === rangeEnd;
    const between = Boolean(draft.from && rangeEnd && date > draft.from && date < rangeEnd);
    const asEnd = choosingEnd && date > draft.from && date <= limit;
    const pastLimit = choosingEnd && date > limit;
    const leaving = asEnd || isEnd;
    const shown = describe(info || {});

    // The band behind the range, rounded where a week starts or ends.
    const weekday = leadingDays(date);
    let band = '';
    if (between) band = `bg-[#e6f0e1] ${weekday === 0 ? 'rounded-l-xl' : ''} ${weekday === 6 ? 'rounded-r-xl' : ''}`;
    else if (isStart && rangeEnd && weekday !== 6) band = 'bg-[linear-gradient(to_right,transparent_50%,#e6f0e1_50%)]';
    else if (isEnd && weekday !== 0) band = 'bg-[linear-gradient(to_left,transparent_50%,#e6f0e1_50%)]';

    let className = 'text-black hover:bg-gray-100';
    let textClass = shown.textClass || 'text-[#5b6b61]';
    let text = (open && info && shown.text) || '';
    if (!open) {
      className = leaving ? 'text-black hover:bg-gray-100' : 'text-[#b5b5b5]';
      textClass = 'text-[#b5b5b5]';
      text = leaving ? '' : 'Full';
    }
    if (pastLimit) {
      className = 'text-[#c9c9c9] hover:bg-gray-100';
      text = '';
    }
    if (past || tooFar) {
      className = 'text-[#d0d0d0]';
      text = '';
    }
    if (between) className = 'text-black hover:bg-[#d5e6cf]';
    if (isStart || isEnd) {
      className = 'bg-[#153221] text-white shadow-md';
      textClass = 'text-white/75';
    }
    if (date === today && !isStart && !isEnd) className += ' ring-1 ring-inset ring-[#153221]/35';

    const parts = [formatDate(date, { weekday: 'long', year: undefined })];
    if (past) parts.push('past');
    else if (tooFar) parts.push('too far ahead');
    else if (asEnd) parts.push(`choose as your ${words.to}`);
    else if (!open) { if (!isEnd) parts.push('full'); }
    else parts.push((info && shown.label) || 'open');
    if (!past && open && shown.dot) parts.push(shown.dot);
    if (isStart) parts.push(`your ${words.from}`);
    if (date === draft.to) parts.push(`your ${words.to}`);

    return {
      band,
      className,
      textClass,
      text,
      disabled: past || tooFar || (!open && !asEnd),
      strike: !open && !leaving && !past && !tooFar,
      dot: !past && open && !asEnd && Boolean(shown.dot),
      pressed: isStart || date === draft.to,
      label: parts.join(', ')
    };
  };

  const pick = (date) => {
    if (choosingEnd && date > draft.from && date <= limit) {
      setDraft({ from: draft.from, to: date });
      setPreview('');
      return;
    }
    setDraft({ from: date, to: '' });
  };

  const length = draft.to ? nightsBetween(draft.from, draft.to) : 0;
  const chosen = Array.from({ length }, (_, i) => known(addDaysInput(draft.from, i)));

  let prompt = `Tap your ${words.from} day.`;
  if (choosingEnd) prompt = fullDay ? `Now tap your ${words.to} day. ${words.full(shortDay(fullDay))}` : `Now tap your ${words.to} day.`;
  if (length) prompt = `${plural(length, words.unit)}: ${shortDay(draft.from)} to ${shortDay(draft.to)}.`;

  return (
    <CalendarDialog
      title={title}
      note={note(first.data?.updatedAt || next.data?.updatedAt)}
      problem={first.error ? problem : ''}
      legend={legend}
      prompt={prompt}
      hint={length ? hint(chosen) : ''}
      canClear={Boolean(draft.from)}
      onClear={() => setDraft({ from: '', to: '' })}
      canFinish={length > 0}
      onDone={() => onApply(draft)}
      onClose={onClose}
    >
      <CalendarMonths month={month} onMonth={setMonth} minMonth={thisMonth} maxMonth={lastMonth} loading={[first.loading, next.loading]} look={look} onPick={pick} onHover={setPreview} />
    </CalendarDialog>
  );
};

export default RangeDatePicker;
