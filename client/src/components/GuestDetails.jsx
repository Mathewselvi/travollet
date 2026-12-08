import { Link } from 'react-router-dom';

// Name, phone and optional email for visitors who send a request without an account. Uses the
// label and field classes of the form it sits in, so it matches that page.
const GuestDetails = ({ value, onChange, idPrefix, labelClass, fieldClass, hintClass = 'text-sm text-gray-400 mt-2', loginState, className = 'space-y-6' }) => {
  const set = (changes) => onChange({ ...value, ...changes });
  return (
    <div className={className}>
      <div>
        <label htmlFor={`${idPrefix}-name`} className={labelClass}>Your name</label>
        <input
          id={`${idPrefix}-name`}
          autoComplete="name"
          maxLength={80}
          value={value.name}
          onChange={(e) => set({ name: e.target.value })}
          className={fieldClass}
        />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-phone`} className={labelClass}>Phone / WhatsApp</label>
        <input
          id={`${idPrefix}-phone`}
          type="tel"
          autoComplete="tel"
          placeholder="98470 12345"
          value={value.phone}
          onChange={(e) => set({ phone: e.target.value })}
          className={fieldClass}
        />
        <p className={hintClass}>So we can confirm your trip with you.</p>
      </div>
      <div>
        <label htmlFor={`${idPrefix}-email`} className={labelClass}>
          Email <span className="normal-case font-normal text-gray-400">(optional)</span>
        </label>
        <input
          id={`${idPrefix}-email`}
          type="email"
          autoComplete="email"
          maxLength={254}
          value={value.email}
          onChange={(e) => set({ email: e.target.value })}
          className={fieldClass}
        />
        <p className={hintClass}>For your booking details by email.</p>
      </div>
      <p className="text-sm text-gray-500">
        No account needed. Have one?{' '}
        <Link to="/login" state={loginState} className="text-black font-bold border-b border-black hover:text-gold hover:border-gold transition-colors">Log in</Link>
        {' '}to see this trip in My Journeys.
      </p>
    </div>
  );
};

export default GuestDetails;
