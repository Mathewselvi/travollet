import { useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CalendarDays } from 'lucide-react';
import { useSettings, useTrip } from '../context/hooks';
import { DetailNotFound } from '../components/DetailLayout';
import RequestItemDialog from '../components/RequestItemDialog';
import AboutSection from '../components/details/AboutSection';
import { VehicleGoodToKnow } from '../components/details/GoodToKnow';
import IconList from '../components/details/IconList';
import OurTake from '../components/details/OurTake';
import PhotoGallery from '../components/details/PhotoGallery';
import SlidesPage, { SlidesPageSkeleton } from '../components/details/SlidesPage';
import VehicleBookingCard from '../components/details/VehicleBookingCard';
import VehicleDatePicker from '../components/details/VehicleDatePicker';
import { userAPI } from '../utils/api';
import { greenButton } from '../utils/bookingStyles';
import { whatsappLink } from '../utils/contact';
import { formatDate, nightsBetween, todayInput } from '../utils/format';
import { messageFrom, toast } from '../utils/toast';
import { addToTripDraft, savedTripDates } from '../utils/tripDraft';
import { isCab, vehicleAvailability, vehicleFacts, vehicleFeatures, vehicleIntro, vehicleWord } from '../utils/vehicleInfo';
import { scrollToElement } from '../utils/scroll';
import useAsync from '../utils/useAsync';
import usePageMeta from '../utils/usePageMeta';

const loadVehicle = (id) => userAPI.getTransportationDetails(id).then((r) => r.data);
// The vehicle with how many are free for the dates.
const loadFree = ([id, checkIn, checkOut]) => userAPI.getTransportationDetails(id, { checkIn, checkOut }).then((r) => ({ id, checkIn, checkOut, free: r.data.freeCount }));
const loadQuote = (body) => userAPI.calculatePrice(body).then((r) => r.data);
const MAX_DAYS = 30;
const MAX_GUESTS = 50;

