import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/hooks';
import UserChatPanel from '../components/UserChatPanel';
import { chatAPI, packageAPI, userAPI } from '../utils/api';
import { bookingRef, formatDate, formatMoney, plural, stayLength } from '../utils/format';
import { firstImage, handleImageError } from '../utils/images';
import {
  bookingActivities, bookingTitle, canCustomerCancel, getPaymentLabel, getStatusColor, getStatusLabel, isPastBooking, singleItemKind
} from '../utils/bookingStatus';
import { cancelBookingFlow, removeBookingFlow } from '../utils/bookingActions';
import useAsync from '../utils/useAsync';
import usePageMeta from '../utils/usePageMeta';
import { budgetName, budgetOf, budgetRange } from '../utils/budgets';

const loadTrips = () => packageAPI.getUserPackages().then((r) => r.data);
const loadCategories = () => userAPI.getStayCategories().then((r) => r.data);

const COLLECTIONS = [
  { id: 'basic', title: 'Budget Stays', price: budgetRange('basic'), image: 'https://images.unsplash.com/photo-1596394516093-501ba68a0ba6?auto=format&fit=crop&w=800&q=80' },
  { id: 'premium', title: 'Comfort Stays', price: budgetRange('premium'), image: 'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=800&q=80' },
  { id: 'luxury', title: 'Luxury Stays', price: budgetRange('luxury'), image: 'https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?auto=format&fit=crop&w=800&q=80' }
];

// "₹1,500 - ₹2,000 / night" from the stays actually listed in that collection.
const collectionPrice = (categories, id, fallback) => {
  const row = categories?.find((c) => c.category === id);
  if (!row?.count || !row.minPrice) return fallback;
  return row.minPrice === row.maxPrice
    ? `${formatMoney(row.minPrice)} / night`
    : `${formatMoney(row.minPrice)} - ${formatMoney(row.maxPrice)} / night`;
};

const TabButton = ({ active, onClick, children }) => (
  <button
    type="button"
    role="tab"
    aria-selected={active}
    onClick={onClick}
    className={`pb-4 text-sm font-bold uppercase tracking-widest transition-colors border-b-2 ${active ? 'border-black text-black' : 'border-transparent text-gray-400 hover:text-gray-600'}`}
  >
    {children}
  </button>
);

const Fact = ({ label, children }) => (
  <div>
    <p className="text-gray-400 text-xs uppercase mb-1">{label}</p>
    <div className="font-medium text-black">{children}</div>
  </div>
);

const JourneyCard = ({ pkg, onChanged }) => {
  const title = bookingTitle(pkg, 'Your Custom Package');
  const kind = pkg.tourPackageId ? 'Predefined Package' : (pkg.stayId ? `${budgetName(budgetOf(pkg.stayId.pricePerNight))} stay` : '') || singleItemKind(pkg) || 'Custom Trip';
  const image = pkg.tourPackageId?.image
    ? { image: pkg.tourPackageId.image }
    : pkg.stayId || pkg.transportationId || bookingActivities(pkg)[0];
  const cancel = async () => (await cancelBookingFlow(pkg)) && onChanged();
  const remove = async () => (await removeBookingFlow(pkg)) && onChanged();

  return (
    <article className="group bg-white rounded-2xl overflow-hidden shadow-sm hover:shadow-xl transition-all duration-500 border border-gray-100 flex flex-col h-full">
      <div className="h-48 overflow-hidden relative bg-gray-200">
        <Link to={`/package/${pkg._id}`} className="block w-full h-full" tabIndex={-1} aria-hidden="true">
          <img
            src={firstImage(image, 700)}
            alt=""
            loading="lazy"
            decoding="async"
            onError={handleImageError}
            className="w-full h-full object-cover transform group-hover:scale-110 transition-transform duration-700"
          />
        </Link>
        <span className={`absolute top-4 right-4 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${getStatusColor(pkg)}`}>
          {getStatusLabel(pkg)}
        </span>
      </div>

      <div className="p-8 flex-1 flex flex-col">
        <div className="mb-4">
          <p className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-1">
            {kind} <span className="font-normal">· {bookingRef(pkg._id)}</span>
          </p>
          <h3 className="text-2xl font-serif font-bold group-hover:text-gray-700 transition-colors line-clamp-2">{title}</h3>
        </div>

        <div className="grid grid-cols-2 gap-4 mb-8 text-sm text-gray-600 border-t border-b border-gray-100 py-4">
          <Fact label="Duration">{stayLength(pkg)}</Fact>
          <Fact label="Travelers">{plural(pkg.numberOfPeople, 'Person', 'People')}</Fact>
          <Fact label="Date">{formatDate(pkg.checkInDate)}</Fact>
          <Fact label="Total">
            {formatMoney(pkg.pricing?.grandTotal)}
            <span className="block text-xs font-normal text-gray-400">{getPaymentLabel(pkg)}</span>
          </Fact>
        </div>

        <div className="mt-auto flex justify-between items-center bg-gray-50 -mx-8 -mb-8 px-8 py-4">
          <Link to={`/package/${pkg._id}`} className="py-2 -my-2 text-sm font-bold text-black hover:text-gray-600 transition-colors">
            VIEW DETAILS<span className="sr-only">: {title}</span>
          </Link>
          <div className="flex gap-4">
            {pkg.status === 'draft' && (
              <Link to={`/customize?package=${pkg._id}`} className="py-2 -my-2 text-sm font-medium text-gray-500 hover:text-black transition-colors">Edit</Link>
            )}
            {canCustomerCancel(pkg) && pkg.status !== 'draft' && (
              <button type="button" onClick={cancel} className="py-2 -my-2 text-sm font-medium text-red-500 hover:text-red-700 transition-colors">Cancel</button>
            )}
            {['draft', 'cancelled'].includes(pkg.status) && (
              <button type="button" onClick={remove} className="py-2 -my-2 text-sm font-bold uppercase tracking-wider text-red-500 hover:text-red-700 transition-colors">Remove</button>
            )}
          </div>
        </div>
      </div>
    </article>
  );
};

