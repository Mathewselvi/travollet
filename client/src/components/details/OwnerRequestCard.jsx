import { useState } from 'react';
import { formatDate, formatDateRange, formatDateTime, formatMoney, mealLabel, plural } from '../../utils/format';

const Detail = ({ label, children }) => (
  <div>
    <p className="text-xs uppercase text-gray-500 mb-0.5">{label}</p>
    <p className="font-bold text-black">{children}</p>
  </div>
);

// Words for a stay's owner and for a bike rental agency.
const WORDS = {
  stay: { yes: 'Yes, we have rooms', no: 'No, we are full', example: 'only the garden rooms are free', guest: 'Guest' },
  vehicle: { yes: 'Yes, we have it', no: 'No, it is out', example: 'free only after 10 AM', guest: 'Customer' }
};

// One of our requests to a stay's owner or a bike rental agency (or a confirmed booking), as
// they see it: dates, rooms or bikes, what we pay them. Never the guest's price or contact
// details. With `onAnswer` it has the yes / no buttons and an optional note.
const OwnerRequestCard = ({ request, onAnswer, initialAnswer = '', showStay = true }) => {
  const [answer, setAnswer] = useState(initialAnswer);
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [changing, setChanging] = useState(false);
  const reply = request.reply;
  const asking = onAnswer && (!reply || changing);
  const bike = request.kind === 'vehicle';
  const words = WORDS[bike ? 'vehicle' : 'stay'];
  const name = bike ? request.vehicle?.name : request.stay?.name;

  const send = async (choice) => {
    setAnswer(choice);
    setSending(true);
    try {
      const ok = await onAnswer(request, choice, note);
      if (ok) setChanging(false);
    } finally {
      setSending(false);
    }
  };

  return (
    <article className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100" aria-label={`${name || (bike ? 'Bike' : 'Stay')}, ${formatDateRange(request.checkInDate, request.checkOutDate)}`}>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          {showStay && <p className="text-xs font-bold uppercase tracking-wider text-gray-500">{name}</p>}
          <h3 className="text-xl font-serif font-bold text-black">{formatDateRange(request.checkInDate, request.checkOutDate)}</h3>
          <p className="text-sm text-gray-500">Ref {request.ref}{request.guestName ? ` · ${words.guest}: ${request.guestName}` : ''}</p>
        </div>
        {request.status === 'booked' && (
          reply ? (
            <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${reply.answer === 'yes' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-700'}`}>
              You said {reply.answer}
            </span>
          ) : (
            <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-gold/20 text-black">Waiting for you</span>
          )
        )}
        {request.status !== 'booked' && request.paid && (
          <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-green-100 text-green-800">Paid</span>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm mb-4">
        {bike ? (
          <>
            <Detail label="Bike">{request.label || name}</Detail>
            <Detail label="Pickup">{formatDate(request.checkInDate, { weekday: 'short', year: undefined })}</Detail>
            <Detail label="Return">{formatDate(request.checkOutDate, { weekday: 'short', year: undefined })}</Detail>
            <Detail label="Days">{request.nights}</Detail>
          </>
        ) : (
          <>
            <Detail label="Nights">{request.nights}</Detail>
            <Detail label="Rooms">{request.roomsLabel || plural(request.rooms, 'room')}</Detail>
            <Detail label="Guests">{request.guests}</Detail>
            <Detail label="Meals">{mealLabel(request.mealPlan) || 'Room only'}</Detail>
          </>
        )}
      </div>

      {request.note && (
        <p className="text-sm text-gray-700 bg-gray-50 rounded-lg p-3 mb-4 whitespace-pre-line"><span className="font-bold">{words.guest}&apos;s note:</span> {request.note}</p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 text-sm border-t border-gray-100 pt-4">
        <p className="text-gray-700">
          {request.payout !== null && request.payout !== undefined
            ? <>We pay you <strong className="text-black">{formatMoney(request.payout)}</strong></>
            : 'We will confirm the amount with you'}
          {request.paid && <> · paid {formatMoney(request.paid.amount)} on {formatDate(request.paid.paidOn)}{request.paid.reference ? ` (ref ${request.paid.reference})` : ''}</>}
        </p>
        {request.status === 'booked' && request.requestExpiresAt && (
          <p className="text-gray-500">Please answer by {formatDateTime(request.requestExpiresAt)}</p>
        )}
      </div>

      {reply && !changing && (
        <div className="mt-4 text-sm text-gray-600 flex flex-wrap items-center gap-3">
          <span>
            You answered <strong className="text-black">{reply.answer === 'yes' ? 'yes' : 'no'}</strong>
            {reply.at ? ` on ${formatDateTime(reply.at)}` : ''}{reply.note ? `: "${reply.note}"` : ''}.
          </span>
          {onAnswer && request.status === 'booked' && (
            <button type="button" onClick={() => setChanging(true)} className="underline text-black hover:text-gold">Change answer</button>
          )}
        </div>
      )}

      {asking && (
        <div className="mt-5 space-y-3">
          <label htmlFor={`owner-note-${request.kind}-${request._id}`} className="block text-xs font-bold uppercase tracking-wider text-gray-500">
            A note for us <span className="normal-case font-normal">(optional, for example &quot;{words.example}&quot;)</span>
          </label>
          <input
            id={`owner-note-${request.kind}-${request._id}`}
            type="text"
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full px-4 py-3 bg-white border border-gray-200 rounded-lg text-base text-black focus:outline-none focus:border-black"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              disabled={sending}
              onClick={() => send('yes')}
              aria-pressed={answer === 'yes'}
              className={`py-3 rounded-lg text-sm font-bold uppercase tracking-wider transition-colors disabled:opacity-50 ${answer === 'yes' ? 'bg-green-700 text-white' : 'bg-black text-white hover:bg-green-700'}`}
            >
              {words.yes}
            </button>
            <button
              type="button"
              disabled={sending}
              onClick={() => send('no')}
              aria-pressed={answer === 'no'}
              className={`py-3 rounded-lg text-sm font-bold uppercase tracking-wider border transition-colors disabled:opacity-50 ${answer === 'no' ? 'bg-red-600 text-white border-red-600' : 'bg-white text-black border-gray-300 hover:border-red-600 hover:text-red-600'}`}
            >
              {words.no}
            </button>
          </div>
        </div>
      )}
    </article>
  );
};

export default OwnerRequestCard;
