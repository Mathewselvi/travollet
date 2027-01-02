import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth, useContent, useSettings, useTrip } from '../context/hooks';
import SkeletonLoader from '../components/common/SkeletonLoader';
import GuestDetails from '../components/GuestDetails';
import PlannerGuide from '../components/PlannerGuide';
import { WhatsAppIcon } from '../components/WhatsAppIcon';
import { packageAPI, userAPI } from '../utils/api';
import {
  addDaysInput, formatDate, formatDateTime, formatMoney, fromDateTimeInput, mealLabel, nightsBetween, plural,
  slotText, toDateTimeInput, todayInput, vehicleTypeLabel
} from '../utils/format';
import { forgetDates, knownDates, rememberDates } from '../utils/guestDates';
import { firstImage, handleImageError, hideBrokenImage, optimizedImage } from '../utils/images';
import { isValidPhone, PHONE_HINT, whatsappLink } from '../utils/contact';
import { EMPTY_GUEST, guestPayload, guestProblem } from '../utils/guest';
import { visitSource } from '../utils/visitSource';
import { trackLead } from '../utils/analytics';
import { messageFrom, toast } from '../utils/toast';
import { confirmDialog } from '../utils/confirm';
import { scrollToElement, scrollToTop } from '../utils/scroll';
import usePageMeta from '../utils/usePageMeta';
import { clearTripDraft as clearDraft, readTripDraft as readDraft, writeTripDraft as writeDraft } from '../utils/tripDraft';
import { WHOLE_NAME, isWholeBooking, mostInRoom, roomsText, sleepsText, wholeOf } from '../utils/stayRooms';
import { BUDGETS, budgetName, budgetOf, budgetRange } from '../utils/budgets';
import {
  firstGuideStep, GUIDE_STEPS, guideStepDone, guideStepIndex, guideStepLabel, guideWanted, nextGuideStep, rememberGuide
} from '../utils/plannerGuide';

const MAX_NIGHTS = 30;
const MAX_GUESTS = 50;
const HERO_IMAGE = 'https://images.unsplash.com/photo-1637066742971-726bee8d9f56?q=80&w=2000&auto=format&fit=crop';
// Step 1: stays grouped by what a night costs (from each stay's own price: utils/budgets.js).
const STYLES = BUDGETS.map((band) => ({ id: band.id, label: band.name, desc: budgetRange(band.id) }));
const STYLE_IDS = STYLES.map((s) => s.id);
const POINTS = ['Kochi Airport (COK)', 'Aluva Railway Station', 'Ernakulam Junction Railway Station', 'Madurai Airport', 'Coimbatore Airport', 'Other (add details below)'];
const EMPTY_TRANSFER = {
  enabled: false, vehicles: [], pickupPoint: POINTS[0], arrivalFlight: '', arrivalTime: '',
  dropPoint: POINTS[0], departureFlight: '', departureTime: ''
};

// The part of the page each guide step points at.
const GUIDE_TARGETS = {
  dates: 'plan-dates', stay: 'plan-style', vehicle: 'plan-vehicle', experiences: 'plan-experiences', pickup: 'plan-pickup', send: 'trip-summary'
};
// The gold outline of a selected stay, used for the part of the page the guide points at.
const GUIDED = 'border-gold ring-2 ring-gold/30';

const labelClass = 'block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2';
const fieldClass = 'w-full px-4 py-3 bg-white border border-gray-300 text-black rounded-lg focus:outline-none focus:border-black focus:ring-1 focus:ring-black transition-colors';

// A trip needs at least one thing: a stay, a vehicle, an experience or a pickup.
const hasChoice = (form) => Boolean(form.stayId || form.transportationId || form.activities.length
  || (form.transfer.enabled && form.transfer.vehicles.length));

const validDates = (dates) => {
  const { checkIn, checkOut } = dates || {};
  return Boolean(checkIn && checkOut && checkIn >= todayInput() && checkOut > checkIn
    && nightsBetween(checkIn, checkOut) <= MAX_NIGHTS);
};

// "₹1,500 - ₹2,000" from the stays of one style that are free on the chosen dates.
const priceRange = (stays) => {
  const prices = stays.map((s) => Number(s.pricePerNight)).filter((p) => p > 0);
  if (!prices.length) return 'Not available';
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  return low === high ? formatMoney(low) : `${formatMoney(low)} - ${formatMoney(high)}`;
};

// Where the form starts: the saved draft (after logging in or visiting a stay's page), dates from
// a link or already chosen on another page, then anything added to the trip while browsing.
const initialForm = (searchParams, trip) => {
  const urlDates = { checkIn: searchParams.get('checkIn') || '', checkOut: searchParams.get('checkOut') || '' };
  const hasUrlDates = Boolean(urlDates.checkIn && urlDates.checkOut);
  const urlGuests = Math.min(MAX_GUESTS, Number(searchParams.get('guests')) || 0);
  const urlStyle = STYLE_IDS.includes(searchParams.get('category')) ? searchParams.get('category') : '';
  const draft = readDraft();

  if (draft && !draft.editingId) {
    const category = urlStyle || draft.category;
    if (!hasUrlDates) {
      const confirmed = Boolean(draft.datesConfirmed && validDates(draft.dates));
      const chosen = confirmed ? null : knownDates(trip);
      return { ...draft, category, dates: { ...draft.dates, ...chosen }, datesConfirmed: confirmed || Boolean(chosen) };
    }
    const dates = { ...draft.dates, ...urlDates, guests: urlGuests || draft.dates?.guests || 2 };
    return { ...draft, category, dates, datesConfirmed: validDates(dates) };
  }

  const tripDates = hasUrlDates ? null : knownDates(trip) || (validDates(trip.dates) ? trip.dates : null);
  const dates = tripDates
    ? { checkIn: tripDates.checkIn, checkOut: tripDates.checkOut, guests: Number(tripDates.guests) || 2, rooms: '' }
    : { ...urlDates, guests: urlGuests || 2, rooms: '' };
  return {
    dates,
    datesConfirmed: Boolean(hasUrlDates || tripDates) && validDates(dates),
    category: urlStyle || (trip.stay ? budgetOf(trip.stay.pricePerNight) : ''),
    stayId: trip.stay?._id || '',
    // Chosen on the stay's own page.
    roomTypeId: trip.stay?.chosenRoomTypeId || '',
    mealPlan: trip.stay?.chosenMealPlan || '',
    transportationId: trip.transportation?._id || '',
    vehicleCount: trip.transportation?.chosenCount || 1,
    activities: trip.sightseeing.map((s) => {
      const inside = s.chosenDate && dates.checkIn && dates.checkOut && s.chosenDate >= dates.checkIn && s.chosenDate <= dates.checkOut;
      return { id: s._id, date: inside ? s.chosenDate : '', time: inside ? s.chosenTime || '' : '', private: Boolean(s.chosenPrivate) };
    }),
    transfer: EMPTY_TRANSFER,
    specialRequests: ''
  };
};

// The request body the server expects (prices are never sent: the server works them out).
// The stay is optional: a trip can be just a vehicle, experiences or a pickup.
const buildPayload = (form) => ({
  stayId: form.stayId || '',
  roomTypeId: form.stayId && form.roomTypeId ? form.roomTypeId : undefined,
  mealPlan: form.stayId && form.mealPlan ? form.mealPlan : undefined,
  numberOfRooms: form.stayId && form.dates.rooms ? Number(form.dates.rooms) : undefined,
  transportationId: form.transportationId || '',
  vehicleCount: form.transportationId ? Number(form.vehicleCount) || 1 : undefined,
  sightseeingSchedule: form.activities.map((a) => ({
    sightseeing: a.id, date: a.date || undefined, time: a.date && a.time ? a.time : undefined, private: a.private || undefined
  })),
  numberOfPeople: Number(form.dates.guests),
  checkInDate: form.dates.checkIn,
  checkOutDate: form.dates.checkOut,
  airportPickup: form.transfer.enabled && form.transfer.vehicles.length > 0,
  airportTransferDetails: form.transfer.enabled ? {
    vehicles: form.transfer.vehicles.map(({ vehicleType, count }) => ({ vehicleType, count })),
    pickupPoint: form.transfer.arrivalTime ? form.transfer.pickupPoint : undefined,
    arrivalFlight: form.transfer.arrivalFlight || undefined,
    arrivalTime: fromDateTimeInput(form.transfer.arrivalTime),
    dropPoint: form.transfer.departureTime ? form.transfer.dropPoint : undefined,
    departureFlight: form.transfer.departureFlight || undefined,
    departureTime: fromDateTimeInput(form.transfer.departureTime)
  } : undefined
});