const VehiclePage = ({ id }) => {
  const { trip, addTransportation, setTripDates } = useTrip();
  const { settings } = useSettings();
  const { data: vehicle, loading, error } = useAsync(id, loadVehicle);
  const mine = trip.transportation?._id === id ? trip.transportation : null;
  const [dates, setDates] = useState(() => savedTripDates(trip));
  const [pickedCount, setPickedCount] = useState(mine?.chosenCount || 1);
  const [choosingDates, setChoosingDates] = useState(false);
  const [gallery, setGallery] = useState(null);
  const [requesting, setRequesting] = useState(false);
  const cardRef = useRef(null);
  usePageMeta(vehicle?.name || 'Bikes & vehicles', vehicle?.description?.slice(0, 155));

  const guests = Math.max(1, Math.min(MAX_GUESTS, Number(dates.guests) || 2));
  const days = nightsBetween(dates.checkIn, dates.checkOut);
  const datesReady = Boolean(dates.checkIn && dates.checkOut && dates.checkIn >= todayInput() && days >= 1 && days <= MAX_DAYS);
  const total = Math.min(10, vehicle?.totalQuantity || 1);
  const count = Math.min(pickedCount, total);

  // How many are free for the dates, and the exact price, worked out by the server the same way
  // as the request.
  const freeNow = useAsync(vehicle && datesReady ? [id, dates.checkIn, dates.checkOut] : null, loadFree);
  const free = datesReady && freeNow.data?.checkIn === dates.checkIn && freeNow.data?.checkOut === dates.checkOut ? freeNow.data.free : undefined;
  const availability = vehicle && datesReady ? vehicleAvailability(vehicle, free, count) : null;
  const quoteBody = vehicle && datesReady ? {
    transportationId: id, vehicleCount: count, numberOfPeople: guests, checkInDate: dates.checkIn, checkOutDate: dates.checkOut
  } : null;
  const quote = useAsync(quoteBody, loadQuote);

  if (loading) return <SlidesPageSkeleton />;
  if (error || !vehicle) return <DetailNotFound title="Vehicle Not Found" backTo="/vehicles" backLabel="See All Vehicles" />;

  const quoteData = quoteBody ? quote.data : null;
  const quoteError = quoteBody && quote.error && availability?.ok !== false ? messageFrom(quote.error) : '';
  const askSimilar = datesReady ? whatsappLink(settings.whatsappNumber, `Hi! ${vehicle.name} is out on ${formatDate(dates.checkIn)} – ${formatDate(dates.checkOut)}. Can you suggest something similar?`) : '';
  const photos = [...new Set((vehicle.images || []).filter((src) => src && src.trim()))];
  const intro = vehicleIntro(vehicle);
  const features = vehicleFeatures(vehicle);
  const guestOptions = Array.from({ length: Math.max(isCab(vehicle) ? 12 : 10, guests) }, (_, i) => i + 1);
  const countOptions = Array.from({ length: total }, (_, i) => i + 1);

  // Brings the booking card into view, unless it already is.
  const showCard = () => {
    const top = cardRef.current?.getBoundingClientRect().top ?? 0;
    if (top < 60 || top > window.innerHeight * 0.6) window.setTimeout(() => scrollToElement(cardRef.current, -90), 60);
  };

  const applyDates = ({ from, to }) => {
    setDates((prev) => ({ ...prev, checkIn: from, checkOut: to }));
    setChoosingDates(false);
    showCard();
  };

  const handleAddToTrip = () => {
    const picked = { ...vehicle, chosenCount: count };
    // A trip that already has its dates keeps them.
    const chosen = datesReady && !savedTripDates(trip).checkIn ? { checkIn: dates.checkIn, checkOut: dates.checkOut, guests } : null;
    addTransportation(picked);
    if (chosen) setTripDates(chosen);
    addToTripDraft({ transportation: picked, dates: chosen || undefined });
    toast.success(`${vehicle.name} is in your trip.`, { action: { label: 'Plan trip', to: '/customize' } });
  };

  const card = (
    <VehicleBookingCard
      cardRef={cardRef}
      vehicle={vehicle}
      dates={dates}
      datesReady={datesReady}
      guests={guests}
      guestOptions={guestOptions}
      count={count}
      countOptions={countOptions}
      onOpenPicker={() => setChoosingDates(true)}
      onGuests={(value) => setDates((prev) => ({ ...prev, guests: value }))}
      onCount={setPickedCount}
      availability={availability}
      askSimilar={askSimilar}
      othersLink={`/vehicles?checkIn=${dates.checkIn}&checkOut=${dates.checkOut}&guests=${guests}`}
      quote={quoteData}
      quoteLoading={quote.loading}
      quoteError={quoteError}
      inTrip={Boolean(mine)}
      onAddToTrip={handleAddToTrip}
      onRequest={() => setRequesting(true)}
      holdHours={settings.requestHoldHours || 48}
    />
  );

  return (
    <>
      <SlidesPage
        type="transport"
        item={vehicle}
        photos={photos}
        line={intro.line}
        highlights={vehicleFacts(vehicle)}
        highlightsOnPhones
        paused={choosingDates || requesting || gallery !== null}
        onPhotos={setGallery}
        card={card}
        action={(
          <button type="button" onClick={datesReady ? showCard : () => setChoosingDates(true)} className={greenButton}>
            <CalendarDays className="h-5 w-5" strokeWidth={2} aria-hidden="true" /> {datesReady ? `Book This ${isCab(vehicle) ? 'Cab' : 'Ride'}` : 'Check Availability'}
          </button>
        )}
      >
        {intro.about && <AboutSection title={`About this ${vehicleWord(vehicle).replace(/^./, (c) => c.toUpperCase())}`} text={intro.about} />}
        {features.length > 0 && <IconList id="features-title" title="Features" items={features} />}
        <VehicleGoodToKnow vehicle={vehicle} />
        {(vehicle.teamNote || vehicle.headsUp?.length > 0) && (
          <div><OurTake note={vehicle.teamNote} headsUp={vehicle.headsUp} visitedOn={vehicle.lastVisitedOn} /></div>
        )}
      </SlidesPage>

      {choosingDates && (
        <VehicleDatePicker vehicle={vehicle} count={count} from={dates.checkIn} to={dates.checkOut} onApply={applyDates} onClose={() => setChoosingDates(false)} />
      )}
      {gallery !== null && <PhotoGallery photos={photos} start={gallery} title={vehicle.name} onClose={() => setGallery(null)} />}
      {requesting && (
        <RequestItemDialog
          type="transport"
          item={{ ...vehicle, freeCount: free ?? count }}
          search={{ checkIn: dates.checkIn, checkOut: dates.checkOut, guests }}
          initial={{ count }}
          onClose={() => setRequesting(false)}
        />
      )}
    </>
  );
};

// Keyed by the vehicle, so going from one to another starts with a fresh card.
const TransportDetails = () => {
  const { id } = useParams();
  return <VehiclePage key={id} id={id} />;
};

export default TransportDetails;
