import { formatDate, formatMoney, mealLabel, plural } from '../../utils/format';
import { WHOLE_NAME, isWholeBooking } from '../../utils/stayRooms';

const Line = ({ label, value }) => (
  <div className="flex justify-between gap-4">
    <span className="text-gray-600">{label}</span>
    <span className="font-medium text-black">{formatMoney(value)}</span>
  </div>
);

// When the rest of the price is paid.
const REST = { stay: 'at check-in', activity: 'before the day', vehicle: 'when you get the keys' };

// The price for the chosen dates, rooms and guests, worked out by the server exactly as the
// request will be: night by night (weekends and festivals cost more), extra beds, meals, and the advance
// that holds it once we confirm.
const QuoteBox = ({ quote, loading, error, kind = 'stay', guests = 1, className = 'mb-6' }) => {
  if (error) return <p className={`text-sm text-red-600 font-bold ${className}`} role="alert">{error}</p>;
  if (!quote) return null;
  const { pricing, breakdown = {}, advance } = quote;
  const nights = breakdown.nights || [];
  const activities = breakdown.activities || [];
  const varies = nights.some((n) => n.label);
  const bedsTotal = breakdown.bedsTotal || 0;

  return (
    <div className={`space-y-2 text-sm ${className} transition-opacity ${loading ? 'opacity-50' : ''}`} aria-live="polite">
      {kind === 'stay' && nights.length > 0 && (
        <details className="group" open={varies}>
          <summary className="flex justify-between gap-4 cursor-pointer list-none">
            <span className="text-gray-600 underline decoration-dotted underline-offset-4">
              {isWholeBooking(quote)
                ? `${WHOLE_NAME} × ${plural(nights.length, 'night')}`
                : `${plural(quote.numberOfRooms || 1, 'room')} × ${plural(nights.length, 'night')}${quote.roomTypeName ? ` · ${quote.roomTypeName}` : ''}`}
            </span>
            <span className="font-medium text-black">{formatMoney(pricing.stayTotal - bedsTotal)}</span>
          </summary>
          <ul className="mt-2 space-y-1 pl-3 border-l-2 border-gray-100 text-gray-500">
            {nights.map((n) => (
              <li key={n.date} className="flex justify-between gap-4">
                <span>{formatDate(n.date, { weekday: 'short', year: undefined })}{n.label ? ` · ${n.label}` : ''}</span>
                <span>{formatMoney(n.price)}<span className="sr-only"> per room</span></span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {kind === 'stay' && quote.extraBeds > 0 && <Line label={`${plural(quote.extraBeds, 'extra bed')} × ${plural(nights.length, 'night')}`} value={bedsTotal} />}
      {pricing.mealsTotal > 0 && <Line label={`Meals: ${mealLabel(quote.mealPlan)}`} value={pricing.mealsTotal} />}
      {kind === 'activity' && activities.map((a) => (
        <Line key={`${a.sightseeing}-${a.date}`} label={a.private ? `Private trip${a.groups > 1 ? ` × ${a.groups}` : ''}` : `${plural(guests, 'person', 'people')}`} value={a.price} />
      ))}
      {kind === 'vehicle' && pricing.transportationTotal > 0 && (
        <Line label={`${quote.vehicleCount > 1 ? `${quote.vehicleCount} × ` : ''}${plural(quote.numberOfNights || 1, 'day')}`} value={pricing.transportationTotal} />
      )}
      <div className="flex justify-between gap-4 pt-3 mt-1 border-t border-gray-100">
        <span className="font-bold text-black">Total</span>
        <span className="text-2xl font-bold text-black">{loading ? '…' : formatMoney(pricing.grandTotal)}</span>
      </div>
      {advance > 0 && (
        <p className="text-xs text-gray-500 leading-relaxed">
          Nothing to pay now. Once we confirm, an advance of <strong className="text-black">{formatMoney(advance)}</strong> holds it;
          {' '}the rest is paid {REST[kind]}.
        </p>
      )}
    </div>
  );
};

export default QuoteBox;
