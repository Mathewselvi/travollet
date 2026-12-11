import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Star } from 'lucide-react';
import { useSettings } from '../context/hooks';
import { reviewAPI } from '../utils/api';
import { formatDate, TRAVELLER_LABELS } from '../utils/format';
import { firstImage, handleImageError } from '../utils/images';
import { messageFrom, toast } from '../utils/toast';
import useAsync from '../utils/useAsync';
import usePageMeta from '../utils/usePageMeta';

const loadReviewForm = (token) => reviewAPI.getForBooking(token).then((r) => r.data);

const WORDS = ['', 'Poor', 'Below average', 'Good', 'Very good', 'Excellent'];
const keyOf = (entry) => `${entry.itemType}:${entry.item}`;

const Shell = ({ children }) => (
  <div className="min-h-screen bg-gray-50 pt-32 pb-24 px-4 md:px-6">
    <div className="max-w-3xl mx-auto">{children}</div>
  </div>
);

// Five gold stars to tap, with the word for the rating beside them.
const StarPicker = ({ value, onChange, name }) => (
  <div className="flex flex-wrap items-center gap-1" role="group" aria-label={`Your rating for ${name}`}>
    {[1, 2, 3, 4, 5].map((n) => (
      <button
        key={n}
        type="button"
        onClick={() => onChange(n)}
        aria-pressed={value === n}
        aria-label={`${n} ${n === 1 ? 'star' : 'stars'} for ${name}`}
        className="p-1 rounded-md hover:scale-110 transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-black"
      >
        <Star size={32} strokeWidth={1.5} className={n <= value ? 'text-gold fill-gold' : 'text-gray-300'} aria-hidden="true" />
      </button>
    ))}
    <span className="ml-2 text-sm font-medium text-gray-700 min-w-[7rem]" aria-live="polite">{WORDS[value] || 'Tap to rate'}</span>
  </div>
);

