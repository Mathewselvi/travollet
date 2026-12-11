import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSettings } from '../context/hooks';
import StayCalendarEditor from '../components/common/StayCalendarEditor';
import VehicleBoard from '../components/common/VehicleBoard';
import VehicleCalendarEditor from '../components/common/VehicleCalendarEditor';
import OwnerRequestCard from '../components/details/OwnerRequestCard';
import { ownerAPI } from '../utils/api';
import { whatsappLink } from '../utils/contact';
import { daysSince, formatMoney, plural, timeAgo, vehicleTypeLabel } from '../utils/format';
import { firstImage, handleImageError } from '../utils/images';
import { scrollToElement } from '../utils/scroll';
import { messageFrom, toast } from '../utils/toast';
import useAsync from '../utils/useAsync';
import usePageMeta from '../utils/usePageMeta';

const loadMe = () => ownerAPI.me().then((r) => r.data);
const loadRequests = () => ownerAPI.getRequests().then((r) => r.data);
const loadBookings = (when) => ownerAPI.getBookings(when).then((r) => r.data);

// Stay owners have stays, rental agencies have bikes; one person may have both.
const tabsFor = ({ stays, agency }) => [
  (stays.length > 0 || !agency) && { id: 'calendar', label: agency ? 'Stays' : 'Calendar' },
  agency && { id: 'bikes', label: 'Bikes' },
  { id: 'requests', label: 'Requests' },
  { id: 'guests', label: agency ? 'Bookings' : 'Guests' }
].filter(Boolean);

const Stat = ({ label, value, hint }) => (
  <div className="bg-white rounded-2xl p-4 sm:p-6 shadow-sm border border-gray-100 min-w-0">
    <p className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-2">{label}</p>
    <p className="text-3xl font-serif font-bold text-black">{value}</p>
    {hint && <p className="text-sm text-gray-500 mt-1">{hint}</p>}
  </div>
);

const Empty = ({ children }) => (
  <div className="text-center py-16 bg-white rounded-2xl border border-gray-100 text-gray-600">{children}</div>
);

const Spinner = () => (
  <div className="flex justify-center py-16" role="status" aria-label="Loading">
    <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-gold"></div>
  </div>
);

const CalendarTab = ({ stays, onChanged }) => {
  const [picked, setPicked] = useState(stays[0]?._id);
  const stay = stays.find((s) => s._id === picked) || stays[0];
  if (!stay) return <Empty>No stays are linked to your account yet. Message us and we will add them.</Empty>;
  const stale = daysSince(stay.availabilityUpdatedAt) > 7;

  return (
    <div className="space-y-6">
      {stays.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Your stays">
          {stays.map((s) => (
            <button
              key={s._id}
              type="button"
              aria-pressed={s._id === stay._id}
              onClick={() => setPicked(s._id)}
              className={`px-4 py-2 rounded-full text-sm font-medium border whitespace-nowrap transition-colors ${s._id === stay._id ? 'bg-black text-white border-black' : 'bg-white text-gray-700 border-gray-200 hover:border-black'}`}
            >
              {s.name}
            </button>
          ))}
        </div>
      )}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 mb-6">
          <img src={firstImage({ images: [stay.image] }, 300)} alt="" onError={handleImageError} className="w-full sm:w-28 h-28 sm:h-20 rounded-xl object-cover bg-gray-100" />
          <div className="flex-1">
            <h2 className="text-2xl font-serif font-bold text-black">{stay.name}</h2>
            <p className="text-sm text-gray-500">{stay.location}{stay.isActive ? '' : ' · not shown on our site right now'}</p>
            {stale && (
              <p className="text-sm mt-1 text-red-600 font-medium">
                {stay.availabilityUpdatedAt ? `Last checked ${timeAgo(stay.availabilityUpdatedAt)}.` : 'Not checked yet.'} Guests trust stays that check every week.
              </p>
            )}
          </div>
        </div>
        <StayCalendarEditor key={stay._id} stayId={stay._id} audience="owner" onChanged={onChanged} />
      </div>
    </div>
  );
};

