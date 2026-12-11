import { Link } from 'react-router-dom';
import { Bike, Car, Check, PlaneTakeoff, Search, Users } from 'lucide-react';
import { Availability, Chosen, DateField, Or, Safe, SelectField } from './BookingFields';
import QuoteBox from './QuoteBox';
import { cardBox, greenButton, outlineButton, textLink } from '../../utils/bookingStyles';
import { formatDateRange, formatMoney, nightsBetween, plural } from '../../utils/format';
import { isCab, vehicleWords } from '../../utils/vehicleInfo';

// The booking card of a bike, scooty or cab: pickup and return (from the pop-up calendar), the
// riders and how many; then what is free, the exact price and "Request to Book". Dates the
// visitor already chose are not asked again. Nothing is paid online.
const VehicleBookingCard = ({
  cardRef, vehicle, dates, datesReady, guests, guestOptions, count, countOptions, onOpenPicker, onGuests, onCount,
  availability, askSimilar, othersLink, quote, quoteLoading, quoteError, inTrip, onAddToTrip, onRequest, holdHours
}) => {
  const seats = vehicle.seats || (isCab(vehicle) ? 0 : 2);
  const needed = seats ? Math.ceil(guests / seats) : 1;
  const dateFields = (
    <>
      <DateField id="vehicle-pickup" label="Pickup" value={dates.checkIn} onClick={onOpenPicker} />
      <DateField id="vehicle-return" label="Return" value={dates.checkOut} onClick={onOpenPicker} />
    </>
  );
  const guestField = (half) => (
    <SelectField id="vehicle-guests" label={isCab(vehicle) ? 'Travellers' : 'Riders'} icon={Users} half={half} value={guests} onChange={(e) => onGuests(Number(e.target.value))}>
      {guestOptions.map((n) => <option key={n} value={n}>{plural(n, 'person', 'people')}</option>)}
    </SelectField>
  );
  const countField = (half) => (
    <SelectField id="vehicle-count" label="How many" icon={isCab(vehicle) ? Car : Bike} half={half} value={count} onChange={(e) => onCount(Number(e.target.value))}>
      {countOptions.map((n) => <option key={n} value={n}>{vehicleWords(vehicle, n)}</option>)}
    </SelectField>
  );

  return (
    <div ref={cardRef} id="booking-card" className={cardBox}>
      <div className="space-y-4 p-5 sm:p-6">
        <p className="text-gray-500"><strong className="text-2xl font-bold text-black">{formatMoney(vehicle.pricePerDay)}</strong> a day</p>

        {datesReady ? (
          <>
            <Chosen
              key={`${dates.checkIn}|${dates.checkOut}`}
              title={formatDateRange(dates.checkIn, dates.checkOut)}
              detail={`${plural(nightsBetween(dates.checkIn, dates.checkOut), 'day')} · ${plural(guests, 'person', 'people')}`}
              label={`Change days or ${isCab(vehicle) ? 'travellers' : 'riders'}`}
            >
              {dateFields}
              <div className="sm:col-span-2">{guestField(false)}</div>
            </Chosen>
            {countOptions.length > 1 && countField(false)}
          </>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {dateFields}
            {guestField(true)}
            {countField(true)}
          </div>
        )}
        {seats > 0 && count < needed && (
          <p className="text-sm text-gray-500">One seats {seats}, so {plural(guests, 'person', 'people')} need {vehicleWords(vehicle, needed)}.</p>
        )}

        {!datesReady ? (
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
            {availability?.ok === false && (
              <p className="text-sm"><Link to={othersLink} className={textLink}>See what else is free on your dates</Link></p>
            )}
            {!quote && !quoteError && availability?.ok !== false
              ? <p className="animate-pulse text-sm text-gray-500" aria-live="polite">Working out your price…</p>
              : <QuoteBox quote={quote} loading={quoteLoading} error={quoteError} kind="vehicle" className="" />}
            <button type="button" onClick={onRequest} disabled={availability?.ok === false} className={greenButton}>
              Request to Book
            </button>
          </>
        )}

        <Safe>Nothing is paid online. We confirm within {holdHours} hours.</Safe>
        {datesReady && inTrip && <p className="text-center text-sm"><Link to="/customize" className={textLink}>In your trip: continue planning</Link></p>}
      </div>
    </div>
  );
};

export default VehicleBookingCard;
