import { Link } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import ItemCard from '../ItemCard';
import { datedNote } from '../../utils/datedNote';
import { datesQuery } from '../../utils/guestDates';
import { formatMoney, plural } from '../../utils/format';

const datesOf = (sent) => (sent?.checkIn ? { checkIn: sent.checkIn, checkOut: sent.checkOut, guests: sent.guests } : null);

// The price line for one pick: for the chosen dates, or per night for the group without dates.
const priceLine = (item, sent) => {
  const dates = datesOf(sent);
  if (dates && item.quote) return datedNote('stay', item, dates);
  return `${formatMoney(item.nightlyForGroup)} a night for ${plural(sent.guests, 'guest')}${item.roomsNeeded > 1 ? ` · ${plural(item.roomsNeeded, 'room')}` : ''}`;
};

// Why this stay, under its price: the AI's (or our) reason.
const Reason = ({ item, byAi }) => (
  <span className="mt-2 flex gap-2 rounded-lg bg-[#f7f2ec] px-3 py-2 text-[13px] font-normal leading-snug text-[#1d3a29]">
    <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#b8860b]" strokeWidth={2} aria-hidden="true" />
    <span>
      <span className="sr-only">{byAi ? 'Why our AI picked it: ' : 'Why it fits: '}</span>
      {item.reason}
    </span>
  </span>
);

// Nothing fits: say why, and offer the lowest budget that would work.
export const NoMatch = ({ result, onBudget }) => (
  <div className="rounded-2xl border border-[#e4dfd7] bg-white p-8 text-center">
    <p className="font-semibold text-[#0e1f15]">
      {result.freeStays ? `No stay fits ${formatMoney(result.budget)} a night for your group.` : 'No stay is free for your group on these dates.'}
    </p>
    <p className="mt-1 text-sm text-gray-600">
      {result.freeStays && result.lowestNightly
        ? `The best price we have is ${formatMoney(result.lowestNightly)} a night.`
        : 'Try other dates, or message us and our team will find you one.'}
    </p>
    <div className="mt-4 flex flex-wrap justify-center gap-3">
      {result.freeStays > 0 && result.lowestNightly > 0 && (
        <button type="button" onClick={() => onBudget(result.lowestNightly)} className="rounded-full bg-[#153221] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1f4a31]">
          Search with {formatMoney(result.lowestNightly)}
        </button>
      )}
      <Link to="/contact" className="rounded-full border border-[#153221] px-5 py-2.5 text-sm font-semibold text-[#153221] transition-colors hover:bg-[#153221] hover:text-white">
        Ask our team
      </Link>
    </div>
  </div>
);

// The picks as the site's own stay cards, with a "Best match" / "Pick 2" tag and the reason.
export const PickCards = ({ result, sent }) => {
  const query = datesQuery(datesOf(sent));
  return (
    <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-3">
      {result.picks.map((item, index) => (
        <div key={item._id} className="relative">
          <span className="absolute -top-3 left-5 z-10 rounded-full bg-[#153221] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white shadow-sm">
            {index === 0 ? 'Best match' : `Pick ${index + 1}`}
          </span>
          <ItemCard
            item={item}
            type="stay"
            query={query}
            note={(
              <>
                <span className="block">{priceLine(item, sent)}</span>
                <Reason item={item} byAi={result.byAi} />
              </>
            )}
          />
        </div>
      ))}
    </div>
  );
};

// Grey cards while the picks are on their way.
export const PickSkeletons = () => (
  <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
    {[0, 1, 2].map((i) => (
      <div key={i} className={`overflow-hidden rounded-xl border border-gray-100 bg-white ${i ? 'hidden md:block' : ''} ${i === 2 ? 'md:hidden lg:block' : ''}`}>
        <div className="h-56 animate-pulse bg-gray-200" />
        <div className="space-y-3 p-6">
          <div className="h-5 w-2/3 animate-pulse rounded bg-gray-200" />
          <div className="h-4 w-1/2 animate-pulse rounded bg-gray-100" />
          <div className="h-12 animate-pulse rounded bg-[#f7f2ec]" />
        </div>
      </div>
    ))}
  </div>
);
