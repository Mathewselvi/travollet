import { useState } from 'react';
import { addDaysInput, nightsBetween, todayInput } from '../utils/format';
import { toast } from '../utils/toast';

const MAX_NIGHTS = 30;
const boxClass = 'w-full py-3 bg-white border border-gray-200 rounded-lg text-base text-black focus:outline-none focus:border-black transition-colors';
const fieldClass = `${boxClass} px-3`;
// Two dates share a row, so on phones they need the room.
const dateClass = `date-field ${boxClass} px-2 sm:px-3`;
const labelClass = 'block text-xs font-bold uppercase tracking-wider text-gray-500 mb-1';

// Dates and travellers for a list page, so every card shows the price and what is free for
// them. Give it a `key` of the current values so it starts from them.
const DateBar = ({ idPrefix, checkIn = '', checkOut = '', guests = 2, onSearch, onClear, fromLabel = 'Check-in', toLabel = 'Check-out', guestsLabel = 'Guests' }) => {
  const [form, setForm] = useState({ checkIn, checkOut, guests: String(guests) });
  const today = todayInput();
  const set = (changes) => setForm((prev) => ({ ...prev, ...changes }));

  const submit = (event) => {
    event.preventDefault();
    if (!form.checkIn || form.checkIn < today) return toast.error('Please choose a first day from today onwards.');
    if (!form.checkOut || form.checkOut <= form.checkIn) return toast.error(`${toLabel} must be after ${fromLabel.toLowerCase()}.`);
    if (nightsBetween(form.checkIn, form.checkOut) > MAX_NIGHTS) return toast.error(`For more than ${MAX_NIGHTS} nights, message us for a custom quote.`);
    onSearch({ checkIn: form.checkIn, checkOut: form.checkOut, guests: Number(form.guests) || 2 });
    return undefined;
  };

  return (
    <form onSubmit={submit} className="w-full">
      <div className="grid grid-cols-2 md:grid-cols-[1fr_1fr_110px_auto] gap-3 items-end">
        <div className="min-w-0">
          <label htmlFor={`${idPrefix}-from`} className={labelClass}>{fromLabel}</label>
          <input id={`${idPrefix}-from`} type="date" min={today} value={form.checkIn} onChange={(e) => set({ checkIn: e.target.value, checkOut: form.checkOut && form.checkOut > e.target.value ? form.checkOut : addDaysInput(e.target.value, 1) })} className={dateClass} />
        </div>
        <div className="min-w-0">
          <label htmlFor={`${idPrefix}-to`} className={labelClass}>{toLabel}</label>
          <input id={`${idPrefix}-to`} type="date" min={form.checkIn ? addDaysInput(form.checkIn, 1) : today} value={form.checkOut} onChange={(e) => set({ checkOut: e.target.value })} className={dateClass} />
        </div>
        <div className="min-w-0 col-span-2 md:col-span-1">
          <label htmlFor={`${idPrefix}-guests`} className={labelClass}>{guestsLabel}</label>
          <select id={`${idPrefix}-guests`} value={form.guests} onChange={(e) => set({ guests: e.target.value })} className={fieldClass}>
            {Array.from({ length: Math.max(20, guests) }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
        <button type="submit" className="btn-unified col-span-2 md:col-span-1 whitespace-nowrap text-center">
          {checkIn ? 'Update' : 'Check Dates'}
        </button>
      </div>
      {checkIn && onClear && (
        <button type="button" onClick={onClear} className="mt-3 text-sm text-gray-500 underline hover:text-black">Clear dates</button>
      )}
    </form>
  );
};

export default DateBar;
