import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useTrip } from '../context/hooks';
import DetailLayout, { DetailNotFound, DetailSkeleton } from '../components/DetailLayout';
import { userAPI } from '../utils/api';
import { formatMoney, nightsBetween, todayInput } from '../utils/format';
import { toast } from '../utils/toast';
import { addToTripDraft, readTripDraft } from '../utils/tripDraft';
import useAsync from '../utils/useAsync';
import usePageMeta from '../utils/usePageMeta';

const loadStay = (id) => userAPI.getStayDetails(id).then((r) => r.data);
const MAX_NIGHTS = 30;
const MAX_GUESTS = 50;
// 16px text on phones: smaller text makes iPhones zoom into the field.
const inputClass = 'w-full border border-gray-300 rounded p-2 text-base md:text-sm';
const labelClass = 'block text-xs uppercase font-bold text-gray-500 mb-1';

// Dates already chosen for the trip (on the planner or another stay's page).
const savedDates = (trip) => {
  const draft = readTripDraft();
  const dates = (draft && !draft.editingId && draft.dates) || trip.dates || {};
  return { checkIn: dates.checkIn || '', checkOut: dates.checkOut || '', guests: Number(dates.guests) || 2 };
};

const StayDetails = () => {
  const { id } = useParams();
  const { trip, addStay, setTripDates } = useTrip();
  const { data: stay, loading, error } = useAsync(id, loadStay);
  const [dates, setDates] = useState(() => savedDates(trip));
  usePageMeta(stay?.name || 'Stay', stay?.description?.slice(0, 155));

  if (loading) return <DetailSkeleton />;
  if (error || !stay) return <DetailNotFound title="Stay Not Found" backTo="/customize" backLabel="See Available Stays" />;

  const today = todayInput();
  const update = (changes) => setDates((prev) => ({ ...prev, ...changes }));

  const handleAddToTrip = () => {
    const { checkIn, checkOut } = dates;
    const guests = Math.max(1, Math.min(MAX_GUESTS, Number(dates.guests) || 1));
    if (checkIn || checkOut) {
      if (!checkIn || !checkOut) return toast.error('Please choose both check-in and check-out, or leave both empty.');
      if (checkIn < today) return toast.error('Please choose a check-in date from today onwards.');
      if (checkOut <= checkIn) return toast.error('Check-out must be after check-in.');
      if (nightsBetween(checkIn, checkOut) > MAX_NIGHTS) return toast.error(`For stays longer than ${MAX_NIGHTS} nights, please message us for a custom quote.`);
    }
    const chosen = checkIn ? { checkIn, checkOut, guests } : null;
    addStay(stay);
    if (chosen) setTripDates(chosen);
    addToTripDraft({ stay, dates: chosen || undefined });
    toast.success(`${stay.name} is in your trip.`, { action: { label: 'Plan trip', to: '/customize' } });
    return undefined;
  };

  return (
    <DetailLayout
      images={stay.images}
      title={stay.name}
      subtitle={stay.location && (
        <p className="text-xl md:text-2xl font-light opacity-90 flex items-center gap-2">
          <span><svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg></span> {stay.location}
        </p>
      )}
      overviewTitle="About this Stay"
      description={stay.description}
      lists={[{ title: 'Amenities', items: stay.amenities }]}
      priceLabel="Price per night"
      price={formatMoney(stay.pricePerNight)}
      priceAside={(
        <div className="text-right">
          <span className="block text-sm text-gray-500">Max</span>
          <span className="font-medium text-black">{stay.maxOccupancy} Guests{(stay.totalRooms || 1) > 1 ? ' / room' : ''}</span>
        </div>
      )}
      inTrip={trip.stay?._id === stay._id}
      onAdd={handleAddToTrip}
      note="*Price per room. You pay after we confirm."
    >
      <div className="space-y-4 mb-6">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="stay-check-in" className={labelClass}>Check-in</label>
            <input id="stay-check-in" type="date" className={inputClass} value={dates.checkIn} min={today} onChange={(e) => update({ checkIn: e.target.value })} />
          </div>
          <div>
            <label htmlFor="stay-check-out" className={labelClass}>Check-out</label>
            <input id="stay-check-out" type="date" className={inputClass} value={dates.checkOut} min={dates.checkIn || today} onChange={(e) => update({ checkOut: e.target.value })} />
          </div>
        </div>
        <div>
          <label htmlFor="stay-guests" className={labelClass}>Guests</label>
          <input id="stay-guests" type="number" className={inputClass} min="1" max={MAX_GUESTS} value={dates.guests} onChange={(e) => update({ guests: e.target.value })} />
        </div>
      </div>
    </DetailLayout>
  );
};

export default StayDetails;
