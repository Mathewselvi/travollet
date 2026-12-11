import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ownerAPI } from '../utils/api';
import { timeAgo } from '../utils/format';
import { messageFrom, toast } from '../utils/toast';
import useAsync from '../utils/useAsync';
import usePageMeta from '../utils/usePageMeta';

const loadCheck = (token) => ownerAPI.getCalendarCheck(token).then((r) => r.data);

// From the "is your calendar right?" message to a stay's owner or a bike agency: one tap to say yes, so
// guests see a freshly checked calendar. To change dates they sign in to the owner portal.
const OwnerCalendarCheckPage = () => {
  usePageMeta('Is your calendar right?');
  const { token } = useParams();
  const { data, loading, error } = useAsync(token, loadCheck);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState('');

  const confirm = async () => {
    setSending(true);
    try {
      const { data: result } = await ownerAPI.confirmCalendarCheck(token);
      setDone(result.message);
    } catch (err) {
      toast.error(messageFrom(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 pt-32 pb-24 px-4 md:px-6">
      <div className="max-w-xl mx-auto bg-white rounded-2xl p-8 md:p-10 shadow-sm border border-gray-100 text-center">
        <p className="text-gold text-xs font-bold uppercase tracking-[0.2em] mb-3">{data?.agency ? 'Calendar Check' : 'Weekly Calendar Check'}</p>
        {loading && !data ? (
          <div className="flex justify-center py-10" role="status" aria-label="Loading">
            <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-gold"></div>
          </div>
        ) : error || !data ? (
          <>
            <h1 className="text-2xl font-serif font-bold text-black mb-3">This Link Has Expired</h1>
            <p className="text-gray-600 mb-6">{messageFrom(error, 'This link is not valid.')}</p>
            <Link to="/owner" className="btn-unified">Open Owner Portal</Link>
          </>
        ) : done ? (
          <>
            <h1 className="text-3xl font-serif font-bold text-black mb-3">Thank You</h1>
            <p className="text-gray-600" role="status">{done}</p>
          </>
        ) : (
          <>
            <h1 className="text-3xl font-serif font-bold text-black mb-3">{data.agency ? `Are the Bikes of ${data.stay.name} Right?` : `Is the Calendar for ${data.stay.name} Right?`}</h1>
            <p className="text-gray-600 mb-8">
              {data.stay.availabilityUpdatedAt ? `Last checked ${timeAgo(data.stay.availabilityUpdatedAt)}. ` : ''}
              {data.agency
                ? 'We only offer the bikes your calendar says are free. A quick yes brings more bookings.'
                : 'Guests see when your calendar was last checked, so a quick yes every week brings more requests.'}
            </p>
            <div className="flex flex-col gap-3">
              <button type="button" onClick={confirm} disabled={sending} className="btn-unified bg-black text-white hover:bg-gold hover:text-black disabled:opacity-50">
                {sending ? 'Saving...' : 'Yes, My Calendar Is Right'}
              </button>
              <Link to="/owner" className="py-3 text-sm font-bold uppercase tracking-wider text-black border border-gray-300 rounded-lg hover:border-black transition-colors">
                {data.agency ? 'No, Some Bikes Are Out' : 'No, I Need to Change Dates'}
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default OwnerCalendarCheckPage;
