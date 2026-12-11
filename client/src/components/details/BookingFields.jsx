import { useState } from 'react';
import { CalendarDays, Check, ChevronDown, CircleAlert, ShieldCheck } from 'lucide-react';
import { fieldBox } from '../../utils/bookingStyles';
import { formatDate } from '../../utils/format';

// The parts shared by the booking cards of the stay, experience and bike pages.

export const DateField = ({ id, label, value, onClick }) => (
  <button id={id} type="button" onClick={onClick} aria-haspopup="dialog" className={`${fieldBox} cursor-pointer`}>
    <CalendarDays className="hidden h-5 w-5 shrink-0 text-[#1d3a29] sm:block" strokeWidth={1.7} aria-hidden="true" />
    <span className="min-w-0 flex-1">
      {/* On phones the icon sits beside the label, so the whole date fits under it. */}
      <span className="flex items-center gap-1.5 text-xs leading-tight text-gray-500">
        <CalendarDays className="h-3.5 w-3.5 shrink-0 text-[#1d3a29] sm:hidden" aria-hidden="true" />{label}
      </span>
      <span className={`block truncate text-base font-medium leading-7 md:text-[15px] ${value ? 'text-black' : 'text-gray-400'}`}>
        {value ? formatDate(value) : 'Select date'}
      </span>
    </span>
  </button>
);

// `half` is for a field that shares its row: on phones the icon sits beside the label.
export const SelectField = ({ id, label, icon, value, onChange, half = false, children }) => {
  const Icon = icon;
  return (
    <div className={fieldBox}>
      <Icon className={`hidden h-5 w-5 shrink-0 text-[#1d3a29] ${half ? 'sm:block' : 'min-[360px]:block'}`} strokeWidth={1.7} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="flex items-center gap-1.5 text-xs leading-tight text-gray-500">
          {half && <Icon className="h-3.5 w-3.5 shrink-0 text-[#1d3a29] sm:hidden" aria-hidden="true" />}{label}
        </label>
        {/* 16px text on phones: smaller text makes iPhones zoom into the field. */}
        <select id={id} value={value} onChange={onChange} className="bare-field block h-7 w-full cursor-pointer appearance-none truncate border-0 p-0 pr-7 text-base font-medium text-[#141414] focus:outline-none md:text-[15px]">{children}</select>
      </div>
      <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#1d3a29]" strokeWidth={2} aria-hidden="true" />
    </div>
  );
};

// The dates (or day) and group the visitor already chose, in two lines, instead of asking again.
// "Change" brings up the fields (`children`).
export const Chosen = ({ title, detail, label, children }) => {
  const [changing, setChanging] = useState(false);
  return (
    <div className="rounded-xl border border-gray-200 px-3.5 py-3">
      <div className="flex items-center gap-3">
        <CalendarDays className="hidden h-5 w-5 shrink-0 text-[#1d3a29] sm:block" strokeWidth={1.7} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold leading-snug">{title}</p>
          <p className="text-sm text-gray-500">{detail}</p>
        </div>
        <button type="button" onClick={() => setChanging(!changing)} aria-expanded={changing} aria-label={changing ? 'Done changing' : label} className="shrink-0 py-2 text-sm font-medium underline underline-offset-4 hover:text-gray-600">
          {changing ? 'Done' : 'Change'}
        </button>
      </div>
      {changing && <div className="mt-3 grid gap-3 sm:grid-cols-2">{children}</div>}
    </div>
  );
};

// Whether it is free, in one line: `state` is { ok, text }. When it is not, a link to ask us.
export const Availability = ({ state, extra, askLink }) => (
  <p role="status" className={`flex items-start gap-2 text-sm font-medium ${state.ok ? 'text-green-700' : 'text-red-600'}`}>
    {state.ok
      ? <Check className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2.5} aria-hidden="true" />
      : <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
    <span>
      {state.text}
      {state.ok && extra && <span className="font-normal text-gray-500"> · {extra}</span>}
      {!state.ok && askLink && <> <a href={askLink} target="_blank" rel="noopener noreferrer" className="text-black underline">Ask us for something similar</a></>}
    </span>
  </p>
);

export const Or = () => (
  <div className="flex items-center gap-3 text-xs font-medium uppercase tracking-[0.2em] text-gray-400">
    <span aria-hidden="true" className="h-px flex-1 bg-gray-200" />
    or
    <span aria-hidden="true" className="h-px flex-1 bg-gray-200" />
  </div>
);

export const Safe = ({ children }) => (
  <p className="flex items-center justify-center gap-2 text-center text-xs text-gray-500">
    <ShieldCheck className="h-4 w-4 shrink-0 text-[#153221]" strokeWidth={2} aria-hidden="true" /> {children}
  </p>
);