// Turns a saved draft booking (from "Edit" in My Trips) back into the form.
const formFromBooking = (pkg) => ({
  dates: {
    checkIn: pkg.checkInDate.slice(0, 10),
    checkOut: pkg.checkOutDate.slice(0, 10),
    guests: pkg.numberOfPeople,
    rooms: pkg.numberOfRooms ? String(pkg.numberOfRooms) : ''
  },
  datesConfirmed: pkg.checkInDate.slice(0, 10) >= todayInput(),
  category: pkg.stayId ? budgetOf(pkg.stayId.pricePerNight) : '',
  stayId: pkg.stayId?._id || '',
  roomTypeId: pkg.roomTypeId || '',
  mealPlan: pkg.mealPlan || '',
  transportationId: pkg.transportationId?._id || '',
  vehicleCount: pkg.vehicleCount || 1,
  activities: (pkg.sightseeingSchedule?.length
    ? pkg.sightseeingSchedule.map((s) => ({ id: s.sightseeing?._id || s.sightseeing, date: s.date.slice(0, 10), time: s.time || '', private: Boolean(s.private) }))
    : (pkg.sightseeingIds || []).map((s) => ({ id: s._id || s, date: '', time: '', private: false }))),
  transfer: pkg.airportPickup && pkg.airportTransferDetails ? {
    enabled: true,
    vehicles: (pkg.airportTransferDetails.vehicles || []).map(({ vehicleType, count }) => ({ vehicleType, count })),
    pickupPoint: pkg.airportTransferDetails.pickupPoint || POINTS[0],
    arrivalFlight: pkg.airportTransferDetails.arrivalFlight || '',
    arrivalTime: toDateTimeInput(pkg.airportTransferDetails.arrivalTime),
    dropPoint: pkg.airportTransferDetails.dropPoint || POINTS[0],
    departureFlight: pkg.airportTransferDetails.departureFlight || '',
    departureTime: toDateTimeInput(pkg.airportTransferDetails.departureTime)
  } : EMPTY_TRANSFER,
  specialRequests: pkg.specialRequests || ''
});

const ICONS = {
  stay: 'M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4',
  transport: 'M5 10l7-7m0 0l7 7m-7-7v18',
  experiences: 'M15 5v2m0 4v2m0 4v2M5 5a2 2 0 00-2 2v3a2 2 0 110 4v3a2 2 0 002 2h14a2 2 0 002-2v-3a2 2 0 110-4V7a2 2 0 00-2-2H5z'
};

const PinIcon = () => (
  <svg className="w-3 h-3 text-gold shrink-0" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true"><path fillRule="evenodd" d="M5.05 4.05a7 7 0 119.9 9.9L10 18.9l-4.95-4.95a7 7 0 010-9.9zM10 11a2 2 0 100-4 2 2 0 000 4z" clipRule="evenodd" /></svg>
);

const Hero = ({ image, eyebrow }) => (
  <div className="relative text-white pt-32 pb-24 px-6 overflow-hidden bg-black">
    <div className="absolute inset-0 z-0">
      {image && <img src={image} alt="" fetchPriority="high" onError={hideBrokenImage} className="w-full h-full object-cover" />}
      <div className="absolute inset-0 bg-black/60"></div>
    </div>
    <div className="relative z-10 max-w-7xl mx-auto text-center">
      <span className="text-gold text-xs font-bold uppercase tracking-[0.2em] mb-4 block animate-fade-in-up">{eyebrow}</span>
      <h1 className="text-4xl md:text-5xl font-bold mb-4 font-serif">Customize Your Escape</h1>
      <p className="text-gray-200 max-w-2xl mx-auto font-light leading-relaxed">
        Design a travel experience essentially tailored to your preferences. Select your stay, transport, and adventures.
      </p>
    </div>
  </div>
);

const SectionSkeletons = () => [1, 2, 3].map((i) => (
  <div key={i} className="bg-white p-8 rounded-2xl shadow-sm border border-gray-100">
    <div className="flex items-center gap-4 mb-6">
      <SkeletonLoader height="h-8" width="w-8" className="rounded-full" />
      <SkeletonLoader height="h-6" width="w-48" />
    </div>
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      <SkeletonLoader height="h-48" className="rounded-xl" />
      <SkeletonLoader height="h-48" className="rounded-xl" />
    </div>
  </div>
));

// Shown while a saved booking is loaded for editing.
const PlannerSkeleton = () => (
  <div className="min-h-screen bg-gray-50 pb-20" aria-busy="true">
    <div className="relative pt-32 pb-24 px-6 bg-black flex flex-col items-center">
      <SkeletonLoader height="h-4" width="w-48" className="mb-4 bg-gray-800" />
      <SkeletonLoader height="h-12" width="w-3/4 md:w-1/2" className="mb-4 bg-gray-800" />
      <SkeletonLoader height="h-6" width="w-full md:w-2/3" className="bg-gray-800" />
    </div>
    <div className="max-w-7xl mx-auto px-4 md:px-6 -mt-16 relative z-20">
      <div className="bg-white p-8 rounded-2xl shadow-xl border border-gray-100 mb-12">
        <div className="flex justify-center mb-8">
          <SkeletonLoader height="h-8" width="w-64" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[1, 2, 3].map((i) => <SkeletonLoader key={i} height="h-40" className="rounded-xl" />)}
        </div>
      </div>
      <div className="flex flex-col lg:flex-row gap-8">
        <div className="flex-1 space-y-12 pb-12">
          <SectionSkeletons />
        </div>
        <div className="lg:w-1/3">
          <div className="bg-white rounded-2xl shadow-xl border border-gray-100 overflow-hidden h-96 p-6">
            <SkeletonLoader height="h-8" width="w-full" className="mb-6" />
            <div className="space-y-4">
              <SkeletonLoader height="h-12" width="w-full" />
              <SkeletonLoader height="h-12" width="w-full" />
              <SkeletonLoader height="h-12" width="w-full" />
            </div>
          </div>
        </div>
      </div>
    </div>
    <span className="sr-only" role="status">Loading your trip…</span>
  </div>
);

const Section = ({ id, number, title, hint, action, guided, children }) => (
  <section id={id} className={`bg-white p-6 md:p-8 rounded-2xl shadow-sm border transition-all duration-500 ${guided ? GUIDED : 'border-gray-100'}`}>
    <div className={`flex flex-wrap items-center gap-4 ${hint ? 'mb-2' : 'mb-6'}`}>
      <div className="w-8 h-8 rounded-full bg-black text-white flex items-center justify-center font-bold text-sm shrink-0">{number}</div>
      <h2 className="text-xl font-bold text-black">{title}</h2>
      {action}
    </div>
    {hint && <p className="text-sm text-gray-500 mb-6 md:ml-12">{hint}</p>}
    {children}
  </section>
);

const Notice = ({ children }) => (
  <div className="mb-6 p-3 rounded-lg bg-amber-50 text-amber-800 text-sm flex flex-wrap items-center gap-2" role="status">{children}</div>
);

const ReadOnlyField = ({ id, label, type = 'text', value }) => (
  <div>
    <label htmlFor={id} className={labelClass}>{label}</label>
    <input
      id={id}
      type={type}
      value={value}
      readOnly
      className="w-full px-4 py-3 bg-gray-100 border border-gray-300 text-gray-500 rounded-lg focus:outline-none cursor-not-allowed"
    />
  </div>
);

const SummaryRow = ({ icon, label, last, children }) => (
  <div className={`flex items-start gap-3 ${last ? '' : 'pb-4 border-b border-gray-100'}`}>
    <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center shrink-0">
      <svg className="w-4 h-4 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d={icon} /></svg>
    </div>
    <div className="min-w-0">
      <p className="text-xs text-gray-500 uppercase tracking-wide">{label}</p>
      {children}
    </div>
  </div>
);

const NotSelected = () => <p className="text-sm text-gray-400 italic">Not selected</p>;

const PriceRow = ({ label, amount }) => (
  <div className="flex justify-between text-sm text-gray-600">
    <span>{label}</span>
    <span>{formatMoney(amount)}</span>
  </div>
);

