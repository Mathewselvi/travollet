import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/hooks';
import AuthLayout, { AuthButton, AuthError, AuthField, AuthHeading } from '../components/AuthLayout';
import { toast } from '../utils/toast';
import { homePath } from '../utils/authRedirect';
import usePageMeta from '../utils/usePageMeta';

const MIN_PASSWORD = 8;

const ResetPasswordPage = () => {
  usePageMeta('Choose a new password');
  const { token } = useParams();
  // Owners we invite get this link to set their first password.
  const welcomeOwner = useSearchParams()[0].get('welcome') === 'owner';
  const { resetPassword } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (password.length < MIN_PASSWORD) return setError(`Password must be at least ${MIN_PASSWORD} characters.`);
    if (password !== confirm) return setError('Passwords do not match.');
    setSaving(true);
    const result = await resetPassword(token, password);
    setSaving(false);
    if (!result.success) return setError(result.error);
    toast.success(welcomeOwner ? 'Password saved. Welcome to your owner portal!' : 'Password changed. You are now signed in.');
    navigate(homePath(result.data.user), { replace: true });
    return undefined;
  };

  return (
    <AuthLayout
      imageKey="login_hero_bg"
      fallbackImage="https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?auto=format&fit=crop&w=1500&q=80"
      heading={welcomeOwner ? 'Welcome to Travollet' : 'Almost Done'}
      text={welcomeOwner
        ? 'Choose a password for your owner portal: keep your calendar up to date and answer our requests in a tap.'
        : "Choose a new password. You'll be signed in straight away and signed out everywhere else."}
    >
      <AuthHeading title={welcomeOwner ? 'Choose Your Password' : 'Choose a New Password'} subtitle={`At least ${MIN_PASSWORD} characters.`} />
      {error && (
        <AuthError>
          {error}
          {error.includes('expired') && <> <Link to="/forgot-password" className="underline font-semibold">Get a new link</Link></>}
        </AuthError>
      )}
      <form onSubmit={submit} className="space-y-6">
        <AuthField
          id="new-password"
          label="New Password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          minLength={MIN_PASSWORD}
          required
        />
        <AuthField
          id="confirm-password"
          label="Confirm New Password"
          type="password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          autoComplete="new-password"
          minLength={MIN_PASSWORD}
          required
        />
        <AuthButton disabled={saving}>{saving ? 'Saving...' : 'Save New Password'}</AuthButton>
      </form>
    </AuthLayout>
  );
};

export default ResetPasswordPage;
