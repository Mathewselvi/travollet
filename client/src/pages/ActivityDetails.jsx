import { useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CalendarDays } from 'lucide-react';
import { useSettings, useTrip } from '../context/hooks';
import { DetailNotFound } from '../components/DetailLayout';
import RequestItemDialog from '../components/RequestItemDialog';
import AboutSection from '../components/details/AboutSection';
import ActivityBookingCard from '../components/details/ActivityBookingCard';
import ActivityDatePicker from '../components/details/ActivityDatePicker';
import AreaMap from '../components/details/AreaMap';
import DayPlan from '../components/details/DayPlan';
import { ActivityGoodToKnow } from '../components/details/GoodToKnow';
import IconList from '../components/details/IconList';
import IncludedList from '../components/details/IncludedList';
import OurTake from '../components/details/OurTake';
import PhotoGallery from '../components/details/PhotoGallery';
import ReviewsSection from '../components/details/ReviewsSection';
import SlidesPage, { SlidesPageSkeleton } from '../components/details/SlidesPage';
import { activityAvailability, activityFacts, activityHighlights, activityIntro, loadActivityMonth } from '../utils/activityInfo';
import { userAPI } from '../utils/api';
import { greenButton } from '../utils/bookingStyles';
import { whatsappLink } from '../utils/contact';
import { addDaysInput, formatDate, plural, todayInput } from '../utils/format';
import { cleanList } from '../utils/itemText';
import { messageFrom, toast } from '../utils/toast';
import { addToTripDraft, readTripDraft } from '../utils/tripDraft';
import { scrollToElement } from '../utils/scroll';
import useAsync from '../utils/useAsync';
import usePageMeta from '../utils/usePageMeta';

const loadActivity = (id) => userAPI.getSightseeingDetails(id).then((r) => r.data);
const loadQuote = (body) => userAPI.calculatePrice(body).then((r) => r.data);
const MAX_GUESTS = 50;

// The group and first day of the trip being planned, if any.
const savedTrip = (trip) => {
  const draft = readTripDraft();
  const dates = (draft && !draft.editingId && draft.dates) || trip.dates || {};
  return { guests: Math.max(1, Math.min(MAX_GUESTS, Number(dates.guests) || 2)), start: dates.checkIn || '' };
};

