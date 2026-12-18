import { useEffect, useMemo, useState } from 'react';
import PageLoader from '../ui/PageLoader';
import { adminAPI, catalogAPI } from '../../utils/api';
import { confirmDialog } from '../../utils/confirm';
import { toast } from '../../utils/toast';
import {
  addDaysInput, bookingDates, bookingRef, formatDate, formatDateTime, formatMoney, mealLabel, plural, stayLength, timeAgo, timeLabel, todayInput
} from '../../utils/format';
import { formatPhone, telLink, whatsappLink } from '../../utils/contact';
import {
  bookingState, bookingTitle, getStatusColor, getStatusLabel, hasNotStarted, isExpiredRequest, singleItemKind, vehicleLabel
} from '../../utils/bookingStatus';
import { CHANNELS, channelLabel, profitOf } from '../../utils/channels';
import {
  PAYMENT_METHODS, amountPaid, balanceDue, downloadInvoice, hasInvoice, methodLabel, paymentState, paymentsOf
} from '../../utils/payments';
import useAsync from '../../utils/useAsync';
import { WHOLE_NAME, isWholeBooking, roomsText } from '../../utils/stayRooms';

const loadBookings = () => adminAPI.getAllBookings().then((r) => r.data);
const loadOwnerInfo = ([id, part]) => adminAPI.getBookingOwner(id, part).then((r) => r.data);
const loadOtherVehicles = (id) => adminAPI.getBookingVehicles(id).then((r) => r.data);
const loadCatalog = () => Promise.all(['tour-packages', 'stays', 'transportation', 'sightseeing'].map((p) => catalogAPI.list(p).then((r) => r.data)))
  .then(([packages, stays, vehicles, activities]) => ({ packages, stays, vehicles, activities }));

const FILTERS = [
  { id: 'requests', label: 'New Requests', test: (b) => b.status === 'booked' && !isExpiredRequest(b) },
  // Ones that can still be confirmed; expired requests for past dates stay under "All".
  { id: 'expired', label: 'Expired Requests', test: (b) => isExpiredRequest(b) && hasNotStarted(b) },
  { id: 'confirmed', label: 'Confirmed', test: (b) => b.status === 'confirmed' },
  { id: 'unpaid', label: 'Balance Due', test: (b) => ['confirmed', 'completed'].includes(b.status) && balanceDue(b) > 0 },
  { id: 'completed', label: 'Completed', test: (b) => b.status === 'completed' },
  { id: 'cancelled', label: 'Cancelled', test: (b) => b.status === 'cancelled' },
  { id: 'all', label: 'All Bookings', test: () => true }
];

const TH = 'px-6 py-4 text-left text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap';
const PILL = 'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium uppercase tracking-wide';
const BTN = 'px-3 py-1 text-white text-xs font-medium uppercase tracking-wider rounded transition-colors text-center';
const SECTION = 'text-sm font-bold text-gray-400 uppercase tracking-wider mb-4 border-b border-gray-100 pb-2';
const M_LABEL = 'block text-sm font-medium text-gray-700 mb-1';
const M_INPUT = 'w-full p-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-black focus:border-transparent';
const DARK_STATUS = { booked: 'bg-amber-500 text-black', expired: 'bg-gray-600', confirmed: 'bg-green-600', completed: 'bg-blue-500', cancelled: 'bg-red-600', draft: 'bg-gray-700' };

// Payments can be recorded for requests and confirmed or completed trips.
const PAYABLE = ['booked', 'confirmed', 'completed'];
const canRecordPayment = (b) => PAYABLE.includes(b.status) && b.paymentStatus !== 'refunded' && balanceDue(b) > 0;

const paymentText = (b) => ({
  paid: 'Paid',
  advance: `Advance ${formatMoney(amountPaid(b))} · ${formatMoney(balanceDue(b))} due`,
  refunded: `Refunded ${formatMoney(amountPaid(b))}`
}[paymentState(b)] || 'Not paid yet');
const paymentColor = (b) => ({ paid: 'text-green-700', advance: 'text-amber-700', refunded: 'text-blue-700' }[paymentState(b)] || 'text-gray-400');

const contactOf = (b) => ({
  name: b.customer?.name || b.userId?.name || 'Guest',
  phone: b.customer?.phone || b.userId?.phone || '',
  email: b.customer?.email || b.userId?.email || ''
});
const tripName = (b) => bookingTitle(b, 'Custom Stay');
const kindOf = (b) => (b.tourPackageId ? 'Predefined Package' : singleItemKind(b) || 'Custom Package');
const waFor = (b) => {
  const c = contactOf(b);
  return whatsappLink(c.phone, `Hi ${c.name}, this is about your booking ${bookingRef(b._id)} (${tripName(b)}).`);
};

// Runs an admin action; on "rooms look taken" (409) offers to go ahead anyway.
const withForce = async (action, label) => {
  try {
    await action(false);
    return true;
  } catch (error) {
    if (error.response?.status === 409 && error.response.data?.canForce) {
      const go = await confirmDialog({
        title: 'This may be fully booked',
        message: `${error.response.data.message}\n\n${label} anyway? Only do this if you have checked with the owner or agency.`,
        confirmText: `${label} anyway`,
        danger: true
      });
      if (!go) return false;
      try {
        await action(true);
        return true;
      } catch (err) {
        toast.error(err);
        return false;
      }
    }
    toast.error(error);
    return false;
  }
};

// ----------------------------------------------------------------------------- table cells

const CustomerCell = ({ booking }) => {
  const c = contactOf(booking);
  const wa = waFor(booking);
  return (
    <div>
      <div className="font-bold text-black">{c.name}</div>
      {!booking.userId && booking.source !== 'admin' && <div className="text-[11px] text-gray-400 uppercase tracking-wider">No account</div>}
      {c.email && <a href={`mailto:${c.email}`} className="block text-xs text-gray-400 hover:text-black break-all">{c.email}</a>}
      {c.phone && (
        <div className="text-xs text-gray-400">
          <a href={telLink(c.phone)} className="hover:text-black">{formatPhone(c.phone)}</a>
          {wa && <> · <a href={wa} target="_blank" rel="noopener noreferrer" className="text-green-700 font-semibold hover:underline">WhatsApp</a></>}
        </div>
      )}
    </div>
  );
};

const TripCell = ({ booking }) => (
  <div>
    <div className="font-medium text-black">{tripName(booking)}</div>
    <div className="text-xs text-blue-500 mb-1 font-semibold uppercase tracking-wider">
      {kindOf(booking)}{booking.source === 'admin' ? ' · Added by admin' : ''}
    </div>
    {booking.channel && booking.channel !== 'direct' && <div className="text-xs text-gray-400">Via {channelLabel(booking.channel)}</div>}
    <div className="text-xs text-gray-500 mt-1">{bookingDates(booking)}</div>
    <div className="text-xs text-gray-400 font-mono">{bookingRef(booking._id)}</div>
  </div>
);

const DetailsCell = ({ booking }) => (
  <div className="text-sm text-gray-600">
    <div>{plural(booking.numberOfPeople, 'person', 'people')}</div>
    <div>{stayLength(booking)}</div>
    {booking.stayId && <div>{roomsText(booking)}</div>}
    {(booking.vehicleCount || 1) > 1 && <div>{plural(booking.vehicleCount, 'vehicle')}</div>}
  </div>
);

const TotalCell = ({ booking }) => {
  const profit = profitOf(booking);
  return (
    <div>
      <div className="font-bold text-black">{formatMoney(booking.pricing?.grandTotal)}</div>
      <div className={`text-xs font-medium ${paymentColor(booking)}`}>{paymentText(booking)}</div>
      <div className={`text-xs ${profit === null ? 'text-gray-400' : 'text-gray-600'}`}>{profit === null ? 'Cost not set' : `Profit ${formatMoney(profit)}`}</div>
    </div>
  );
};

// The partners of a booking: the stay's owner, and the rental agency its bike comes from.
const PARTNERS = {
  stay: { title: 'Stay Owner', who: 'owner', yes: 'Yes, they can host', no: 'No, they cannot host', short: ['Yes, can host', 'No, cannot host'] },
  vehicle: { title: 'Bike Agency', who: 'agency', yes: 'Yes, it is free', no: 'No, it is out', short: ['Yes, it is free', 'No, it is out'] }
};

