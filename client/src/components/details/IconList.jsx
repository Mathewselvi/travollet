import { useState } from 'react';

// Short lists show in full; longer ones show a few and a button for the rest.
const SHORT = 8;
const FIRST = 6;

// A titled list with an icon each (amenities, highlights, features): [{ name, icon }].
const IconList = ({ id, title, items }) => {
  const [all, setAll] = useState(false);
  if (!items.length) return null;
  const long = items.length > SHORT;
  const shown = long && !all ? items.slice(0, FIRST) : items;
  return (
    <section aria-labelledby={id}>
      <h3 id={id} className="text-2xl font-serif font-bold mb-6 text-black">{title}</h3>
      <ul className="grid grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-3">
        {shown.map(({ name, icon }) => {
          const Icon = icon;
          return (
            <li key={name} className="flex min-w-0 items-center gap-3 text-gray-700">
              <Icon className="h-5 w-5 shrink-0 text-[#153221]" strokeWidth={1.6} aria-hidden="true" />
              <span className="min-w-0 break-words">{name}</span>
            </li>
          );
        })}
      </ul>
      {long && (
        <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className="mt-6 h-11 rounded-xl border border-gray-200 px-5 text-sm font-semibold text-black transition-colors hover:border-black">
          {all ? 'Show less' : `Show all ${items.length}`}
        </button>
      )}
    </section>
  );
};

export default IconList;
