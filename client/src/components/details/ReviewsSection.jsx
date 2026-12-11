import { useState } from 'react';
import { BadgeCheck } from 'lucide-react';
import Stars from '../common/Stars';
import { reviewAPI } from '../../utils/api';
import { TRAVELLER_LABELS, formatDate } from '../../utils/format';
import useAsync from '../../utils/useAsync';

const loadReviews = ([type, item, limit]) => reviewAPI.list(type, item, { limit }).then((r) => r.data);
const PAGE = 5;

// Reviews only from guests who travelled with us (they review from the link we send after the
// trip), so there are no fake ones. The team can reply to each.
const ReviewsSection = ({ type, itemId }) => {
  const [limit, setLimit] = useState(PAGE);
  const { data, error } = useAsync([type, itemId, limit], loadReviews);
  if (error || !data) return null;
  const { average, count, distribution, reviews } = data;
  const word = type === 'stay' ? 'stayed' : 'went';

  return (
    <section aria-labelledby="reviews-title">
      <h3 id="reviews-title" className="text-2xl font-serif font-bold mb-2 text-black scroll-mt-28">Guest Reviews</h3>
      <p className="flex items-center gap-2 text-gray-500 mb-6">
        <BadgeCheck size={18} className="text-green-600 shrink-0" aria-hidden="true" />
        Only guests who {word} with us can review, so every review is real.
      </p>

      {count === 0 ? (
        <p className="p-6 bg-gray-50 rounded-xl border border-gray-100 text-gray-600">No reviews yet. Be the first: after your trip we send you a link to rate it.</p>
      ) : (
        <>
          <div className="flex flex-col sm:flex-row gap-6 sm:items-center p-6 bg-gray-50 rounded-xl border border-gray-100 mb-8">
            <div className="text-center sm:w-40 shrink-0">
              <p className="text-5xl font-bold text-black">{average.toFixed(1)}</p>
              <Stars value={average} size={18} />
              <p className="text-sm text-gray-500 mt-1">{count} review{count === 1 ? '' : 's'}</p>
            </div>
            <ul className="flex-1 space-y-1.5" aria-label="How many of each star">
              {[5, 4, 3, 2, 1].map((star) => (
                <li key={star} className="flex items-center gap-3 text-sm">
                  <span className="w-12 text-gray-600">{star} star</span>
                  <span className="flex-1 h-2 bg-gray-200 rounded-full overflow-hidden" aria-hidden="true">
                    <span className="block h-full bg-gold rounded-full" style={{ width: `${count ? (distribution[star] / count) * 100 : 0}%` }} />
                  </span>
                  <span className="w-6 text-right text-gray-500">{distribution[star]}</span>
                </li>
              ))}
            </ul>
          </div>

          <ul className="space-y-6">
            {reviews.map((review) => (
              <li key={review._id} className="border-b border-gray-100 pb-6 last:border-b-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-2">
                  <Stars value={review.rating} size={16} />
                  <span className="font-bold text-black">{review.name || 'Guest'}</span>
                  <span className="text-sm text-gray-500">
                    {[TRAVELLER_LABELS[review.travellerType], review.tripDate && `travelled ${formatDate(review.tripDate, { day: undefined })}`].filter(Boolean).join(' · ')}
                  </span>
                </div>
                {review.text && <p className="text-gray-700 leading-relaxed whitespace-pre-line break-words">{review.text}</p>}
                {review.reply && (
                  <div className="mt-3 ml-4 pl-4 border-l-2 border-gold">
                    <p className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-1">Reply from Travollet</p>
                    <p className="text-gray-700 text-sm whitespace-pre-line">{review.reply}</p>
                  </div>
                )}
              </li>
            ))}
          </ul>
          {reviews.length < count && (
            <button type="button" onClick={() => setLimit((n) => n + PAGE)} className="mt-6 px-6 py-3 border border-gray-200 rounded-lg text-sm font-bold uppercase tracking-wider text-black hover:bg-black hover:text-white transition-colors">
              Show more reviews
            </button>
          )}
        </>
      )}
    </section>
  );
};

export default ReviewsSection;
