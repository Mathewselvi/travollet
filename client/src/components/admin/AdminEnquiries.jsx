import { useState } from 'react';
import PageLoader from '../ui/PageLoader';
import { adminAPI } from '../../utils/api';
import { confirmDialog } from '../../utils/confirm';
import { toast } from '../../utils/toast';
import { formatDate, formatDateTime } from '../../utils/format';
import { formatPhone, telLink, whatsappLink } from '../../utils/contact';
import useAsync from '../../utils/useAsync';

const loadEnquiries = () => adminAPI.getEnquiries().then((r) => r.data);
const loadSubscribers = () => adminAPI.getSubscribers().then((r) => r.data);

const STATUS = { new: 'bg-amber-100 text-amber-800', contacted: 'bg-blue-100 text-blue-800', closed: 'bg-gray-100 text-gray-600' };
const PILL = 'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium uppercase tracking-wide';
const BTN = 'px-3 py-1 text-white text-xs font-medium uppercase tracking-wider rounded transition-colors text-center';
const TH = 'px-6 py-4 text-left text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap';
const Card = ({ children, className = '' }) => <div className={`bg-white rounded-xl shadow-sm border border-gray-100 ${className}`}>{children}</div>;

const EmptyState = ({ emoji, title, text }) => (
  <Card className="p-12 text-center">
    <div className="text-4xl mb-4" aria-hidden="true">{emoji}</div>
    <h3 className="text-lg font-bold text-black mb-2">{title}</h3>
    <p className="text-gray-500">{text}</p>
  </Card>
);

