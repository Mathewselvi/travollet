import { ChevronDown, IndianRupee, Sparkles, Users } from 'lucide-react';
import DateField from '../DateField';
import {
  FIELD_ICON, LINE_BEFORE, LINE_BEFORE_MD, fieldBox, fieldInput, fieldLabel
} from '../searchFieldStyles';
import { addDaysInput, todayInput } from '../../utils/format';
import { MAX_GUESTS, WANTS } from './useFindStay';

const GUEST_OPTIONS = Array.from({ length: MAX_GUESTS }, (_, i) => i + 1);

// The "what matters to you" buttons, in the colours of the home search card.
const WantChips = ({ wants, onToggle, compact }) => (
  <div role="group" aria-label="What matters to you" className={`flex flex-wrap gap-2 ${compact ? '' : 'lg:gap-2.5'}`}>
    {WANTS.map((want) => {
      const { key, label, Icon } = want;
      const on = wants.includes(key);
      return (
        <button
          key={key}
          type="button"
          aria-pressed={on}
          onClick={() => onToggle(key)}
          className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#153221]/40 ${on
            ? 'border-[#153221] bg-[#153221] text-white'
            : 'border-[#e4dfd7] bg-white text-[#1b1f1c] hover:border-[#153221]/50'}`}
        >
          <Icon className={`h-4 w-4 ${on ? 'text-[#f8c96c]' : 'text-[#1b1f1c]'}`} strokeWidth={1.8} aria-hidden="true" />
          {label}
        </button>
      );
    })}
  </div>
);

const SubmitButton = ({ className = '' }) => (
  <button
    type="submit"
    className={`flex h-12 items-center justify-center gap-2.5 rounded-xl bg-[#153221] px-8 text-base font-semibold text-white transition-colors duration-300 hover:bg-[#1f4a31] ${className}`}
  >
    <Sparkles className="h-5 w-5 text-[#f8c96c]" strokeWidth={2} aria-hidden="true" />
    Find my stay
  </button>
);

// Budget, dates, travellers and what matters, in the same fields as the home search card.
// `variant="hero"`: the card in the home banner (one bar of fields on laptops);
// `variant="panel"`: stacked, in the floating panel.
const FindStayForm = ({ finder, idPrefix, variant = 'hero', budgetRef }) => {
  const { form, setField, toggleWant, submit: send, error: problem } = finder;
  const panel = variant === 'panel';
  const checkOutMin = form.checkIn ? addDaysInput(form.checkIn, 1) : todayInput();

  const submit = (event) => {
    event.preventDefault();
    send();
  };

  const budgetField = (extra) => (
    <div className={fieldBox(extra)}>
      <IndianRupee className={FIELD_ICON} strokeWidth={1.7} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <label htmlFor={`${idPrefix}-budget`} className={fieldLabel}>Budget per night</label>
        <input
          ref={budgetRef}
          id={`${idPrefix}-budget`}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="e.g. 5000"
          value={form.budget}
          onChange={(e) => setField('budget', e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
          className={`${fieldInput} placeholder:font-normal placeholder:text-[#6b6d6f]`}
        />
      </div>
    </div>
  );

  const guestsField = (extra) => (
    <div className={fieldBox(extra)}>
      <Users className={FIELD_ICON} strokeWidth={1.7} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <label htmlFor={`${idPrefix}-guests`} className={fieldLabel}>Travellers</label>
        <select
          id={`${idPrefix}-guests`}
          value={form.guests}
          onChange={(e) => setField('guests', e.target.value)}
          className={`${fieldInput} cursor-pointer pr-8`}
        >
          {GUEST_OPTIONS.map((n) => (
            <option key={n} value={n}>{n} Traveller{n > 1 ? 's' : ''}</option>
          ))}
        </select>
      </div>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#1b1f1c] lg:right-5" strokeWidth={2} aria-hidden="true" />
    </div>
  );

  const error = problem && (
    <p role="alert" className="text-sm font-medium text-red-700">{problem}</p>
  );

  if (panel) {
    return (
      <form onSubmit={submit} aria-label="Find my stay" className="space-y-3">
        <div className="grid grid-cols-2 gap-y-1 rounded-2xl bg-[#faf6f1] p-2.5">
          {budgetField('col-span-2 lg:px-2.5')}
          <DateField id={`${idPrefix}-checkin`} label="Check-in" value={form.checkIn} min={todayInput()} onChange={(v) => setField('checkIn', v)} required={false} extra="lg:px-2.5" />
          <DateField id={`${idPrefix}-checkout`} label="Check-out" value={form.checkOut} min={checkOutMin} onChange={(v) => setField('checkOut', v)} required={false} extra={`lg:px-2.5 ${LINE_BEFORE}`} />
          {guestsField('col-span-2 lg:px-2.5')}
        </div>
        <div>
          <p className="mb-2 text-[13px] font-medium text-[#202322]">What matters to you?</p>
          <WantChips wants={form.wants} onToggle={toggleWant} compact />
        </div>
        {error}
        <SubmitButton className="w-full" />
      </form>
    );
  }

  return (
    <form
      onSubmit={submit}
      aria-label="Find my stay"
      className="w-full rounded-[22px] bg-[#faf6f1] p-4 text-left shadow-[0_24px_60px_-18px_rgba(0,0,0,0.55)] lg:rounded-2xl lg:p-2"
    >
      <div className="grid grid-cols-2 gap-y-1.5 md:grid-cols-4 lg:flex lg:items-center">
        {budgetField('col-span-2 md:col-span-1 lg:flex-1')}
        <DateField id={`${idPrefix}-checkin`} label="Check-in" value={form.checkIn} min={todayInput()} onChange={(v) => setField('checkIn', v)} required={false} extra={`lg:flex-1 ${LINE_BEFORE_MD}`} />
        <DateField id={`${idPrefix}-checkout`} label="Check-out" value={form.checkOut} min={checkOutMin} onChange={(v) => setField('checkOut', v)} required={false} extra={`lg:flex-1 ${LINE_BEFORE}`} />
        {guestsField(`col-span-2 md:col-span-1 lg:flex-1 ${LINE_BEFORE_MD}`)}
      </div>
      <div className="mt-3 flex flex-col gap-3 border-t border-[#e4dfd7] px-1 pt-3 lg:mt-2 lg:flex-row lg:items-center lg:justify-between lg:gap-4 lg:px-3 lg:pb-1">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:gap-4">
          <p className="text-[13px] font-medium text-[#202322] lg:sr-only">What matters to you?</p>
          <WantChips wants={form.wants} onToggle={toggleWant} />
        </div>
        <SubmitButton className="w-full lg:h-[52px] lg:w-auto lg:shrink-0 lg:rounded-full lg:px-10" />
      </div>
      {error && <div className="px-1 pt-3 lg:px-3">{error}</div>}
    </form>
  );
};

export default FindStayForm;