const CustomizePage = () => {
  usePageMeta('Plan your trip', 'Customize your Munnar escape: pick a stay, transport and experiences and see the price as you go. Nothing to pay online.');
  const [searchParams] = useSearchParams();
  const editingId = searchParams.get('package');
  const navigate = useNavigate();
  const { trip, clearTrip } = useTrip();
  const { isAuthenticated, user } = useAuth();
  const { content, loading: contentLoading } = useContent();
  const { settings } = useSettings();

  const [form, setForm] = useState(() => {
    if (!editingId) return initialForm(searchParams, trip);
    const draft = readDraft();
    return draft?.editingId === editingId ? draft : null;
  });
  const [phone, setPhone] = useState('');
  const [guest, setGuest] = useState(EMPTY_GUEST);
  const [submitting, setSubmitting] = useState(false);
  const draftIdRef = useRef(editingId);

  // Step-by-step guide for first-time visitors. It stays on a step until they move on, so a
  // choice is confirmed where they made it ("Tea Valley Homestay added") before the next step.
  const [guideOpen, setGuideOpen] = useState(() => !editingId && guideWanted());
  const [guideStep, setGuideStep] = useState(() => (form ? firstGuideStep(form) : 'dates'));
  // On phones the guide steps aside once the trip summary (with the Request button) is on screen.
  const [summaryOnScreen, setSummaryInView] = useState(false);
  const datesConfirmed = Boolean(form?.datesConfirmed);
  const summaryInView = datesConfirmed && summaryOnScreen;
  useEffect(() => {
    const summary = document.getElementById('trip-summary');
    if (!summary || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(([entry]) => setSummaryInView(entry.isIntersecting));
    observer.observe(summary);
    return () => observer.disconnect();
  }, [datesConfirmed]);
  // The floating chat button would cover the guide on phones (CSS in index.css).
  const guideOnScreen = guideOpen && Boolean(form) && !summaryInView;
  useEffect(() => {
    if (!guideOnScreen) return undefined;
    document.body.dataset.guide = 'open';
    return () => {
      delete document.body.dataset.guide;
    };
  }, [guideOnScreen]);

  // Editing a saved draft from "My Trips": load it.
  useEffect(() => {
    if (!editingId || form) return undefined;
    let active = true;
    packageAPI.getPackageDetails(editingId)
      .then(({ data }) => {
        if (!active) return;
        if (data.status !== 'draft') {
          toast.error('This booking has already been sent, so it can no longer be edited here.');
          navigate(`/package/${editingId}`, { replace: true });
          return;
        }
        setForm({ ...formFromBooking(data), editingId });
      })
      .catch((error) => {
        if (!active) return;
        toast.error(error);
        navigate('/dashboard', { replace: true });
      });
    return () => {
      active = false;
    };
  }, [editingId, form, navigate]);

  // Remember the trip while the visitor browses, logs in or refreshes.
  useEffect(() => {
    if (form) writeDraft({ ...form, editingId: editingId || undefined });
  }, [form, editingId]);

  // Stays, vehicles and experiences available for the chosen dates and group.
  const optionsKey = form?.datesConfirmed ? `${form.dates.checkIn}|${form.dates.checkOut}|${form.dates.guests}` : null;
  const [options, setOptions] = useState({ key: null });
  const optionsLoading = Boolean(optionsKey) && options.key !== optionsKey;

  useEffect(() => {
    if (!optionsKey) return undefined;
    let active = true;
    const [checkIn, checkOut, guests] = optionsKey.split('|');
    const params = { checkIn, checkOut, guests };
    Promise.all([
      userAPI.getStays('all', params),
      userAPI.getTransportation(params),
      userAPI.getSightseeing(params),
      userAPI.getAirportTransfers()
    ])
      .then(([stays, vehicles, activities, transfers]) => {
        if (active) {
          setOptions({
            key: optionsKey, stays: stays.data, vehicles: vehicles.data, activities: activities.data, transfers: transfers.data, error: false
          });
        }
      })
      .catch(() => active && setOptions({ key: optionsKey, stays: [], vehicles: [], activities: [], transfers: [], error: true }));
    return () => {
      active = false;
    };
  }, [optionsKey]);

  // Live price from the server.
  const pricingKey = useMemo(
    () => (form?.datesConfirmed && hasChoice(form) ? JSON.stringify(buildPayload(form)) : null),
    [form]
  );
  const [pricing, setPricing] = useState({ key: null, data: null, error: '' });
  const pricingLoading = Boolean(pricingKey) && pricing.key !== pricingKey;

  useEffect(() => {
    if (!pricingKey) return undefined;
    let active = true;
    const timer = setTimeout(() => {
      userAPI.calculatePrice(JSON.parse(pricingKey))
        .then((r) => active && setPricing({ key: pricingKey, data: r.data, error: '' }))
        .catch((e) => active && setPricing({ key: pricingKey, data: null, error: messageFrom(e) }));
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [pricingKey]);

  if (!form) return <PlannerSkeleton />;

  const heroImage = contentLoading ? null : optimizedImage(content.customize_hero_bg || HERO_IMAGE, 2000);
  const { dates } = form;
  const guests = Number(dates.guests) || 1;
  const nights = nightsBetween(dates.checkIn, dates.checkOut);
  const optionsReady = Boolean(optionsKey) && options.key === optionsKey;
  const stays = optionsReady ? options.stays : [];
  const selectedStay = stays.find((s) => s._id === form.stayId);
  // The group chosen, else the chosen stay's, else the first group with stays free on the dates.
  const style = STYLE_IDS.includes(form.category)
    ? form.category
    : (selectedStay ? budgetOf(selectedStay.pricePerNight) : (STYLE_IDS.find((id) => stays.some((s) => budgetOf(s.pricePerNight) === id)) || STYLE_IDS[0]));
  const styleStays = stays.filter((s) => budgetOf(s.pricePerNight) === style);
  const stayGone = optionsReady && form.stayId && !selectedStay;
  const vehicles = optionsReady ? options.vehicles : [];
  const selectedVehicle = vehicles.find((v) => v._id === form.transportationId);
  const vehicleGone = optionsReady && form.transportationId && !selectedVehicle;
  const activityById = new Map((optionsReady ? options.activities : []).map((a) => [a._id, a]));
  const missingActivities = optionsReady ? form.activities.filter((a) => !activityById.has(a.id)) : [];
  const price = pricing.key === pricingKey ? pricing : { data: null, error: '' };
  const needsPhone = isAuthenticated && !user?.phone;
  // Requests without an account hold for at most a day (same rule as the server).
  const holdHours = isAuthenticated ? settings.requestHoldHours || 48 : Math.min(settings.requestHoldHours || 48, 24);
  const vehicleCount = Number(form.vehicleCount) || 1;
  const maxVehicles = Math.max(1, Math.min(10, selectedVehicle?.freeCount || 1));
  const vehicleName = selectedVehicle ? `${vehicleCount > 1 ? `${vehicleCount} × ` : ''}${selectedVehicle.name}` : '';
  const chosenSomething = hasChoice(form);

  const update = (changes) => setForm((prev) => ({ ...prev, ...changes }));
  const updateDates = (changes) => setForm((prev) => ({ ...prev, dates: { ...prev.dates, ...changes } }));
  const updateTransfer = (changes) => setForm((prev) => ({ ...prev, transfer: { ...prev.transfer, ...changes } }));

  const setCheckIn = (value) => updateDates({
    checkIn: value,
    checkOut: !value || (dates.checkOut && dates.checkOut > value) ? dates.checkOut : addDaysInput(value, 2)
  });

  const changeDates = () => {
    update({ datesConfirmed: false });
    scrollToTop();
  };

  const confirmDates = (event) => {
    event.preventDefault();
    const count = Number(dates.guests);
    if (!dates.checkIn || dates.checkIn < todayInput()) return toast.error('Please choose a check-in date from today onwards.');
    if (!dates.checkOut || dates.checkOut <= dates.checkIn) return toast.error('Check-out must be after check-in.');
    if (nights > MAX_NIGHTS) return toast.error(`For stays longer than ${MAX_NIGHTS} nights, please message us for a custom quote.`);
    if (!Number.isInteger(count) || count < 1 || count > MAX_GUESTS) return toast.error(`Please enter between 1 and ${MAX_GUESTS} travellers.`);
    // The guide moves on from the dates (or back to where it was, after changing dates).
    if (guideStep === 'dates') setGuideStep(firstGuideStep({ ...form, datesConfirmed: true }));
    // Keep each experience on a day inside the new dates.
    rememberDates({ checkIn: dates.checkIn, checkOut: dates.checkOut, guests: count });
    setForm((prev) => ({
      ...prev,
      datesConfirmed: true,
      dates: { ...prev.dates, guests: count },
      activities: prev.activities.map((a) => (a.date && (a.date < prev.dates.checkIn || a.date > prev.dates.checkOut) ? { ...a, date: '' } : a))
    }));
    return undefined;
  };

  const toggleActivity = (activity) => {
    setForm((prev) => {
      if (prev.activities.some((a) => a.id === activity._id)) {
        return { ...prev, activities: prev.activities.filter((a) => a.id !== activity._id) };
      }
      const days = activity.availableDays || [];
      const date = days.find((d) => d > prev.dates.checkIn) || days[0] || '';
      return { ...prev, activities: [...prev.activities, { id: activity._id, date, time: activity.slots?.[0]?.time || '', private: Boolean(activity.privateOnly) }] };
    });
  };

  const setActivityDay = (id, date) => update({ activities: form.activities.map((a) => (a.id === id ? { ...a, date } : a)) });
  const setActivity = (id, changes) => update({ activities: form.activities.map((a) => (a.id === id ? { ...a, ...changes } : a)) });

  const changeVehicleCount = (option, delta) => {
    setForm((prev) => {
      const current = prev.transfer.vehicles.find((v) => v.vehicleType === option.vehicleType)?.count || 0;
      const count = Math.max(0, Math.min(10, current + delta));
      const others = prev.transfer.vehicles.filter((v) => v.vehicleType !== option.vehicleType);
      return { ...prev, transfer: { ...prev.transfer, vehicles: count ? [...others, { vehicleType: option.vehicleType, count }] : others } };
    });
  };

  const startOver = async () => {
    const ok = await confirmDialog({ title: 'Start over?', message: 'This clears your dates and choices.', confirmText: 'Start over', danger: true });
    if (!ok) return;
    clearDraft();
    clearTrip();
    forgetDates();
    setForm(initialForm(new URLSearchParams(), { stay: null, transportation: null, sightseeing: [], dates: null }));
    setGuideStep('dates');
    scrollToTop();
  };

  const whatsappText = () => {
    const lines = [
      'Hi! I would like to book this trip:',
      `Dates: ${formatDate(dates.checkIn)} – ${formatDate(dates.checkOut)} (${plural(nights, 'night')}), ${plural(guests, 'traveller')}`,
      selectedStay && `Stay: ${selectedStay.name}${price.data ? ` (${roomsText(price.data)}${price.data.roomTypeName && !isWholeBooking(price.data) ? `, ${price.data.roomTypeName}` : ''}${price.data.mealPlan ? `, ${mealLabel(price.data.mealPlan)}` : ''})` : ''}`,
      selectedVehicle && `Transport: ${vehicleName}`,
      form.activities.length > 0 && `Experiences: ${form.activities.map((a) => `${activityById.get(a.id)?.name || 'Experience'}${a.date ? ` (${formatDate(a.date, { year: undefined })})` : ''}`).join(', ')}`,
      form.transfer.enabled && form.transfer.arrivalTime && `Pickup: ${form.transfer.pickupPoint}, ${formatDateTime(fromDateTimeInput(form.transfer.arrivalTime))}`,
      form.transfer.enabled && form.transfer.departureTime && `Drop: ${form.transfer.dropPoint}, ${formatDateTime(fromDateTimeInput(form.transfer.departureTime))}`,
      price.data && `Estimated total: ${formatMoney(price.data.pricing.grandTotal)}`
    ];
    return lines.filter(Boolean).join('\n');
  };
  const waHref = form.datesConfirmed && chosenSomething ? whatsappLink(settings.whatsappNumber, whatsappText()) : null;

  const submit = async () => {
    if (!form.datesConfirmed) return toast.error('Please choose your dates first.');
    if (!chosenSomething) return toast.error('Please choose a stay, a vehicle, an experience or a pickup.');
    if (stayGone) return toast.error('The stay you picked is not free for these dates. Please choose another, or remove it.');
    if (vehicleGone || missingActivities.length) return toast.error('Some of your choices are not available on these dates. Please update them.');
    if (form.transfer.enabled) {
      if (!form.transfer.vehicles.length) return toast.error('Choose a vehicle for your pickup/drop, or switch it off.');
      if (!form.transfer.arrivalTime && !form.transfer.departureTime) return toast.error('Add your arrival time, departure time, or both.');
    }
    if (price.error) return toast.error(price.error);
    if (needsPhone && !isValidPhone(phone)) return toast.error(`Please add your phone number: ${PHONE_HINT}.`);
    const guestError = isAuthenticated ? '' : guestProblem(guest);
    if (guestError) return toast.error(guestError);

    setSubmitting(true);
    try {
      const payload = { ...buildPayload(form), specialRequests: form.specialRequests };
      // No account: the request is sent in one step with the visitor's name and phone.
      if (!isAuthenticated) {
        const { data } = await packageAPI.requestTrip({ ...payload, customer: guestPayload(guest), attribution: visitSource() });
        trackLead({ type: 'trip-planner', value: data.package?.pricing?.grandTotal });
        rememberGuide(false);
        clearDraft();
        clearTrip();
        navigate(`/booking-success/${data.package._id}`, { state: { booking: data.package } });
        return undefined;
      }
      // If sending fails after saving, a retry updates the same draft instead of creating another.
      if (draftIdRef.current) {
        await packageAPI.updatePackage(draftIdRef.current, payload);
      } else {
        const { data } = await packageAPI.createPackage(payload);
        draftIdRef.current = data.package._id;
      }
      await packageAPI.submitBookingRequest(draftIdRef.current, { phone: needsPhone ? phone : undefined, attribution: visitSource() });
      trackLead({ type: 'trip-planner' });
      rememberGuide(false);
      clearDraft();
      clearTrip();
      navigate(`/booking-success/${draftIdRef.current}`);
    } catch (error) {
      toast.error(error);
    } finally {
      setSubmitting(false);
    }
    return undefined;
  };

  const chosenNames = form.activities.map((a) => activityById.get(a.id)?.name).filter(Boolean);

  // ---------------------------------------------------------------- guide
  const currentStep = form.datesConfirmed ? (guideStep === 'dates' ? firstGuideStep(form) : guideStep) : 'dates';
  const guided = (step) => guideOpen && currentStep === step;
  const showStep = (step) => scrollToElement(document.getElementById(GUIDE_TARGETS[step]));
  const goToStep = (step) => {
    setGuideStep(step);
    showStep(step);
  };
  const closeGuide = () => {
    setGuideOpen(false);
    rememberGuide(false);
  };
  const openGuide = () => {
    setGuideOpen(true);
    rememberGuide(true);
    setGuideStep(form.datesConfirmed ? firstGuideStep(form) : 'dates');
  };
  const stepDone = guideStepDone(currentStep, form);
  const afterStep = nextGuideStep(currentStep, form);
  const nextButton = { label: `Next: ${guideStepLabel(afterStep)}`, onClick: () => goToStep(afterStep) };
  const showButton = { label: 'Show me', onClick: () => showStep(currentStep) };
  const skipButton = (label) => ({ label, onClick: () => goToStep(afterStep) });
  const travellers = plural(guests, 'traveller');
  const roomsChosen = price.data?.numberOfRooms ? roomsText(price.data) : plural(Number(dates.rooms) || selectedStay?.roomsNeeded || 1, 'room');

  const guideCopy = () => {
    switch (currentStep) {
      case 'dates':
        return {
          title: 'When are you coming?',
          text: 'Choose your dates and how many are travelling, then tap Find Available Options. Next you pick a stay, transport and things to do. Nothing to pay online.'
        };
      case 'stay':
        return stepDone ? {
          title: `${selectedStay?.name || 'Your stay'} added`,
          text: `${roomsChosen} for ${travellers}. Tap it again to remove it, or tap another stay to change.`,
          primary: nextButton
        } : {
          title: 'Choose where you stay',
          text: `Pick Basic, Premium or Luxury to see stays at that price, then tap a stay to add it. We work out the rooms for ${travellers}.`,
          secondary: skipButton('No stay needed'),
          primary: showButton
        };
      case 'vehicle':
        return stepDone ? {
          title: `${vehicleName || 'Your vehicle'} added`,
          text: `For all ${plural(nights, 'day')} of your trip. Use + if your group needs more than one.`,
          primary: nextButton
        } : {
          title: 'Need transport?',
          text: 'Tap a car with a driver, a jeep or a scooter to add it for your whole trip.',
          secondary: skipButton('Skip'),
          primary: showButton
        };
      case 'experiences':
        return stepDone ? {
          title: `${plural(form.activities.length, 'experience')} added`,
          text: 'Pick a day for each, or leave "Any day" and we will plan it. You can add more.',
          primary: nextButton
        } : {
          title: 'Add things to do',
          text: 'Tap an experience to add it, then pick a day for it, or leave "Any day" and we will plan it.',
          secondary: skipButton('Skip'),
          primary: showButton
        };
      case 'pickup':
        if (stepDone) return { title: 'Pickup added', text: 'We will meet you at the airport or station at the time you gave.', primary: nextButton };
        return {
          title: form.transfer.enabled ? 'Almost there' : 'Arriving by plane or train?',
          text: form.transfer.enabled
            ? 'Choose a pickup vehicle, then add your arrival time, departure time, or both.'
            : 'Switch on Airport Pickup & Drop and we will pick you up from the airport or railway station.',
          secondary: {
            label: 'No pickup needed',
            onClick: () => {
              updateTransfer({ enabled: false });
              goToStep(afterStep);
            }
          },
          primary: showButton
        };
      default:
        return chosenSomething ? {
          title: 'Check and send your request',
          text: `Check your trip and the price${isAuthenticated ? '' : ', add your name and phone'}, then tap ${editingId ? 'Update & Send Request' : 'Request Booking'}. We confirm by phone or WhatsApp within ${holdHours} hours. Nothing to pay now.`,
          primary: { label: 'Review & Send', onClick: () => showStep('send') }
        } : {
          title: 'Pick at least one thing',
          text: 'Choose a stay, transport, an experience or a pickup, then send your request.',
          primary: { label: 'Back to Stays', onClick: () => goToStep('stay') }
        };
    }
  };
  const stepIndex = guideStepIndex(currentStep);
  const progress = GUIDE_STEPS.map((step, i) => {
    if (i === stepIndex) return 'current';
    return i < stepIndex || guideStepDone(step.id, form) ? 'done' : 'todo';
  });
  const showPriceBar = form.datesConfirmed && Boolean(price.data);

  return (
    <div className="min-h-screen bg-gray-50 pb-28 lg:pb-20">
      <Hero image={heroImage} eyebrow={editingId ? 'Edit Your Journey' : 'Craft Your Journey'} />

      <div className="max-w-7xl mx-auto px-4 md:px-6 -mt-16 relative z-20">
        {!form.datesConfirmed && (
          <form
            id="plan-dates"
            onSubmit={confirmDates}
            className={`bg-white p-6 md:p-8 rounded-2xl shadow-xl border mb-12 max-w-2xl mx-auto transition-all duration-500 ${guided('dates') ? GUIDED : 'border-gray-100'}`}
          >
            <h2 className="text-2xl font-bold text-center font-serif text-black mb-8">Start Your Journey</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
              <div>
                <label htmlFor="trip-checkin" className={labelClass}>Check-in Date</label>
                <input id="trip-checkin" type="date" value={dates.checkIn} min={todayInput()} onChange={(e) => setCheckIn(e.target.value)} className={fieldClass} required />
              </div>
              <div>
                <label htmlFor="trip-checkout" className={labelClass}>Check-out Date</label>
                <input
                  id="trip-checkout"
                  type="date"
                  value={dates.checkOut}
                  min={dates.checkIn ? addDaysInput(dates.checkIn, 1) : todayInput()}
                  onChange={(e) => updateDates({ checkOut: e.target.value })}
                  className={fieldClass}
                  required
                />
              </div>
              <div>
                <label htmlFor="trip-guests" className={labelClass}>Number of Travelers</label>
                <input
                  id="trip-guests"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max={MAX_GUESTS}
                  value={dates.guests}
                  onChange={(e) => updateDates({ guests: e.target.value })}
                  className={fieldClass}
                  required
                />
              </div>
              <div>
                <label htmlFor="trip-rooms" className={labelClass}>Rooms</label>
                <select id="trip-rooms" value={dates.rooms} onChange={(e) => updateDates({ rooms: e.target.value })} className={fieldClass}>
                  <option value="">Auto (fewest that fit)</option>
                  {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
                <p className="text-xs text-gray-500 mt-2">Choose more if you&apos;d like extra space.</p>
              </div>
            </div>
            <button type="submit" className="w-full btn-unified bg-black text-white py-4 font-bold uppercase tracking-widest text-sm hover:bg-gray-800">
              Find Available Options
            </button>
            {!guideOpen && (
              <button type="button" onClick={openGuide} className="block mx-auto mt-2 py-2 -mb-2 text-xs text-gray-500 underline hover:text-black">
                How does this work?
              </button>
            )}
          </form>
        )}

        {form.datesConfirmed && (
          <>
            <div id="plan-style" className={`bg-white p-6 md:p-8 rounded-2xl shadow-xl border mb-12 transition-all duration-500 ${guided('stay') ? GUIDED : 'border-gray-100'}`}>
              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 mb-8">
                <span className="bg-black text-white text-xs font-bold px-3 py-1 rounded-full uppercase tracking-wider">Step 1</span>
                <h2 className="text-2xl font-bold text-center font-serif text-black">Choose Your Budget</h2>
                <button type="button" onClick={changeDates} className="py-2 -my-2 text-xs text-gray-500 underline md:ml-4 hover:text-black">Change Dates</button>
                {!guideOpen && <button type="button" onClick={openGuide} className="py-2 -my-2 text-xs text-gray-500 underline hover:text-black">How it works</button>}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6" role="group" aria-label="Budget per night">
                {STYLES.map((s) => {
                  const active = style === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => update({ category: s.id })}
                      className={`cursor-pointer border-2 rounded-xl p-6 transition-all duration-300 hover:shadow-lg text-center ${active
                        ? 'border-gold bg-black text-white transform -translate-y-1'
                        : 'border-gray-100 bg-gray-50 text-black hover:border-gray-300'}`}
                    >
                      <span className="block font-bold text-xl mb-2">{s.label}</span>
                      <span className={`block text-sm font-bold uppercase tracking-wider mb-3 ${active ? 'text-gold' : 'text-gray-500'}`}>
                        {optionsReady ? priceRange(stays.filter((stay) => budgetOf(stay.pricePerNight) === s.id)) : '…'}
                      </span>
                      <span className={`block text-sm ${active ? 'text-gray-300' : 'text-gray-500'}`}>{s.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col lg:flex-row gap-8">
              <div className="flex-1 min-w-0 space-y-12 pb-12">
                {optionsLoading ? (
                  <SectionSkeletons />
                ) : options.error ? (
                  <div className="bg-white p-8 rounded-2xl shadow-sm border border-gray-100 text-center text-gray-600">
                    We couldn&apos;t load the options. Please check your connection and refresh the page.
                  </div>
                ) : (
                  <>
                    <Section
                      id="plan-stay"
                      number="2"
                      title="Select Accommodation"
                      guided={guided('stay')}
                      hint={styleStays.length ? 'Only need a vehicle or experiences? Skip this. Tap a selected stay again to remove it.' : null}
                    >
                      {stayGone && (
                        <Notice>
                          The stay you picked isn&apos;t free for these dates or this group. Please choose another, or
                          <button type="button" className="underline font-semibold" onClick={() => update({ stayId: '', roomTypeId: '', mealPlan: '' })}>remove it</button>.
                        </Notice>
                      )}
                      {styleStays.length === 0 ? (
                        <div className="text-center py-8 text-gray-500">
                          <p className="italic">
                            No {budgetName(style).toLowerCase()} stays are free for these dates and group. Try another budget, other dates, or{' '}
                            <Link to="/contact" className="underline hover:text-black">ask us</Link>.
                          </p>
                          {/* The groups that do have stays, one tap away. */}
                          <div className="mt-4 flex flex-wrap justify-center gap-3">
                            {STYLES.filter((s) => s.id !== style).map((s) => {
                              const count = stays.filter((stay) => budgetOf(stay.pricePerNight) === s.id).length;
                              return count > 0 && (
                                <button key={s.id} type="button" onClick={() => update({ category: s.id })} className="rounded-full border border-black px-4 py-2 text-sm font-semibold text-black transition-colors hover:bg-black hover:text-white">
                                  See {s.label} stays ({count})
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                          {styleStays.map((stay) => {
                            const selected = form.stayId === stay._id;
                            return (
                              <div
                                key={stay._id}
                                className={`group relative rounded-xl overflow-hidden bg-white border-2 transition-all duration-300 ${selected ? 'border-gold ring-2 ring-gold/20' : 'border-transparent hover:shadow-xl'}`}
                              >
                                <button type="button" onClick={() => update({ stayId: selected ? '' : stay._id, roomTypeId: selected ? '' : stay.quote?.roomTypeId || '', mealPlan: '' })} aria-pressed={selected} className="block w-full text-left cursor-pointer">
                                  <span className="block aspect-video bg-gray-200 relative overflow-hidden">
                                    <img
                                      src={firstImage(stay, 700)}
                                      alt=""
                                      loading="lazy"
                                      decoding="async"
                                      onError={handleImageError}
                                      className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                                    />
                                    <span className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent"></span>
                                    <span className="absolute bottom-4 left-4 right-4 text-white">
                                      <span className="block font-bold text-lg leading-tight mb-1">{stay.name}</span>
                                      {stay.location && <span className="text-sm opacity-90 flex items-center gap-1"><PinIcon />{stay.location}</span>}
                                    </span>
                                    {selected && (
                                      <span className="absolute top-3 right-3 bg-gold text-black text-xs font-bold px-2 py-1 rounded shadow-sm">SELECTED</span>
                                    )}
                                  </span>
                                  <span className="block p-4 bg-white border-t border-gray-100">
                                    <span className="flex justify-between items-center">
                                      <span>
                                        <span className="block text-xs text-gray-500 uppercase tracking-wide">Price / Night</span>
                                        <span className="block font-bold text-lg text-black">
                                          {formatMoney(stay.pricePerNight)} <span className="text-xs font-normal text-gray-500">{wholeOf(stay) && !stay.roomTypes.some((r) => !r.whole) ? 'a night, whole place' : 'per room'}</span>
                                        </span>
                                      </span>
                                      <span className={`w-6 h-6 rounded-full border flex items-center justify-center ${selected ? 'bg-black border-black' : 'border-gray-300'}`}>
                                        {selected && <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M5 13l4 4L19 7" /></svg>}
                                      </span>
                                    </span>
                                    <span className="block text-xs text-gray-500 mt-2">
                                      {stay.quote?.roomTypeName === WHOLE_NAME
                                        ? `${WHOLE_NAME} for your group (up to ${wholeOf(stay)?.maxOccupancy || stay.maxOccupancy})`
                                        : <>Sleeps {stay.maxOccupancy} per room · you need {roomsText({ numberOfRooms: stay.roomsNeeded, extraBeds: stay.quote?.extraBeds })}
                                          {stay.freeRooms !== undefined && stay.freeRooms <= 3 ? ` · only ${stay.freeRooms} left` : ''}</>}
                                    </span>
                                  </span>
                                </button>
                                <Link to={`/stays/${stay._id}`} className="block px-4 pb-4 bg-white text-xs font-bold uppercase tracking-wider text-gray-500 hover:text-black">
                                  View Details &rarr;<span className="sr-only">: {stay.name}</span>
                                </Link>
                              </div>
                            );
                          })}
                        </div>
                      )}
                      {selectedStay && (selectedStay.roomTypes?.length > 0 || selectedStay.mealPlans?.length > 0) && (
                        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 bg-gray-50 rounded-xl border border-gray-100">
                          {selectedStay.roomTypes?.length > 0 && (
                            <div>
                              <label htmlFor="plan-room-type" className={labelClass}>Room at {selectedStay.name}</label>
                              <select id="plan-room-type" className={fieldClass} value={form.roomTypeId || selectedStay.roomTypes[0]._id} onChange={(e) => update({ roomTypeId: e.target.value, dates: { ...form.dates, rooms: '' } })}>
                                {selectedStay.roomTypes.map((r) => (
                                  <option key={r._id} value={r._id} disabled={Math.ceil(guests / mostInRoom(r)) > r.totalRooms}>
                                    {r.name} · {sleepsText(r)} · {formatMoney(r.pricePerNight)}/night
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                          {selectedStay.mealPlans?.length > 0 && (
                            <div>
                              <label htmlFor="plan-meals" className={labelClass}>Meals</label>
                              <select id="plan-meals" className={fieldClass} value={form.mealPlan || ''} onChange={(e) => update({ mealPlan: e.target.value })}>
                                <option value="">{selectedStay.breakfastIncluded ? 'Breakfast only (included)' : 'Room only'}</option>
                                {selectedStay.mealPlans.map((m) => <option key={m.plan} value={m.plan}>{mealLabel(m.plan)} (+{formatMoney(m.pricePerPerson)} a guest a night)</option>)}
                              </select>
                            </div>
                          )}
                        </div>
                      )}
                    </Section>

                    <Section id="plan-vehicle" guided={guided('vehicle')} number="3" title="Choose Transportation (Optional)" hint={vehicles.length ? 'Tap a selected vehicle again to remove it.' : null}>
                      {vehicleGone && <Notice>The vehicle you picked isn&apos;t free on these dates. Please choose another or remove it.</Notice>}
                      {vehicles.length === 0 ? (
                        <p className="text-center py-8 text-gray-500 italic">No vehicles are free on these dates. We can still help: mention it in your special requests.</p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                          {vehicles.map((vehicle) => {
                            const selected = form.transportationId === vehicle._id;
                            return (
                              <button
                                key={vehicle._id}
                                type="button"
                                aria-pressed={selected}
                                onClick={() => update({ transportationId: selected ? '' : vehicle._id, vehicleCount: 1 })}
                                className={`text-left cursor-pointer rounded-xl p-4 border transition-all duration-300 ${selected
                                  ? 'bg-black text-white border-black ring-2 ring-gold/30'
                                  : 'bg-white text-black border-gray-200 hover:border-black'}`}
                              >
                                <span className="block aspect-video rounded-lg bg-gray-100 overflow-hidden mb-4">
                                  <img src={firstImage(vehicle, 500)} alt="" loading="lazy" decoding="async" onError={handleImageError} className="w-full h-full object-cover" />
                                </span>
                                <span className="block font-bold text-base mb-1">{vehicle.name}</span>
                                <span className={`block text-xs uppercase tracking-wide mb-2 ${selected ? 'text-gray-400' : 'text-gray-500'}`}>{vehicleTypeLabel(vehicle.type)}</span>
                                <span className="flex justify-between items-end">
                                  <span className="font-bold">{formatMoney(vehicle.pricePerDay)}<span className="text-xs font-normal opacity-70">/day</span></span>
                                  {selected && <span className="w-2 h-2 rounded-full bg-gold"></span>}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                      {selectedVehicle && (
                        <div className="mt-6 flex flex-wrap items-center gap-4">
                          <span className="text-xs font-bold uppercase tracking-wider text-gray-700">How many {selectedVehicle.name}?</span>
                          <div className="flex items-center gap-2 border border-gray-300 rounded-lg px-1">
                            <button
                              type="button"
                              onClick={() => update({ vehicleCount: Math.max(1, vehicleCount - 1) })}
                              disabled={vehicleCount <= 1}
                              className="w-8 h-8 flex items-center justify-center hover:bg-gray-100 rounded disabled:opacity-50"
                              aria-label={`One fewer ${selectedVehicle.name}`}
                            >
                              -
                            </button>
                            <span className="text-sm font-bold w-5 text-center" aria-live="polite">{vehicleCount}</span>
                            <button
                              type="button"
                              onClick={() => update({ vehicleCount: Math.min(maxVehicles, vehicleCount + 1) })}
                              disabled={vehicleCount >= maxVehicles}
                              className="w-8 h-8 flex items-center justify-center hover:bg-gray-100 rounded disabled:opacity-50"
                              aria-label={`One more ${selectedVehicle.name}`}
                            >
                              +
                            </button>
                          </div>
                          <span className="text-xs text-gray-500">{plural(selectedVehicle.freeCount || 1, 'vehicle')} free on these dates</span>
                        </div>
                      )}
                    </Section>

                    <Section
                      number="4"
                      title="Trip Summary"
                      action={(
                        <div className="ml-auto flex items-center gap-4">
                          <button type="button" onClick={changeDates} className="py-2 -my-2 text-xs text-blue-600 hover:text-blue-800 underline">Edit Dates</button>
                          <button type="button" onClick={startOver} className="py-2 -my-2 text-xs text-gray-500 hover:text-black underline">Start over</button>
                        </div>
                      )}
                    >
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <ReadOnlyField id="summary-checkin" label="Check-in Date" type="date" value={dates.checkIn} />
                        <ReadOnlyField id="summary-checkout" label="Check-out Date" type="date" value={dates.checkOut} />
                        <ReadOnlyField id="summary-guests" label="Number of Travelers" value={guests} />
                        <ReadOnlyField id="summary-nights" label="Duration (Nights)" value={nights} />
                      </div>
                    </Section>

                    <Section
                      id="plan-experiences"
                      guided={guided('experiences')}
                      number="5"
                      title="Add Experiences (Optional)"
                      hint={options.activities.length ? 'Pick a day for each experience, or leave it to us.' : null}
                    >
                      {missingActivities.length > 0 && (
                        <Notice>
                          {plural(missingActivities.length, 'experience')} you picked can&apos;t be booked on these dates.
                          <button type="button" className="underline font-semibold" onClick={() => update({ activities: form.activities.filter((a) => activityById.has(a.id)) })}>
                            Remove
                          </button>
                        </Notice>
                      )}
                      {options.activities.length === 0 ? (
                        <p className="text-center py-8 text-gray-500 italic">No experiences have places left on these dates.</p>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {options.activities.map((activity) => {
                            const chosen = form.activities.find((a) => a.id === activity._id);
                            const days = activity.availableDays || [];
                            return (
                              <div
                                key={activity._id}
                                className={`p-4 rounded-xl border transition-all duration-300 ${chosen
                                  ? 'bg-black border-black text-white'
                                  : 'bg-white border-gray-200 text-black hover:border-black'}`}
                              >
                                <button type="button" onClick={() => toggleActivity(activity)} aria-pressed={Boolean(chosen)} className="w-full flex gap-4 text-left cursor-pointer">
                                  <img src={firstImage(activity, 200)} alt="" loading="lazy" decoding="async" onError={handleImageError} className="w-20 h-20 rounded-lg object-cover bg-gray-100 shrink-0" />
                                  <span className="flex-1 min-w-0">
                                    <span className="flex justify-between items-start gap-2">
                                      <span className="font-bold text-sm mb-1 line-clamp-1">{activity.name}</span>
                                      {chosen && <span className="text-gold text-lg leading-none" aria-hidden="true">✓</span>}
                                    </span>
                                    <span className={`block text-xs mb-2 ${chosen ? 'text-gray-400' : 'text-gray-500'}`}>{activity.duration}</span>
                                    <span className="block font-bold text-sm">
                                      {formatMoney(activity.pricePerPerson)} <span className="text-xs font-normal opacity-70">/person</span>
                                    </span>
                                  </span>
                                </button>
                                {chosen && (
                                  <label className="flex items-center gap-3 mt-4">
                                    <span className="text-xs font-bold uppercase tracking-wider text-gray-400">Day</span>
                                    <select
                                      value={chosen.date}
                                      onChange={(e) => setActivityDay(activity._id, e.target.value)}
                                      aria-label={`Day for ${activity.name}`}
                                      className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-gray-300 text-base md:text-sm"
                                    >
                                      <option value="">Any day (we&apos;ll plan it)</option>
                                      {days.map((day) => <option key={day} value={day}>{formatDate(day, { weekday: 'short', year: undefined })}</option>)}
                                      {chosen.date && !days.includes(chosen.date) && (
                                        <option value={chosen.date}>{formatDate(chosen.date, { weekday: 'short', year: undefined })} (no places left)</option>
                                      )}
                                    </select>
                                  </label>
                                )}
                                {chosen && chosen.date && activity.slots?.length > 0 && (
                                  <label className="flex items-center gap-3 mt-3">
                                    <span className="text-xs font-bold uppercase tracking-wider text-gray-400">Time</span>
                                    <select
                                      value={chosen.time || activity.slots[0].time}
                                      onChange={(e) => setActivity(activity._id, { time: e.target.value })}
                                      aria-label={`Start time for ${activity.name}`}
                                      className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-gray-300 text-base md:text-sm"
                                    >
                                      {activity.slots.map((slot) => <option key={slot.time} value={slot.time}>{slotText(slot)}</option>)}
                                    </select>
                                  </label>
                                )}
                                {chosen && typeof activity.privatePrice === 'number' && !activity.privateOnly && (
                                  <label className="flex items-center gap-3 mt-3 text-sm cursor-pointer">
                                    <input type="checkbox" className="w-4 h-4" checked={Boolean(chosen.private)} onChange={(e) => setActivity(activity._id, { private: e.target.checked })} />
                                    Private for our group ({formatMoney(activity.privatePrice)}{activity.privateGroupSize ? ` per ${activity.privateGroupSize}` : ''})
                                  </label>
                                )}
                                {chosen && activity.privateOnly && <p className="text-xs mt-3 text-gray-400">Private trip: {formatMoney(activity.privatePrice)} per group</p>}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </Section>

                    <Section
                      id="plan-pickup"
                      guided={guided('pickup')}
                      number="6"
                      title="Airport Pickup & Drop"
                      hint="From the airport or railway station to Munnar and back. Price is per vehicle."
                      action={(
                        <label className="ml-auto inline-flex items-center cursor-pointer py-2 -my-2">
                          <input
                            type="checkbox"
                            className="sr-only peer"
                            checked={form.transfer.enabled}
                            onChange={(e) => updateTransfer({ enabled: e.target.checked })}
                            aria-label="I need an airport or station pickup or drop"
                          />
                          <span className="relative w-11 h-6 bg-gray-200 rounded-full peer-focus-visible:ring-2 peer-focus-visible:ring-gold peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-black"></span>
                          <span className="ml-3 text-sm font-medium text-gray-900" aria-hidden="true">{form.transfer.enabled ? 'Yes' : 'No'}</span>
                        </label>
                      )}
                    >
                      {form.transfer.enabled && (
                        <div className="space-y-6">
                          <div>
                            <h3 className="font-bold text-sm uppercase tracking-wide text-gray-500 mb-3">Select Vehicle</h3>
                            {options.transfers.length === 0 ? (
                              <p className="text-gray-500 italic">Pickup vehicles are not listed yet. Mention your needs in your special requests and we will arrange it.</p>
                            ) : (
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                {options.transfers.map((option) => {
                                  const count = form.transfer.vehicles.find((v) => v.vehicleType === option.vehicleType)?.count || 0;
                                  return (
                                    <div
                                      key={option._id}
                                      className={`border rounded-lg p-3 transition-all ${count > 0 ? 'bg-black text-white border-black ring-2 ring-gold/30' : 'bg-white border-gray-200'}`}
                                    >
                                      <div className="aspect-video bg-gray-100 rounded mb-2 overflow-hidden">
                                        <img src={firstImage(option, 400)} alt="" loading="lazy" decoding="async" onError={handleImageError} className="w-full h-full object-cover" />
                                      </div>
                                      <div className="font-bold text-sm mb-1">{option.vehicleType}</div>
                                      <div className="text-xs opacity-80 mb-2">Max {option.maxPassengers} pax</div>
                                      <div className="flex justify-between items-center">
                                        <span className="font-bold">{formatMoney(option.price)}</span>
                                        <div className="flex items-center gap-2 bg-white rounded text-black px-1">
                                          <button
                                            type="button"
                                            onClick={() => changeVehicleCount(option, -1)}
                                            disabled={!count}
                                            className="w-6 h-6 flex items-center justify-center hover:bg-gray-100 rounded disabled:opacity-50"
                                            aria-label={`One fewer ${option.vehicleType}`}
                                          >
                                            -
                                          </button>
                                          <span className="text-sm font-bold w-4 text-center" aria-live="polite">{count}</span>
                                          <button
                                            type="button"
                                            onClick={() => changeVehicleCount(option, 1)}
                                            disabled={count >= 10}
                                            className="w-6 h-6 flex items-center justify-center hover:bg-gray-100 rounded disabled:opacity-50"
                                            aria-label={`One more ${option.vehicleType}`}
                                          >
                                            +
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                            {options.transfers.length > 0 && !form.transfer.vehicles.length && (
                              <p className="text-red-500 text-xs mt-2">Please select at least one vehicle.</p>
                            )}
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <fieldset className="space-y-4">
                              <legend className="font-bold text-sm uppercase tracking-wide text-gray-500 mb-4">Arrival Details</legend>
                              <div>
                                <label htmlFor="pickup-point" className={labelClass}>Pickup Point</label>
                                <select id="pickup-point" value={form.transfer.pickupPoint} onChange={(e) => updateTransfer({ pickupPoint: e.target.value })} className={fieldClass}>
                                  {POINTS.map((p) => <option key={p}>{p}</option>)}
                                </select>
                              </div>
                              <div>
                                <label htmlFor="arrival-flight" className={labelClass}>Flight / Train Number</label>
                                <input
                                  id="arrival-flight"
                                  value={form.transfer.arrivalFlight}
                                  onChange={(e) => updateTransfer({ arrivalFlight: e.target.value })}
                                  placeholder="e.g. AI-202"
                                  maxLength={40}
                                  className={fieldClass}
                                />
                              </div>
                              <div>
                                <label htmlFor="arrival-time" className={labelClass}>Arrival Time</label>
                                <input
                                  id="arrival-time"
                                  type="datetime-local"
                                  value={form.transfer.arrivalTime}
                                  onChange={(e) => updateTransfer({ arrivalTime: e.target.value })}
                                  className={fieldClass}
                                />
                              </div>
                            </fieldset>

                            <fieldset className="space-y-4">
                              <legend className="font-bold text-sm uppercase tracking-wide text-gray-500 mb-4">Departure Details</legend>
                              <div>
                                <label htmlFor="drop-point" className={labelClass}>Drop Point</label>
                                <select id="drop-point" value={form.transfer.dropPoint} onChange={(e) => updateTransfer({ dropPoint: e.target.value })} className={fieldClass}>
                                  {POINTS.map((p) => <option key={p}>{p}</option>)}
                                </select>
                              </div>
                              <div>
                                <label htmlFor="departure-flight" className={labelClass}>Flight / Train Number</label>
                                <input
                                  id="departure-flight"
                                  value={form.transfer.departureFlight}
                                  onChange={(e) => updateTransfer({ departureFlight: e.target.value })}
                                  placeholder="e.g. AI-203"
                                  maxLength={40}
                                  className={fieldClass}
                                />
                              </div>
                              <div>
                                <label htmlFor="departure-time" className={labelClass}>Departure Time</label>
                                <input
                                  id="departure-time"
                                  type="datetime-local"
                                  value={form.transfer.departureTime}
                                  onChange={(e) => updateTransfer({ departureTime: e.target.value })}
                                  className={fieldClass}
                                />
                              </div>
                            </fieldset>
                          </div>
                          <p className="text-xs text-gray-500">Fill in the arrival, the departure, or both. Leave a time empty if you don&apos;t need that leg.</p>
                        </div>
                      )}
                    </Section>

                    <section className="bg-white p-6 md:p-8 rounded-2xl shadow-sm border border-gray-100">
                      <label htmlFor="trip-notes" className={labelClass}>Special Requests</label>
                      <textarea
                        id="trip-notes"
                        rows="3"
                        maxLength={1000}
                        value={form.specialRequests}
                        onChange={(e) => update({ specialRequests: e.target.value })}
                        placeholder="Any special requirements, dietary restrictions, or preferences..."
                        className={fieldClass}
                      />
                    </section>
                  </>
                )}
              </div>

              <aside id="trip-summary" className="lg:w-1/3 text-black">
                <div className={`lg:sticky lg:top-28 bg-white rounded-2xl shadow-xl border overflow-hidden transition-all duration-500 ${guided('send') ? GUIDED : 'border-gray-100'}`}>
                  <div className="bg-black text-white p-6">
                    <span className="text-gold text-xs font-bold uppercase tracking-widest block mb-1">Itinerary Preview</span>
                    <h2 className="text-2xl font-serif">Your Journey</h2>
                    <p className="text-sm text-gray-400 mt-1">
                      {formatDate(dates.checkIn, { year: undefined })} – {formatDate(dates.checkOut, { year: undefined })} · {plural(nights, 'night')} · {plural(guests, 'traveller')}
                    </p>
                  </div>

                  <div className="p-6 space-y-6">
                    <div className="space-y-4">
                      <SummaryRow icon={ICONS.stay} label="Accommodation">
                        {selectedStay ? (
                          <p className="font-bold text-sm text-black">
                            {selectedStay.name}
                            {price.data && <span className="font-normal text-gray-500"> · {roomsText(price.data)}</span>}
                          </p>
                        ) : <NotSelected />}
                      </SummaryRow>
                      <SummaryRow icon={ICONS.transport} label="Transportation">
                        {selectedVehicle ? <p className="font-bold text-sm text-black">{vehicleName}</p> : <NotSelected />}
                      </SummaryRow>
                      <SummaryRow icon={ICONS.experiences} label="Experiences" last>
                        <p className="font-bold text-sm text-black">{form.activities.length} Selected</p>
                        {chosenNames.length > 0 && <p className="text-xs text-gray-500 mt-1">{chosenNames.join(', ')}</p>}
                      </SummaryRow>
                    </div>

                    <div className="bg-gray-50 rounded-xl p-4">
                      {!chosenSomething ? (
                        <div className="text-center py-4 text-gray-400 text-sm">Complete your selection to see pricing</div>
                      ) : pricingLoading ? (
                        <div className="text-center py-4 text-gray-400 text-sm">Updating price…</div>
                      ) : price.error ? (
                        <div className="text-center py-4 text-red-600 text-sm">{price.error}</div>
                      ) : price.data ? (
                        <div className="space-y-2">
                          {form.stayId && <PriceRow label={price.data.roomTypeName ? `Stay: ${price.data.roomTypeName}` : 'Stay Total'} amount={price.data.pricing.stayTotal} />}
                          {price.data.pricing.mealsTotal > 0 && <PriceRow label={`Meals: ${mealLabel(price.data.mealPlan)}`} amount={price.data.pricing.mealsTotal} />}
                          {(form.stayId || form.transportationId) && <PriceRow label="Transport Total" amount={price.data.pricing.transportationTotal} />}
                          {(form.stayId || form.activities.length > 0) && <PriceRow label="Sightseeing" amount={price.data.pricing.sightseeingTotal} />}
                          {price.data.pricing.airportTransfer > 0 && <PriceRow label="Airport Transfer" amount={price.data.pricing.airportTransfer} />}
                          <div className="pt-3 mt-3 border-t border-gray-200 flex justify-between items-end">
                            <span className="text-sm font-bold uppercase text-gray-700">Estimated Total</span>
                            <span className="text-2xl font-bold text-black">{formatMoney(price.data.pricing.grandTotal)}</span>
                          </div>
                        </div>
                      ) : null}
                    </div>

                    {needsPhone && (
                      <div>
                        <label htmlFor="trip-phone" className={labelClass}>Your Phone (WhatsApp)</label>
                        <input
                          id="trip-phone"
                          type="tel"
                          autoComplete="tel"
                          placeholder="98470 12345"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          className={fieldClass}
                        />
                        <p className="text-xs text-gray-500 mt-2">So we can confirm your trip with you.</p>
                      </div>
                    )}

                    {!isAuthenticated && (
                      <GuestDetails
                        value={guest}
                        onChange={setGuest}
                        idPrefix="trip-guest"
                        labelClass={labelClass}
                        fieldClass={fieldClass}
                        hintClass="text-xs text-gray-500 mt-2"
                        className="space-y-4"
                        loginState={{ from: { pathname: '/customize', search: editingId ? `?package=${editingId}` : '' } }}
                      />
                    )}

                    <button
                      type="button"
                      onClick={submit}
                      disabled={submitting || optionsLoading || pricingLoading}
                      className="w-full btn-unified bg-black text-white hover:bg-gold hover:text-black border-black hover:border-gold py-4 text-center disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {submitting ? 'Sending Request...' : editingId ? 'Update & Send Request' : 'Request Booking'}
                    </button>
                    {waHref && (
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full inline-flex items-center justify-center gap-2 text-xs font-bold uppercase tracking-widest text-gray-600 hover:text-[#128C7E] transition-colors"
                      >
                        <WhatsAppIcon className="w-4 h-4 text-[#25D366]" /> Or send this plan on WhatsApp
                      </a>
                    )}
                    <p className="text-xs text-gray-400 text-center leading-relaxed">
                      Nothing to pay online. We confirm within {holdHours} hours by phone or WhatsApp, then you pay us directly.
                    </p>
                  </div>
                </div>
              </aside>
            </div>
          </>
        )}
      </div>

      {(guideOpen || showPriceBar) && (
        <div className="no-print fixed z-30 inset-x-0 bottom-0 lg:inset-x-auto lg:left-6 lg:bottom-6 lg:w-[320px] flex flex-col pointer-events-none">
          {guideOpen && (
            <div
              className={`pointer-events-auto px-3 pb-3 lg:p-0 ${summaryInView ? 'max-lg:hidden' : ''}`}
              style={showPriceBar ? undefined : { marginBottom: 'env(safe-area-inset-bottom, 0px)' }}
            >
              <PlannerGuide stepIndex={stepIndex} progress={progress} done={stepDone} onClose={closeGuide} {...guideCopy()} />
            </div>
          )}
          {showPriceBar && (
            <div
              className="lg:hidden pointer-events-auto bg-white border-t border-gray-200 px-4 py-3 flex items-center justify-between gap-3 shadow-[0_-4px_20px_rgba(0,0,0,0.08)]"
              style={{ paddingBottom: 'calc(12px + env(safe-area-inset-bottom, 0px))' }}
            >
              <div>
                <p className="text-xs text-gray-500 uppercase tracking-wide">Estimated Total</p>
                <p className="text-lg font-bold text-black">{formatMoney(price.data.pricing.grandTotal)}</p>
              </div>
              <button
                type="button"
                className="px-5 py-3 bg-black text-white text-xs font-bold uppercase tracking-widest hover:bg-gold hover:text-black transition-colors"
                onClick={() => scrollToElement(document.getElementById('trip-summary'))}
              >
                Review &amp; Request
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default CustomizePage;
