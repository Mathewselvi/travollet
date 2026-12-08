import { useState } from 'react';
import { adminAPI } from '../../utils/api';
import { messageFrom } from '../../utils/toast';
import useAsync from '../../utils/useAsync';
import { BUTTON, CARD, H2 } from './styles';

const loadStatus = () => adminAPI.getSetupStatus().then((r) => r.data);

const Row = ({ ok, label, children }) => (
  <li className="flex items-start gap-3 py-3 border-b border-gray-100 last:border-0">
    <span
      aria-hidden="true"
      className={`mt-0.5 shrink-0 w-5 h-5 rounded-full grid place-items-center text-xs font-bold ${ok ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}
    >
      {ok ? '✓' : '!'}
    </span>
    <div className="min-w-0">
      <p className="text-sm font-bold text-black">{label}<span className="sr-only">{ok ? ': working' : ': needs setting up'}</span></p>
      <p className="text-sm text-gray-600 break-words">{children}</p>
    </div>
  </li>
);

// Admin → Settings: whether emails and Google sign-in are set up on the server, and a test email.
// These come from the server's environment variables, so they are shown here, not edited.
const AdminSetupStatus = () => {
  const { data, loading, error } = useAsync('setup-status', loadStatus);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState(null);

  const sendTest = async () => {
    setSending(true);
    setResult(null);
    try {
      const { data: answer } = await adminAPI.sendTestEmail();
      setResult({ ok: true, message: answer.message });
    } catch (err) {
      setResult({ ok: false, message: messageFrom(err) });
    } finally {
      setSending(false);
    }
  };

  return (
    <section className={`${CARD} p-6 md:p-8`} aria-labelledby="setup-status">
      <h2 id="setup-status" className={H2}>Emails &amp; Google Sign-in</h2>
      <p className="text-sm text-gray-600 -mt-2 mb-4">
        These are set on the server (server/.env, or the API&apos;s environment variables on Vercel), not on this page.
      </p>
      {loading ? (
        <p className="text-sm text-gray-500" role="status">Checking...</p>
      ) : error || !data ? (
        <p className="text-sm text-gray-600">Could not check. Please refresh the page.</p>
      ) : (
        <>
          <ul>
            <Row ok={data.email} label="Emails">
              {data.email
                ? `Sent from ${data.emailFrom}.`
                : 'Not set up: add SMTP_HOST, SMTP_USER and SMTP_PASS. Until then no emails go out, not even booking requests or password reset links.'}
            </Row>
            <Row ok={data.adminEmails.length > 0} label="Team alerts">
              {data.adminEmails.length
                ? `New booking requests, enquiries and messages go to ${data.adminEmails.join(', ')}, with a copy of every booking email a guest gets.`
                : 'ADMIN_EMAIL is not set, so nobody is told about new booking requests.'}
            </Row>
            <Row ok={Boolean(data.websiteUrl)} label="Links in emails">
              {data.websiteUrl
                ? `Password reset and email confirmation links open ${data.websiteUrl}.`
                : 'CLIENT_URL is not set, so password reset and email confirmation links cannot be made.'}
            </Row>
            <Row ok={data.dailyEmails?.secretSet} label="Daily emails">
              {data.dailyEmails?.secretSet
                ? `Each morning guests get a reminder the day before their trip, guests whose request expired are told, and you get a summary of the day.${data.dailyEmails.lastRunAt ? ` Last run ${new Date(data.dailyEmails.lastRunAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })}.` : ' Not run yet: the first run is tomorrow morning.'}`
                : 'Off: add CRON_SECRET (any long random text) to turn on trip reminders, expired-request emails and your morning summary.'}
            </Row>
            <Row ok={data.googleSignIn} label="Google sign-in">
              {data.googleSignIn
                ? 'On: "Sign in with Google" shows on the sign-in and register pages.'
                : 'Off: add GOOGLE_CLIENT_ID to show "Sign in with Google".'}
            </Row>
          </ul>
          <div className="flex flex-wrap items-center gap-4 pt-6 mt-2 border-t border-gray-100">
            <button type="button" onClick={sendTest} disabled={sending || !data.email} className={BUTTON}>
              {sending ? 'Sending...' : 'Send a Test Email'}
            </button>
            {result && (
              <p role={result.ok ? 'status' : 'alert'} className={`text-sm flex-[1_1_16rem] ${result.ok ? 'text-green-700' : 'text-red-600'}`}>{result.message}</p>
            )}
          </div>
        </>
      )}
    </section>
  );
};

export default AdminSetupStatus;
