import { todayInput } from './format';

// The trip being built on the Plan Your Trip page, saved per browser tab so it survives
// logging in, refreshing and visiting a stay's or experience's own page.
const DRAFT_KEY = 'customizeTripDraft';

export const readTripDraft = () => {
  try {
    return JSON.parse(sessionStorage.getItem(DRAFT_KEY) || 'null');
  } catch {
    return null;
  }
};

export const writeTripDraft = (draft) => {
  try {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // storage blocked: the trip just isn't remembered
  }
};

export const clearTripDraft = () => {
  try {
    sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    // ignore
  }
};

// Dates already chosen for the trip (on the planner or a stay's page), unless they are past.
export const savedTripDates = (trip) => {
  const draft = readTripDraft();
  const dates = (draft && !draft.editingId && draft.dates) || trip.dates || {};
  const past = !dates.checkIn || dates.checkIn < todayInput();
  return { checkIn: past ? '' : dates.checkIn, checkOut: past ? '' : dates.checkOut || '', guests: Number(dates.guests) || 2 };
};

// "Add to my trip" on a detail page also updates a trip that is already in progress.
// `dates` ({ checkIn, checkOut, guests }) come from the boxes on a stay's page.
export const addToTripDraft = ({ stay, transportation, activity, removeActivityId, dates }) => {
  const draft = readTripDraft();
  if (!draft || draft.editingId) return;
  if (dates) {
    draft.dates = { ...draft.dates, ...dates };
    draft.datesConfirmed = true;
    // Experiences keep their day only if it is still inside the trip.
    draft.activities = (draft.activities || []).map((a) => (
      a.date && (a.date < dates.checkIn || a.date > dates.checkOut) ? { ...a, date: '' } : a));
  }
  if (stay) {
    draft.stayId = stay._id;
    draft.category = stay.category || draft.category;
    // The room and meals picked on the stay's page.
    draft.roomTypeId = stay.chosenRoomTypeId || '';
    draft.mealPlan = stay.chosenMealPlan || '';
  }
  if (transportation) {
    draft.transportationId = transportation._id;
    draft.vehicleCount = transportation.chosenCount || 1;
  }
  if (activity) {
    const { checkIn, checkOut } = draft.dates || {};
    const date = activity.chosenDate && checkIn && checkOut && activity.chosenDate >= checkIn && activity.chosenDate <= checkOut ? activity.chosenDate : '';
    const entry = { id: activity._id, date, time: date ? activity.chosenTime || '' : '', private: Boolean(activity.chosenPrivate) };
    const others = (draft.activities || []).filter((a) => a.id !== activity._id);
    draft.activities = [...others, entry];
  }
  if (removeActivityId) draft.activities = draft.activities.filter((a) => a.id !== removeActivityId);
  writeTripDraft(draft);
};
