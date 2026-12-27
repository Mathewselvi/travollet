import { useEffect, useRef, useState } from 'react';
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
import { activityAvailability, activityFacts, activityHighlights, activityIntro, loadActivityDays, loadActivityMonth } from '../utils/activityInfo';
import { userAPI } from '../utils/api';
import { greenButton } from '../utils/bookingStyles';
import { whatsappLink } from '../utils/contact';
import { addDaysInput, formatDate, plural, todayInput } from '../utils/format';
import { cleanList } from '../utils/itemText';
import { messageFrom, toast } from '../utils/toast';
import { datesQuery, usableDates } from '../utils/guestDates';
import { addToTripDraft } from '../utils/tripDraft';
import { scrollToElement } from '../utils/scroll';
import useAsync from '../utils/useAsync';
import useGuestDates from '../utils/useGuestDates';
import usePageMeta from '../utils/usePageMeta';
import useJsonLd, { SITE_URL } from '../utils/useJsonLd';
import { optimizedImage } from '../utils/images';
import { trackViewContent } from '../utils/analytics';

const loadActivity = (id) => userAPI.getSightseeingDetails(id).then((r) => r.data);
const loadQuote = (body) => userAPI.calculatePrice(body).then((r) => r.data);
const MAX_GUESTS = 50;

