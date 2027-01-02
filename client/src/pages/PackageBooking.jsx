import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth, useSettings } from '../context/hooks';
import PageLoader from '../components/ui/PageLoader';
import GuestDetails from '../components/GuestDetails';
import { tourPackageAPI } from '../utils/api';
import { addDaysInput, formatDate, formatMoney, plural, todayInput } from '../utils/format';
import { isValidPhone, PHONE_HINT } from '../utils/contact';
import { EMPTY_GUEST, guestPayload, guestProblem } from '../utils/guest';
import { visitSource } from '../utils/visitSource';
import { trackLead } from '../utils/analytics';
import { toast } from '../utils/toast';
import useAsync from '../utils/useAsync';
import usePageMeta from '../utils/usePageMeta';

const loadPackage = (id) => tourPackageAPI.getTourPackage(id).then((response) => response.data);
const MAX_GUESTS = 20;

const fieldClass = 'w-full p-4 rounded-xl border border-gray-200 focus:border-black outline-none transition-colors text-lg';
const labelClass = 'block text-sm font-bold uppercase text-gray-500 mb-3';

// Step two of booking a ready-made package: dates, travellers, then a booking request
// (nothing is paid online; the team confirms by phone or WhatsApp). No account is needed:
// visitors who are not logged in give their name and phone number instead.
const PackageBooking = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { isAuthenticated, user } = useAuth();
  const { settings } = useSettings();
  const { data: pkg, loading, error } = useAsync(id, loadPackage);
  usePageMeta(pkg ? `Book ${pkg.title}` : 'Book a package');

  // Date and travellers live in the URL, so they survive logging in.
  const checkIn = searchParams.get('checkIn') || '';
  const guests = Math.min(MAX_GUESTS, Math.max(1, Number(searchParams.get('guests')) || 2));
  const setChoice = (changes) => setSearchParams((prev) => {
    const next = new URLSearchParams(prev);
    Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, String(v)) : next.delete(k)));
    return next;
  }, { replace: true });

  const [availability, setAvailability] = useState({ key: null, data: null, error: '' });
  const [phone, setPhone] = useState('');
  const [guest, setGuest] = useState(EMPTY_GUEST);
  const [specialRequests, setSpecialRequests] = useState('');
  const [processing, setProcessing] = useState(false);

  const availabilityKey = checkIn && pkg ? `${checkIn}|${guests}` : null;
  const checkingAvailability = Boolean(availabilityKey) && availability.key !== availabilityKey;

  useEffect(() => {
    if (!availabilityKey) return undefined;
    let active = true;
    const timer = setTimeout(() => {
      tourPackageAPI.checkAvailability(id, { checkIn, guests })
        .then((r) => active && setAvailability({ key: availabilityKey, data: r.data, error: '' }))
        .catch((e) => active && setAvailability({ key: availabilityKey, data: null, error: e.response?.data?.message || 'Could not check availability.' }));
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [availabilityKey, id, checkIn, guests]);

  if (loading) return <PageLoader />;

  if (error || !pkg) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="text-2xl font-bold">Package not found</h1>
        <Link to="/packages" className="border-b-2 border-black">Back to Packages</Link>
      </div>
    );
  }

  const result = availability.key === availabilityKey ? availability : { data: null, error: '' };
  const isAvailable = result.data ? Boolean(result.data.available) : null;
  const needsPhone = isAuthenticated && !user?.phone;
  const nights = Math.max(1, pkg.duration?.nights || 1);
  const canSubmit = Boolean(checkIn) && isAvailable === true && !checkingAvailability && !processing;

  const handleProceed = async () => {
    if (!checkIn) {
      toast.error('Please select a start date.');
      return;
    }
    if (isAvailable === false) {
      toast.error('Selected dates are not available.');
      return;
    }
    if (needsPhone && !isValidPhone(phone)) {
      toast.error(`Please add your phone number: ${PHONE_HINT}.`);
      return;
    }
    const guestError = isAuthenticated ? '' : guestProblem(guest);
    if (guestError) {
      toast.error(guestError);
      return;
    }

    setProcessing(true);
    try {
      const { data } = await tourPackageAPI.bookTourPackage(pkg._id, {
        checkInDate: checkIn,
        numberOfPeople: guests,
        phone: needsPhone ? phone : undefined,
        customer: isAuthenticated ? undefined : guestPayload(guest),
        specialRequests: specialRequests.trim() || undefined,
        attribution: visitSource()
      });
      trackLead({ type: 'tour-package', value: data.pricing?.grandTotal });
      navigate(`/booking-success/${data._id}`, { state: { booking: data } });
    } catch (err) {
      toast.error(err);
    } finally {
      setProcessing(false);
    }
  };

  const enabled = canSubmit;

  return (
    <div className="min-h-screen bg-white text-black pt-24 pb-12 px-4 md:px-8">
      <div className="max-w-3xl mx-auto">
        <Link to={`/packages/${id}`} className="text-gray-500 hover:text-black py-2 -mt-2 mb-4 inline-block text-sm uppercase tracking-widest">
          ← Back to Details
        </Link>

        <div className="bg-white rounded-2xl shadow-xl border border-gray-100 overflow-hidden">
          <div className="bg-black p-8 text-center">
            <h1 className="text-3xl md:text-4xl font-serif font-bold text-white mb-2">Plan Your Journey</h1>
            <p className="text-gray-400">Finalize details for {pkg.title}</p>
          </div>

          <div className="p-8 md:p-12 space-y-8">
            <div>
              <label htmlFor="package-date" className={labelClass}>When do you want to go?</label>
              <input
                id="package-date"
                type="date"
                className={fieldClass}
                min={todayInput()}
                value={checkIn}
                onChange={(e) => setChoice({ checkIn: e.target.value })}
              />
              {checkIn && (
                <p className="text-sm text-gray-500 mt-2">
                  {formatDate(checkIn)} – {formatDate(addDaysInput(checkIn, nights))} · {pkg.duration?.days} Days / {pkg.duration?.nights} Nights
                </p>
              )}
              {checkingAvailability && <p className="text-sm text-gray-500 mt-2">Checking availability...</p>}
              {!checkingAvailability && checkIn && isAvailable === true && (
                <p className="text-sm text-green-600 mt-2 font-bold flex items-center gap-1">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" /></svg>
                  Available{result.data.rooms ? ` · ${plural(result.data.rooms, 'room')}` : ''}
                </p>
              )}
              {!checkingAvailability && checkIn && isAvailable === false && (
                <p className="text-sm text-red-600 mt-2 font-bold flex items-center gap-1">
                  <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
                  {result.data.message || 'Not Available'}
                </p>
              )}
              {!checkingAvailability && result.error && <p className="text-sm text-red-600 mt-2 font-bold">{result.error}</p>}
            </div>

            <div>
              <label htmlFor="package-guests" className={labelClass}>Who is traveling?</label>
              <div className="relative">
                <select
                  id="package-guests"
                  value={guests}
                  onChange={(e) => setChoice({ guests: e.target.value })}
                  className={`${fieldClass} appearance-none bg-white`}
                >
                  {Array.from({ length: MAX_GUESTS }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>{n} Traveller{n > 1 ? 's' : ''}</option>
                  ))}
                </select>
                <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none">
                  <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" /></svg>
                </div>
              </div>
            </div>

            {needsPhone && (
              <div>
                <label htmlFor="package-phone" className={labelClass}>Your phone (WhatsApp)</label>
                <input
                  id="package-phone"
                  type="tel"
                  autoComplete="tel"
                  placeholder="98470 12345"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className={fieldClass}
                />
                <p className="text-sm text-gray-400 mt-2">So we can confirm your trip with you.</p>
              </div>
            )}

            {!isAuthenticated && (
              <GuestDetails
                value={guest}
                onChange={setGuest}
                idPrefix="package-guest"
                labelClass={labelClass}
                fieldClass={fieldClass}
                loginState={{ from: { pathname: location.pathname, search: location.search } }}
              />
            )}

            <div>
              <label htmlFor="package-notes" className={labelClass}>
                Anything we should know? <span className="normal-case font-normal text-gray-400">(optional)</span>
              </label>
              <textarea
                id="package-notes"
                rows="3"
                maxLength={1000}
                value={specialRequests}
                onChange={(e) => setSpecialRequests(e.target.value)}
                placeholder="Honeymoon, food preferences, elderly travellers…"
                className={fieldClass}
              />
            </div>

            <div className="pt-8 border-t border-gray-100">
              <div className="flex justify-between items-center mb-6">
                <span className="text-gray-500 text-lg">Total Price</span>
                <div className="text-right">
                  <span className="block text-3xl font-bold text-black">{formatMoney(pkg.price * guests)}</span>
                  <span className="text-sm text-gray-400">for {guests} person{guests > 1 ? 's' : ''}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleProceed}
                disabled={!enabled}
                className={`w-full py-5 rounded-xl font-bold uppercase tracking-widest text-lg transition-all shadow-lg hover:shadow-xl ${enabled
                  ? 'bg-black text-white hover:bg-gold hover:text-black transform hover:-translate-y-1'
                  : 'bg-gray-100 text-gray-400 cursor-not-allowed'}`}
              >
                {processing ? 'Sending Request...' : 'Request Booking'}
              </button>
              <p className="text-xs text-center text-gray-400 mt-4 leading-relaxed">
                Nothing to pay online. We confirm within {isAuthenticated ? settings.requestHoldHours || 48 : Math.min(settings.requestHoldHours || 48, 24)} hours by phone or WhatsApp, then you pay us directly.
                {' '}Free to cancel before we confirm. <Link to="/cancellation-policy" className="underline hover:text-black">Cancellation policy</Link>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PackageBooking;
