import { Link, useLocation, useParams } from 'react-router-dom';
import { useAuth, useSettings } from '../context/hooks';
import { WhatsAppIcon } from '../components/WhatsAppIcon';
import { packageAPI } from '../utils/api';
import { bookingDates, bookingRef, formatMoney, plural, stayLength } from '../utils/format';
import { bookingTitle, getPaymentLabel, getStatusColor, getStatusLabel } from '../utils/bookingStatus';
import { whatsappLink } from '../utils/contact';
import useAsync from '../utils/useAsync';
import usePageMeta from '../utils/usePageMeta';

const loadBooking = (id) => packageAPI.getPackageDetails(id).then((r) => r.data);

const Row = ({ label, children }) => (
  <div className="flex justify-between items-center gap-4">
    <span className="text-sm text-gray-600">{label}</span>
    <span className="font-bold text-black text-right">{children}</span>
  </div>
);

// Shown after a request is sent. Nothing is paid online, so it never says "paid" or "confirmed"
// until the team has actually confirmed. Visitors without an account see the request the form
// just sent; signed-in customers' bookings are loaded from their account.
const BookingSuccessPage = () => {
  usePageMeta('Request received');
  const { id } = useParams();
  const location = useLocation();
  const { settings } = useSettings();
  const { isAuthenticated, loading: authLoading } = useAuth();
  const passed = location.state?.booking?._id === id ? location.state.booking : null;
  const fetched = useAsync(passed || authLoading || !isAuthenticated ? null : id, loadBooking);
  const booking = passed || fetched.data;
  const loading = authLoading || fetched.loading;
  const error = fetched.error;
  const guest = !booking?.userId;

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50" role="status" aria-label="Loading booking">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-gold"></div>
      </div>
    );
  }

  // A visitor without an account who reloaded the page: we only know the reference.
  if (!booking && !isAuthenticated) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4 pt-32 pb-20">
        <div className="bg-white max-w-lg w-full rounded-3xl shadow-2xl p-8 md:p-10 text-center space-y-4">
          <span className="text-gold text-xs font-bold uppercase tracking-[0.2em] block">Request Received</span>
          <h1 className="text-3xl font-serif font-bold text-black">Thank you! We have your request.</h1>
          <p className="text-gray-500">Booking reference <span className="font-mono font-bold text-black">{bookingRef(id)}</span>. We&apos;ll contact you by phone or WhatsApp to confirm.</p>
          <Link to="/" className="inline-block text-black font-bold border-b-2 border-black hover:text-gray-600">Return to Home</Link>
        </div>
      </div>
    );
  }

  if (error || !booking) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50 p-4">
        <h1 className="text-xl text-gray-600 mb-4">We couldn&apos;t load this booking.</h1>
        <Link to="/dashboard" className="text-black font-bold border-b-2 border-black hover:text-gray-600">Go to My Dashboard</Link>
      </div>
    );
  }

  const confirmed = booking.status === 'confirmed';
  const tripName = bookingTitle(booking, '');
  const hold = booking.requestExpiresAt && booking.createdAt
    ? Math.max(1, Math.round((new Date(booking.requestExpiresAt) - new Date(booking.createdAt)) / 3600000))
    : settings.requestHoldHours || 48;
  const waHref = whatsappLink(settings.whatsappNumber, `Hi! I just sent booking request ${bookingRef(booking._id)} (${tripName}, ${bookingDates(booking)}).`);

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4 pt-32 pb-20">
      <div className="bg-white max-w-lg w-full rounded-3xl shadow-2xl overflow-hidden text-center relative">
        <div className="bg-black/5 h-2 w-full absolute top-0"></div>

        <div className="p-8 md:p-10 space-y-6">
          <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg className="w-10 h-10 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M5 13l4 4L19 7" />
            </svg>
          </div>

          <div>
            <span className="text-gold text-xs font-bold uppercase tracking-[0.2em] block mb-2">{confirmed ? 'Booking Confirmed' : 'Request Received'}</span>
            <h1 className="text-3xl font-serif font-bold text-black mb-2">{confirmed ? 'Journey Confirmed!' : 'Thank you! We have your request.'}</h1>
            <p className="text-gray-500">
              {confirmed
                ? 'Everything is set. Get ready for an unforgettable experience.'
                : `We'll check availability and contact you within ${hold} hours by phone, WhatsApp${booking.customer?.email || !guest ? ' or email' : ''}. Nothing has been charged.`}
            </p>
          </div>

          <div className="bg-gray-50 rounded-xl p-6 border border-gray-100 text-left space-y-3">
            <div className="flex justify-between items-center pb-3 border-b border-gray-200">
              <span className="text-xs font-bold text-gray-500 uppercase tracking-wide">Booking Reference</span>
              <span className="font-mono text-sm font-bold text-black select-all">{bookingRef(booking._id)}</span>
            </div>
            {tripName && <Row label="Trip">{tripName}</Row>}
            <Row label="Dates">{bookingDates(booking)} · {stayLength(booking)}</Row>
            <Row label="Travelers">{plural(booking.numberOfPeople, 'Person', 'People')}</Row>
            <Row label="Status">
              <span className={`px-2 py-0.5 rounded text-xs font-bold uppercase tracking-wider ${getStatusColor(booking)}`}>{getStatusLabel(booking)}</span>
            </Row>
            <Row label="Estimated Total">{formatMoney(booking.pricing?.grandTotal)}</Row>
            <Row label="Payment">{getPaymentLabel(booking.paymentStatus)}</Row>
          </div>

          <div className="pt-4 flex flex-col gap-3">
            {guest ? (
              <Link
                to="/register"
                state={{ email: booking.customer?.email }}
                className="w-full btn-unified bg-black text-white hover:bg-gold hover:text-black border-black hover:border-gold py-4 text-center rounded-xl"
              >
                Create an Account
              </Link>
            ) : (
              <Link
                to={`/package/${booking._id}`}
                className="w-full btn-unified bg-black text-white hover:bg-gold hover:text-black border-black hover:border-gold py-4 text-center rounded-xl"
              >
                View Booking
              </Link>
            )}
            {guest && (
              <p className="text-xs text-gray-500 leading-relaxed">
                Optional: sign up {booking.customer?.email ? 'with the same email' : 'with your email'} and confirm it to follow this booking online.
                {!booking.customer?.email && ' Tell us that email when we call, so we can link it.'}
              </p>
            )}
            {waHref && (
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 text-xs font-bold uppercase tracking-widest text-gray-600 hover:text-[#128C7E] transition-colors py-2"
              >
                <WhatsAppIcon className="w-4 h-4 text-[#25D366]" /> Message us on WhatsApp
              </a>
            )}
            <div className="flex justify-center gap-6 text-sm">
              {!guest && <Link to="/dashboard" className="py-2 -my-2 text-gray-500 hover:text-black transition-colors">View My Bookings</Link>}
              <Link to="/" className="py-2 -my-2 text-gray-500 hover:text-black transition-colors">Return to Home</Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default BookingSuccessPage;