// Whether the stay's owner or the bike's agency has said yes to this request.
const OwnerState = ({ part, reply, askedAt }) => {
  const { who, short } = PARTNERS[part];
  const name = who === 'owner' ? 'Owner' : 'Agency';
  if (reply) {
    return (
      <div className={`text-[11px] font-bold mt-1 ${reply.answer === 'yes' ? 'text-green-700' : 'text-red-600'}`}>
        {name}: {reply.answer === 'yes' ? short[0] : short[1]}
      </div>
    );
  }
  return <div className="text-[11px] text-gray-400 mt-1">{askedAt ? `${name} asked ${timeAgo(askedAt)}, no answer yet` : `${name} not asked yet`}</div>;
};

const StatusCell = ({ booking }) => (
  <div>
    <span className={`${PILL} ${getStatusColor(booking)}`}>{getStatusLabel(booking)}</span>
    {booking.status === 'booked' && booking.requestExpiresAt && (
      <div className="text-[11px] text-gray-400 mt-1">Hold {isExpiredRequest(booking) ? 'ended' : 'until'} {formatDateTime(booking.requestExpiresAt)}</div>
    )}
    {booking.status === 'booked' && booking.stayId && <OwnerState part="stay" reply={booking.ownerReply} askedAt={booking.ownerAskedAt} />}
    {booking.status === 'booked' && booking.transportationId?.agency && <OwnerState part="vehicle" reply={booking.vehicleReply} askedAt={booking.vehicleAskedAt} />}
    {booking.specialRequests && <div className="text-[11px] text-gray-500 mt-1 max-w-[180px] truncate" title={booking.specialRequests}>“{booking.specialRequests}”</div>}
  </div>
);

const BookingActions = ({ booking: b, on, className = 'flex flex-col gap-2 min-w-[150px]' }) => (
  <div className={className}>
    {b.status === 'booked' && <button type="button" onClick={() => on.status(b, 'confirmed')} className={`${BTN} bg-black hover:bg-gray-800`}>Mark Confirmed</button>}
    {b.status === 'confirmed' && <button type="button" onClick={() => on.status(b, 'completed')} className={`${BTN} bg-black hover:bg-gray-800`}>Mark Completed</button>}
    {['booked', 'confirmed'].includes(b.status) && <button type="button" onClick={() => on.status(b, 'cancelled')} className={`${BTN} bg-black hover:bg-gray-800`}>Mark Cancelled</button>}
    {canRecordPayment(b) && <button type="button" onClick={() => on.payment(b)} className={`${BTN} bg-green-600 hover:bg-green-700`}>Record Payment</button>}
    {hasInvoice(b) && <button type="button" onClick={() => on.invoice(b)} className={`${BTN} bg-gray-700 hover:bg-gray-800`}>Invoice</button>}
    {hasInvoice(b) && b.paymentStatus !== 'refunded' && b.status === 'cancelled' && <button type="button" onClick={() => on.refund(b)} className={`${BTN} bg-yellow-600 hover:bg-yellow-700`}>Refund</button>}
    <button type="button" onClick={() => on.details(b)} className={`${BTN} bg-blue-600 hover:bg-blue-700`}>View Details</button>
    {['booked', 'confirmed'].includes(b.status) && <button type="button" onClick={() => on.early(b)} className={`${BTN} bg-red-600 hover:bg-red-700`}>Early Checkout</button>}
    <button type="button" onClick={() => on.remove(b)} className={`${BTN} bg-red-800 hover:bg-red-900`}>Delete</button>
  </div>
);

// ----------------------------------------------------------------------------- details

const Row = ({ label, children, last }) => (
  <div className={`flex justify-between gap-4 ${last ? 'pt-1' : 'border-b border-gray-200 pb-1'}`}>
    <span className="text-gray-600">{label}</span>
    <span className={`text-right ${last ? 'font-bold' : 'font-medium'}`}>{children}</span>
  </div>
);

const Empty = ({ children }) => <div className="bg-gray-50 p-4 rounded-lg text-gray-400 italic text-sm text-center">{children}</div>;

