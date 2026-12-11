import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import OwnerRequestCard from '../components/details/OwnerRequestCard';
import { ownerAPI } from '../utils/api';
import { messageFrom, toast } from '../utils/toast';
import useAsync from '../utils/useAsync';
import usePageMeta from '../utils/usePageMeta';

const loadReplyLink = (token) => ownerAPI.getReplyLink(token).then((r) => r.data);

const Shell = ({ children }) => (
  <div className="min-h-screen bg-gray-50 pt-32 pb-24 px-4 md:px-6">
    <div className="max-w-2xl mx-auto space-y-6">{children}</div>
  </div>
);

// From the WhatsApp message or email we send a stay's owner or a bike agency: "can you take
// these guests?", "is this bike free?".
// No sign-in needed (the link is signed). Opening it never answers: the owner presses yes or
// no here (?answer= from the email only highlights their choice).
const OwnerReplyPage = () => {
  usePageMeta('Can you take these guests?');
  const { token } = useParams();
  const [params] = useSearchParams();
  const suggested = ['yes', 'no'].includes(params.get('answer')) ? params.get('answer') : '';
  const { data, loading, error } = useAsync(token, loadReplyLink);
  const [done, setDone] = useState('');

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
        <div className="bg-white rounded-2xl p-8 shadow-sm border border-gray-100 text-center">
          <h1 className="text-2xl font-serif font-bold text-black mb-3">This Link Has Expired</h1>
          <p className="text-gray-600 mb-6">{messageFrom(error, 'This link is not valid.')}</p>
          <Link to="/owner" className="btn-unified">Open Owner Portal</Link>
        </div>
      </Shell>
    );
  }

  const answer = async (request, choice, note) => {
    try {
      const { data: result } = await ownerAPI.replyByLink(token, choice, note);
      setDone(result.message);
      return true;
    } catch (err) {
      toast.error(messageFrom(err));
      return false;
    }
  };

  const bike = data.request.kind === 'vehicle';

  return (
    <Shell>
      <div className="text-center">
        <p className="text-gold text-xs font-bold uppercase tracking-[0.2em] mb-3">Travollet Request</p>
        <h1 className="text-3xl md:text-4xl font-serif font-bold text-black mb-2">{bike ? (data.request.vehicleCount > 1 ? 'Are These Bikes Free?' : 'Is This Bike Free?') : 'Can You Take These Guests?'}</h1>
        <p className="text-gray-600">
          {data.open ? `Tap yes or no. We confirm the ${bike ? 'customer' : 'guest'} only after you say yes.` : 'This request is closed, so no answer is needed. Thank you!'}
        </p>
      </div>
      {done ? (
        <div className="bg-white rounded-2xl p-8 shadow-sm border border-gray-100 text-center" role="status">
          <h2 className="text-2xl font-serif font-bold text-black mb-3">Thank You</h2>
          <p className="text-gray-600 mb-6">{done}</p>
          <Link to="/owner" className="text-black font-bold border-b-2 border-black hover:text-gray-600">See all requests in your {bike ? 'panel' : 'owner portal'}</Link>
        </div>
      ) : (
        <OwnerRequestCard request={data.request} onAnswer={data.open ? answer : undefined} initialAnswer={suggested} />
      )}
      <p className="text-xs text-gray-500 text-center">
        {bike
          ? 'We look after the customer and pay you. Please keep it free for us until we confirm.'
          : <>We never share the guest&apos;s price or contact details: we look after them from booking to check-out.</>}
      </p>
    </Shell>
  );
};

export default OwnerReplyPage;
