// The step-by-step guide on the trip planner (Customize page): which step comes next and when a
// step counts as done. The guide reacts to what the visitor picks, so it never asks for
// something they have already done.

export const GUIDE_STEPS = [
  { id: 'dates', label: 'Dates' },
  { id: 'stay', label: 'Stay' },
  { id: 'vehicle', label: 'Transport' },
  { id: 'experiences', label: 'Experiences' },
  { id: 'pickup', label: 'Pickup' },
  { id: 'send', label: 'Send request' }
];

const IDS = GUIDE_STEPS.map((s) => s.id);

export const guideStepIndex = (id) => IDS.indexOf(id);
export const guideStepLabel = (id) => GUIDE_STEPS[guideStepIndex(id)]?.label || '';

// Whether the visitor has already done what a step asks. "Send" is never done: it is the end.
export const guideStepDone = (id, form) => {
  if (!form) return false;
  switch (id) {
    case 'dates': return Boolean(form.datesConfirmed);
    case 'stay': return Boolean(form.stayId);
    case 'vehicle': return Boolean(form.transportationId);
    case 'experiences': return form.activities.length > 0;
    case 'pickup': return Boolean(form.transfer.enabled && form.transfer.vehicles.length
      && (form.transfer.arrivalTime || form.transfer.departureTime));
    default: return false;
  }
};

// The step after `id` that still needs doing (finished steps are passed over). Ends at "send".
export const nextGuideStep = (id, form) => IDS.slice(guideStepIndex(id) + 1).find((step) => !guideStepDone(step, form)) || 'send';

// Where the guide starts: the first step not done yet (a visitor coming from the search page
// already has dates; one who added a stay from its page already has a stay).
export const firstGuideStep = (form) => IDS.find((step) => !guideStepDone(step, form)) || 'send';

// Shown until the visitor closes it or sends their first request; "How it works" brings it back.
const GUIDE_KEY = 'travollet_planner_guide';

export const guideWanted = () => {
  try {
    return localStorage.getItem(GUIDE_KEY) !== 'off';
  } catch {
    return true;
  }
};

export const rememberGuide = (on) => {
  try {
    if (on) localStorage.removeItem(GUIDE_KEY);
    else localStorage.setItem(GUIDE_KEY, 'off');
  } catch {
    // private mode: the guide simply shows again next time
  }
};
