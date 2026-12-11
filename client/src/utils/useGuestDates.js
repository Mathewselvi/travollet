import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTrip } from '../context/hooks';
import { datesInAddress, knownDates, rememberDates, usableDates } from './guestDates';
import { savedTripDates } from './tripDraft';

// The dates and group on the page of a stay, an experience or a bike: the ones the visitor
// already chose, so they are not asked again. Changing them here changes them everywhere.
//   const [dates, changeDates] = useGuestDates();   // { checkIn, checkOut, guests }
const useGuestDates = () => {
  const { trip } = useTrip();
  const [params, setParams] = useSearchParams();
  const [dates, setDates] = useState(() => datesInAddress(params) || knownDates(trip)
    || { checkIn: '', checkOut: '', guests: savedTripDates(trip).guests });

  useEffect(() => {
    rememberDates(dates);
  }, [dates]);

  const changeDates = (changes) => {
    const next = { ...dates, ...changes };
    setDates(next);
    // The address follows, for a reload or a shared link.
    const usable = usableDates(next);
    if (usable) {
      setParams((prev) => {
        const all = new URLSearchParams(prev);
        Object.entries(usable).forEach(([name, value]) => all.set(name, String(value)));
        return all;
      }, { replace: true });
    }
  };

  return [dates, changeDates];
};

export default useGuestDates;
