import { ChevronLeft, ChevronRight } from 'lucide-react';
import { datesOf, leadingDays } from '../../utils/calendar';
import { monthLabel, shiftMonth } from '../../utils/format';

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

// A month arrow; `control` null keeps its place empty.
const Arrow = ({ back, control }) => {
  const Icon = back ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      onClick={control?.onClick}
      disabled={!control || control.disabled}
      aria-label={back ? 'Previous month' : 'Next month'}
      className={`flex h-9 w-9 items-center justify-center rounded-full border border-gray-200 text-[#153221] transition-colors hover:bg-gray-100 disabled:opacity-30 disabled:hover:bg-transparent ${control ? control.className || '' : 'invisible'}`}
    >
      <Icon className="h-5 w-5" aria-hidden="true" />
    </button>
  );
};

const Month = ({ month, look, onPick, onHover, loading, prev, next, className = '' }) => (
  <div className={`min-w-0 ${className}`}>
    <div className="mb-3 flex items-center justify-between gap-2">
      <Arrow back control={prev} />
      <p className="font-semibold text-black">{monthLabel(month)}</p>
      <Arrow control={next} />
    </div>
    <div className={`grid grid-cols-7 gap-y-1 transition-opacity ${loading ? 'opacity-60' : ''}`} onMouseLeave={() => onHover?.('')}>
      {WEEKDAYS.map((d) => <div key={d} aria-hidden="true" className="pb-1.5 text-center text-[11px] font-semibold uppercase tracking-wider text-gray-400">{d}</div>)}
      {Array.from({ length: leadingDays(`${month}-01`) }, (_, i) => <div key={`blank-${i}`} aria-hidden="true" />)}
      {datesOf(month).map((date) => {
        const day = look(date);
        return (
          <div key={date} className={`flex h-[52px] items-center justify-center ${day.band || ''}`}>
            <button
              type="button"
              disabled={day.disabled}
              onClick={() => onPick(date)}
              onMouseEnter={() => onHover?.(date)}
              aria-label={day.label}
              aria-pressed={day.pressed}
              className={`relative flex h-[52px] w-full max-w-[54px] flex-col items-center justify-center rounded-xl transition-colors disabled:cursor-default ${day.className}`}
            >
              <span className={`text-[15px] font-semibold leading-none ${day.strike ? 'line-through decoration-1' : ''}`}>{Number(date.slice(8))}</span>
              {day.text !== undefined && <span className={`mt-1 h-3 text-[10px] font-medium leading-3 ${day.textClass || ''}`}>{day.text}</span>}
              {day.dot && <span aria-hidden="true" className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#e8833a]" />}
            </button>
          </div>
        );
      })}
    </div>
  </div>
);

// A month of days, two side by side on larger screens. `look(date)` says how a day looks:
// { text, textClass, className, band, dot, strike, disabled, pressed, label }.
// `loading` is [first month, second month].
const CalendarMonths = ({ month, onMonth, minMonth, maxMonth, loading, look, onPick, onHover }) => {
  const back = { disabled: month <= minMonth, onClick: () => onMonth(shiftMonth(month, -1)) };
  const ahead = { disabled: month >= maxMonth, onClick: () => onMonth(shiftMonth(month, 1)) };
  return (
    <div className="grid gap-8 md:grid-cols-2">
      <Month month={month} look={look} onPick={onPick} onHover={onHover} loading={loading[0]} prev={back} next={{ ...ahead, className: 'md:invisible' }} />
      <Month month={shiftMonth(month, 1)} look={look} onPick={onPick} onHover={onHover} loading={loading[1]} prev={null} next={ahead} className="hidden md:block" />
    </div>
  );
};

export default CalendarMonths;
