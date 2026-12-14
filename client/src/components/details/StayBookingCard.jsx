import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BedDouble, CalendarDays, Check, PlaneTakeoff, Search, Users, UtensilsCrossed } from 'lucide-react';
import { Availability, Chosen, DateField, Or, Safe, SelectField } from './BookingFields';
import QuoteBox from './QuoteBox';
import { cardBox, greenButton, outlineButton, textLink } from '../../utils/bookingStyles';
import { daysSince, formatDateRange, formatMoney, mealLabel, plural, timeAgo } from '../../utils/format';
import { wholeOf } from '../../utils/stayRooms';

const TABS = [
  { id: 'check', label: 'Check Availability', icon: CalendarDays },
  { id: 'book', label: 'Book Your Stay', icon: BedDouble }
];

// "From ₹3,000 a night · sleeps 3 a room · full property for up to 25", or for a place rented
// only whole, "₹12,000 a night · full property for up to 25 guests".
const PriceLine = ({ stay }) => {
  const whole = wholeOf(stay);
  const rooms = (stay.roomTypes || []).filter((room) => !room.whole);
  if (whole && !rooms.length) {
    return <><strong className="font-semibold text-black">{formatMoney(whole.pricePerNight)}</strong> a night · full property for up to {whole.maxOccupancy} guests</>;
  }
  return (
    <>
      From <strong className="font-semibold text-black">{formatMoney(stay.pricePerNight)}</strong> a night · sleeps {stay.maxOccupancy}{stay.totalRooms > 1 ? ' a room' : ''}
      {whole && <> · full property for up to {whole.maxOccupancy}</>}
    </>
  );
};

// For a visitor without dates: "Check Availability" takes them (from the availability calendar)
// and the guests.
const AskDates = ({ stay, dateFields, guestField, onOpenPicker, inTrip, onAddToTrip }) => {
  const [tab, setTab] = useState('check');
  const switchByKey = (event) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const other = tab === 'check' ? 'book' : 'check';
    setTab(other);
    document.getElementById(`stay-tab-${other}`)?.focus();
  };

  return (
    <>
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
              onClick={() => setTab(item.id)}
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
        {tab === 'check' ? (
          <>
            <div className="grid grid-cols-2 gap-3">{dateFields}</div>
            {guestField}
            <p className="text-sm text-gray-500">
              <PriceLine stay={stay} />
            </p>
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
            <Safe>Your booking is safe &amp; secure</Safe>
          </>
        ) : (
          <>
            <p className="py-2 text-center text-gray-600">Choose your dates to see the rooms that are free and your exact price.</p>
            <button type="button" onClick={onOpenPicker} className={greenButton}>
              <CalendarDays className="h-5 w-5" strokeWidth={2} aria-hidden="true" /> Choose Dates
            </button>
          </>
        )}
      </div>
    </>
  );
};

// The booking card beside the stay's photos (under them on phones). Once the dates are known
// (from the Stays page, the search or the calendar here) it never asks for them: it shows what
// is free for them, the room and meals, the exact price and "Request to Book". Nothing is paid
// online.
const StayBookingCard = ({
  cardRef, stay, dates, guests, guestOptions, nights, datesReady, onOpenPicker, onGuests,
  rooms, roomTypeId, onRoom, mealPlan, onMeal, quote, quoteLoading, quoteError, availability, askSimilar, othersLink,
  inTrip, onAddToTrip, onRequest, holdHours
}) => {
  const checked = stay.availabilityUpdatedAt;
  const fresh = daysSince(checked) <= 7;
  const dateFields = (
    <>
      <DateField id="stay-check-in" label="Check-in" value={dates.checkIn} onClick={onOpenPicker} />
      <DateField id="stay-check-out" label="Check-out" value={dates.checkOut} onClick={onOpenPicker} />
    </>
  );
  const guestField = (
    <SelectField id="stay-guests" label="Guests" icon={Users} value={guests} onChange={(e) => onGuests(Number(e.target.value))}>
      {guestOptions.map((n) => <option key={n} value={n}>{plural(n, 'Guest')}</option>)}
    </SelectField>
  );

  return (
    <div ref={cardRef} id="booking-card" className={cardBox}>
      {!datesReady ? (
        <AskDates stay={stay} dateFields={dateFields} guestField={guestField} onOpenPicker={onOpenPicker} inTrip={inTrip} onAddToTrip={onAddToTrip} />
      ) : (
        <>
          <h2 className="flex items-center gap-2.5 border-b border-gray-200 px-5 py-4 font-semibold text-[#153221] sm:px-6">
            <BedDouble className="h-5 w-5 shrink-0" strokeWidth={1.9} aria-hidden="true" /> Book Your Stay
          </h2>
          <div className="space-y-4 p-5 sm:p-6">
            <Chosen
              key={`${dates.checkIn}|${dates.checkOut}`}
              title={formatDateRange(dates.checkIn, dates.checkOut)}
              detail={`${plural(nights, 'night')} · ${plural(guests, 'guest')}`}
              label="Change dates or guests"
            >
              {dateFields}
              <div className="sm:col-span-2">{guestField}</div>
            </Chosen>

            {availability && <Availability state={availability} extra={fresh ? `checked ${timeAgo(checked)}` : ''} askLink={askSimilar} />}
            {availability?.ok === false && (
              <p className="text-sm"><Link to={othersLink} className={textLink}>See the stays that are free on your dates</Link></p>
            )}

            {rooms.length > 0 && (
              <SelectField id="stay-room" label="Room" icon={BedDouble} value={roomTypeId} onChange={(e) => onRoom(e.target.value)}>
                {rooms.map((r) => <option key={r._id} value={r._id}>{r.name} ({r.whole ? `up to ${r.maxOccupancy} guests` : `sleeps ${r.maxOccupancy}`})</option>)}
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
            <Or />
            {inTrip ? (
              <Link to="/customize" className={outlineButton}>
                <Check className="h-5 w-5 text-green-600" strokeWidth={2.2} aria-hidden="true" /> In Your Trip: Continue
              </Link>
            ) : (
              <button type="button" onClick={onAddToTrip} disabled={Boolean(availability && !availability.ok)} className={`${outlineButton} disabled:cursor-not-allowed disabled:opacity-40`}>
                <PlaneTakeoff className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" /> Add to Your Trip
              </button>
            )}
            <p className="text-center text-xs leading-relaxed text-gray-500">
              Add to Your Trip: keep this stay, add sightseeing, a bike or cab and airport pickup, and send us one request for everything.
            </p>
          </div>
        </>
      )}
    </div>
  );
};

export default StayBookingCard;