const ActivityPage = ({ id }) => {
  const { trip, addActivity, removeActivity } = useTrip();
  const { settings } = useSettings();
  const { data: activity, loading, error } = useAsync(id, loadActivity);
  const mine = trip.sightseeing.find((s) => s._id === id);
  const [saved] = useState(() => savedTrip(trip));
  const [guests, setGuests] = useState(saved.guests);
  // Starts from the day already chosen for the trip.
  const [choice, setChoice] = useState(() => (mine?.chosenDate >= todayInput() ? { date: mine.chosenDate, time: mine.chosenTime || '' } : { date: '', time: '' }));
  const [privatePick, setPrivatePick] = useState(() => Boolean(mine?.chosenPrivate));
  const [choosingDay, setChoosingDay] = useState(false);
  const [gallery, setGallery] = useState(null);
  const [requesting, setRequesting] = useState(false);
  const cardRef = useRef(null);
  usePageMeta(activity?.name || 'Experience', activity?.description?.slice(0, 155));

  const hasPrivate = typeof activity?.privatePrice === 'number';
  const isPrivate = Boolean(activity?.privateOnly || (hasPrivate && privatePick));

  // The places left on the chosen day, and the exact price, worked out by the server the same
  // way as the request.
  const calendar = useAsync(activity && choice.date ? [activity._id, choice.date.slice(0, 7), guests, isPrivate] : null, loadActivityMonth);
  const quoteBody = activity && choice.date ? {
    sightseeingSchedule: [{ sightseeing: activity._id, date: choice.date, time: choice.time || undefined, private: isPrivate || undefined }],
    numberOfPeople: guests,
    checkInDate: choice.date,
    checkOutDate: addDaysInput(choice.date, 1)
  } : null;
  const quote = useAsync(quoteBody, loadQuote);

  if (loading) return <SlidesPageSkeleton />;
  if (error || !activity) return <DetailNotFound title="Experience Not Found" backTo="/experiences" backLabel="See All Experiences" />;

  const dayEntry = choice.date ? calendar.data?.days?.find((d) => d.date === choice.date) : null;
  const availability = activityAvailability(dayEntry, choice.time, guests, isPrivate);
  const quoteData = quoteBody ? quote.data : null;
  // When the day has no room, the line above already says so.
  const quoteError = quoteBody && quote.error && availability?.ok !== false ? messageFrom(quote.error) : '';
  const askSimilar = choice.date ? whatsappLink(settings.whatsappNumber, `Hi! ${activity.name} is full on ${formatDate(choice.date)} for ${plural(guests, 'person', 'people')}. Can you suggest another day or something similar?`) : '';

  const photos = [...new Set((activity.images || []).filter((src) => src && src.trim()))];
  const intro = activityIntro(activity);
  const highlights = activityHighlights(activity);
  const included = cleanList(activity.included);
  const notIncluded = (activity.notIncluded || []).filter(Boolean);
  const guestOptions = Array.from({ length: Math.min(MAX_GUESTS, Math.max(20, guests)) }, (_, i) => i + 1);

  // Brings the booking card into view, unless it already is.
  const showCard = () => {
    const top = cardRef.current?.getBoundingClientRect().top ?? 0;
    if (top < 60 || top > window.innerHeight * 0.6) window.setTimeout(() => scrollToElement(cardRef.current, -90), 60);
  };

  const saveToTrip = (picked) => {
    const item = { ...activity, chosenDate: picked.date, chosenTime: picked.time, chosenPrivate: picked.isPrivate };
    if (mine) removeActivity(activity._id);
    addActivity(item);
    addToTripDraft({ activity: item });
  };
  // Changes here also change the trip, once it is in it.
  const keepTrip = (changes) => mine && saveToTrip({ ...choice, isPrivate, ...changes });

  const handleAddToTrip = () => {
    saveToTrip({ ...choice, isPrivate });
    toast.success(`${activity.name} is in your trip.`, { action: { label: 'Plan trip', to: '/customize' } });
  };

  const handleRemove = () => {
    removeActivity(activity._id);
    addToTripDraft({ removeActivityId: activity._id });
    toast('Removed from your trip.');
  };

  const applyDay = (picked) => {
    setChoice(picked);
    keepTrip(picked);
    setChoosingDay(false);
    showCard();
  };

  const card = (
    <ActivityBookingCard
      cardRef={cardRef}
      activity={activity}
      date={choice.date}
      time={choice.time}
      dayEntry={dayEntry}
      guests={guests}
      guestOptions={guestOptions}
      canChoosePrivate={hasPrivate && !activity.privateOnly}
      isPrivate={isPrivate}
      onOpenPicker={() => setChoosingDay(true)}
      onTime={(time) => {
        setChoice((prev) => ({ ...prev, time }));
        keepTrip({ time });
      }}
      onGuests={setGuests}
      onPrivate={(value) => {
        setPrivatePick(value);
        keepTrip({ isPrivate: value });
      }}
      availability={availability}
      askSimilar={askSimilar}
      quote={quoteData}
      quoteLoading={quote.loading}
      quoteError={quoteError}
      inTrip={Boolean(mine)}
      onAddToTrip={handleAddToTrip}
      onRemove={handleRemove}
      onRequest={() => setRequesting(true)}
      holdHours={settings.requestHoldHours || 48}
    />
  );

  return (
    <>
      <SlidesPage
        type="activity"
        item={activity}
        photos={photos}
        line={intro.line}
        highlights={activityFacts(activity)}
        highlightsOnPhones
        paused={choosingDay || requesting || gallery !== null}
        onPhotos={setGallery}
        card={card}
        action={(
          <button type="button" onClick={choice.date ? showCard : () => setChoosingDay(true)} className={greenButton}>
            <CalendarDays className="h-5 w-5" strokeWidth={2} aria-hidden="true" /> {choice.date ? 'Book This Experience' : 'Check Availability'}
          </button>
        )}
      >
        {intro.about && <AboutSection title="About this Experience" text={intro.about} />}
        {highlights.length > 0 && <IconList id="highlights-title" title="Highlights" items={highlights} />}
        <DayPlan stops={activity.timeline} />
        <IncludedList included={included} notIncluded={notIncluded} />
        <ActivityGoodToKnow activity={activity} />
        {(activity.teamNote || activity.headsUp?.length > 0) && (
          <div><OurTake note={activity.teamNote} headsUp={activity.headsUp} visitedOn={activity.lastVisitedOn} /></div>
        )}
        <AreaMap area={activity.area} caption="The exact meeting point is shared after we confirm your booking." />
        <ReviewsSection type="activity" itemId={activity._id} />
      </SlidesPage>

      {choosingDay && (
        <ActivityDatePicker activity={activity} guests={guests} isPrivate={isPrivate} date={choice.date} time={choice.time} tripStart={saved.start} onApply={applyDay} onClose={() => setChoosingDay(false)} />
      )}
      {gallery !== null && <PhotoGallery photos={photos} start={gallery} title={activity.name} onClose={() => setGallery(null)} />}
      {requesting && (
        <RequestItemDialog
          type="activity"
          item={{ ...activity, availableDays: [choice.date] }}
          search={{ checkIn: choice.date, checkOut: addDaysInput(choice.date, 1), guests }}
          initial={{ day: choice.date, time: choice.time, private: isPrivate }}
          onClose={() => setRequesting(false)}
        />
      )}
    </>
  );
};

// Keyed by the experience, so going from one to another starts with a fresh card.
const ActivityDetails = () => {
  const { id } = useParams();
  return <ActivityPage key={id} id={id} />;
};

export default ActivityDetails;