// An agency's bikes: two weeks of all of them, then the calendar of the one they tapped.
const BikesTab = ({ vehicles, onChanged }) => {
  const [picked, setPicked] = useState({ id: vehicles[0]?._id, day: '' });
  const [version, setVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const editorRef = useRef(null);
  const vehicle = vehicles.find((v) => v._id === picked.id) || vehicles[0];
  if (!vehicle) return <Empty>No bikes are linked to your agency yet. Message us and we will add them.</Empty>;
  const stale = vehicles.some((v) => daysSince(v.availabilityUpdatedAt) > 7);

  const pick = (chosen, day) => {
    setPicked({ id: chosen._id, day });
    window.setTimeout(() => scrollToElement(editorRef.current, -100), 60);
  };
  const changed = () => {
    setVersion((n) => n + 1);
    onChanged();
  };
  const confirmAll = async () => {
    setSaving(true);
    try {
      const { data } = await ownerAPI.confirmVehicles();
      toast.success(data.message);
      changed();
    } catch (err) {
      toast.error(messageFrom(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-sm border border-gray-100">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
          <div>
            <h2 className="text-2xl font-serif font-bold text-black">What Is Free</h2>
            <p className={`text-sm mt-1 ${stale ? 'text-red-600 font-medium' : 'text-gray-500'}`}>
              {stale ? 'Some bikes were not checked for a week. Is this right?' : 'We only offer the bikes you have free.'}
            </p>
          </div>
          <button type="button" onClick={confirmAll} disabled={saving} className="shrink-0 px-5 py-3 bg-black text-white rounded-lg text-xs font-bold uppercase tracking-wider hover:bg-gold hover:text-black transition-colors disabled:opacity-50">
            Yes, All This Is Right
          </button>
        </div>
        <VehicleBoard audience="owner" version={version} pickedId={vehicle._id} onPick={pick} />
      </div>

      <div ref={editorRef} className="bg-white rounded-2xl p-5 sm:p-6 shadow-sm border border-gray-100 scroll-mt-28">
        <div className="flex items-center gap-4 mb-6">
          <img src={firstImage({ images: [vehicle.image] }, 300)} alt="" onError={handleImageError} className="w-24 h-18 shrink-0 rounded-xl object-cover bg-gray-100" />
          <div className="min-w-0 flex-1">
            <h2 className="text-2xl font-serif font-bold text-black break-words">{vehicle.name}</h2>
            <p className="text-sm text-gray-500">
              {vehicleTypeLabel(vehicle.type)} · you have {vehicle.total} · {vehicle.freeToday} free today{vehicle.isActive ? '' : ' · not shown on our site right now'}
            </p>
          </div>
        </div>
        <VehicleCalendarEditor key={`${vehicle._id}|${picked.day}`} vehicleId={vehicle._id} audience="owner" startDay={picked.day} onChanged={changed} />
      </div>
    </div>
  );
};

const RequestsTab = ({ onAnswered }) => {
  const { data: requests, loading, error, reload } = useAsync('requests', loadRequests);
  const answer = async (request, choice, note) => {
    try {
      const { data } = await ownerAPI.reply(request._id, choice, note, request.kind);
      toast.success(data.message);
      reload();
      onAnswered();
      return true;
    } catch (err) {
      toast.error(messageFrom(err));
      return false;
    }
  };
  if (loading && !requests) return <Spinner />;
  if (error && !requests) return <Empty>{messageFrom(error)}</Empty>;
  if (!requests.length) return <Empty>No requests are waiting. We will WhatsApp or email you when someone asks.</Empty>;
  return (
    <div className="space-y-4">
      {requests.map((request) => <OwnerRequestCard key={`${request.kind}-${request._id}`} request={request} onAnswer={answer} />)}
    </div>
  );
};

const GuestsTab = ({ agency }) => {
  const [when, setWhen] = useState('upcoming');
  const { data: bookings, loading, error } = useAsync(when, loadBookings);
  return (
    <div className="space-y-4">
      <div className="flex gap-2" role="group" aria-label={agency ? 'Which bookings' : 'Which guests'}>
        {[['upcoming', 'Upcoming'], ['past', 'Past']].map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={when === id}
            onClick={() => setWhen(id)}
            className={`px-4 py-2 rounded-full text-sm font-medium border transition-colors ${when === id ? 'bg-black text-white border-black' : 'bg-white text-gray-700 border-gray-200 hover:border-black'}`}
          >
            {label}
          </button>
        ))}
      </div>
      {loading && !bookings ? <Spinner /> : error && !bookings ? <Empty>{messageFrom(error)}</Empty> : !bookings.length ? (
        <Empty>{when === 'upcoming' ? `No confirmed ${agency ? 'bookings' : 'guests'} coming up yet.` : `No past ${agency ? 'bookings' : 'stays'} yet.`}</Empty>
      ) : (
        <div className={`space-y-4 ${loading ? 'opacity-60' : ''}`}>
          {bookings.map((booking) => <OwnerRequestCard key={`${booking.kind}-${booking._id}`} request={booking} />)}
        </div>
      )}
    </div>
  );
};

// The owner portal: stay owners and bike rental agencies who work with us keep their calendar
// right, answer our requests and see their confirmed bookings and what we owe them. Guests
// stay our customers: owners never see what the guest pays or how to reach them.
const OwnerPortal = () => {
  usePageMeta('Owner portal');
  const { settings } = useSettings();
  const { data: me, loading, error, reload } = useAsync('me', loadMe);
  const [tabPick, setTab] = useState('');

  if (loading && !me) return <div className="min-h-screen bg-gray-50 pt-32"><Spinner /></div>;
  if (error && !me) {
    return (
      <div className="min-h-screen bg-gray-50 pt-32 px-4 text-center">
        <h1 className="text-2xl font-serif font-bold text-black mb-3">We couldn&apos;t open your portal</h1>
        <p className="text-gray-600">{messageFrom(error)}</p>
      </div>
    );
  }

  const { stays, vehicles, agency } = me;
  const tabs = tabsFor(me);
  const tab = tabs.some((t) => t.id === tabPick) ? tabPick : tabs[0].id;
  const items = [...stays, ...vehicles];
  const waiting = items.reduce((sum, item) => sum + item.waitingRequests, 0);
  const upcoming = items.reduce((sum, item) => sum + item.upcomingBookings, 0);
  const onlyBikes = Boolean(agency) && stays.length === 0;
  const title = onlyBikes ? 'Bike Rental Panel' : 'Owner Portal';
  const help = whatsappLink(settings.whatsappNumber, `Hi! This is ${me.name}${agency ? ` from ${agency.name}` : ''}, from the owner portal.`);

  return (
    <div className="min-h-screen bg-gray-50 pt-32 pb-24 px-4 md:px-6">
      <div className="max-w-6xl mx-auto space-y-8">
        <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-gold text-xs font-bold uppercase tracking-[0.2em] mb-2">{title}</p>
            <h1 className="text-3xl md:text-4xl font-serif font-bold text-black">Hello, {me.name.split(' ')[0]}</h1>
            <p className="text-gray-600 mt-2 max-w-2xl">
              {onlyBikes
                ? <><strong className="text-black">{agency.name}</strong>: tell us which bikes are out and answer our requests in a tap. We look after the customers and pay you for every rental.</>
                : 'Keep your calendar right and answer our requests in a tap. We look after the guests and pay you for every stay.'}
            </p>
          </div>
          {help && (
            <a href={help} target="_blank" rel="noopener noreferrer" className="text-sm font-bold text-black border-b border-black hover:text-gold hover:border-gold self-start md:self-auto">
              Talk to our team
            </a>
          )}
        </header>

        <div className={`grid gap-4 ${agency ? 'grid-cols-2 lg:grid-cols-4' : 'grid-cols-1 sm:grid-cols-3'}`}>
          {agency && (
            <Stat
              label="Bikes free today"
              value={vehicles.reduce((sum, v) => sum + v.freeToday, 0)}
              hint={`Of ${vehicles.reduce((sum, v) => sum + v.total, 0)}`}
            />
          )}
          <Stat label="Waiting for your answer" value={waiting} hint={waiting ? 'Answer before the time runs out' : 'All answered'} />
          <Stat label={agency ? 'Upcoming bookings' : 'Upcoming guests'} value={upcoming} />
          <Stat label="We owe you" value={formatMoney(me.unpaid.total)} hint={me.unpaid.count ? `For ${plural(me.unpaid.count, onlyBikes ? 'rental' : agency ? 'booking' : 'stay')} so far` : 'Nothing due right now'} />
        </div>

        <div className="flex gap-8 border-b border-gray-200 overflow-x-auto hide-scrollbar" role="tablist" aria-label={title}>
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`pb-4 text-sm font-bold uppercase tracking-widest transition-colors border-b-2 whitespace-nowrap ${tab === t.id ? 'border-black text-black' : 'border-transparent text-gray-400 hover:text-gray-600'}`}
            >
              {t.label}{t.id === 'requests' && waiting ? ` (${waiting})` : ''}
            </button>
          ))}
        </div>

        <div role="tabpanel" aria-label={tabs.find((t) => t.id === tab).label}>
          {tab === 'calendar' && <CalendarTab stays={stays} onChanged={reload} />}
          {tab === 'bikes' && <BikesTab vehicles={vehicles} onChanged={reload} />}
          {tab === 'requests' && <RequestsTab onAnswered={reload} />}
          {tab === 'guests' && <GuestsTab agency={agency} />}
        </div>

        <p className="text-xs text-gray-500 text-center">
          Questions about a booking or a payment? <Link to="/contact" className="underline hover:text-black">Contact us</Link>.
        </p>
      </div>
    </div>
  );
};

export default OwnerPortal;