// Newsletter sign-ups from the footer box.
const Subscribers = () => {
  const { data: list, loading, error, reload } = useAsync('subscribers', loadSubscribers);

  const copyAll = async () => {
    const emails = list.map((s) => s.email).join(', ');
    try {
      await navigator.clipboard.writeText(emails);
      toast.success(`Copied ${list.length} email${list.length === 1 ? '' : 's'}`);
    } catch {
      toast.error('Could not copy. Select the emails in the list and copy them instead.');
    }
  };

  const remove = async (subscriber) => {
    if (!(await confirmDialog({ title: `Remove ${subscriber.email}?`, message: 'They will no longer be on your newsletter list.', confirmText: 'Remove', danger: true }))) return;
    try {
      const { data } = await adminAPI.deleteSubscriber(subscriber._id);
      toast.success(data.message);
      reload();
    } catch (err) {
      toast.error(err);
    }
  };

  return (
    <section aria-labelledby="subscribers-title">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-8">
        <div>
          <h2 id="subscribers-title" className="text-2xl font-bold text-black">Newsletter Subscribers</h2>
          <p className="text-gray-500 text-sm">Emails from the Newsletter box in the website footer.</p>
        </div>
        {list?.length > 0 && (
          <button type="button" onClick={copyAll} className="self-start sm:self-auto px-6 py-2 bg-black text-white text-sm font-medium uppercase tracking-wider hover:bg-gold transition-colors duration-300 rounded">
            Copy All Emails
          </button>
        )}
      </div>
      {loading && !list ? <PageLoader fullScreen={false} /> : error ? (
        <p className="text-gray-600">Could not load subscribers. Please refresh the page.</p>
      ) : list.length === 0 ? (
        <EmptyState emoji="✉️" title="No Subscribers Yet" text="People who subscribe in the website footer will appear here." />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50">
                <tr>
                  <th scope="col" className={TH}>Email</th>
                  <th scope="col" className={TH}>Subscribed</th>
                  <th scope="col" className={`${TH} text-right`}>Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {list.map((s) => (
                  <tr key={s._id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-6 py-4 text-sm font-medium text-black break-all"><a href={`mailto:${s.email}`} className="hover:underline">{s.email}</a></td>
                    <td className="px-6 py-4 text-sm text-gray-500 whitespace-nowrap">{formatDate(s.createdAt, { timeZone: 'Asia/Kolkata' })}</td>
                    <td className="px-6 py-4 text-right whitespace-nowrap">
                      <button type="button" onClick={() => remove(s)} className="p-2 text-red-600 hover:bg-red-50 rounded transition-colors" aria-label={`Remove ${s.email}`}>Remove</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </section>
  );
};

const AdminEnquiries = ({ onChange }) => {
  const { data: enquiries, loading, error, reload } = useAsync('enquiries', loadEnquiries);
  const [filter, setFilter] = useState('open');

  if (loading && !enquiries) return <PageLoader fullScreen={false} />;
  if (error) return <Card className="max-w-7xl mx-auto p-12 text-center text-gray-600">Could not load enquiries. Please refresh the page.</Card>;

  const refresh = () => {
    reload();
    onChange?.();
  };
  const open = enquiries.filter((e) => e.status !== 'closed');
  const visible = filter === 'open' ? open : enquiries;

  const setStatus = async (enquiry, status) => {
    try {
      await adminAPI.updateEnquiry(enquiry._id, status);
      toast.success({ contacted: 'Marked as contacted', closed: 'Enquiry closed', new: 'Enquiry reopened' }[status]);
      refresh();
    } catch (err) {
      toast.error(err);
    }
  };

  const remove = async (enquiry) => {
    if (!(await confirmDialog({ title: 'Delete this enquiry?', message: 'This cannot be undone.', confirmText: 'Delete', danger: true }))) return;
    try {
      await adminAPI.deleteEnquiry(enquiry._id);
      toast.success('Enquiry deleted');
      refresh();
    } catch (err) {
      toast.error(err);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-12">
      <section>
        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-black">Manage Enquiries</h1>
            <p className="text-gray-500 text-sm">Messages from the Contact page. People don&apos;t need an account to send these.</p>
          </div>
          <div className="relative self-start sm:self-auto">
            <label htmlFor="enquiry-filter" className="sr-only">Show enquiries</label>
            <select
              id="enquiry-filter"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="appearance-none bg-white border border-gray-200 text-black py-2 px-4 pr-8 rounded-lg leading-tight focus:outline-none focus:border-black transition-colors cursor-pointer"
            >
              <option value="open">Open Enquiries ({open.length})</option>
              <option value="all">All Enquiries ({enquiries.length})</option>
            </select>
            <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-gray-700">
              <svg className="fill-current h-4 w-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" aria-hidden="true"><path d="M9.293 12.95l.707.707L15.657 8l-1.414-1.414L10 10.828 5.757 6.586 4.343 8z" /></svg>
            </div>
          </div>
        </div>

        {visible.length === 0 ? (
          <EmptyState emoji="📭" title="No Enquiries" text={filter === 'open' ? 'You are all caught up. New messages from the Contact page will appear here.' : 'Messages from the Contact page will appear here.'} />
        ) : (
          <Card className="overflow-hidden">
            <ul className="divide-y divide-gray-100">
              {visible.map((e) => {
                const wa = whatsappLink(e.phone, `Hi ${e.name}, thanks for your enquiry about Munnar.`);
                return (
                  <li key={e._id} className="p-6 hover:bg-gray-50 transition-colors">
                    <div className="flex flex-col lg:flex-row lg:items-start gap-4 lg:gap-8">
                      <div className="lg:w-60 shrink-0 text-sm">
                        <p className="font-bold text-black">{e.name}</p>
                        <p className="text-xs text-gray-400 mb-2">{formatDateTime(e.createdAt)}</p>
                        <p className="text-xs text-gray-500">
                          <a href={telLink(e.phone)} className="hover:text-black">{formatPhone(e.phone)}</a>
                          {wa && <> · <a href={wa} target="_blank" rel="noopener noreferrer" className="text-green-700 font-semibold hover:underline">WhatsApp</a></>}
                        </p>
                        {e.email && <a href={`mailto:${e.email}`} className="block text-xs text-gray-400 hover:text-black break-all">{e.email}</a>}
                        {(e.travelDate || e.guests) && (
                          <p className="text-xs text-blue-500 font-semibold uppercase tracking-wider mt-2">
                            {[e.travelDate && `Travel ${formatDate(e.travelDate)}`, e.guests && `${e.guests} travellers`].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </div>
                      <p className="flex-1 text-sm text-gray-700 whitespace-pre-wrap break-words">{e.message}</p>
                      <div className="flex flex-wrap lg:flex-col lg:items-stretch gap-2 shrink-0 lg:w-40">
                        <span className={`${PILL} ${STATUS[e.status] || STATUS.closed} self-start lg:self-end`}>{e.status}</span>
                        {e.status === 'new' && <button type="button" onClick={() => setStatus(e, 'contacted')} className={`${BTN} bg-black hover:bg-gray-800`}>Mark Contacted</button>}
                        {e.status !== 'closed' && <button type="button" onClick={() => setStatus(e, 'closed')} className={`${BTN} bg-gray-500 hover:bg-gray-600`}>Close</button>}
                        {e.status === 'closed' && <button type="button" onClick={() => setStatus(e, 'new')} className={`${BTN} bg-gray-500 hover:bg-gray-600`}>Reopen</button>}
                        <button type="button" onClick={() => remove(e)} className={`${BTN} bg-red-800 hover:bg-red-900`}>Delete</button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
        )}
      </section>

      <Subscribers />
    </div>
  );
};

export default AdminEnquiries;
