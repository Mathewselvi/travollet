import { useState } from 'react';
import { Link } from 'react-router-dom';
import AuthLayout, { AuthButton, AuthField, AuthFooter, AuthHeading, AuthNotice } from '../components/AuthLayout';
import { authAPI } from '../utils/api';
import { toast } from '../utils/toast';
import usePageMeta from '../utils/usePageMeta';

const ForgotPasswordPage = () => {
  usePageMeta('Reset your password');
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    setSending(true);
    try {
      const { data } = await authAPI.forgotPassword(email);
      setMessage(data.message);
    } catch (error) {
      toast.error(error);
    } finally {
      setSending(false);
    }
  };

  return (
    <AuthLayout
      imageKey="login_hero_bg"
      fallbackImage="https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?auto=format&fit=crop&w=1500&q=80"
      heading="Locked Out?"
      text="It happens. We'll email you a link to choose a new password."
    >
      <AuthHeading title="Reset Password" subtitle="Enter the email you signed up with and we'll send you a reset link." />
      {message ? (
        <>
          <AuthNotice>{message}</AuthNotice>
          <p className="text-sm text-gray-600 mb-8">Can&apos;t find it? Check your spam folder, or try again in a few minutes.</p>
          <Link to="/login" className="w-full btn-unified text-center">Back to Sign In</Link>
        </>
      ) : (
        <>
          <form onSubmit={submit} className="space-y-6">
            <AuthField id="email" label="Email Address" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
            <AuthButton disabled={sending}>{sending ? 'Sending...' : 'Email Me a Reset Link'}</AuthButton>
          </form>
          <AuthFooter>
            Remembered it? <Link to="/login" className="inline-block py-2 -my-2 font-semibold text-black hover:underline">Back to Sign In</Link>
          </AuthFooter>
        </>
      )}
    </AuthLayout>
  );
};

export default ForgotPasswordPage;
