import { useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CalendarDays } from 'lucide-react';
import { useSettings, useTrip } from '../context/hooks';
import { DetailNotFound } from '../components/DetailLayout';
import RequestItemDialog from '../components/RequestItemDialog';
import AboutSection from '../components/details/AboutSection';
import AreaMap from '../components/details/AreaMap';
import { StayGoodToKnow } from '../components/details/GoodToKnow';
import IconList from '../components/details/IconList';
import OurTake from '../components/details/OurTake';
import PhotoGallery from '../components/details/PhotoGallery';
import ReviewsSection from '../components/details/ReviewsSection';
import RoomPicker from '../components/details/RoomPicker';
import SlidesPage, { SlidesPageSkeleton } from '../components/details/SlidesPage';
import StayBookingCard from '../components/details/StayBookingCard';
import StayDatePicker from '../components/details/StayDatePicker';
import { userAPI } from '../utils/api';
import { greenButton } from '../utils/bookingStyles';
import { whatsappLink } from '../utils/contact';
import { formatDate, nightsBetween, plural, todayInput } from '../utils/format';
import { stayAmenities, stayHighlights, stayIntro } from '../utils/stayInfo';
import { messageFrom, toast } from '../utils/toast';
import { addToTripDraft, savedTripDates } from '../utils/tripDraft';
import { scrollToElement } from '../utils/scroll';
import useAsync from '../utils/useAsync';
import usePageMeta from '../utils/usePageMeta';

const loadStay = (id) => userAPI.getStayDetails(id).then((r) => r.data);
const loadRooms = ([id, checkIn, checkOut, guests]) => userAPI.getStayRooms(id, { checkIn, checkOut, guests }).then((r) => r.data);
const loadQuote = (body) => userAPI.calculatePrice(body).then((r) => r.data);
const MAX_NIGHTS = 30;
const MAX_GUESTS = 50;

// Whether the chosen room is free for the dates, in one line.
const availabilityLine = (option, guests) => {
  if (!option) return null;
  if (!option.fits) return { ok: false, text: `Not enough rooms of this kind for ${guests} guests. Choose a bigger room.` };
  if (!option.available) return { ok: false, text: 'Full for your dates. Try nearby dates in the calendar.' };
  const few = option.freeRooms - option.roomsNeeded <= 1;
  return { ok: true, text: `Available for your dates${few ? `: only ${plural(option.freeRooms, 'room')} left` : ''}` };
};