// What this booking costs us and where the customer came from. Only admins see this.
const MoneyAndSource = ({ booking: b, onChanged }) => {
  const [cost, setCost] = useState(typeof b.costTotal === 'number' ? String(b.costTotal) : '');
  const [channel, setChannel] = useState(b.channel || 'direct');
  const [saving, setSaving] = useState('');
  const typed = cost.trim() === '' ? null : Number(cost);
  const profit = typed === null || Number.isNaN(typed) ? null : (b.pricing?.grandTotal || 0) - typed;

  const save = async (what) => {
    setSaving(what);
    try {
      if (what === 'cost') await adminAPI.saveCost(b._id, cost.trim());
      else await adminAPI.saveChannel(b._id, channel);
      toast.success(what === 'cost' ? 'Cost saved' : 'Source saved');
      onChanged();
    } catch (error) {
      toast.error(error);
    } finally {
      setSaving('');
    }
  };

  const tags = [b.attribution?.campaign && `campaign "${b.attribution.campaign}"`, b.attribution?.source && `source "${b.attribution.source}"`, b.attribution?.referrer && `from ${b.attribution.referrer}`].filter(Boolean);

  return (
    <section>
      <h3 className={SECTION}>Profit and Source (only admins see these)</h3>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <div className="space-y-2">
          <label htmlFor="booking-cost" className={M_LABEL}>Our cost (paid to the stay, driver or operator)</label>
          <div className="flex gap-2">
            <input id="booking-cost" type="number" min="0" step="1" inputMode="numeric" placeholder="Not set" value={cost} onChange={(e) => setCost(e.target.value)} className={M_INPUT} />
            <button type="button" onClick={() => save('cost')} disabled={saving === 'cost'} className="px-4 py-2 bg-black text-white rounded-lg font-bold text-sm hover:bg-gray-800 transition-colors disabled:opacity-50 shrink-0">
              {saving === 'cost' ? 'Saving...' : 'Save Cost'}
            </button>
          </div>
          <p className="text-sm text-gray-600">
            {profit === null ? 'Profit shows once the cost is filled in.' : <>Profit: <span className={`font-bold ${profit < 0 ? 'text-red-600' : 'text-green-700'}`}>{formatMoney(profit)}</span> on {formatMoney(b.pricing?.grandTotal)}</>}
          </p>
          <p className="text-xs text-gray-400">Filled in from the costs on your stays, vehicles and experiences when the request came in. Change it if you paid a different amount.</p>
        </div>
        <div className="space-y-2">
          <label htmlFor="booking-channel" className={M_LABEL}>How did they find us?</label>
          <div className="flex gap-2">
            <select id="booking-channel" value={channel} onChange={(e) => setChannel(e.target.value)} className={M_INPUT}>
              {CHANNELS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <button type="button" onClick={() => save('channel')} disabled={saving === 'channel'} className="px-4 py-2 bg-black text-white rounded-lg font-bold text-sm hover:bg-gray-800 transition-colors disabled:opacity-50 shrink-0">
              {saving === 'channel' ? 'Saving...' : 'Save'}
            </button>
          </div>
          {tags.length > 0 && <p className="text-xs text-gray-400">From their link: {tags.join(', ')}</p>}
        </div>
      </div>
    </section>
  );
};

// What was paid, when and how; entries made by mistake can be removed.
const PaymentsSection = ({ booking: b, onChanged, onRecord, onInvoice }) => {
  const [busy, setBusy] = useState('');
  const list = paymentsOf(b);
  const refunded = b.paymentStatus === 'refunded';
  const balance = balanceDue(b);

  const remove = async (payment) => {
    const ok = await confirmDialog({
      title: 'Remove this payment?',
      message: `${formatMoney(payment.amount)} received on ${formatDate(payment.paidOn)}. Only do this if it was entered by mistake.`,
      confirmText: 'Remove payment',
      danger: true
    });
    if (!ok) return;
    setBusy(payment._id || 'all');
    try {
      if (payment._id) await adminAPI.removePayment(b._id, payment._id);
      else await adminAPI.clearPayments(b._id);
      toast.success('Payment removed');
      onChanged();
    } catch (error) {
      toast.error(error);
    } finally {
      setBusy('');
    }
  };

  return (
    <section>
      <h3 className={SECTION}>Payments</h3>
      <div className="grid grid-cols-3 gap-4 mb-4">
        <div><span className="block text-xs text-gray-500 uppercase">Total</span><span className="font-bold text-lg">{formatMoney(b.pricing?.grandTotal)}</span></div>
        <div><span className="block text-xs text-gray-500 uppercase">Received</span><span className="font-bold text-lg text-green-700">{formatMoney(amountPaid(b))}</span></div>
        <div>
          <span className="block text-xs text-gray-500 uppercase">{refunded ? 'Refunded' : 'Balance due'}</span>
          <span className={`font-bold text-lg ${!refunded && balance > 0 ? 'text-amber-700' : 'text-black'}`}>{formatMoney(refunded ? amountPaid(b) : balance)}</span>
        </div>
      </div>
      {list.length ? (
        <ul className="divide-y divide-gray-100 border border-gray-100 rounded-lg">
          {list.map((p, i) => (
            <li key={p._id || i} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
              <div>
                <span className="font-bold text-black">{formatMoney(p.amount)}</span>
                <span className="text-gray-500">
                  {' '}· {formatDate(p.paidOn)}{p.method ? ` · ${methodLabel(p.method)}` : ''}{p.reference ? ` · ${p.reference}` : ''}
                </span>
                {p.earlier && <span className="block text-xs text-gray-400">Marked paid before payments were listed one by one.</span>}
              </div>
              {!refunded && (
                <button type="button" onClick={() => remove(p)} disabled={Boolean(busy)} className="text-xs font-bold text-red-600 hover:underline disabled:opacity-50">
                  {busy === (p._id || 'all') ? 'Removing...' : 'Remove'}
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : <Empty>No payments recorded yet.</Empty>}
      <div className="flex flex-wrap gap-3 mt-4">
        {canRecordPayment(b) && (
          <button type="button" onClick={onRecord} className="px-5 py-2 bg-green-600 text-white rounded font-bold text-sm hover:bg-green-700 transition-colors">Record Payment</button>
        )}
        {hasInvoice(b) && (
          <button type="button" onClick={onInvoice} className="px-5 py-2 bg-white border border-gray-300 rounded font-bold text-sm text-gray-700 hover:bg-gray-50 transition-colors">
            Download Invoice{b.invoiceNumber ? ` (${b.invoiceNumber})` : ''}
          </button>
        )}
      </div>
    </section>
  );
};

// Puts a booking on another bike, usually another agency's when the first one says no. The
// customer keeps the price they were given.
const MoveVehicle = ({ booking: b, onMoved }) => {
  const [open, setOpen] = useState(false);
  const { data: vehicles, loading } = useAsync(open ? b._id : null, loadOtherVehicles);
  const [picked, setPicked] = useState('');
  const [saving, setSaving] = useState(false);

  if (!open) {
    return <button type="button" onClick={() => setOpen(true)} className="px-3 py-2 border border-gray-300 rounded-lg text-xs font-bold text-black hover:bg-white">Give Another Bike</button>;
  }
  const others = (vehicles || []).filter((v) => !v.current);
  const move = async () => {
    setSaving(true);
    const moved = await withForce(async (force) => {
      const { data } = await adminAPI.moveBookingVehicle(b._id, picked, force);
      toast.success(data.message);
    }, 'Move');
    setSaving(false);
    if (moved) {
      setOpen(false);
      setPicked('');
      onMoved();
    }
  };

  return (
    <div className="space-y-2 w-full">
      <label htmlFor="move-vehicle" className="block text-xs font-bold text-gray-600">Give another bike for these dates</label>
      {loading && !vehicles ? <p className="text-xs text-gray-400">Loading…</p> : !others.length ? <p className="text-xs text-gray-500">There are no other vehicles yet.</p> : (
        <div className="flex flex-col sm:flex-row gap-2">
          <select id="move-vehicle" value={picked} onChange={(e) => setPicked(e.target.value)} className={M_INPUT}>
            <option value="">Choose…</option>
            {others.map((v) => (
              <option key={v._id} value={v._id}>
                {v.name}{v.agency ? ` · ${v.agency}` : ''} · {v.enough ? `${v.free} free` : v.free > 0 ? `only ${v.free} free` : 'all out'}{v.cost !== null ? ` · costs us ${formatMoney(v.cost)}` : ''}
              </option>
            ))}
          </select>
          <button type="button" onClick={move} disabled={saving || !picked} className="px-3 py-2 bg-black text-white rounded-lg text-xs font-bold hover:bg-gray-800 disabled:opacity-40 shrink-0">
            {saving ? 'Moving…' : 'Move Booking'}
          </button>
        </div>
      )}
      <p className="text-xs text-gray-400">The customer pays the same price. If the kind of bike changes, tell them first.</p>
    </div>
  );
};

// The stay's owner (`part` 'stay') or the bike's rental agency ('vehicle'): ask whether they can
// take it (WhatsApp or email, never with the guest's contacts or our price), note their answer,
// and record what we paid them.
const OwnerSection = ({ booking: b, part, onChanged }) => {
  const { data: info, error, reload } = useAsync([b._id, part], loadOwnerInfo);
  const { title, who, yes, no } = PARTNERS[part];
  const bike = part === 'vehicle';
  const [answer, setAnswer] = useState('yes');
  const [note, setNote] = useState('');
  const [payout, setPayout] = useState(null);
  const [busy, setBusy] = useState('');

  if (error) return null;
  if (!info) return <section><h3 className={SECTION}>{title}</h3><p className="text-sm text-gray-400">Loading…</p></section>;

  const run = async (what, call) => {
    setBusy(what);
    try {
      const { data } = await call();
      toast.success(data.message);
      reload();
      onChanged();
      return true;
    } catch (err) {
      toast.error(err);
      return false;
    } finally {
      setBusy('');
    }
  };

  const askOnWhatsApp = () => {
    window.open(info.whatsappLink, '_blank', 'noopener,noreferrer');
    run('whatsapp', () => adminAPI.askOwner(b._id, 'whatsapp', part));
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(info.replyLink);
      toast.success(`Answer link copied. The ${who} can tap Yes or No without signing in.`);
    } catch {
      toast.error('Could not copy the link.');
    }
  };

  const form = payout || { amount: String(info.stayCost ?? ''), paidOn: todayInput(), method: 'upi', reference: '', notifyOwner: info.accounts.length > 0 };
  const setForm = (changes) => setPayout({ ...form, ...changes });
  const savePayout = async (event) => {
    event.preventDefault();
    if (await run('payout', () => adminAPI.saveOwnerPayout(b._id, { ...form, amount: Number(form.amount) }, part))) setPayout(null);
  };
  const request = b.status === 'booked';
  const canPay = ['confirmed', 'completed'].includes(b.status);
  const reply = info.reply;

  // A vehicle that comes from no agency (a driver you call yourself): nobody to ask here.
  if (bike && !info.agencyName) {
    return (
      <section>
        <h3 className={SECTION}>{title} (only admins see this)</h3>
        <div className="bg-gray-50 rounded-lg p-4 space-y-3 text-sm">
          <p className="text-gray-600">{info.stayName} is not linked to an agency. Link it in Bike Agencies, so you can ask them from here.</p>
          {(request || b.status === 'confirmed') && <MoveVehicle booking={b} onMoved={() => { reload(); onChanged(); }} />}
        </div>
      </section>
    );
  }

  return (
    <section>
      <h3 className={SECTION}>{title} (only admins see this)</h3>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <div className="space-y-3 text-sm">
          <p>
            <span className="font-bold text-black">{bike ? info.agencyName : info.ownerName || 'Owner name not set'}</span>
            {bike && info.ownerName && <> · {info.ownerName}</>}
            {info.ownerPhone && <> · <a href={telLink(info.ownerPhone)} className="hover:underline">{formatPhone(info.ownerPhone)}</a></>}
          </p>
          <p className="text-gray-600">{bike ? vehicleLabel(b) : info.stayName}{!bike && b.stayId?.displayName ? ` (guests see "${b.stayId.displayName}")` : ''}</p>
          <p className="text-xs text-gray-500">
            {info.accounts.length
              ? `${bike ? 'Panel login' : 'Owner portal'}: ${info.accounts.map((a) => a.name).join(', ')}`
              : bike
                ? 'No panel login yet. Add their email in Bike Agencies so they can answer and update their bikes themselves.'
                : 'No owner portal account. Add one under Owners so they can answer and block dates themselves.'}
          </p>

          {request && (
            <div className="bg-gray-50 rounded-lg p-4 space-y-3">
              <p className="font-medium text-black">
                {reply ? (
                  <span className={reply.answer === 'yes' ? 'text-green-700' : 'text-red-600'}>
                    {reply.answer === 'yes' ? `✓ ${yes}` : `✕ ${no}`}
                  </span>
                ) : info.askedAt ? `Asked ${timeAgo(info.askedAt)}, no answer yet` : 'Not asked yet'}
              </p>
              {reply && (
                <p className="text-xs text-gray-500">
                  {reply.by === 'owner' ? `Answered by the ${who}` : 'Noted by the team'} {formatDateTime(reply.at)}{reply.note ? `: "${reply.note}"` : ''}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {info.whatsappLink && <button type="button" onClick={askOnWhatsApp} disabled={Boolean(busy)} className="px-3 py-2 bg-green-600 text-white rounded-lg text-xs font-bold hover:bg-green-700 disabled:opacity-50">Ask on WhatsApp</button>}
                <button type="button" onClick={() => run('email', () => adminAPI.askOwner(b._id, 'email', part))} disabled={Boolean(busy) || !info.accounts.length} className="px-3 py-2 bg-black text-white rounded-lg text-xs font-bold hover:bg-gray-800 disabled:opacity-40" title={info.accounts.length ? '' : `The ${who} needs a login for email`}>
                  {busy === 'email' ? 'Sending…' : 'Ask by Email'}
                </button>
                {info.replyLink && <button type="button" onClick={copyLink} className="px-3 py-2 border border-gray-300 rounded-lg text-xs font-bold text-black hover:bg-white">Copy Answer Link</button>}
              </div>
              <p className="text-xs text-gray-400">The message has the dates and {bike ? 'the bike' : 'rooms'}, never the guest&apos;s phone, email or your price.</p>
              <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-gray-200">
                <label htmlFor={`${who}-answer`} className="sr-only">Answer of the {who}</label>
                <select id={`${who}-answer`} value={answer} onChange={(e) => setAnswer(e.target.value)} className={`${M_INPUT} sm:w-32`}>
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                </select>
                <label htmlFor={`${who}-note`} className="sr-only">Note</label>
                <input id={`${who}-note`} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" maxLength={500} className={M_INPUT} />
                <button type="button" onClick={() => run('reply', () => adminAPI.saveOwnerReply(b._id, answer, note, part))} disabled={Boolean(busy)} className="px-3 py-2 bg-black text-white rounded-lg text-xs font-bold hover:bg-gray-800 disabled:opacity-50 shrink-0">
                  Save Answer
                </button>
              </div>
              <p className="text-xs text-gray-400">After a phone call, note what the {who} said.</p>
            </div>
          )}
          {bike && (request || b.status === 'confirmed') && <MoveVehicle booking={b} onMoved={() => { reload(); onChanged(); }} />}
        </div>

        <div className="space-y-3 text-sm">
          {info.margin !== null && !(bike && b.stayId) && (
            <p className={`rounded-lg p-3 text-xs ${info.advanceCoversMargin ? 'bg-green-50 text-green-800' : 'bg-amber-50 text-amber-900'}`}>
              {info.advanceCoversMargin
                ? `The advance (${formatMoney(info.advance)}) covers your margin (${formatMoney(info.margin)}): your commission is safe even if the guest pays the rest ${bike ? 'when they get the keys' : 'at the stay'}.`
                : `The advance (${formatMoney(info.advance)}) is less than your margin (${formatMoney(info.margin)}). Ask for at least ${formatMoney(info.margin)} upfront, or raise the advance in Settings.`}
            </p>
          )}
          <p className="text-gray-600">
            We pay the {who}: <span className="font-bold text-black">{info.stayCost === null ? 'not set' : formatMoney(info.stayCost)}</span>
            {info.payoutDetails && <span className="block text-xs text-gray-500">{info.payoutDetails}</span>}
          </p>
          {info.payout ? (
            <div className="bg-green-50 rounded-lg p-3 text-green-800">
              <p className="font-bold">Paid {formatMoney(info.payout.amount)} on {formatDate(info.payout.paidOn)}</p>
              <p className="text-xs">{methodLabel(info.payout.method)}{info.payout.reference ? ` · ${info.payout.reference}` : ''}</p>
              <button type="button" onClick={() => run('payout', () => adminAPI.saveOwnerPayout(b._id, { amount: '' }, part))} disabled={Boolean(busy)} className="mt-2 text-xs text-red-600 underline">Remove this payment</button>
            </div>
          ) : canPay ? (
            <form onSubmit={savePayout} className="bg-gray-50 rounded-lg p-4 space-y-3">
              <p className="font-medium text-black">Record what you paid the {who}</p>
              <div className="grid grid-cols-2 gap-2">
                <label className="block"><span className="block text-xs text-gray-500 mb-1">Amount (₹)</span><input type="number" min="1" step="1" required value={form.amount} onChange={(e) => setForm({ amount: e.target.value })} className={M_INPUT} /></label>
                <label className="block"><span className="block text-xs text-gray-500 mb-1">Paid on</span><input type="date" required value={form.paidOn} onChange={(e) => setForm({ paidOn: e.target.value })} className={M_INPUT} /></label>
                <label className="block"><span className="block text-xs text-gray-500 mb-1">How</span>
                  <select value={form.method} onChange={(e) => setForm({ method: e.target.value })} className={M_INPUT}>
                    {PAYMENT_METHODS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                <label className="block"><span className="block text-xs text-gray-500 mb-1">Reference</span><input value={form.reference} onChange={(e) => setForm({ reference: e.target.value })} maxLength={100} className={M_INPUT} /></label>
              </div>
              {info.accounts.length > 0 && (
                <label className="flex items-center gap-2 text-xs text-gray-600">
                  <input type="checkbox" checked={form.notifyOwner} onChange={(e) => setForm({ notifyOwner: e.target.checked })} /> Email the {who} a note of this payment
                </label>
              )}
              <button type="submit" disabled={Boolean(busy)} className="px-4 py-2 bg-black text-white rounded-lg text-xs font-bold hover:bg-gray-800 disabled:opacity-50">
                {busy === 'payout' ? 'Saving…' : `Save ${bike ? 'Agency' : 'Owner'} Payment`}
              </button>
            </form>
          ) : <p className="text-xs text-gray-400">Pay the {who} once the booking is confirmed.</p>}
        </div>
      </div>
    </section>
  );
};

const DetailsModal = ({ booking: b, onClose, onChanged, onRecordPayment, onInvoice }) => {
  const [notes, setNotes] = useState(b.adminNotes || '');
  const [saving, setSaving] = useState(false);
  const c = contactOf(b);
  const wa = waFor(b);
  const transfer = b.airportTransferDetails;
  const schedule = b.sightseeingSchedule?.length
    ? b.sightseeingSchedule.filter((s) => s.sightseeing)
    : (b.sightseeingIds || []).map((s) => ({ sightseeing: s, date: null }));

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const saveNotes = async () => {
    setSaving(true);
    try {
      await adminAPI.saveNotes(b._id, notes);
      toast.success('Notes saved');
      onChanged();
    } catch (error) {
      toast.error(error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] overflow-y-auto bg-black/50" data-lenis-prevent>
      <div className="flex min-h-full items-center justify-center p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl relative my-8" role="dialog" aria-modal="true" aria-labelledby="booking-title">
          <div className="p-6 border-b border-gray-100 flex justify-between items-center gap-4 bg-gray-50 rounded-t-xl">
            <div>
              <h2 id="booking-title" className="text-xl font-bold text-black">Booking Details</h2>
              <p className="text-sm text-gray-500">
                ID: <span className="font-mono">{bookingRef(b._id)}</span> · {b.source === 'admin' ? 'Added by admin' : 'From the website'} · {formatDateTime(b.createdAt)}
              </p>
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-black text-2xl font-bold w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-200 transition-colors shrink-0">&times;</button>
          </div>

          <div className="p-6 md:p-8 space-y-8">
            <section>
              <h3 className={SECTION}>Customer Information</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div><span className="block text-xs text-gray-500 uppercase">Name</span><span className="font-medium text-lg">{c.name}</span></div>
                <div><span className="block text-xs text-gray-500 uppercase">Email</span><span className="font-medium text-lg break-all">{c.email ? <a href={`mailto:${c.email}`} className="hover:underline">{c.email}</a> : 'N/A'}</span></div>
                <div>
                  <span className="block text-xs text-gray-500 uppercase">Phone</span>
                  <span className="font-medium text-lg">{c.phone ? <a href={telLink(c.phone)} className="hover:underline">{formatPhone(c.phone)}</a> : 'N/A'}</span>
                  {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="ml-3 text-sm text-green-700 font-semibold underline">WhatsApp</a>}
                </div>
              </div>
            </section>

            <section>
              <h3 className={SECTION}>Trip Itinerary</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="bg-gray-50 p-4 rounded-lg self-start">
                  <h4 className="font-bold text-black mb-3 flex items-center"><span className="text-xl mr-2" aria-hidden="true">🏨</span> {b.stayId || b.tourPackageId ? 'Stay Details' : 'Booking Details'}</h4>
                  <div className="space-y-2 text-sm">
                    {b.tourPackageId && <Row label="Package">{b.tourPackageId.title}</Row>}
                    {(b.stayId || b.tourPackageId) ? <Row label="Property">{b.stayId?.name || 'Removed stay'}</Row> : <Row label="Type">{kindOf(b)} (no stay)</Row>}
                    <Row label="Dates">{bookingDates(b)}</Row>
                    <Row label="Duration">{stayLength(b)}</Row>
                    <Row label="Guests" last={!b.stayId && !b.tourPackageId}>{plural(b.numberOfPeople, 'Person', 'People')}</Row>
                    {(b.stayId || b.tourPackageId) && <Row label="Rooms">{isWholeBooking(b) ? WHOLE_NAME : `${b.numberOfRooms || 1}${b.roomTypeName ? ` × ${b.roomTypeName}` : ''}${b.extraBeds > 0 ? ` + ${plural(b.extraBeds, 'extra bed')}` : ''}`}</Row>}
                    {b.mealPlan && <Row label="Meals">{mealLabel(b.mealPlan)}{b.pricing?.mealsTotal ? ` (${formatMoney(b.pricing.mealsTotal)})` : ''}</Row>}
                    {(b.stayId || b.tourPackageId) && <Row label={b.tourPackageId ? 'Package Cost' : 'Stay Cost'} last>{formatMoney(b.pricing?.stayTotal)}</Row>}
                  </div>
                </div>

                <div className="space-y-4">
                  {b.transportationId ? (
                    <div className="bg-gray-50 p-4 rounded-lg">
                      <h4 className="font-bold text-black mb-3 flex items-center"><span className="text-xl mr-2" aria-hidden="true">🚗</span> Transport</h4>
                      <div className="space-y-2 text-sm">
                        <Row label="Vehicle">{vehicleLabel(b)}</Row>
                        <Row label="Transport Cost" last>{formatMoney(b.pricing?.transportationTotal)}</Row>
                      </div>
                    </div>
                  ) : <Empty>No Transportation Selected</Empty>}

                  {b.airportPickup && transfer?.vehicles?.length > 0 ? (
                    <div className="bg-gray-50 p-4 rounded-lg">
                      <h4 className="font-bold text-black mb-3 flex items-center"><span className="text-xl mr-2" aria-hidden="true">✈️</span> Airport Transfer</h4>
                      <div className="space-y-3 text-sm">
                        <div>
                          <p className="text-xs text-gray-500 uppercase">Selected Vehicles</p>
                          <ul className="list-disc list-inside">
                            {transfer.vehicles.map((v, i) => <li key={i}>{v.count} × {v.vehicleType} ({formatMoney((v.price || 0) * v.count)})</li>)}
                          </ul>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <p className="text-xs text-gray-500 uppercase">Pickup</p>
                            <p className="font-medium">{transfer.pickupPoint || 'Not needed'}</p>
                            {transfer.arrivalTime && <p className="text-xs text-gray-500">{formatDateTime(transfer.arrivalTime)}{transfer.arrivalFlight ? ` · ${transfer.arrivalFlight}` : ''}</p>}
                          </div>
                          <div>
                            <p className="text-xs text-gray-500 uppercase">Drop</p>
                            <p className="font-medium">{transfer.dropPoint || 'Not needed'}</p>
                            {transfer.departureTime && <p className="text-xs text-gray-500">{formatDateTime(transfer.departureTime)}{transfer.departureFlight ? ` · ${transfer.departureFlight}` : ''}</p>}
                          </div>
                        </div>
                        <Row label="Transfer Cost" last>{formatMoney(b.pricing?.airportTransfer)}</Row>
                      </div>
                    </div>
                  ) : <Empty>No airport transfer selected.</Empty>}

                  {schedule.length > 0 ? (
                    <div className="bg-gray-50 p-4 rounded-lg">
                      <h4 className="font-bold text-black mb-3 flex items-center"><span className="text-xl mr-2" aria-hidden="true">🎭</span> Activities</h4>
                      <ul className="space-y-2 text-sm">
                        {schedule.map((s, i) => (
                          <li key={i} className="flex justify-between gap-4 border-b border-gray-200 pb-1">
                            <span className="text-gray-600">{s.sightseeing.name}{s.private ? ' (private)' : ''}</span>
                            <span className="font-medium text-right">{s.date ? `${formatDate(s.date, { weekday: 'short' })}${s.time ? `, ${timeLabel(s.time)}` : ''}` : `${formatMoney(s.sightseeing.pricePerPerson)} / person`}</span>
                          </li>
                        ))}
                        <li><Row label="Activities Cost" last>{formatMoney(b.pricing?.sightseeingTotal)}</Row></li>
                      </ul>
                    </div>
                  ) : <Empty>No Activities Selected</Empty>}
                </div>
              </div>
            </section>

            <section className="bg-black text-white p-6 rounded-xl">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
                <div className="space-y-4">
                  <div>
                    <span className="block text-xs text-gray-400 uppercase mb-1">Booking Status</span>
                    <span className={`inline-block px-3 py-1 rounded-full text-sm font-bold uppercase tracking-wider ${DARK_STATUS[bookingState(b)] || 'bg-gray-700'}`}>{getStatusLabel(b)}</span>
                    {b.status === 'booked' && b.requestExpiresAt && <p className="text-xs text-gray-400 mt-2">Hold {isExpiredRequest(b) ? 'ended' : 'ends'} {formatDateTime(b.requestExpiresAt)}</p>}
                    {b.cancelledBy && <p className="text-xs text-gray-400 mt-2">Cancelled by {b.cancelledBy}{b.cancelledAt ? `, ${formatDateTime(b.cancelledAt)}` : ''}</p>}
                  </div>
                  <div>
                    <span className="block text-xs text-gray-400 uppercase mb-1">Payment Status</span>
                    <span className="text-lg font-medium">{paymentText(b)}</span>
                  </div>
                  {b.specialRequests && (
                    <div>
                      <span className="block text-xs text-gray-400 uppercase mb-1">Special Requests</span>
                      <p className="text-sm italic text-gray-300 whitespace-pre-wrap">&quot;{b.specialRequests}&quot;</p>
                    </div>
                  )}
                </div>
                <div className="md:text-right">
                  <span className="block text-sm text-gray-400 uppercase mb-1">Grand Total</span>
                  <span className="text-4xl md:text-5xl font-bold text-gold">{formatMoney(b.pricing?.grandTotal)}</span>
                </div>
              </div>
            </section>

            <PaymentsSection booking={b} onChanged={onChanged} onRecord={() => onRecordPayment(b)} onInvoice={() => onInvoice(b)} />

            {b.stayId && <OwnerSection booking={b} part="stay" onChanged={onChanged} />}
            {b.transportationId && <OwnerSection key={b.transportationId._id} booking={b} part="vehicle" onChanged={onChanged} />}

            <MoneyAndSource booking={b} onChanged={onChanged} />

            <section>
              <h3 className={SECTION}><label htmlFor="booking-notes">Private Notes (only admins see these)</label></h3>
              <textarea
                id="booking-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Room numbers, driver name…"
                className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:border-black transition-colors text-black placeholder-gray-400"
              />
              <button type="button" onClick={saveNotes} disabled={saving} className="mt-3 px-6 py-2 bg-black text-white rounded font-bold text-sm hover:bg-gray-800 transition-colors disabled:opacity-50">
                {saving ? 'Saving...' : 'Save Notes'}
              </button>
            </section>
          </div>

          <div className="p-6 bg-gray-50 border-t border-gray-100 flex justify-end rounded-b-xl">
            <button type="button" onClick={onClose} className="px-6 py-2 bg-white border border-gray-300 rounded font-bold text-gray-700 hover:bg-gray-50 transition-colors">Close Details</button>
          </div>
        </div>
      </div>
    </div>
  );
};

// ----------------------------------------------------------------------------- add by hand

const EMPTY_NEW = {
  name: '', phone: '', email: '', kind: 'package', tourPackageId: '', stayId: '', transportationId: '', vehicleCount: 1, activities: [],
  checkInDate: todayInput(), checkOutDate: addDaysInput(todayInput(), 2), numberOfPeople: 2, numberOfRooms: '', roomTypeId: '', mealPlan: '',
  status: 'confirmed', paid: 'none', paidAmount: '', paidMethod: 'upi', notifyCustomer: true, specialRequests: '', adminNotes: '', channel: '', costTotal: ''
};

const Labelled = ({ label, className = '', children }) => (
  <label className={`block ${className}`}><span className={M_LABEL}>{label}</span>{children}</label>
);

// ----------------------------------------------------------------------------- payments

const PaymentModal = ({ booking: b, onClose, onSaved }) => {
  const balance = balanceDue(b);
  const { name, email } = contactOf(b);
  const [form, setForm] = useState({ amount: String(balance), method: 'upi', reference: '', paidOn: todayInput(), notifyCustomer: Boolean(email) });
  const [saving, setSaving] = useState(false);
  const set = (changes) => setForm((prev) => ({ ...prev, ...changes }));

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const submit = async (event) => {
    event.preventDefault();
    const amount = Number(form.amount);
    if (!(amount > 0)) return toast.error('Enter the amount received, for example 1500.');
    if (amount > balance) return toast.error(`That is more than the balance of ${formatMoney(balance)}.`);
    setSaving(true);
    try {
      const { data } = await adminAPI.recordPayment(b._id, { ...form, amount });
      toast.success(data.message);
      onSaved();
    } catch (error) {
      toast.error(error);
    } finally {
      setSaving(false);
    }
    return undefined;
  };

  return (
    <div className="fixed inset-0 bg-black/50 z-[80] flex items-center justify-center p-4" data-lenis-prevent onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form onSubmit={submit} className="bg-white rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto" role="dialog" aria-modal="true" aria-labelledby="payment-title">
        <div className="p-6 border-b border-gray-100 flex justify-between items-start gap-4">
          <div>
            <h2 id="payment-title" className="text-xl font-bold">Record a Payment</h2>
            <p className="text-sm text-gray-500">{name} · {bookingRef(b._id)} · {formatMoney(balance)} of {formatMoney(b.pricing?.grandTotal)} due</p>
          </div>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-black" aria-label="Close">✕</button>
        </div>
        <div className="p-6 space-y-4">
          <Labelled label="Amount received (₹) *">
            <input type="number" min="1" max={balance} step="0.01" inputMode="decimal" className={M_INPUT} value={form.amount} onChange={(e) => set({ amount: e.target.value })} required />
          </Labelled>
          <div className="grid grid-cols-2 gap-4">
            <Labelled label="Received on">
              <input type="date" max={todayInput()} className={M_INPUT} value={form.paidOn} onChange={(e) => set({ paidOn: e.target.value })} required />
            </Labelled>
            <Labelled label="Paid by">
              <select className={M_INPUT} value={form.method} onChange={(e) => set({ method: e.target.value })}>
                {PAYMENT_METHODS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </Labelled>
          </div>
          <Labelled label="Reference (optional)">
            <input className={M_INPUT} maxLength={100} placeholder="UPI or bank reference" value={form.reference} onChange={(e) => set({ reference: e.target.value })} />
          </Labelled>
          {email ? (
            <label className="flex items-start gap-2 text-sm font-medium text-gray-700">
              <input type="checkbox" className="mt-1" checked={form.notifyCustomer} onChange={(e) => set({ notifyCustomer: e.target.checked })} />
              <span>Email the receipt and invoice to {email} (you get a copy)</span>
            </label>
          ) : (
            <p className="text-sm text-gray-500">No email on this booking. Download the invoice afterwards and share it on WhatsApp.</p>
          )}
        </div>
        <div className="p-6 border-t border-gray-100 flex justify-end gap-3">
          <button type="button" onClick={onClose} className="px-6 py-2 border border-gray-300 rounded-lg text-black font-medium hover:bg-gray-50">Cancel</button>
          <button type="submit" disabled={saving} className="px-6 py-2 bg-green-600 text-white rounded-lg font-medium hover:bg-green-700 disabled:opacity-50">{saving ? 'Saving...' : 'Save Payment'}</button>
        </div>
      </form>
    </div>
  );
};

const NewBookingModal = ({ onClose, onCreated }) => {
  const { data: catalog, loading } = useAsync('catalog', loadCatalog);
  const [form, setForm] = useState(EMPTY_NEW);
  const [saving, setSaving] = useState(false);
  const set = (changes) => setForm((prev) => ({ ...prev, ...changes }));
  const chosenStay = catalog?.stays.find((s) => s._id === form.stayId);

  const submit = async (event) => {
    event.preventDefault();
    if (form.kind === 'package' && !form.tourPackageId) return toast.error('Choose a package.');
    if (form.kind === 'custom' && !form.stayId && !form.transportationId && !form.activities.length) {
      return toast.error('Choose a stay, a vehicle or an experience.');
    }
    if (!form.channel) return toast.error('Choose how the customer found you.');
    if (form.paid === 'advance' && !(Number(form.paidAmount) > 0)) return toast.error('Enter the advance received.');
    const body = {
      customer: { name: form.name, phone: form.phone, email: form.email },
      numberOfPeople: Number(form.numberOfPeople),
      checkInDate: form.checkInDate,
      status: form.status,
      payment: form.paid === 'none' ? undefined : { amount: form.paid === 'advance' ? Number(form.paidAmount) : undefined, method: form.paidMethod },
      notifyCustomer: form.notifyCustomer,
      specialRequests: form.specialRequests,
      adminNotes: form.adminNotes,
      channel: form.channel,
      costTotal: form.costTotal === '' ? undefined : Number(form.costTotal),
      ...(form.kind === 'package'
        ? { tourPackageId: form.tourPackageId }
        : {
          stayId: form.stayId || undefined,
          checkOutDate: form.checkOutDate,
          numberOfRooms: form.stayId && form.numberOfRooms ? Number(form.numberOfRooms) : undefined,
          roomTypeId: form.stayId && form.roomTypeId ? form.roomTypeId : undefined,
          mealPlan: form.stayId && form.mealPlan ? form.mealPlan : undefined,
          transportationId: form.transportationId || undefined,
          vehicleCount: form.transportationId ? Number(form.vehicleCount) || 1 : undefined,
          sightseeingIds: form.activities
        })
    };
    setSaving(true);
    const done = await withForce((force) => adminAPI.createBooking({ ...body, force }), 'Save');
    setSaving(false);
    if (done) {
      toast.success('Booking added');
      onCreated();
    }
    return undefined;
  };

  return (
    <div className="fixed inset-0 bg-black/50 z-[70] flex items-center justify-center p-4" data-lenis-prevent>
      <form onSubmit={submit} className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto" role="dialog" aria-modal="true" aria-labelledby="new-booking-title">
        <div className="p-6 border-b border-gray-100 flex justify-between items-center sticky top-0 bg-white z-10">
          <h2 id="new-booking-title" className="text-xl font-bold">Add a Phone / WhatsApp Booking</h2>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-black" aria-label="Close">✕</button>
        </div>
        {loading ? <PageLoader fullScreen={false} /> : (
          <div className="p-6 space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Labelled label="Customer name *"><input className={M_INPUT} value={form.name} onChange={(e) => set({ name: e.target.value })} required /></Labelled>
              <Labelled label="Phone *"><input type="tel" className={M_INPUT} value={form.phone} onChange={(e) => set({ phone: e.target.value })} required /></Labelled>
              <Labelled label="Email"><input type="email" className={M_INPUT} value={form.email} onChange={(e) => set({ email: e.target.value })} /></Labelled>
            </div>
            <div className="flex gap-6" role="radiogroup" aria-label="Booking type">
              {[['package', 'Tour package'], ['custom', 'Custom trip or single item']].map(([value, label]) => (
                <label key={value} className="flex items-center gap-2 text-sm font-medium text-gray-700 cursor-pointer">
                  <input type="radio" name="booking-kind" checked={form.kind === value} onChange={() => set({ kind: value })} />{label}
                </label>
              ))}
            </div>
            {form.kind === 'package' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Labelled label="Package *" className="md:col-span-2">
                  <select className={M_INPUT} value={form.tourPackageId} onChange={(e) => set({ tourPackageId: e.target.value })}>
                    <option value="">Select a package</option>
                    {catalog?.packages.map((p) => <option key={p._id} value={p._id}>{p.title} ({p.duration?.days}D/{p.duration?.nights}N, {formatMoney(p.price)} pp)</option>)}
                  </select>
                </Labelled>
                <Labelled label="Arrival *"><input type="date" className={M_INPUT} value={form.checkInDate} onChange={(e) => set({ checkInDate: e.target.value })} required /></Labelled>
                <Labelled label="Travellers *"><input type="number" min="1" max="50" className={M_INPUT} value={form.numberOfPeople} onChange={(e) => set({ numberOfPeople: e.target.value })} required /></Labelled>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Labelled label="Stay" className="md:col-span-2">
                  <select className={M_INPUT} value={form.stayId} onChange={(e) => set({ stayId: e.target.value, roomTypeId: '', mealPlan: '' })}>
                    <option value="">No stay (just a vehicle or experience)</option>
                    {catalog?.stays.filter((s) => s.isActive).map((s) => <option key={s._id} value={s._id}>{s.name} ({formatMoney(s.pricePerNight)}/night)</option>)}
                  </select>
                </Labelled>
                <Labelled label={form.stayId ? 'Check-in *' : 'From *'}><input type="date" className={M_INPUT} value={form.checkInDate} onChange={(e) => set({ checkInDate: e.target.value })} required /></Labelled>
                <Labelled label={form.stayId ? 'Check-out *' : 'Until *'}><input type="date" className={M_INPUT} value={form.checkOutDate} min={addDaysInput(form.checkInDate, 1)} onChange={(e) => set({ checkOutDate: e.target.value })} required /></Labelled>
                <Labelled label="Travellers *"><input type="number" min="1" max="50" className={M_INPUT} value={form.numberOfPeople} onChange={(e) => set({ numberOfPeople: e.target.value })} required /></Labelled>
                <Labelled label="Rooms"><input type="number" min="1" max="20" className={M_INPUT} placeholder={form.stayId ? 'Auto' : 'No stay'} disabled={!form.stayId} value={form.stayId ? form.numberOfRooms : ''} onChange={(e) => set({ numberOfRooms: e.target.value })} /></Labelled>
                {(chosenStay?.roomTypes?.length > 0 || chosenStay?.wholeProperty) && (
                  <Labelled label="Room type">
                    <select className={M_INPUT} value={form.roomTypeId} onChange={(e) => set({ roomTypeId: e.target.value })}>
                      <option value="">{chosenStay.roomTypes?.length ? `${chosenStay.roomTypes[0].name} (first)` : `${WHOLE_NAME} (up to ${chosenStay.wholeProperty.maxGuests} guests)`}</option>
                      {(chosenStay.roomTypes || []).slice(1).map((r) => <option key={r._id} value={r._id}>{r.name} ({formatMoney(r.pricePerNight)}/night)</option>)}
                      {chosenStay.wholeProperty && chosenStay.roomTypes?.length > 0 && (
                        <option value={chosenStay.wholeProperty._id}>{WHOLE_NAME} (up to {chosenStay.wholeProperty.maxGuests} guests, {formatMoney(chosenStay.wholeProperty.pricePerNight)}/night)</option>
                      )}
                    </select>
                  </Labelled>
                )}
                {chosenStay?.mealPlans?.length > 0 && (
                  <Labelled label="Meals">
                    <select className={M_INPUT} value={form.mealPlan} onChange={(e) => set({ mealPlan: e.target.value })}>
                      <option value="">Room only</option>
                      {chosenStay.mealPlans.map((m) => <option key={m.plan} value={m.plan}>{mealLabel(m.plan)} ({formatMoney(m.pricePerPerson)}/guest/night)</option>)}
                    </select>
                  </Labelled>
                )}
                <Labelled label="Transport" className={form.transportationId ? '' : 'md:col-span-2'}>
                  <select className={M_INPUT} value={form.transportationId} onChange={(e) => set({ transportationId: e.target.value, vehicleCount: 1 })}>
                    <option value="">None</option>
                    {catalog?.vehicles.filter((v) => v.isActive).map((v) => <option key={v._id} value={v._id}>{v.name} ({formatMoney(v.pricePerDay)}/day)</option>)}
                  </select>
                </Labelled>
                {form.transportationId && (
                  <Labelled label="How many vehicles"><input type="number" min="1" max="10" className={M_INPUT} value={form.vehicleCount} onChange={(e) => set({ vehicleCount: e.target.value })} /></Labelled>
                )}
                {catalog?.activities.length > 0 && (
                  <fieldset className="md:col-span-2">
                    <legend className={M_LABEL}>Sightseeing</legend>
                    <div className="max-h-32 overflow-y-auto border border-gray-300 rounded-lg p-2 space-y-2">
                      {catalog.activities.filter((a) => a.isActive).map((a) => (
                        <label key={a._id} className="flex items-center gap-2 text-sm">
                          <input type="checkbox" checked={form.activities.includes(a._id)} onChange={(e) => set({ activities: e.target.checked ? [...form.activities, a._id] : form.activities.filter((x) => x !== a._id) })} />
                          {a.name}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                )}
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Labelled label="Status">
                <select className={M_INPUT} value={form.status} onChange={(e) => set({ status: e.target.value })}>
                  <option value="confirmed">Confirmed</option>
                  <option value="booked">Request (not yet confirmed)</option>
                </select>
              </Labelled>
              <Labelled label="Payment received">
                <select className={M_INPUT} value={form.paid} onChange={(e) => set({ paid: e.target.value })}>
                  <option value="none">Not paid yet</option>
                  <option value="advance">Advance paid</option>
                  <option value="full">Paid in full</option>
                </select>
              </Labelled>
            </div>
            {form.paid !== 'none' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {form.paid === 'advance' && (
                  <Labelled label="Advance received (₹) *">
                    <input type="number" min="1" step="0.01" inputMode="decimal" className={M_INPUT} value={form.paidAmount} onChange={(e) => set({ paidAmount: e.target.value })} required />
                  </Labelled>
                )}
                <Labelled label="Paid by">
                  <select className={M_INPUT} value={form.paidMethod} onChange={(e) => set({ paidMethod: e.target.value })}>
                    {PAYMENT_METHODS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </Labelled>
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Labelled label="How did they find you? *">
                <select className={M_INPUT} value={form.channel} onChange={(e) => set({ channel: e.target.value })}>
                  <option value="">Choose…</option>
                  {CHANNELS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </Labelled>
              <Labelled label="Our cost (optional)">
                <input type="number" min="0" step="1" className={M_INPUT} placeholder="From your catalogue costs" value={form.costTotal} onChange={(e) => set({ costTotal: e.target.value })} />
              </Labelled>
            </div>
            <Labelled label="Special requests (from the customer)"><textarea className={M_INPUT} rows={2} value={form.specialRequests} onChange={(e) => set({ specialRequests: e.target.value })} /></Labelled>
            <Labelled label="Private notes"><textarea className={M_INPUT} rows={2} value={form.adminNotes} onChange={(e) => set({ adminNotes: e.target.value })} /></Labelled>
            {form.status === 'confirmed' && form.email && (
              <label className="flex items-center gap-2 text-sm font-medium text-gray-700">
                <input type="checkbox" checked={form.notifyCustomer} onChange={(e) => set({ notifyCustomer: e.target.checked })} />Email the customer a confirmation{form.paid !== 'none' ? ' with the invoice' : ''}
              </label>
            )}
          </div>
        )}
        <div className="p-6 border-t border-gray-100 flex justify-end gap-3">
          <button type="button" onClick={onClose} className="px-6 py-2 border border-gray-300 rounded-lg text-black font-medium hover:bg-gray-50">Cancel</button>
          <button type="submit" disabled={saving || loading} className="px-6 py-2 bg-black text-white rounded-lg font-medium hover:bg-gray-800 disabled:opacity-50">{saving ? 'Saving...' : 'Add Booking'}</button>
        </div>
      </form>
    </div>
  );
};

// ----------------------------------------------------------------------------- page

const StatCard = ({ title, value, color, active, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={active}
    className={`text-left bg-white p-6 rounded-xl shadow-sm border transition-shadow hover:shadow-md ${active ? 'border-black' : 'border-gray-100'}`}
  >
    <span className={`block text-4xl font-bold mb-2 ${color}`}>{value}</span>
    <span className="block text-gray-500 text-sm font-medium uppercase tracking-wider">{title}</span>
  </button>
);

const AdminBookings = ({ onChange }) => {
  const { data: bookings, loading, error, reload } = useAsync('bookings', loadBookings);
  const [filter, setFilter] = useState('requests');
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState(null);
  const [payingId, setPayingId] = useState(null);
  const [adding, setAdding] = useState(false);

  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.id, (bookings || []).filter(f.test).length])), [bookings]);
  const open = bookings?.find((b) => b._id === openId);
  const paying = bookings?.find((b) => b._id === payingId);

  if (loading && !bookings) return <PageLoader fullScreen={false} />;
  if (error) return <div className="max-w-7xl mx-auto bg-white rounded-xl p-12 text-center border border-gray-100 shadow-sm text-gray-600">Could not load bookings. Please refresh the page.</div>;

  const refresh = () => {
    reload();
    onChange?.();
  };

  const current = FILTERS.find((f) => f.id === filter);
  const q = query.trim().toLowerCase();
  const visible = bookings
    .filter(current.test)
    .filter((b) => {
      if (!q) return true;
      const c = contactOf(b);
      return [c.name, c.phone, c.email, bookingRef(b._id), tripName(b)].some((v) => String(v).toLowerCase().includes(q));
    });

  const setStatus = async (booking, status) => {
    const prompts = {
      cancelled: { title: 'Cancel this booking?', message: 'The customer will get an email saying it was cancelled.', confirmText: 'Cancel booking', danger: true },
      completed: { title: 'Mark as completed?', message: 'The customer gets a thank-you email (with your Google review link, if set in Settings).', confirmText: 'Mark completed' }
    };
    if (prompts[status] && !(await confirmDialog(prompts[status]))) return;
    const done = await withForce((force) => adminAPI.updateBookingStatus(booking._id, status, force), 'Confirm');
    if (done) {
      toast.success({ confirmed: 'Confirmed. The customer has been emailed.', cancelled: 'Cancelled', completed: 'Marked as completed' }[status]);
      refresh();
    }
  };

  const invoice = async (booking) => {
    try {
      await downloadInvoice(() => adminAPI.getInvoice(booking._id), booking);
    } catch (err) {
      toast.error(err);
    }
  };

  const refund = async (booking) => {
    if (!(await confirmDialog({ title: 'Record a refund?', message: `Do this after you have sent ${formatMoney(amountPaid(booking))} back to the customer. They will get an email.`, confirmText: 'Record refund' }))) return;
    try {
      await adminAPI.refundBooking(booking._id);
      toast.success('Refund recorded');
      refresh();
    } catch (err) {
      toast.error(err);
    }
  };

  const earlyCheckout = async (booking) => {
    const date = await confirmDialog({
      title: 'Early checkout',
      message: 'The guest is leaving early. Choose their new check-out date: the remaining nights become free and the booking is marked completed.',
      confirmText: 'Save',
      input: { type: 'date', label: 'New check-out date', defaultValue: todayInput(), min: addDaysInput(booking.checkInDate.slice(0, 10), 1), max: addDaysInput(booking.checkOutDate.slice(0, 10), -1) }
    });
    if (!date) return;
    try {
      await adminAPI.earlyCheckout(booking._id, date);
      toast.success('Early checkout saved');
      refresh();
    } catch (err) {
      toast.error(err);
    }
  };

  const remove = async (booking) => {
    const ok = await confirmDialog({ title: 'Delete this booking for good?', message: 'Use Mark Cancelled instead if you want to keep a record. Deleting cannot be undone.', confirmText: 'Delete', danger: true });
    if (!ok) return;
    try {
      await adminAPI.deleteBooking(booking._id);
      toast.success('Booking deleted');
      refresh();
    } catch (err) {
      toast.error(err);
    }
  };

  const on = { status: setStatus, payment: (b) => setPayingId(b._id), invoice, refund, details: (b) => setOpenId(b._id), early: earlyCheckout, remove };

  return (
    <div className="max-w-7xl mx-auto">
      <div className="flex flex-col lg:flex-row lg:justify-between lg:items-center gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-bold text-black">Booking Management</h1>
          <p className="text-gray-500 text-sm">View and manage customer bookings</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <label htmlFor="booking-filter" className="sr-only">Show bookings</label>
            <select
              id="booking-filter"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="appearance-none bg-white border border-gray-200 text-black py-2 px-4 pr-8 rounded-lg leading-tight focus:outline-none focus:border-black transition-colors cursor-pointer"
            >
              {FILTERS.map((f) => <option key={f.id} value={f.id}>{f.label} ({counts[f.id]})</option>)}
            </select>
            <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-gray-700">
              <svg className="fill-current h-4 w-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" aria-hidden="true"><path d="M9.293 12.95l.707.707L15.657 8l-1.414-1.414L10 10.828 5.757 6.586 4.343 8z" /></svg>
            </div>
          </div>
          <button type="button" onClick={() => setAdding(true)} className="px-6 py-2 bg-black text-white text-sm font-medium uppercase tracking-wider hover:bg-gold transition-colors duration-300 rounded">
            Add Booking
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-10">
        <StatCard title="New Requests" value={counts.requests} color="text-amber-500" active={filter === 'requests'} onClick={() => setFilter('requests')} />
        <StatCard title="Confirmed" value={counts.confirmed} color="text-green-600" active={filter === 'confirmed'} onClick={() => setFilter('confirmed')} />
        <StatCard title="Completed" value={counts.completed} color="text-blue-600" active={filter === 'completed'} onClick={() => setFilter('completed')} />
      </div>

      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 mb-6">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name, phone, email or reference..."
          aria-label="Search bookings"
          className="w-full md:max-w-md bg-white border border-gray-200 text-black py-2 px-4 rounded-lg focus:outline-none focus:border-black transition-colors"
        />
        <p className="text-xs text-gray-500 md:text-right md:max-w-sm">Confirm requests after checking with the property or bike agency. Customers pay you directly: record each payment here and they get a receipt with the invoice.</p>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        {visible.length === 0 ? (
          <div className="p-12 text-center text-gray-500">
            No bookings found{filter !== 'all' ? ` under "${current.label}"` : ''}{q ? ` matching "${query.trim()}"` : ''}.
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50">
                  <tr>{['Customer', 'Stay & Dates', 'Details', 'Total', 'Status', 'Actions'].map((h) => <th key={h} scope="col" className={TH}>{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {visible.map((b) => (
                    <tr key={b._id} className="hover:bg-gray-50 transition-colors">
                      <td className="px-6 py-4 whitespace-nowrap"><CustomerCell booking={b} /></td>
                      <td className="px-6 py-4 whitespace-nowrap"><TripCell booking={b} /></td>
                      <td className="px-6 py-4 whitespace-nowrap"><DetailsCell booking={b} /></td>
                      <td className="px-6 py-4 whitespace-nowrap"><TotalCell booking={b} /></td>
                      <td className="px-6 py-4 whitespace-nowrap"><StatusCell booking={b} /></td>
                      <td className="px-6 py-4 whitespace-nowrap"><BookingActions booking={b} on={on} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="md:hidden divide-y divide-gray-100">
              {visible.map((b) => (
                <li key={b._id} className="p-4 space-y-4">
                  <div className="flex justify-between items-start gap-3">
                    <CustomerCell booking={b} />
                    <TotalCell booking={b} />
                  </div>
                  <TripCell booking={b} />
                  <div className="flex justify-between items-start gap-3">
                    <DetailsCell booking={b} />
                    <StatusCell booking={b} />
                  </div>
                  <BookingActions booking={b} on={on} className="grid grid-cols-2 gap-2" />
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {open && <DetailsModal booking={open} onClose={() => setOpenId(null)} onChanged={refresh} onRecordPayment={(b) => setPayingId(b._id)} onInvoice={invoice} />}
      {paying && <PaymentModal booking={paying} onClose={() => setPayingId(null)} onSaved={() => { setPayingId(null); refresh(); }} />}
      {adding && <NewBookingModal onClose={() => setAdding(false)} onCreated={() => { setAdding(false); refresh(); }} />}
    </div>
  );
};

export default AdminBookings;
