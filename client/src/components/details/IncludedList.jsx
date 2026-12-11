import { Check, X } from 'lucide-react';

const Column = ({ icon, className, label, items }) => {
  const Icon = icon;
  return (
    <ul className="space-y-3" aria-label={label}>
      {items.map((item) => (
        <li key={item} className="flex items-start gap-3 text-gray-700">
          <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${className}`} strokeWidth={2} aria-hidden="true" />
          <span className="min-w-0 break-words">{item}</span>
        </li>
      ))}
    </ul>
  );
};

// What the price covers, and what it does not.
const IncludedList = ({ included, notIncluded }) => (included.length || notIncluded.length ? (
  <section aria-labelledby="included-title">
    <h3 id="included-title" className="text-2xl font-serif font-bold mb-6 text-black">{included.length ? "What's Included" : 'Not Included'}</h3>
    <div className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
      {included.length > 0 && <Column icon={Check} className="text-green-700" label="Included" items={included} />}
      {notIncluded.length > 0 && <Column icon={X} className="text-gray-400" label="Not included" items={notIncluded} />}
    </div>
  </section>
) : null);

export default IncludedList;
