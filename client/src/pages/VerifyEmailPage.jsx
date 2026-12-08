import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../context/hooks';
import AuthLayout, { AuthError, AuthHeading, AuthNotice } from '../components/AuthLayout';
import { authAPI } from '../utils/api';
import { messageFrom } from '../utils/toast';
import usePageMeta from '../utils/usePageMeta';

// The link can only be used once, so share one request per token (React may run effects twice).
const requests = new Map();
const verifyOnce = (token) => {
  if (!requests.has(token)) requests.set(token, authAPI.verifyEmail(token));
  return requests.get(token);
};

const VerifyEmailPage = () => {
  usePageMeta('Confirm your email');
  const { token } = useParams();
  const { user, isAuthenticated, updateUser } = useAuth();
  const [result, setResult] = useState(null);

  useEffect(() => {
    let active = true;
    verifyOnce(token)
      .then(({ data }) => active && setResult({ ok: true, message: data.message }))
      .catch((error) => active && setResult({ ok: false, message: messageFrom(error) }));
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (result?.ok && user && !user.emailVerified) updateUser({ ...user, emailVerified: true });
  }, [result, user, updateUser]);

  const next = result?.ok
    ? { to: isAuthenticated ? '/dashboard' : '/login', label: isAuthenticated ? 'Go to My Trips' : 'Sign In' }
    : { to: isAuthenticated ? '/profile' : '/login', label: isAuthenticated ? 'Go to My Profile' : 'Sign In' };

  return (
    <AuthLayout
      imageKey="register_hero_bg"
      fallbackImage="https://images.unsplash.com/photo-1571003123894-1f0594d2b5d9?auto=format&fit=crop&w=1500&q=80"
      variant="bottom"
      heading={<>Welcome <br />Aboard</>}
      text="One quick step to keep your account and bookings secure."
    >
      {!result ? (
        <div className="text-xl font-light tracking-widest text-gray-500 animate-pulse" role="status">CONFIRMING YOUR EMAIL...</div>
      ) : (
        <>
          <AuthHeading title={result.ok ? 'Email Confirmed' : 'Link Not Valid'} />
          {result.ok ? <AuthNotice>{result.message}</AuthNotice> : <AuthError>{result.message}</AuthError>}
          <Link to={next.to} className="w-full btn-unified text-center">{next.label}</Link>
        </>
      )}
    </AuthLayout>
  );
};

export default VerifyEmailPage;
