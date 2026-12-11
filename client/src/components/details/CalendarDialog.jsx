import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

// The pop-up that holds a calendar (over the page; from the bottom on phones): a title and a
// note above it, what to tap next and the Clear and Done buttons below. `extra` sits above
// those, always in sight.
const CalendarDialog = ({ title, note, problem, legend, extra, prompt, hint, canClear, onClear, canFinish, onDone, onClose, children }) => {
  const headingRef = useRef(null);

  // Focus the title when it opens; Escape closes. The chat button hides while it is open.
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const opener = document.activeElement;
    headingRef.current?.focus();
    const onKey = (event) => event.key === 'Escape' && closeRef.current();
    window.addEventListener('keydown', onKey);
    document.body.dataset.modal = 'open';
    return () => {
      window.removeEventListener('keydown', onKey);
      delete document.body.dataset.modal;
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      data-lenis-prevent
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="calendar-title"
        aria-describedby="calendar-prompt"
        className="flex max-h-[92vh] w-full max-w-[780px] flex-col overflow-hidden rounded-t-2xl bg-white text-black shadow-2xl sm:rounded-2xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-gray-200 px-5 py-4 md:px-7 md:py-5">
          <div className="min-w-0">
            <h2 id="calendar-title" ref={headingRef} tabIndex={-1} className="text-xl font-bold outline-none">{title}</h2>
            <p className="mt-1 text-sm text-gray-500">{note}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-gray-500 transition-colors hover:bg-gray-100 hover:text-black">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-5 md:px-7">
          {problem && <p className="mb-4 rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-500" role="status">{problem}</p>}
          {children}
          <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs text-gray-600">{legend}</ul>
        </div>

        <div className="shrink-0 border-t border-gray-200 bg-white px-5 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-4 md:px-7">
          {extra}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 text-sm">
              <p id="calendar-prompt" aria-live="polite" className="font-medium">{prompt}</p>
              {hint && <p className="text-gray-500">{hint}</p>}
            </div>
            <div className="flex shrink-0 items-center justify-end gap-2">
              <button type="button" onClick={onClear} disabled={!canClear} className="h-11 rounded-xl px-4 text-sm font-semibold text-[#153221] transition-colors hover:bg-gray-100 disabled:opacity-40 disabled:hover:bg-transparent">
                Clear
              </button>
              <button type="button" onClick={onDone} disabled={!canFinish} className="h-11 rounded-xl bg-[#153221] px-7 text-sm font-semibold text-white transition-colors hover:bg-[#1f4a31] disabled:opacity-40 disabled:hover:bg-[#153221]">
                Done
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CalendarDialog;