const ActivityPage = ({ id }) => {
  const { trip, addActivity, removeActivity } = useTrip();
  const { settings } = useSettings();
  const { data: activity, loading, error } = useAsync(id, loadActivity);
  const mine = trip.sightseeing.find((s) => s._id === id);
  const [dates, changeDates] = useGuestDates();
  const guests = Math.max(1, Math.min(MAX_GUESTS, Number(dates.guests) || 2));
  const tripDates = usableDates(dates);
  // Starts from the day already chosen for the trip, if it is on their dates.
  const [choice, setChoice] = useState(() => {
    const day = mine?.chosenDate || '';
    const fits = tripDates ? day >= tripDates.checkIn && day <= tripDates.checkOut : day >= todayInput();
    return fits ? { date: day, time: mine?.chosenTime || '' } : { date: '', time: '' };
  });
  const [privatePick, setPrivatePick] = useState(() => Boolean(mine?.chosenPrivate));
  const [choosingDay, setChoosingDay] = useState(false);
  const [gallery, setGallery] = useState(null);
  const [requesting, setRequesting] = useState(false);
  const cardRef = useRef(null);
  usePageMeta(activity?.name || 'Experience', activity?.description?.slice(0, 155), activity?.images?.[0] || null);
  useJsonLd(activity ? {
    '@context': 'https://schema.org',
    '@type': 'TouristAttraction',
    name: activity.name,
    description: activity.description,
    image: (activity.images || []).filter(Boolean).slice(0, 5).map((u) => optimizedImage(u, 1200)),
    url: `${SITE_URL}/activity/${activity._id}`,
    address: { '@type': 'PostalAddress', addressLocality: activity.location || 'Munnar', addressRegion: 'Kerala', addressCountry: 'IN' },
    ...(activity.reviewCount > 0 ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: Number(activity.rating).toFixed(1), reviewCount: activity.reviewCount, bestRating: '5', worstRating: '1' } } : {})
  } : null);
  useJsonLd(activity ? {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: 'Experiences', item: `${SITE_URL}/experiences` },
      { '@type': 'ListItem', position: 3, name: activity.name, item: `${SITE_URL}/activity/${activity._id}` }
    ]
  } : null);

  useEffect(() => {
    if (activity) trackViewContent({ id: activity._id, name: activity.name, category: 'experience', price: activity.pricePerPerson });
  }, [activity?._id]); // eslint-disable-line react-hooks/exhaustive-deps

  const hasPrivate = typeof activity?.privatePrice === 'number';
  const isPrivate = Boolean(activity?.privateOnly || (hasPrivate && privatePick));

  // Visitors with dates are not asked for a day: it starts on their first one with places left,
  // and they can pick another of theirs.
  const tripDays = useAsync(activity && tripDates ? [activity._id, tripDates.checkIn, tripDates.checkOut, guests, isPrivate] : null, loadActivityDays);
  const theirDays = (tripDates && tripDays.data) || [];
  const openDays = theirDays.filter((d) => d.available);
  const date = choice.date || openDays[0]?.date || '';

  // The places left on the chosen day, and the exact price, worked out by the server the same
  // way as the request.
  const theirDay = theirDays.find((d) => d.date === date);
  const calendar = useAsync(activity && date && !theirDay ? [activity._id, date.slice(0, 7), guests, isPrivate] : null, loadActivityMonth);
  const dayEntry = theirDay || (date ? calendar.data?.days?.find((d) => d.date === date) : null);
  const time = choice.time || dayEntry?.slots?.find((s) => s.available)?.time || '';
  const quoteBody = activity && date ? {
    sightseeingSchedule: [{ sightseeing: activity._id, date, time: time || undefined, private: isPrivate || undefined }],
    numberOfPeople: guests,
    checkInDate: date,
    checkOutDate: addDaysInput(date, 1)
  } : null;
  const quote = useAsync(quoteBody, loadQuote);

  if (loading) return <SlidesPageSkeleton />;
  if (error || !activity) return <DetailNotFound title="Experience Not Found" backTo="/experiences" backLabel="See All Experiences" />;

  // Asks for a day only when there are no dates to work with.
  const datesReady = Boolean(date || (tripDates && !tripDays.error));
  const noneOpen = !date && tripDates && tripDays.data && !tripDays.loading;
  const availability = noneOpen
    ? { ok: false, text: `No places for ${plural(guests, 'person', 'people')} on your dates.` }
    : activityAvailability(dayEntry, time, guests, isPrivate);
  const quoteData = quoteBody ? quote.data : null;
  // When the day has no room, the line above already says so.
  const quoteError = quoteBody && quote.error && availability?.ok !== false ? messageFrom(quote.error) : '';
  const when = date ? formatDate(date) : tripDates && `${formatDate(tripDates.checkIn)} – ${formatDate(tripDates.checkOut)}`;
  const askSimilar = when ? whatsappLink(settings.whatsappNumber, `Hi! ${activity.name} is full on ${when} for ${plural(guests, 'person', 'people')}. Can you suggest another day or something similar?`) : '';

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
  const keepTrip = (changes) => mine && saveToTrip({ date, time, isPrivate, ...changes });

  const handleAddToTrip = () => {
    saveToTrip({ date, time, isPrivate });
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
      datesReady={datesReady}
      tripDates={tripDates}
      openDays={openDays.map((d) => d.date)}
      date={date}
      time={time}
      dayEntry={dayEntry}
      guests={guests}
      guestOptions={guestOptions}
      canChoosePrivate={hasPrivate && !activity.privateOnly}
      isPrivate={isPrivate}
      onOpenPicker={() => setChoosingDay(true)}
      onDay={(day) => {
        setChoice({ date: day, time: '' });
        keepTrip({ date: day, time: '' });
      }}
      onTime={(value) => {
        setChoice({ date, time: value });
        keepTrip({ time: value });
      }}
      onGuests={(value) => changeDates({ guests: value })}
      onPrivate={(value) => {
        setPrivatePick(value);
        keepTrip({ isPrivate: value });
      }}
      availability={availability}
      askSimilar={askSimilar}
      othersLink={tripDates ? `/experiences${datesQuery(tripDates)}` : ''}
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
          <button type="button" onClick={datesReady ? showCard : () => setChoosingDay(true)} className={greenButton}>
            <CalendarDays className="h-5 w-5" strokeWidth={2} aria-hidden="true" /> {datesReady ? 'Book This Experience' : 'Check Availability'}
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
        <ActivityDatePicker activity={activity} guests={guests} isPrivate={isPrivate} date={date} time={time} tripStart={dates.checkIn} onApply={applyDay} onClose={() => setChoosingDay(false)} />
      )}
      {gallery !== null && <PhotoGallery photos={photos} start={gallery} title={activity.name} onClose={() => setGallery(null)} />}
      {requesting && (
        <RequestItemDialog
          type="activity"
          item={{ ...activity, availableDays: [date] }}
          search={{ checkIn: date, checkOut: addDaysInput(date, 1), guests }}
          initial={{ day: date, time, private: isPrivate }}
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