const ReviewForm = ({ data, token }) => {
  const { settings } = useSettings();
  const [entries, setEntries] = useState(() => Object.fromEntries(data.items.map((entry) => [
    keyOf(entry),
    { rating: entry.review?.rating || 0, text: entry.review?.text || '' }
  ])));
  const [travellerType, setTravellerType] = useState(() => data.items.find((entry) => entry.review?.travellerType)?.review.travellerType || '');
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState('');
  const edit = (key, changes) => setEntries((prev) => ({ ...prev, [key]: { ...prev[key], ...changes } }));
  const answered = data.items.some((entry) => entry.review);

  const submit = async (event) => {
    event.preventDefault();
    const reviews = data.items
      .filter((entry) => entries[keyOf(entry)].rating > 0)
      .map((entry) => ({ itemType: entry.itemType, item: entry.item, rating: entries[keyOf(entry)].rating, text: entries[keyOf(entry)].text, travellerType }));
    if (!reviews.length) return toast.error('Tap the stars to rate at least one place.');
    setSending(true);
    try {
      const { data: result } = await reviewAPI.submit(token, reviews);
      setDone(result.message);
    } catch (error) {
      toast.error(messageFrom(error));
    } finally {
      setSending(false);
    }
    return undefined;
  };

  if (done) {
    return (
      <div className="bg-white rounded-2xl p-8 md:p-12 shadow-sm border border-gray-100 text-center">
        <div className="flex justify-center gap-1 mb-6" aria-hidden="true">
          {[1, 2, 3, 4, 5].map((n) => <Star key={n} size={28} className="text-gold fill-gold" />)}
        </div>
        <h2 className="text-3xl font-serif font-bold text-black mb-3">Thank You!</h2>
        <p className="text-gray-600 mb-8" role="status">{done}</p>
        {settings.googleReviewUrl && (
          <div className="bg-gray-50 rounded-xl p-6 mb-8">
            <p className="text-gray-700 mb-4">One more minute? A Google review helps a small local business a lot.</p>
            <a href={settings.googleReviewUrl} target="_blank" rel="noopener noreferrer" className="btn-unified bg-black text-white hover:bg-gray-800">
              Review Us on Google
            </a>
          </div>
        )}
        <Link to="/" className="text-black font-bold border-b-2 border-black hover:text-gray-600">Plan your next trip</Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100">
        <label htmlFor="review-traveller" className="block text-xs font-bold uppercase tracking-wider text-gray-500 mb-2">Who did you travel with?</label>
        <select
          id="review-traveller"
          value={travellerType}
          onChange={(e) => setTravellerType(e.target.value)}
          className="w-full px-4 py-3 bg-white border border-gray-200 rounded-lg text-base text-black focus:outline-none focus:border-black"
        >
          <option value="">Rather not say</option>
          {Object.entries(TRAVELLER_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>

      {data.items.map((entry) => {
        const key = keyOf(entry);
        const current = entries[key];
        return (
          <section key={key} className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100" aria-labelledby={`review-${entry.item}`}>
            <div className="flex items-center gap-4 mb-5">
              <img src={firstImage({ images: [entry.image] }, 200)} alt="" onError={handleImageError} className="w-16 h-16 rounded-xl object-cover shrink-0 bg-gray-100" />
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-gray-500">{entry.itemType === 'stay' ? 'Your stay' : 'Experience'}</p>
                <h2 id={`review-${entry.item}`} className="text-xl font-serif font-bold text-black">{entry.name}</h2>
                {entry.location && <p className="text-sm text-gray-500">{entry.location}</p>}
              </div>
            </div>
            <StarPicker value={current.rating} onChange={(rating) => edit(key, { rating })} name={entry.name} />
            <label htmlFor={`review-text-${entry.item}`} className="block text-xs font-bold uppercase tracking-wider text-gray-500 mt-5 mb-2">
              What should the next guests know? <span className="normal-case font-normal">(optional)</span>
            </label>
            <textarea
              id={`review-text-${entry.item}`}
              rows={3}
              maxLength={1000}
              value={current.text}
              onChange={(e) => edit(key, { text: e.target.value })}
              placeholder={entry.itemType === 'stay' ? 'The view, the rooms, the food, the hosts…' : 'The guide, the views, what to bring…'}
              className="w-full px-4 py-3 bg-white border border-gray-200 rounded-lg text-base text-black focus:outline-none focus:border-black resize-y"
            />
          </section>
        );
      })}

      <div className="text-center">
        <button type="submit" disabled={sending} className="btn-unified bg-black text-white hover:bg-gold hover:text-black disabled:opacity-50">
          {sending ? 'Sending...' : answered ? 'Update My Review' : 'Send My Review'}
        </button>
        <p className="text-xs text-gray-500 mt-4">We show your first name and initial with your review, never your contact details.</p>
      </div>
    </form>
  );
};

// From the "Rate your trip" email and the booking page: no sign-in needed, the link is the key.
const ReviewPage = () => {
  usePageMeta('Rate your trip');
  const { token } = useParams();
  const { data, loading, error } = useAsync(token, loadReviewForm);

  if (loading && !data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50" role="status" aria-label="Loading">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-gold"></div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <Shell>
        <div className="bg-white rounded-2xl p-8 md:p-12 shadow-sm border border-gray-100 text-center">
          <h1 className="text-3xl font-serif font-bold text-black mb-3">How Was Your Trip?</h1>
          <p className="text-gray-600 mb-8">{messageFrom(error, 'We could not open this review link.')}</p>
          <Link to="/contact" className="btn-unified">Contact Us</Link>
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <div className="text-center mb-10">
        <p className="text-gold text-xs font-bold uppercase tracking-[0.2em] mb-3">Verified Guest</p>
        <h1 className="text-4xl md:text-5xl font-serif font-bold text-black mb-3">How Was Your Trip?</h1>
        <p className="text-gray-600">
          Hi {data.name}, rate your trip of {formatDate(data.tripDate)}. Only guests who travelled with us can review, so every review here is real.
        </p>
      </div>
      <ReviewForm key={token} data={data} token={token} />
    </Shell>
  );
};

export default ReviewPage;
