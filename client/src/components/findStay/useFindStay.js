import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Heart, Leaf, Mountain, Users, Waves } from 'lucide-react';
import { knownDates } from '../../utils/guestDates';
import { nightsBetween, todayInput } from '../../utils/format';
import { useTrip } from '../../context/hooks';
import { trackSearch } from '../../utils/analytics';

// What guests can tap in "Find my stay" (the server knows the same keys).
export const WANTS = [
  { key: 'pool', label: 'Pool', Icon: Waves },
  { key: 'mountain_view', label: 'Mountain view', Icon: Mountain },
  { key: 'family', label: 'Family', Icon: Users },
  { key: 'couple', label: 'Couple', Icon: Heart },
  { key: 'quiet', label: 'Quiet', Icon: Leaf }
];
const WANT_KEYS = WANTS.map((want) => want.key);

export const MAX_GUESTS = 20;
const MIN_BUDGET = 500;
const MAX_NIGHTS = 30;

// A search lives in the Stays page's address, so it can be reloaded and shared:
// /stays?budget=5000&guests=2&checkIn=…&checkOut=…&wants=pool,mountain_view
export const searchFromAddress = (params) => {
  const budget = Math.round(Number(params.get('budget')));
  if (!(budget >= MIN_BUDGET)) return null;
  const guests = Math.min(MAX_GUESTS, Math.max(1, Math.floor(Number(params.get('guests'))) || 2));
  const wants = String(params.get('wants') || '').split(',').filter((key) => WANT_KEYS.includes(key));
  const checkIn = params.get('checkIn') || '';
  const checkOut = params.get('checkOut') || '';
  const dated = checkIn && checkOut && checkIn >= todayInput() && checkOut > checkIn;
  return { budget, guests, wants, ...(dated ? { checkIn, checkOut } : {}) };
};

export const addressFor = (search) => `/stays?${new URLSearchParams({
  budget: String(search.budget),
  guests: String(search.guests),
  ...(search.checkIn ? { checkIn: search.checkIn, checkOut: search.checkOut } : {}),
  ...(search.wants.length ? { wants: search.wants.join(',') } : {})
})}`;

// The last search in this tab, so every Find my stay box opens with it.
let lastForm = null;

// The Find my stay form: { form, setField, toggleWant, submit, error }. Submitting opens the
// Stays page with the AI's picks at the top. `start` (a search) fills the form, as on the Stays page.
const useFindStay = ({ start, onDone } = {}) => {
  const { trip } = useTrip();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [form, setForm] = useState(() => {
    if (start) {
      return {
        budget: String(start.budget), guests: String(start.guests), checkIn: start.checkIn || '', checkOut: start.checkOut || '', wants: start.wants
      };
    }
    if (lastForm) return lastForm;
    const dates = knownDates(trip);
    return {
      budget: '',
      guests: String(Math.min(MAX_GUESTS, dates?.guests || 2)),
      checkIn: dates?.checkIn || '',
      checkOut: dates?.checkOut || '',
      wants: []
    };
  });

  const setField = useCallback((name, value) => setForm((current) => {
    const next = { ...current, [name]: value };
    if (name === 'checkIn' && value && (!current.checkOut || current.checkOut <= value)) {
      const day = new Date(`${value}T00:00:00Z`);
      day.setUTCDate(day.getUTCDate() + 2);
      next.checkOut = day.toISOString().slice(0, 10);
    }
    return next;
  }), []);

  const toggleWant = useCallback((key) => setForm((current) => ({
    ...current,
    wants: current.wants.includes(key) ? current.wants.filter((k) => k !== key) : [...current.wants, key]
  })), []);

  // A problem with the form, in words for the guest, or '' when it can be sent.
  const problem = (values) => {
    const budget = Number(values.budget);
    if (!budget) return 'Please enter your budget per night.';
    if (budget < MIN_BUDGET) return `Please enter a budget of at least ₹${MIN_BUDGET} per night.`;
    if (values.checkIn || values.checkOut) {
      if (!values.checkIn || !values.checkOut) return 'Please choose both dates, or leave both empty.';
      if (values.checkIn < todayInput()) return 'Please choose a check-in date from today onwards.';
      if (values.checkOut <= values.checkIn) return 'Check-out must be after check-in.';
      if (nightsBetween(values.checkIn, values.checkOut) > MAX_NIGHTS) return `For stays longer than ${MAX_NIGHTS} nights, please message us.`;
    }
    return '';
  };

  const submit = () => {
    const found = problem(form);
    setError(found);
    if (found) return;
    lastForm = form;
    trackSearch({ searchType: 'find-my-stay', query: `budget:${form.budget} guests:${form.guests}` });
    navigate(addressFor({
      budget: Math.round(Number(form.budget)),
      guests: Number(form.guests) || 2,
      wants: form.wants,
      ...(form.checkIn && form.checkOut ? { checkIn: form.checkIn, checkOut: form.checkOut } : {})
    }));
    if (onDone) onDone();
  };

  return { form, setField, toggleWant, submit, error };
};

export default useFindStay;
