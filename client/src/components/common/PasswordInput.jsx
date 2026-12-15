import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

// A password box with an eye button to show or hide what was typed, so mistakes can be seen
// before saving. Takes the same props as an <input> (id, value, onChange, className…).
const PasswordInput = ({ className = '', ...input }) => {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <input {...input} type={shown ? 'text' : 'password'} className={`${className} pr-12`} />
      <button
        type="button"
        onClick={() => setShown((value) => !value)}
        aria-label={shown ? 'Hide password' : 'Show password'}
        aria-pressed={shown}
        aria-controls={input.id}
        title={shown ? 'Hide password' : 'Show password'}
        className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-lg text-gray-500 transition-colors hover:text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-black/30"
      >
        {shown
          ? <EyeOff className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
          : <Eye className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />}
      </button>
    </div>
  );
};

export default PasswordInput;