const JourneyGrid = ({ title, trips, onChanged }) => (
  <section className="mb-16">
    <h2 className="text-2xl font-serif font-bold mb-8 flex items-center">
      {title}
      <span className="ml-4 text-sm font-sans font-normal text-gray-500 bg-white px-3 py-1 rounded-full border border-gray-200">{trips.length}</span>
    </h2>
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
      {trips.map((pkg) => <JourneyCard key={pkg._id} pkg={pkg} onChanged={onChanged} />)}
    </div>
  </section>
);

const UserDashboard = () => {
  usePageMeta('My dashboard');
  const { user } = useAuth();
  const { data: trips, loading, error, reload } = useAsync('mine', loadTrips);
  const { data: categories } = useAsync('categories', loadCategories);
  const [tab, setTab] = useState('journeys');
  const [unread, setUnread] = useState(0);

  const refreshUnread = useCallback(() => {
    chatAPI.getUnreadCount().then((r) => setUnread(r.data.count)).catch(() => {});
  }, []);

  useEffect(() => {
    refreshUnread();
  }, [refreshUnread]);

  if (loading && !trips) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50" role="status">
        <div className="text-xl font-light tracking-widest text-gray-500">LOADING YOUR JOURNEYS...</div>
      </div>
    );
  }

  const all = trips || [];
  const current = all.filter((p) => !isPastBooking(p));
  const past = all.filter(isPastBooking);

  return (
    <div className="min-h-screen bg-gray-50 pt-32 pb-20 px-6">
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-col md:flex-row justify-between md:items-end mb-12 border-b border-gray-200 pb-8">
          <div>
            <p className="text-gray-500 uppercase tracking-widest text-sm mb-2">My Dashboard</p>
            <h1 className="text-4xl md:text-5xl font-serif font-bold text-black">
              Welcome back, <br /> <span className="opacity-70">{user?.name}</span>
            </h1>
          </div>
          <Link to="/customize" className="btn-unified mt-6 md:mt-0 self-start md:self-auto">Create New Journey</Link>
        </div>

        {(!user?.phone || !user?.emailVerified || user?.adminInvite) && (
          <div className="mb-10 p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm space-y-1">
            {user?.adminInvite && (
              <p>
                {user.email} is this website&apos;s admin address. To open the admin panel, log out and sign in with Google using this address,
                or set a new password once with <Link to="/forgot-password" className="underline font-semibold">Forgot password</Link>.
              </p>
            )}
            {!user?.phone && <p>Add your phone number so we can confirm bookings quickly. <Link to="/profile" className="underline font-semibold">Add phone</Link></p>}
            {!user?.emailVerified && <p>Please confirm your email address using the link we sent you. <Link to="/profile" className="underline font-semibold">Resend link</Link></p>}
          </div>
        )}

        <div className="flex space-x-8 mb-10 border-b border-gray-200 overflow-x-auto hide-scrollbar whitespace-nowrap" role="tablist">
          <TabButton active={tab === 'journeys'} onClick={() => setTab('journeys')}>My Journeys</TabButton>
          <TabButton active={tab === 'messages'} onClick={() => setTab('messages')}>
            Messages
            {unread > 0 && <span className="ml-2 inline-grid place-items-center min-w-5 h-5 px-1 rounded-full bg-gold text-black text-xs">{unread}</span>}
          </TabButton>
        </div>

        {tab === 'messages' ? (
          <div className="mb-20 animate-fade-in-up">
            <UserChatPanel onRead={refreshUnread} />
          </div>
        ) : (
          <div className="mb-20 animate-fade-in-up">
            {error ? (
              <div className="bg-white rounded-3xl p-16 text-center border border-dashed border-gray-300">
                <h2 className="text-2xl font-serif font-medium mb-4">We couldn&apos;t load your journeys</h2>
                <p className="text-gray-500">Please check your connection and refresh the page.</p>
              </div>
            ) : all.length === 0 ? (
              <>
                <div className="mb-16">
                  <div className="bg-black rounded-3xl p-12 relative overflow-hidden flex flex-col md:flex-row items-center justify-between shadow-2xl">
                    <div className="relative z-10 max-w-xl">
                      <span className="text-gold font-bold tracking-widest text-xs uppercase mb-2 block">Welcome to Travollet</span>
                      <h2 className="text-3xl font-serif font-bold text-white mb-4">Start Planning with an Expert</h2>
                      <p className="text-gray-400 mb-8 text-lg">
                        Not sure where to go? Chat with our travel concierge to build your dream itinerary from scratch.
                      </p>
                      <button
                        type="button"
                        onClick={() => setTab('messages')}
                        className="bg-white text-black px-8 py-3 rounded-full font-bold hover:bg-gold transition-colors"
                      >
                        Start Conversation
                      </button>
                    </div>
                    <div className="hidden md:block absolute right-0 bottom-0 text-white/5 transform translate-x-1/4 translate-y-1/4" aria-hidden="true">
                      <svg className="w-96 h-96" fill="currentColor" viewBox="0 0 24 24"><path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z" /></svg>
                    </div>
                  </div>
                </div>

                <h2 className="text-2xl font-serif font-bold mb-8 flex items-center">
                  Your Journeys
                  <span className="ml-4 text-sm font-sans font-normal text-gray-500 bg-white px-3 py-1 rounded-full border border-gray-200">0</span>
                </h2>
                <div className="bg-white rounded-3xl p-16 text-center border border-dashed border-gray-300">
                  <div className="mb-6 text-6xl" aria-hidden="true">🌍</div>
                  <h3 className="text-2xl font-serif font-medium mb-4">No journeys yet</h3>
                  <p className="text-gray-500 max-w-md mx-auto mb-8">
                    Your passport is waiting to be stamped. Pick a ready-made package or design your own trip. Nothing to pay online.
                  </p>
                  <div className="flex flex-wrap justify-center gap-8">
                    <Link to="/packages" className="text-black font-semibold border-b-2 border-black pb-1 hover:text-gray-600 hover:border-gray-600 transition-colors">
                      Browse Packages
                    </Link>
                    <Link to="/customize" className="text-black font-semibold border-b-2 border-black pb-1 hover:text-gray-600 hover:border-gray-600 transition-colors">
                      Customize a Trip
                    </Link>
                  </div>
                </div>
              </>
            ) : (
              <>
                {current.length > 0 && <JourneyGrid title="Your Journeys" trips={current} onChanged={reload} />}
                {past.length > 0 && <JourneyGrid title="Past & Cancelled" trips={past} onChanged={reload} />}
              </>
            )}
          </div>
        )}

        <div>
          <h2 className="text-2xl font-serif font-bold mb-8">Stays by Budget</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {COLLECTIONS.map((c) => (
              <Link key={c.id} to={`/category/${c.id}`} className="relative h-64 group rounded-2xl overflow-hidden cursor-pointer bg-gray-900">
                <img src={c.image} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110" />
                <div className="absolute inset-0 bg-black/30 group-hover:bg-black/50 transition-colors flex flex-col justify-end p-8 text-white">
                  <h3 className="text-xl font-bold mb-1">{c.title}</h3>
                  <p className="text-sm opacity-90">{collectionPrice(categories, c.id, c.price)}</p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default UserDashboard;
