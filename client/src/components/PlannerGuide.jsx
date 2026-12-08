import { GUIDE_STEPS } from '../utils/plannerGuide';

// The guide card on the trip planner: where the visitor is (step N of 6, with a progress bar
// showing the whole process), what to do now, and a button to move on. Black and gold like the
// "Your Journey" panel. Floats bottom-left on laptops and sits above the price bar on phones.
const PlannerGuide = ({ stepIndex, progress, done, title, text, primary, secondary, onClose }) => (
  <section
    aria-label="Trip planner guide"
    className="bg-black text-white rounded-2xl shadow-2xl p-4 lg:p-5 border border-white/10"
  >
    <div className="flex items-center gap-3 mb-2 lg:mb-3">
      <span className="text-gold text-[10px] font-bold uppercase tracking-[0.2em] whitespace-nowrap">
        Step {stepIndex + 1} of {GUIDE_STEPS.length}
      </span>
      <ol className="flex-1 flex gap-1" aria-label="Your progress">
        {GUIDE_STEPS.map((step, i) => (
          <li
            key={step.id}
            className={`h-1 flex-1 rounded-full ${progress[i] === 'done' ? 'bg-gold' : progress[i] === 'current' ? 'bg-white' : 'bg-white/20'}`}
          >
            <span className="sr-only">{step.label}: {progress[i] === 'done' ? 'done' : progress[i] === 'current' ? 'now' : 'to do'}</span>
          </li>
        ))}
      </ol>
      {/* The invisible ring (after:) makes the small × a 44px tap area on phones. */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Hide the guide"
        className="relative w-7 h-7 -mr-1 flex items-center justify-center rounded-full text-gray-400 hover:text-white hover:bg-white/10 transition-colors shrink-0 after:absolute after:-inset-2"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
      </button>
    </div>

    <div aria-live="polite">
      <p className="font-bold text-sm lg:text-base leading-snug mb-1 flex items-start gap-2">
        {done && <span className="text-gold" aria-hidden="true">✓</span>}
        <span>{title}</span>
      </p>
      <p className="text-[13px] lg:text-sm text-gray-300 leading-snug lg:leading-relaxed">{text}</p>
    </div>

    {(primary || secondary) && (
      <div className={`flex items-center gap-3 mt-3 lg:mt-4 ${secondary ? 'justify-between' : 'justify-end'}`}>
        {secondary && (
          <button
            type="button"
            onClick={secondary.onClick}
            className="text-xs font-bold uppercase tracking-widest text-gray-400 hover:text-white transition-colors py-2"
          >
            {secondary.label}
          </button>
        )}
        {primary && (
          <button
            type="button"
            onClick={primary.onClick}
            className={`px-4 py-2 lg:py-2.5 rounded-lg text-xs font-bold uppercase tracking-widest transition-colors ${done
              ? 'bg-gold text-black hover:bg-white'
              : 'bg-white text-black hover:bg-gold'}`}
          >
            {primary.label}
          </button>
        )}
      </div>
    )}
  </section>
);

export default PlannerGuide;
