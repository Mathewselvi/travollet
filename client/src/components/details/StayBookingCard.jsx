import { Link } from 'react-router-dom';
import { BedDouble, CalendarDays, Check, PlaneTakeoff, Search, Users, UtensilsCrossed } from 'lucide-react';
import { Availability, DateField, Or, Safe, SelectField } from './BookingFields';
import QuoteBox from './QuoteBox';
import { cardBox, greenButton, outlineButton, textLink } from '../../utils/bookingStyles';
import { daysSince, formatDate, formatMoney, mealLabel, plural, timeAgo } from '../../utils/format';

const TABS = [
  { id: 'check', label: 'Check Availability', icon: CalendarDays },
  { id: 'book', label: 'Book Your Stay', icon: BedDouble }
];

// The booking card beside the stay's photos (under them on phones). "Check Availability" takes the dates (from the
// availability calendar) and the guests; "Book Your Stay" shows what is free for them, the room
// and meals, the exact price and "Request to Book". Nothing is paid online.
const StayBookingCard = ({
  cardRef, tab, onTab, stay, dates, guests, guestOptions, nights, datesReady, onOpenPicker, onGuests, onCheck,
  hasRoomTypes, roomTypeId, onRoom, mealPlan, onMeal, quote, quoteLoading, quoteError, availability, askSimilar,
  inTrip, onAddToTrip, onRequest, holdHours
}) => {
  const switchByKey = (event) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const other = tab === 'check' ? 'book' : 'check';
    onTab(other);
    document.getElementById(`stay-tab-${other}`)?.focus();
  };
  const checked = stay.availabilityUpdatedAt;
  const fresh = daysSince(checked) <= 7;

  return (
    <div ref={cardRef} id="booking-card" className={cardBox}>
      <div role="tablist" aria-label="Your stay" className="grid grid-cols-2 border-b border-gray-200 px-2">
        {TABS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              id={`stay-tab-${item.id}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls="stay-tab-panel"
              tabIndex={active ? 0 : -1}
              onClick={() => onTab(item.id)}
              onKeyDown={switchByKey}
              className={`relative flex items-center justify-center gap-2 px-1 py-4 text-[13px] font-semibold transition-colors sm:text-sm ${active ? 'text-[#153221]' : 'text-gray-400 hover:text-[#153221]'}`}
            >
              <Icon className="hidden h-[18px] w-[18px] shrink-0 sm:block" strokeWidth={1.9} aria-hidden="true" />
              {item.label}
              <span aria-hidden="true" className={`absolute inset-x-3 -bottom-px h-0.5 transition-colors ${active ? 'bg-[#153221]' : 'bg-transparent'}`} />
            </button>
          );
        })}
      </div>

      <div id="stay-tab-panel" role="tabpanel" aria-labelledby={`stay-tab-${tab}`} className="space-y-4 p-5 sm:p-6">
        {tab === 'check' && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <DateField id="stay-check-in" label="Check-in" value={dates.checkIn} onClick={onOpenPicker} />
              <DateField id="stay-check-out" label="Check-out" value={dates.checkOut} onClick={onOpenPicker} />
            </div>
            <SelectField id="stay-guests" label="Guests" icon={Users} value={guests} onChange={(e) => onGuests(Number(e.target.value))}>
              {guestOptions.map((n) => <option key={n} value={n}>{plural(n, 'Guest')}</option>)}
            </SelectField>
            <p className="text-sm text-gray-500">
              From <strong className="font-semibold text-black">{formatMoney(stay.pricePerNight)}</strong> a night · sleeps {stay.maxOccupancy}{stay.totalRooms > 1 ? ' a room' : ''}
            </p>
            <button type="button" onClick={onCheck} className={greenButton}>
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
            <Safe>Your booking is safe &amp; secure</Safe>
          </>
        )}

        {tab === 'book' && !datesReady && (
          <>
            <p className="py-2 text-center text-gray-600">Choose your dates to see the rooms that are free and your exact price.</p>
            <button type="button" onClick={onOpenPicker} className={greenButton}>
              <CalendarDays className="h-5 w-5" strokeWidth={2} aria-hidden="true" /> Choose Dates
            </button>
          </>
        )}

        {tab === 'book' && datesReady && (
          <>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold">{formatDate(dates.checkIn, { year: undefined })} – {formatDate(dates.checkOut)}</p>
                <p className="text-sm text-gray-500">{plural(nights, 'night')} · {plural(guests, 'guest')}</p>
              </div>
              <button type="button" onClick={() => onTab('check')} aria-label="Change dates or guests" className="shrink-0 text-sm font-medium underline underline-offset-4 hover:text-gray-600">Change</button>
            </div>

            {availability && <Availability state={availability} extra={fresh ? `checked ${timeAgo(checked)}` : ''} askLink={askSimilar} />}

            {hasRoomTypes && (
              <SelectField id="stay-room" label="Room" icon={BedDouble} value={roomTypeId} onChange={(e) => onRoom(e.target.value)}>
                {stay.roomTypes.map((r) => <option key={r._id} value={r._id}>{r.name} (sleeps {r.maxOccupancy})</option>)}
              </SelectField>
            )}
            {stay.mealPlans?.length > 0 && (
              <SelectField id="stay-meals" label="Meals" icon={UtensilsCrossed} value={mealPlan} onChange={(e) => onMeal(e.target.value)}>
                <option value="">{stay.breakfastIncluded ? 'Breakfast only (included)' : 'Room only'}</option>
                {stay.mealPlans.map((m) => <option key={m.plan} value={m.plan}>{mealLabel(m.plan)} (+{formatMoney(m.pricePerPerson)} a guest a night)</option>)}
              </SelectField>
            )}

            {!quote && !quoteError && availability?.ok !== false
              ? <p className="animate-pulse text-sm text-gray-500" aria-live="polite">Working out your price…</p>
              : <QuoteBox quote={quote} loading={quoteLoading} error={quoteError} guests={guests} className="" />}

            <button type="button" onClick={onRequest} disabled={Boolean(availability && !availability.ok)} className={greenButton}>
              Request to Book
            </button>
            <Safe>Nothing is paid online. We confirm within {holdHours} hours.</Safe>
            <p className="text-center text-sm">
              {inTrip
                ? <Link to="/customize" className={textLink}>In your trip: continue planning</Link>
                : <button type="button" onClick={onAddToTrip} className={textLink}>Or add it to your trip</button>}
            </p>
          </>
        )}
      </div>
    </div>
  );
};

export default StayBookingCard;
