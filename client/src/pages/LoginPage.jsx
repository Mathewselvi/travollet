import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/hooks';
import AuthLayout, { AuthButton, AuthError, AuthField, AuthFooter, AuthHeading } from '../components/AuthLayout';
import GoogleLoginButton from '../components/GoogleLoginButton';
import { returnPath } from '../utils/authRedirect';
import usePageMeta from '../utils/usePageMeta';

const LoginPage = () => {
  usePageMeta('Sign in');
  const { login, isAuthenticated, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isAuthenticated) navigate(returnPath(location, user), { replace: true });
  }, [isAuthenticated, user, navigate, location]);

  const update = (event) => setForm((prev) => ({ ...prev, [event.target.name]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    const result = await login(form);
    setSubmitting(false);
    if (!result.success) setError(result.error);
  };

  return (
    <AuthLayout
      imageKey="login_hero_bg"
      fallbackImage="https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?auto=format&fit=crop&w=1500&q=80"
      heading="Welcome Back"
      text="Sign in to see your Munnar trip requests and booking updates."
    >
      <AuthHeading title="Sign In" subtitle="See your requests, booking updates and trip details" />
      <AuthError>{error}</AuthError>
      <GoogleLoginButton text="signin_with" divider="Or continue with email" />

      <form onSubmit={submit} className="space-y-6">
        <AuthField id="email" label="Email Address" type="email" name="email" value={form.email} onChange={update} autoComplete="email" required />
        <AuthField
          id="password"
          label="Password"
          aside={<Link to="/forgot-password" className="inline-block py-2 -my-2 text-sm text-gray-500 hover:text-black">Forgot password?</Link>}
          type="password"
          name="password"
          value={form.password}
          onChange={update}
          autoComplete="current-password"
          required
        />
        <AuthButton disabled={submitting}>{submitting ? 'Signing In...' : 'Sign In'}</AuthButton>
      </form>

      <AuthFooter>
        Don&apos;t have an account?{' '}
        <Link to="/register" state={location.state} className="font-semibold text-black hover:underline">Register here</Link>
      </AuthFooter>
    </AuthLayout>
  );
};

export default LoginPage;
