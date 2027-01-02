import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth, useSettings } from '../context/hooks';
import { WhatsAppIcon } from '../components/WhatsAppIcon';
import { packageAPI } from '../utils/api';
import {
  bookingDates, bookingRef, formatDate, formatDateTime, formatMoney, mealLabel, plural, stayLength, timeLabel, vehicleTypeLabel
} from '../utils/format';
import { firstImage, handleImageError } from '../utils/images';
import {
  bookingState, bookingTitle, canCustomerCancel, getPaymentLabel, getStatusColor, getStatusLabel, vehicleLabel
} from '../utils/bookingStatus';
import { cancelBookingFlow } from '../utils/bookingActions';
import { formatPhone, isValidPhone, PHONE_HINT, telLink, whatsappLink } from '../utils/contact';
import { toast } from '../utils/toast';
import { amountPaid, balanceDue, downloadInvoice, hasInvoice, paymentState } from '../utils/payments';
import { visitSource } from '../utils/visitSource';
import { trackLead } from '../utils/analytics';
import useAsync from '../utils/useAsync';
import usePageMeta from '../utils/usePageMeta';
import { WHOLE_NAME, isWholeBooking } from '../utils/stayRooms';

const loadBooking = (id) => packageAPI.getPackageDetails(id).then((r) => r.data);

const statusMessage = (pkg, holdHours) => {
  switch (bookingState(pkg)) {
    case 'draft': return 'This trip was saved but not sent to us yet. Send the request when you are ready.';
    case 'booked': return `We are checking availability with ${pkg.stayId ? 'the stay and drivers' : 'our partners'}. We will contact you by ${pkg.requestExpiresAt ? formatDateTime(pkg.requestExpiresAt) : `within ${holdHours} hours`}.`;
    case 'expired': return `We could not confirm this request in time, so ${pkg.stayId ? 'the rooms are' : 'it is'} no longer held. Message us or send a new request.`;
    case 'confirmed':
      if (paymentState(pkg) === 'paid') return 'Your trip is confirmed and paid. See you in Munnar!';
      if (paymentState(pkg) === 'advance') return `Your trip is confirmed. We have received ${formatMoney(amountPaid(pkg))}; the balance of ${formatMoney(balanceDue(pkg))} is payable ${pkg.stayId || pkg.tourPackageId ? 'at check-in' : 'before the trip starts'}.`;
      return 'Your trip is confirmed. We will tell you how to pay (UPI or cash) if we have not already.';
    case 'completed': return 'We hope you had a wonderful trip.';
    case 'cancelled': return pkg.cancelledBy === 'admin' ? 'We had to cancel this booking. We will be in touch, or contact us for help.' : 'You cancelled this booking.';
    default: return '';
  }
};

const Fact = ({ label, children }) => (
  <div>
    <p className="text-gray-500 text-xs uppercase mb-1">{label}</p>
    <p className="font-bold text-black">{children}</p>
  </div>
);

const Card = ({ title, children }) => (
  <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100 print-plain">
    <h3 className="text-lg font-bold mb-4 border-b border-gray-100 pb-2">{title}</h3>
    {children}
  </div>
);

const MapLink = ({ href, children = 'Open in Google Maps' }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-bold text-black border-b border-black hover:text-gold hover:border-gold transition-colors">
    {children}
    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" /></svg>
  </a>
);

const PriceLine = ({ label, amount }) => (
  <div className="flex justify-between">
    <span className="text-gray-600">{label}</span>
    <span className="font-medium">{formatMoney(amount)}</span>
  </div>
);

const BookingDetailsPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { settings } = useSettings();
  const { data: pkg, loading, error, reload } = useAsync(id, loadBooking);
  const [sending, setSending] = useState(false);
  const [phone, setPhone] = useState('');
  const [fetchingInvoice, setFetchingInvoice] = useState(false);
  usePageMeta(pkg ? `Booking ${bookingRef(pkg._id)}` : 'Booking');

  if (loading && !pkg) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50" role="status" aria-label="Loading booking">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-gold"></div>
      </div>
    );
  }

  if (error || !pkg) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50 p-4">
        <h1 className="text-xl text-gray-600 mb-4">We couldn&apos;t find this booking</h1>
        <Link to="/dashboard" className="text-black font-bold border-b-2 border-black hover:text-gray-600">Back to Dashboard</Link>
      </div>
    );
  }

  const title = bookingTitle(pkg);
  const ranged = Boolean(pkg.stayId || pkg.tourPackageId);
  const transfer = pkg.airportTransferDetails;
  const schedule = pkg.sightseeingSchedule?.length
    ? pkg.sightseeingSchedule.filter((s) => s.sightseeing)
    : (pkg.sightseeingIds || []).map((s) => ({ sightseeing: s, date: null }));
  const needsPhone = !user?.phone;
  const canCancel = canCustomerCancel(pkg) && pkg.status !== 'draft';
  const printable = ['confirmed', 'completed'].includes(pkg.status);
  const waHref = whatsappLink(settings.whatsappNumber, `Hi! About my booking ${bookingRef(pkg._id)}: ${title}, ${bookingDates(pkg)}.`);
  const stay = pkg.stayId;
  const revealed = ['confirmed', 'completed'].includes(pkg.status);
  const ride = pkg.transportationId;
  // What to have ready for a bike or cab, until the trip is over.
  const vehicleFacts = ride && ['booked', 'confirmed'].includes(pkg.status) ? [
    ride.documents?.length > 0 && `Bring: ${ride.documents.join(', ')}`,
    ride.deposit > 0 && `Refundable deposit: ${formatMoney(ride.deposit)}, given in person`,
    ride.rentalDay && `One day means ${ride.rentalDay}`
  ].filter(Boolean) : [];
  const gettingThere = revealed && stay && (stay.address || stay.arrivalNote || stay.mapLink || stay.frontDeskPhone);

  const sendRequest = async () => {
    if (needsPhone && !isValidPhone(phone)) return toast.error(`Please add your phone number: ${PHONE_HINT}.`);
    setSending(true);
    try {
      await packageAPI.submitBookingRequest(pkg._id, { phone: needsPhone ? phone : undefined, attribution: visitSource() });
      trackLead({ type: 'booking-request', value: pkg.pricing?.grandTotal });
      navigate(`/booking-success/${pkg._id}`);
    } catch (err) {
      toast.error(err);
    } finally {
      setSending(false);
    }
    return undefined;
  };

  const getInvoice = async () => {
    setFetchingInvoice(true);
    try {
      await downloadInvoice(() => packageAPI.getInvoice(pkg._id), pkg);
    } catch (err) {
      toast.error(err);
    } finally {
      setFetchingInvoice(false);
    }
  };

  const cancel = async () => {
    if (await cancelBookingFlow(pkg)) reload();
  };

  return (
    <div className="min-h-screen bg-gray-50 pt-32 pb-24 px-4 md:px-6">
      <div className="max-w-4xl mx-auto space-y-8">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-3 mb-2">
              <Link to="/dashboard" className="no-print py-2 -my-2 text-sm text-gray-500 hover:text-black transition-colors flex items-center gap-1">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
                Back to Dashboard
              </Link>
              <span className={`px-2 py-0.5 rounded text-xs font-bold uppercase tracking-wider ${getStatusColor(pkg)}`}>{getStatusLabel(pkg)}</span>
              {paymentState(pkg) === 'paid' && (
                <span className="bg-green-100 text-green-800 px-2 py-0.5 rounded text-xs font-bold uppercase tracking-wider">Paid</span>
              )}
              {paymentState(pkg) === 'advance' && (
                <span className="bg-amber-100 text-amber-800 px-2 py-0.5 rounded text-xs font-bold uppercase tracking-wider">Advance paid</span>
              )}
            </div>
            <h1 className="text-3xl md:text-4xl font-serif font-bold text-black">Booking Details</h1>
            {pkg.tourPackageId && <p className="text-lg text-gray-700 mt-2">{title}</p>}
            <p className="text-gray-500 text-sm mt-1 font-mono">ID: {bookingRef(pkg._id)}</p>
          </div>

          <div className="no-print flex flex-wrap gap-3">
            {pkg.status === 'draft' && (
              <Link to={`/customize?package=${pkg._id}`} className="btn-unified px-6 py-2 text-xs">Edit Booking</Link>
            )}
            {printable && (
              <button type="button" onClick={() => window.print()} className="btn-unified px-6 py-2 text-xs">Print Voucher</button>
            )}
            {hasInvoice(pkg) && (
              <button type="button" onClick={getInvoice} disabled={fetchingInvoice} className="btn-unified px-6 py-2 text-xs disabled:opacity-50">
                {fetchingInvoice ? 'Downloading...' : 'Download Invoice'}
              </button>
            )}
            {canCancel && (
              <button
                type="button"
                onClick={cancel}
                className="px-6 py-2 border border-red-200 text-red-600 text-xs font-bold uppercase tracking-widest hover:bg-red-50 transition-colors rounded"
              >
                Cancel
              </button>
            )}
          </div>
        </div>

        <div className="bg-white rounded-2xl p-5 shadow-sm border border-gray-100 flex gap-3 items-start print-plain" role="status">
          <svg className="w-5 h-5 text-gold shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
          <p className="text-gray-700">{statusMessage(pkg, settings.requestHoldHours || 48)}</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white rounded-2xl overflow-hidden shadow-sm border border-gray-100 print-plain">
              {pkg.stayId && (
                <div className="h-48 relative bg-gray-800 no-print">
                  <img src={firstImage(pkg.stayId, 900)} alt="" onError={handleImageError} className="w-full h-full object-cover" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent"></div>
                  <div className="absolute bottom-4 left-6 right-6 text-white">
                    <p className="text-xs font-bold uppercase opacity-80 mb-1">Accommodation</p>
                    <h2 className="text-2xl font-bold">{pkg.stayId.name}</h2>
                    <p className="text-sm opacity-90">{pkg.stayId.location}{pkg.stayId.listedAs ? ` · listed on our site as "${pkg.stayId.listedAs}"` : ''}</p>
                  </div>
                </div>
              )}
              {pkg.stayId && (
                <div className="hidden print:block px-6 pt-6">
                  <p className="text-xs font-bold uppercase text-gray-500">Accommodation</p>
                  <p className="text-xl font-bold">{pkg.stayId.name}</p>
                  <p className="text-sm">{pkg.stayId.location}</p>
                  {pkg.stayId.address && <p className="text-sm">{pkg.stayId.address}</p>}
                </div>
              )}
              <div className="p-6 grid grid-cols-2 gap-4 text-sm">
                {ranged || pkg.transportationId ? (
                  <>
                    <Fact label={ranged ? 'Check-in' : 'From'}>{formatDate(pkg.checkInDate)}</Fact>
                    <Fact label={ranged ? 'Check-out' : 'Until'}>{formatDate(pkg.checkOutDate)}</Fact>
                  </>
                ) : (
                  <Fact label="Date">{formatDate(pkg.checkInDate)}</Fact>
                )}
                <Fact label="Duration">{stayLength(pkg)}</Fact>
                <Fact label="Guests">
                  {plural(pkg.numberOfPeople, 'Guest')}
                  {pkg.stayId ? ` · ${isWholeBooking(pkg) ? WHOLE_NAME : `${plural(pkg.numberOfRooms || 1, 'Room')}${pkg.extraBeds > 0 ? ` + ${plural(pkg.extraBeds, 'Extra Bed')}` : ''}`}` : ''}
                </Fact>
                {pkg.roomTypeName && <Fact label="Room">{pkg.roomTypeName}</Fact>}
                {pkg.stayId && !pkg.tourPackageId && <Fact label="Meals">{mealLabel(pkg.mealPlan) || (pkg.stayId.breakfastIncluded ? 'Breakfast' : 'Room only')}</Fact>}
              </div>
            </div>

            {gettingThere && (
              <Card title="Getting There">
                <div className="space-y-4 text-sm">
                  {stay.address && (
                    <div>
                      <p className="text-gray-500 text-xs uppercase mb-1">Address</p>
                      <p className="text-black whitespace-pre-line">{stay.address}</p>
                    </div>
                  )}
                  {stay.mapLink && <p className="no-print"><MapLink href={stay.mapLink} /></p>}
                  {stay.arrivalNote && (
                    <div>
                      <p className="text-gray-500 text-xs uppercase mb-1">When you arrive</p>
                      <p className="text-gray-700 whitespace-pre-line">{stay.arrivalNote}</p>
                    </div>
                  )}
                  <div>
                    <p className="text-gray-500 text-xs uppercase mb-1">Front desk</p>
                    {stay.frontDeskPhone ? (
                      <a href={telLink(stay.frontDeskPhone)} className="font-bold text-black hover:text-gold">{formatPhone(stay.frontDeskPhone)}</a>
                    ) : (
                      <p className="text-gray-600">{pkg.status === 'confirmed' ? 'Their number appears here the day before check-in. Until then, we are your contact for anything.' : 'Contact us for anything about this stay.'}</p>
                    )}
                  </div>
                </div>
              </Card>
            )}

            {(ranged || pkg.transportationId) && (
              <Card title="Transportation">
                {pkg.transportationId ? (
                  <div className="flex items-start gap-4">
                    <div className="w-16 h-12 bg-gray-100 rounded-lg overflow-hidden shrink-0 no-print">
                      <img src={firstImage(pkg.transportationId, 200)} alt="" onError={handleImageError} className="w-full h-full object-cover" />
                    </div>
                    <div>
                      <h4 className="font-bold text-black">{vehicleLabel(pkg)}</h4>
                      <p className="text-sm text-gray-500">{vehicleTypeLabel(pkg.transportationId.type)}</p>
                      {vehicleFacts.length > 0 && (
                        <ul className="mt-3 space-y-1 text-sm text-gray-600">
                          {vehicleFacts.map((fact) => <li key={fact}>{fact}</li>)}
                        </ul>
                      )}
                      {pkg.transportationId.handoverNote && (
                        <div className="mt-3 text-sm">
                          <p className="text-gray-500 text-xs uppercase mb-1">Pickup</p>
                          <p className="text-gray-700 whitespace-pre-line">{pkg.transportationId.handoverNote}</p>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-gray-500">Not included in this booking.</p>
                )}
              </Card>
            )}

            {pkg.airportPickup && transfer?.vehicles?.length > 0 && (
              <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 print-plain">
                <h2 className="text-xl font-bold mb-4 flex items-center gap-2">
                  <span className="bg-black text-white p-1 rounded" aria-hidden="true">✈️</span> Airport Transfer
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <p className="text-xs font-bold uppercase text-gray-500 mb-2">Selected Vehicles</p>
                    <div className="space-y-3">
                      {transfer.vehicles.map((vehicle) => (
                        <div key={vehicle.vehicleType} className="flex items-start gap-4">
                          {vehicle.image && (
                            <div className="w-16 h-10 bg-gray-100 rounded overflow-hidden shrink-0 no-print">
                              <img src={firstImage({ image: vehicle.image }, 200)} alt="" onError={handleImageError} className="w-full h-full object-cover" />
                            </div>
                          )}
                          <div>
                            <p className="font-bold text-sm">{vehicle.count}x {vehicle.vehicleType}</p>
                            {vehicle.price > 0 && <p className="text-xs text-gray-500">{formatMoney(vehicle.price * vehicle.count)}</p>}
                          </div>
                        </div>
                      ))}
                      <div className="pt-2 border-t mt-2">
                        <p className="text-sm font-bold flex justify-between">
                          <span>Total Transfer:</span>
                          <span>{formatMoney(pkg.pricing?.airportTransfer)}</span>
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="space-y-5">
                    {transfer.arrivalTime && (
                      <div>
                        <p className="text-xs font-bold uppercase text-gray-500 mb-1">Arrival · Pickup</p>
                        <div className="flex items-center gap-2">
                          <span className="text-xl" aria-hidden="true">🛬</span>
                          <div>
                            <p className="font-bold text-black">{transfer.pickupPoint || 'Pickup'}</p>
                            <p className="text-sm text-gray-600">{formatDateTime(transfer.arrivalTime)}{transfer.arrivalFlight ? ` · ${transfer.arrivalFlight}` : ''}</p>
                          </div>
                        </div>
                      </div>
                    )}
                    {transfer.departureTime && (
                      <div>
                        <p className="text-xs font-bold uppercase text-gray-500 mb-1">Departure · Drop</p>
                        <div className="flex items-center gap-2">
                          <span className="text-xl" aria-hidden="true">🛫</span>
                          <div>
                            <p className="font-bold text-black">{transfer.dropPoint || 'Drop'}</p>
                            <p className="text-sm text-gray-600">{formatDateTime(transfer.departureTime)}{transfer.departureFlight ? ` · ${transfer.departureFlight}` : ''}</p>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {schedule.length > 0 && (
              <Card title="Experiences">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {schedule.map((item, index) => (
                    <div key={`${item.sightseeing._id}-${index}`} className="flex gap-3 items-center p-3 rounded-lg border border-gray-50 hover:bg-gray-50">
                      <img src={firstImage(item.sightseeing, 160)} alt="" onError={handleImageError} className="w-12 h-12 rounded-lg object-cover shrink-0 no-print" />
                      <div>
                        <h4 className="font-bold text-sm text-black">{item.sightseeing.name}</h4>
                        <p className="text-xs text-gray-500">
                          {[
                            item.sightseeing.duration,
                            item.date ? formatDate(item.date, { weekday: 'short' }) : 'Day to be planned',
                            item.time ? timeLabel(item.time) : '',
                            item.private ? 'Private' : ''
                          ].filter(Boolean).join(' · ')}
                        </p>
                        {item.sightseeing.meetingPoint && <p className="text-xs text-gray-700 mt-1">Meet at: {item.sightseeing.meetingPoint}</p>}
                        {item.sightseeing.mapLink && <p className="mt-1 no-print"><MapLink href={item.sightseeing.mapLink}>Map</MapLink></p>}
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {pkg.reviewToken && (
              <div className="no-print bg-black text-white rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-gold text-xs font-bold uppercase tracking-[0.2em] mb-1">How was it?</p>
                  <p className="text-lg font-serif font-bold">Rate your {pkg.stayId ? 'stay' : 'trip'} in a minute</p>
                  <p className="text-sm text-gray-400">Your review helps the next travellers choose.</p>
                </div>
                <Link to={`/review/${pkg.reviewToken}`} className="px-6 py-3 border-2 border-white text-white text-sm font-bold uppercase tracking-widest hover:bg-gold hover:border-gold hover:text-black transition-all duration-300 whitespace-nowrap text-center">
                  Rate Your Trip
                </Link>
              </div>
            )}

            {pkg.specialRequests && (
              <Card title="Special Requests">
                <p className="text-sm text-gray-700 whitespace-pre-line">{pkg.specialRequests}</p>
              </Card>
            )}
          </div>

          <div className="lg:col-span-1">
            <div className="bg-white p-6 rounded-2xl shadow-lg border border-gray-100 lg:sticky lg:top-28 print-plain">
              <h3 className="text-lg font-serif font-bold mb-6">Price Breakdown</h3>

              <div className="space-y-3 text-sm mb-6">
                {(pkg.tourPackageId || pkg.stayId) && <PriceLine label={pkg.tourPackageId ? 'Package' : 'Accommodation'} amount={pkg.pricing?.stayTotal} />}
                {((pkg.stayId && !pkg.tourPackageId) || pkg.pricing?.transportationTotal > 0) && <PriceLine label="Transportation" amount={pkg.pricing?.transportationTotal} />}
                {((pkg.stayId && !pkg.tourPackageId) || pkg.pricing?.sightseeingTotal > 0) && <PriceLine label="Experiences" amount={pkg.pricing?.sightseeingTotal} />}
                {pkg.pricing?.airportTransfer > 0 && <PriceLine label="Airport Transfer" amount={pkg.pricing.airportTransfer} />}
              </div>

              <div className="border-t border-gray-100 pt-4 flex justify-between items-end">
                <span className="text-sm font-bold uppercase text-gray-500">Total</span>
                <span className="text-2xl font-serif font-bold text-black border-b-4 border-gold/30">{formatMoney(pkg.pricing?.grandTotal)}</span>
              </div>
              <p className="flex justify-between text-sm mt-3">
                <span className="text-gray-600">Payment</span>
                <span className="font-medium">{getPaymentLabel(pkg)}</span>
              </p>
              {amountPaid(pkg) > 0 && pkg.paymentStatus !== 'refunded' && (
                <>
                  <p className="flex justify-between text-sm mt-2">
                    <span className="text-gray-600">Paid</span>
                    <span className="font-medium">{formatMoney(amountPaid(pkg))}</span>
                  </p>
                  <p className="flex justify-between text-sm mt-2">
                    <span className="text-gray-600">Balance due</span>
                    <span className="font-bold">{formatMoney(balanceDue(pkg))}</span>
                  </p>
                </>
              )}

              {pkg.status === 'draft' && (
                <div className="no-print mt-6 space-y-3">
                  {needsPhone && (
                    <div>
                      <label htmlFor="booking-phone" className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">Your Phone (WhatsApp)</label>
                      <input
                        id="booking-phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        autoComplete="tel"
                        placeholder="98470 12345"
                        className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:border-black"
                      />
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={sendRequest}
                    disabled={sending}
                    className="block w-full btn-unified bg-black text-white hover:bg-gold hover:text-black border-black hover:border-gold py-3 text-center disabled:opacity-50"
                  >
                    {sending ? 'Sending...' : 'Send Booking Request'}
                  </button>
                </div>
              )}

              {waHref && (
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="no-print mt-3.5 py-2.5 -mb-2.5 w-full inline-flex items-center justify-center gap-2 text-xs font-bold uppercase tracking-widest text-gray-600 hover:text-[#128C7E] transition-colors"
                >
                  <WhatsAppIcon className="w-4 h-4 text-[#25D366]" /> Message us about this
                </a>
              )}
              <p className="text-xs text-gray-400 mt-4 text-center leading-relaxed">
                Nothing to pay online. You pay us directly after we confirm.{' '}
                <Link to="/cancellation-policy" className="underline hover:text-black no-print">Cancellation policy</Link>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default BookingDetailsPage;