const StayPage = ({ id }) => {
  const { trip, addStay, setTripDates } = useTrip();
  const { settings } = useSettings();
  const { data: stay, loading, error } = useAsync(id, loadStay);
  const [dates, setDates] = useState(() => savedTripDates(trip));
  const [roomPick, setRoomPick] = useState(null);
  const [mealPlan, setMealPlan] = useState('');
  const [tab, setTab] = useState('check');
  const [choosingDates, setChoosingDates] = useState(false);
  const [gallery, setGallery] = useState(null);
  const [requesting, setRequesting] = useState(false);
  const cardRef = useRef(null);
  usePageMeta(stay?.name || 'Stay', stay?.description?.slice(0, 155));

  const today = todayInput();
  const guests = Math.max(1, Math.min(MAX_GUESTS, Number(dates.guests) || 1));
  const nights = nightsBetween(dates.checkIn, dates.checkOut);
  const datesReady = Boolean(dates.checkIn && dates.checkOut && dates.checkIn >= today && dates.checkOut > dates.checkIn && nights <= MAX_NIGHTS);
  const hasRoomTypes = Boolean(stay?.roomTypes?.length);

  // What is free for the dates, room type by room type, and the price for them.
  const rooms = useAsync(stay && datesReady ? [stay._id, dates.checkIn, dates.checkOut, guests] : null, loadRooms);
  const options = datesReady ? rooms.data?.options || null : null;
  const bestOption = options?.find((o) => o.available && o.fits) || options?.find((o) => o.fits);
  const roomTypeId = hasRoomTypes ? roomPick || bestOption?.roomTypeId || stay.roomTypes[0]._id : null;
  const option = options?.find((o) => String(o.roomTypeId ?? '') === String(roomTypeId ?? ''));

  // The exact price, worked out by the server the same way as the request.
  const quoteBody = stay && datesReady && (!hasRoomTypes || options) ? {
    stayId: stay._id,
    roomTypeId: roomTypeId || undefined,
    mealPlan: mealPlan || undefined,
    numberOfPeople: guests,
    checkInDate: dates.checkIn,
    checkOutDate: dates.checkOut
  } : null;
  const quote = useAsync(quoteBody, loadQuote);

  if (loading) return <SlidesPageSkeleton />;
  if (error || !stay) return <DetailNotFound title="Stay Not Found" backTo="/customize" backLabel="See Available Stays" />;

  const quoteData = quoteBody ? quote.data : null;
  const availability = datesReady ? availabilityLine(option, guests) : null;
  // When the room does not fit, the line above already says so.
  const priceProblem = (quoteBody && quote.error) || (datesReady && rooms.error);
  const quoteError = priceProblem && availability?.ok !== false ? messageFrom(priceProblem) : '';
  const askSimilar = whatsappLink(settings.whatsappNumber, `Hi! ${stay.name} is full on ${formatDate(dates.checkIn)} – ${formatDate(dates.checkOut)} for ${plural(guests, 'guest')}. Can you suggest something similar?`);
  const capacity = (stay.maxOccupancy || 1) * (stay.totalRooms || 1);
  const guestOptions = Array.from({ length: Math.min(MAX_GUESTS, Math.max(20, capacity, guests)) }, (_, i) => i + 1);

  // All the photos, the rooms' own ones last.
  const photos = [...new Set([...(stay.images || []), ...(stay.roomTypes || []).flatMap((room) => room.images || [])].filter((src) => src && src.trim()))];
  const intro = stayIntro(stay);
  const amenities = stayAmenities(stay);

  // Brings the booking card into view, unless it already is.
  const showCard = () => {
    const top = cardRef.current?.getBoundingClientRect().top ?? 0;
    if (top < 60 || top > window.innerHeight * 0.6) window.setTimeout(() => scrollToElement(cardRef.current, -90), 60);
  };

  const dateProblem = () => {
    const { checkIn, checkOut } = dates;
    if (!checkIn || !checkOut) return 'Choose your check-in and check-out dates first.';
    if (checkIn < today) return 'Please choose a check-in date from today onwards.';
    if (checkOut <= checkIn) return 'Check-out must be after check-in.';
    if (nights > MAX_NIGHTS) return `For stays longer than ${MAX_NIGHTS} nights, please message us for a custom quote.`;
    return '';
  };

  const applyDates = ({ checkIn, checkOut }) => {
    setDates((prev) => ({ ...prev, checkIn, checkOut }));
    setChoosingDates(false);
    setTab('book');
    showCard();
  };

  const checkAvailability = () => {
    if (!datesReady) return setChoosingDates(true);
    setTab('book');
    return showCard();
  };

  const handleAddToTrip = () => {
    const { checkIn, checkOut } = dates;
    if (checkIn || checkOut) {
      const problem = dateProblem();
      if (problem) return toast.error(problem);
    }
    const chosen = checkIn ? { checkIn, checkOut, guests } : null;
    const picked = { ...stay, chosenRoomTypeId: roomTypeId || '', chosenMealPlan: mealPlan };
    addStay(picked);
    if (chosen) setTripDates(chosen);
    addToTripDraft({ stay: picked, dates: chosen || undefined });
    toast.success(`${stay.name} is in your trip.`, { action: { label: 'Plan trip', to: '/customize' } });
    return undefined;
  };

  const startRequest = () => {
    const problem = dateProblem();
    if (problem) {
      toast.error(problem);
      setChoosingDates(true);
      return;
    }
    setRequesting(true);
  };

  const chooseRoom = (roomId) => {
    setRoomPick(roomId);
    checkAvailability();
  };

  const card = (
    <StayBookingCard
      cardRef={cardRef}
      tab={tab}
      onTab={setTab}
      stay={stay}
      dates={dates}
      guests={guests}
      guestOptions={guestOptions}
      nights={nights}
      datesReady={datesReady}
      onOpenPicker={() => setChoosingDates(true)}
      onGuests={(value) => setDates((prev) => ({ ...prev, guests: value }))}
      onCheck={checkAvailability}
      hasRoomTypes={hasRoomTypes}
      roomTypeId={roomTypeId}
      onRoom={setRoomPick}
      mealPlan={mealPlan}
      onMeal={setMealPlan}
      quote={quoteData}
      quoteLoading={quote.loading}
      quoteError={quoteError}
      availability={availability}
      askSimilar={askSimilar}
      inTrip={trip.stay?._id === stay._id}
      onAddToTrip={handleAddToTrip}
      onRequest={startRequest}
      holdHours={settings.requestHoldHours || 48}
    />
  );

  return (
    <>
      <SlidesPage
        type="stay"
        item={stay}
        photos={photos}
        line={intro.line}
        highlights={stayHighlights(stay)}
        paused={choosingDates || requesting || Boolean(gallery)}
        onPhotos={(start) => setGallery({ photos, start, title: stay.name })}
        card={card}
        action={(
          <button type="button" onClick={checkAvailability} className={greenButton}>
            <CalendarDays className="h-5 w-5" strokeWidth={2} aria-hidden="true" /> {datesReady ? 'Book Your Stay' : 'Check Availability'}
          </button>
        )}
      >
        {intro.about && <AboutSection title="About this Stay" text={intro.about} />}
        {hasRoomTypes && (
          <RoomPicker
            stay={stay}
            options={options}
            guests={guests}
            nights={nights}
            selectedId={roomPick || (options ? roomTypeId : null)}
            onSelect={chooseRoom}
            onPhotos={(roomPhotos, name) => setGallery({ photos: roomPhotos, start: 0, title: `${stay.name}, ${name}` })}
          />
        )}
        {amenities.length > 0 && <IconList id="amenities-title" title="Amenities" items={amenities} />}
        <StayGoodToKnow stay={stay} />
        {(stay.teamNote || stay.headsUp?.length > 0) && (
          <div><OurTake note={stay.teamNote} headsUp={stay.headsUp} visitedOn={stay.lastVisitedOn} /></div>
        )}
        <AreaMap area={stay.area} />
        <ReviewsSection type="stay" itemId={stay._id} />
      </SlidesPage>

      {choosingDates && (
        <StayDatePicker stayId={stay._id} guests={guests} checkIn={dates.checkIn} checkOut={dates.checkOut} onApply={applyDates} onClose={() => setChoosingDates(false)} />
      )}
      {gallery && <PhotoGallery photos={gallery.photos} start={gallery.start} title={gallery.title} onClose={() => setGallery(null)} />}
      {requesting && (
        <RequestItemDialog
          type="stay"
          item={{ ...stay, roomsNeeded: option?.roomsNeeded, freeRooms: option?.freeRooms, quote: { roomTypeId } }}
          search={{ checkIn: dates.checkIn, checkOut: dates.checkOut, guests }}
          initial={{ roomTypeId, mealPlan, rooms: quoteData?.numberOfRooms }}
          onClose={() => setRequesting(false)}
        />
      )}
    </>
  );
};

// Keyed by the stay, so going from one stay to another starts with a fresh card.
const StayDetails = () => {
  const { id } = useParams();
  return <StayPage key={id} id={id} />;
};

export default StayDetails;
