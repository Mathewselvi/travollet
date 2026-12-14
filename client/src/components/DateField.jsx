import { Calendar } from 'lucide-react';
import { FIELD_ICON, fieldBox, fieldInput, fieldLabel } from './searchFieldStyles';

// A date in the home search card's style: the icon, then the label above the value.
const DateField = ({ id, label, value, min, onChange, extra = '', required = true }) => (
  <div className={fieldBox(extra)}>
    <Calendar className={FIELD_ICON} strokeWidth={1.7} aria-hidden="true" />
    <div className="min-w-0 flex-1">
      <label htmlFor={id} className={fieldLabel}>{label}</label>
      <div className="relative">
        <input
          id={id}
          type="date"
          min={min}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`peer date-field ${fieldInput} ${value ? '' : 'date-empty'}`}
          required={required}
        />
        {!value && (
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 flex items-center text-[15px] text-[#6b6d6f] peer-focus:hidden lg:text-[#1b1b1b]">
            dd/mm/yyyy
          </span>
        )}
      </div>
    </div>
  </div>
);

export default DateField;
