import { useEffect, useRef } from 'react';
import { BedDouble, X } from 'lucide-react';
import RoomPhotos from './RoomPhotos';
import { lockScroll, unlockScroll } from '../../utils/scroll';

const Amenities = ({ title, items }) => (items.length > 0 && (
  <section>
    <h3 className="text-sm font-semibold text-black">{title}</h3>
    <ul className="mt-3 grid grid-cols-2 gap-x-5 gap-y-3">
      {items.map(({ name, icon }) => {
        const Icon = icon;
        return (
          <li key={name} className="flex min-w-0 items-start gap-2.5 text-sm text-gray-700">
            <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[#153221]" strokeWidth={1.7} aria-hidden="true" />
            <span className="min-w-0 break-words">{name}</span>
          </li>
        );
      })}
    </ul>
  </section>
));

// Everything about a room, over the page (from the bottom on phones): its photos and all it has.
// Its card shows only the best few. For the full property `rooms` lists its rooms:
// [{ id, name, facts }]. `footer` is the price and the button to choose it.
const RoomDetailsDialog = ({ name, facts, photos, onPhotos, rooms, amenities, footer, onClose }) => {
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
    lockScroll();
    return () => {
      window.removeEventListener('keydown', onKey);
      delete document.body.dataset.modal;
      unlockScroll();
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
        aria-labelledby="room-details-title"
        className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-white text-black shadow-2xl sm:rounded-2xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-gray-200 px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 id="room-details-title" ref={headingRef} tabIndex={-1} className="text-lg font-bold leading-snug outline-none">{name}</h2>
            <p className="mt-1 text-sm text-gray-500">{facts}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-gray-500 transition-colors hover:bg-gray-100 hover:text-black">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {photos.length > 0 && <RoomPhotos photos={photos} name={name} onOpen={onPhotos} />}
          <div className="space-y-6 px-5 py-5 sm:px-6">
            {rooms.length > 0 && (
              <section>
                <h3 className="text-sm font-semibold text-black">All the rooms</h3>
                <ul className="mt-3 space-y-3">
                  {rooms.map((room) => (
                    <li key={room.id} className="flex items-start gap-2.5 text-sm">
                      <BedDouble className="mt-0.5 h-4 w-4 shrink-0 text-[#153221]" strokeWidth={1.7} aria-hidden="true" />
                      <span className="min-w-0 break-words text-gray-700">{room.name}<span className="block text-[13px] text-gray-500">{room.facts}</span></span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <Amenities title="What you get" items={amenities.included} />
            <Amenities title="At extra cost" items={amenities.extra} />
          </div>
        </div>
        <div className="shrink-0 border-t border-gray-200 px-5 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-4 sm:px-6">{footer}</div>
      </div>
    </div>
  );
};

export default RoomDetailsDialog;
