import { Link } from 'react-router-dom';
import { Check, Clock, PlaneTakeoff, Search, Users } from 'lucide-react';
import { Availability, DateField, Or, Safe, SelectField } from './BookingFields';
import QuoteBox from './QuoteBox';
import { activityPrice } from '../../utils/activityInfo';
import { cardBox, greenButton, outlineButton, textLink } from '../../utils/bookingStyles';
import { plural, slotText } from '../../utils/format';

// The booking card of an experience: the day (from the pop-up calendar), the group, the start
// time and shared or private; then what is free, the exact price and "Request to Book".
// Nothing is paid online.
const ActivityBookingCard = ({
  cardRef, activity, date, time, dayEntry, guests, guestOptions, canChoosePrivate, isPrivate,
  onOpenPicker, onTime, onGuests, onPrivate, availability, askSimilar, quote, quoteLoading, quoteError,
  inTrip, onAddToTrip, onRemove, onRequest, holdHours
}) => {
  const price = activityPrice(activity, isPrivate);
  const slots = date ? dayEntry?.slots || activity.slots || [] : [];
  const bigGroup = isPrivate && activity.privateGroupSize && guests > activity.privateGroupSize;

  return (
    <div ref={cardRef} id="booking-card" className={cardBox}>
      <div className="space-y-4 p-5 sm:p-6">
        {canChoosePrivate ? (
          <div role="group" aria-label="Shared or private" className="grid grid-cols-2 gap-3">
            {[false, true].map((value) => {
              const own = activityPrice(activity, value);
              const active = isPrivate === value;
              return (
                <button
                  key={String(value)}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onPrivate(value)}
                  className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors ${active ? 'border-[#153221] ring-1 ring-inset ring-[#153221]' : 'border-gray-200 hover:border-gray-400'}`}
                >
                  <span className="block text-xs text-gray-500">{value ? 'Private trip' : 'Shared trip'}</span>
                  <span className="block font-bold text-black">{own.amount}</span>
                  <span className="block text-xs text-gray-500">{own.unit}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="text-gray-500"><strong className="text-2xl font-bold text-black">{price.amount}</strong> {price.unit}</p>
        )}

        <div className="grid grid-cols-2 gap-3">
          <DateField id="activity-day" label="Day" value={date} onClick={onOpenPicker} />
          <SelectField id="activity-guests" label="Travellers" icon={Users} half value={guests} onChange={(e) => onGuests(Number(e.target.value))}>
            {guestOptions.map((n) => <option key={n} value={n}>{plural(n, 'person', 'people')}</option>)}
          </SelectField>
        </div>
        {slots.length > 0 && (
          <SelectField id="activity-time" label="Start time" icon={Clock} value={time} onChange={(e) => onTime(e.target.value)}>
            {slots.map((slot) => <option key={slot.time} value={slot.time} disabled={slot.available === false}>{slotText(slot)}{slot.available === false ? ' (full)' : ''}</option>)}
          </SelectField>
        )}
        {bigGroup && <p className="text-sm text-gray-500">One private trip takes {activity.privateGroupSize} people, so your group gets {Math.ceil(guests / activity.privateGroupSize)}.</p>}

        {!date ? (
          <>
            <button type="button" onClick={onOpenPicker} className={greenButton}>
              <Search className="h-5 w-5" strokeWidth={2.2} aria-hidden="true" /> Check Availability
            </button>
            <Or />
            {inTrip ? (
              <Link to="/customize" className={outlineButton}>
                <Check className="h-5 w-5 text-green-600" strokeWidth={2.2} aria-hidden="true" /> In Your Trip: Continue
              </Link>
            ) : (
              <button type="button" onClick={onAddToTrip} className={outlineButton}>
                <PlaneTakeoff className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" /> Add to Your Trip
              </button>
            )}
          </>
        ) : (
          <>
            {availability && <Availability state={availability} askLink={askSimilar} />}
            {!quote && !quoteError && availability?.ok !== false
              ? <p className="animate-pulse text-sm text-gray-500" aria-live="polite">Working out your price…</p>
              : <QuoteBox quote={quote} loading={quoteLoading} error={quoteError} kind="activity" guests={guests} className="" />}
            <button type="button" onClick={onRequest} disabled={availability?.ok === false} className={greenButton}>
              Request to Book
            </button>
          </>
        )}

        <Safe>Nothing is paid online. We confirm within {holdHours} hours.</Safe>
        {date && !inTrip && (
          <p className="text-center text-sm"><button type="button" onClick={onAddToTrip} className={textLink}>Or add it to your trip</button></p>
        )}
        {inTrip && (
          <p className="flex flex-wrap justify-center gap-x-5 gap-y-1 text-center text-sm">
            {date && <Link to="/customize" className={textLink}>In your trip: continue</Link>}
            <button type="button" onClick={onRemove} className="text-gray-500 underline underline-offset-4 hover:text-black">Remove from trip</button>
          </p>
        )}
      </div>
    </div>
  );
};

export default ActivityBookingCard;
