// The pop-up with the calendar of a stay or a bike (`children`).
const CalendarModal = ({ name, onClose, children }) => (
  <div className="fixed inset-0 z-[70] overflow-y-auto bg-black/50" data-lenis-prevent>
    <div className="flex min-h-full items-center justify-center p-3 sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl relative my-8" role="dialog" aria-modal="true" aria-labelledby="item-cal-title">
        <div className="p-5 sm:p-6 border-b border-gray-100 flex justify-between items-center gap-4">
          <div className="min-w-0">
            <h2 id="item-cal-title" className="text-xl font-bold text-black">Calendar</h2>
            <p className="text-sm text-gray-500 truncate">{name}</p>
          </div>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-black text-xl" aria-label="Close">&times;</button>
        </div>
        <div className="p-4 sm:p-6">{children}</div>
        <div className="p-5 sm:p-6 border-t border-gray-100 flex justify-end">
          <button type="button" onClick={onClose} className="px-6 py-2 border border-gray-300 rounded-lg text-black font-medium hover:bg-gray-50">Done</button>
        </div>
      </div>
    </div>
  </div>
);

export default CalendarModal;
