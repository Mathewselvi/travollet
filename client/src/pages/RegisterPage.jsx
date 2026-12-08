import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/hooks';
import AuthLayout, { AuthButton, AuthError, AuthField, AuthFooter, AuthHeading } from '../components/AuthLayout';
import GoogleLoginButton from '../components/GoogleLoginButton';
import { returnPath } from '../utils/authRedirect';
import { isValidPhone, PHONE_HINT } from '../utils/contact';
import { toast } from '../utils/toast';
import usePageMeta from '../utils/usePageMeta';

const MIN_PASSWORD = 8;

const RegisterPage = () => {
  usePageMeta('Create an account');
  const { register, isAuthenticated, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  // Coming from a request sent without an account: start with the email they gave.
  const [form, setForm] = useState(() => ({
    name: '', email: typeof location.state?.email === 'string' ? location.state.email : '', phone: '', password: '', confirmPassword: ''
  }));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isAuthenticated) navigate(returnPath(location, user), { replace: true });
  }, [isAuthenticated, user, navigate, location]);

  const update = (event) => setForm((prev) => ({ ...prev, [event.target.name]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (!isValidPhone(form.phone)) return setError(`Please enter a valid phone number: ${PHONE_HINT}.`);
    if (form.password.length < MIN_PASSWORD) return setError(`Password must be at least ${MIN_PASSWORD} characters.`);
    if (form.password !== form.confirmPassword) return setError('Passwords do not match.');

    setSubmitting(true);
    const { confirmPassword: _unused, ...data } = form;
    const result = await register(data);
    setSubmitting(false);
    if (result.success) toast.success('Account created! We sent you an email to confirm your address.');
    else setError(result.error);
    return undefined;
  };

  return (
    <AuthLayout
      imageKey="register_hero_bg"
      fallbackImage="https://images.unsplash.com/photo-1571003123894-1f0594d2b5d9?auto=format&fit=crop&w=1500&q=80"
      variant="bottom"
      heading={<>Start Your <br />Journey</>}
      text="Join our exclusive community of travelers and unlock a world of premium experiences."
    >
      <AuthHeading title="Create Account" subtitle="Sign up to get started with Travollet" />
      <AuthError>{error}</AuthError>
      <GoogleLoginButton text="signup_with" divider="Or register with email" />

      <form onSubmit={submit} className="space-y-5">
        <AuthField tight id="name" label="Full Name" name="name" value={form.name} onChange={update} autoComplete="name" maxLength={80} required />
        <AuthField tight id="email" label="Email Address" type="email" name="email" value={form.email} onChange={update} autoComplete="email" required />
        <AuthField
          tight
          id="phone"
          label="Phone Number"
          type="tel"
          name="phone"
          value={form.phone}
          onChange={update}
          autoComplete="tel"
          placeholder="98470 12345"
          hint={`For WhatsApp updates on your bookings. ${PHONE_HINT}.`}
          required
        />
        <AuthField
          tight
          id="password"
          label="Password"
          type="password"
          name="password"
          value={form.password}
          onChange={update}
          autoComplete="new-password"
          minLength={MIN_PASSWORD}
          hint={`At least ${MIN_PASSWORD} characters.`}
          required
        />
        <AuthField
          tight
          id="confirmPassword"
          label="Confirm Password"
          type="password"
          name="confirmPassword"
          value={form.confirmPassword}
          onChange={update}
          autoComplete="new-password"
          minLength={MIN_PASSWORD}
          required
        />
        <p className="text-xs text-gray-500">
          By creating an account you agree to our <Link to="/terms" className="underline hover:text-black">terms</Link> and{' '}
          <Link to="/privacy" className="underline hover:text-black">privacy policy</Link>.
        </p>
        <AuthButton disabled={submitting}>{submitting ? 'Creating Account...' : 'Create Account'}</AuthButton>
      </form>

      <AuthFooter>
        Already have an account?{' '}
        <Link to="/login" state={location.state} className="font-semibold text-black hover:underline">Login here</Link>
      </AuthFooter>
    </AuthLayout>
  );
};

export default RegisterPage;
