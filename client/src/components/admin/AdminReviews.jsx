import { useState } from 'react';
import PageLoader from '../ui/PageLoader';
import Stars from '../common/Stars';
import { adminAPI } from '../../utils/api';
import { confirmDialog } from '../../utils/confirm';
import { toast } from '../../utils/toast';
import { TRAVELLER_LABELS, formatDate } from '../../utils/format';
import useAsync from '../../utils/useAsync';
import { INPUT } from './styles';

const loadReviews = () => adminAPI.getReviews().then((r) => r.data);
const Card = ({ children, className = '' }) => <div className={`bg-white rounded-xl shadow-sm border border-gray-100 ${className}`}>{children}</div>;
const BTN = 'px-3 py-1.5 text-xs font-bold uppercase tracking-wider rounded transition-colors';

const ReviewItem = ({ review, onChanged }) => {
  const [reply, setReply] = useState(review.reply || '');
  const [replying, setReplying] = useState(false);
  const [saving, setSaving] = useState(false);

  const update = async (data, message) => {
    setSaving(true);
    try {
      await adminAPI.updateReview(review._id, data);
      toast.success(message);
      setReplying(false);
      onChanged();
    } catch (err) {
      toast.error(err);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!(await confirmDialog({ title: 'Delete this review?', message: 'The guest can then write it again from their link. Hiding keeps it out of sight instead.', confirmText: 'Delete', danger: true }))) return;
    try {
      await adminAPI.deleteReview(review._id);
      toast.success('Review deleted');
      onChanged();
    } catch (err) {
      toast.error(err);
    }
  };

  const hidden = review.status === 'hidden';
  return (
    <li className={`p-6 ${hidden ? 'bg-gray-50' : ''}`}>
      <div className="flex flex-col md:flex-row md:items-start gap-4">
        <div className="md:w-60 shrink-0 space-y-1">
          <Stars value={review.rating} />
          <p className="font-bold text-black text-sm">{review.itemName}</p>
          <p className="text-xs text-gray-500">{review.itemType === 'stay' ? 'Stay' : 'Experience'}</p>
          <p className="text-xs text-gray-500">
            {[review.name, TRAVELLER_LABELS[review.travellerType], review.tripDate && `Travelled ${formatDate(review.tripDate, { day: undefined })}`].filter(Boolean).join(' · ')}
          </p>
        </div>
        <div className="flex-1 min-w-0 space-y-3">
          {review.text ? <p className="text-sm text-gray-700 whitespace-pre-wrap break-words">{review.text}</p> : <p className="text-sm text-gray-400 italic">Rating only, no words.</p>}
          {review.reply && !replying && (
            <div className="border-l-2 border-gold pl-3">
              <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">Your reply</p>
              <p className="text-sm text-gray-700 whitespace-pre-wrap">{review.reply}</p>
            </div>
          )}
          {replying && (
            <div className="space-y-2">
              <label htmlFor={`reply-${review._id}`} className="sr-only">Reply to {review.name || 'the guest'}</label>
              <textarea id={`reply-${review._id}`} rows={3} maxLength={1000} className={INPUT} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Thank them, or answer what they raised. Shown under the review." />
              <div className="flex gap-2">
                <button type="button" disabled={saving} onClick={() => update({ reply }, reply.trim() ? 'Reply saved' : 'Reply removed')} className={`${BTN} bg-black text-white hover:bg-gold hover:text-black disabled:opacity-50`}>Save Reply</button>
                <button type="button" onClick={() => { setReplying(false); setReply(review.reply || ''); }} className={`${BTN} text-gray-600 hover:bg-gray-100`}>Cancel</button>
              </div>
            </div>
          )}
        </div>
        <div className="flex md:flex-col flex-wrap gap-2 shrink-0 md:items-end">
          <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wide ${hidden ? 'bg-gray-200 text-gray-600' : 'bg-green-50 text-green-700'}`}>{hidden ? 'Hidden' : 'Published'}</span>
          {!replying && <button type="button" onClick={() => setReplying(true)} className={`${BTN} text-blue-600 hover:bg-blue-50`}>{review.reply ? 'Edit Reply' : 'Reply'}</button>}
          <button type="button" disabled={saving} onClick={() => update({ status: hidden ? 'published' : 'hidden' }, hidden ? 'Review published' : 'Review hidden')} className={`${BTN} text-gray-700 hover:bg-gray-100`}>{hidden ? 'Publish' : 'Hide'}</button>
          <button type="button" onClick={remove} className={`${BTN} text-red-600 hover:bg-red-50`}>Delete</button>
        </div>
      </div>
    </li>
  );
};

const AdminReviews = () => {
  const { data: reviews, loading, error, reload } = useAsync('reviews', loadReviews);
  const [filter, setFilter] = useState('all');

  if (loading && !reviews) return <PageLoader fullScreen={false} />;
  if (error) return <Card className="max-w-7xl mx-auto p-12 text-center text-gray-600">Could not load reviews. Please refresh the page.</Card>;

  const published = reviews.filter((r) => r.status !== 'hidden');
  const average = published.length ? published.reduce((sum, r) => sum + r.rating, 0) / published.length : 0;
  const visible = reviews.filter((r) => filter === 'all' || (filter === 'hidden' ? r.status === 'hidden' : filter === 'low' ? r.rating <= 3 : !r.reply));

  return (
    <div className="max-w-7xl mx-auto space-y-8">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-black">Guest Reviews</h1>
          <p className="text-gray-500 text-sm">Only guests whose trip you marked completed can write one, from the link in their thank-you email. Every review is real.</p>
        </div>
        <div className="self-start sm:self-auto">
          <label htmlFor="review-filter" className="sr-only">Show reviews</label>
          <select id="review-filter" value={filter} onChange={(e) => setFilter(e.target.value)} className="bg-white border border-gray-200 text-black py-2 px-4 rounded-lg focus:outline-none focus:border-black cursor-pointer">
            <option value="all">All reviews ({reviews.length})</option>
            <option value="unanswered">Not replied to ({reviews.filter((r) => !r.reply).length})</option>
            <option value="low">3 stars or less ({reviews.filter((r) => r.rating <= 3).length})</option>
            <option value="hidden">Hidden ({reviews.filter((r) => r.status === 'hidden').length})</option>
          </select>
        </div>
      </div>

      {reviews.length > 0 && (
        <Card className="p-6 flex flex-wrap items-center gap-6">
          <div>
            <p className="text-4xl font-bold text-black">{average.toFixed(1)}</p>
            <Stars value={average} />
          </div>
          <p className="text-sm text-gray-600">{published.length} published review{published.length === 1 ? '' : 's'}. Replying to every review, good or bad, shows future guests that a real team is behind Travollet.</p>
        </Card>
      )}

      {visible.length === 0 ? (
        <Card className="p-12 text-center">
          <div className="text-4xl mb-4" aria-hidden="true">⭐</div>
          <h2 className="text-lg font-bold text-black mb-2">{reviews.length ? 'Nothing here' : 'No Reviews Yet'}</h2>
          <p className="text-gray-500">{reviews.length ? 'No reviews match this filter.' : 'When you mark a trip completed, the guest gets a link to rate their stay and experiences.'}</p>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-gray-100">
            {visible.map((r) => <ReviewItem key={`${r._id}-${r.updatedAt}`} review={r} onChanged={reload} />)}
          </ul>
        </Card>
      )}
    </div>
  );
};

export default AdminReviews;
