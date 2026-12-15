import { useState } from 'react';
import { useAuth } from '../../context/hooks';
import { authAPI } from '../../utils/api';
import { toast } from '../../utils/toast';
import { BUTTON, CARD, H2, INPUT, LABEL } from './styles';
import PasswordInput from '../common/PasswordInput';

const MIN_PASSWORD = 8;
const EMPTY = { currentPassword: '', newPassword: '', confirm: '' };

// The signed-in admin's own account: name, how they sign in, and their password.
const AdminAccount = () => {
  const { user, updateUser, changePassword } = useAuth();
  const [name, setName] = useState(user?.name || '');
  const [savingName, setSavingName] = useState(false);
  const [passwords, setPasswords] = useState(EMPTY);
  const [savingPassword, setSavingPassword] = useState(false);
  const [sendingLink, setSendingLink] = useState(false);

  if (!user) return null;
  const setField = (field) => (event) => setPasswords((prev) => ({ ...prev, [field]: event.target.value }));
  const methods = [user.googleLinked && 'Google', user.hasPassword && 'email and password'].filter(Boolean);

  const saveName = async (event) => {
    event.preventDefault();
    setSavingName(true);
    try {
      const { data } = await authAPI.updateProfile({ name });
      updateUser(data.user);
      setName(data.user.name);
      toast.success('Name saved');
    } catch (error) {
      toast.error(error);
    } finally {
      setSavingName(false);
    }
  };

  const savePassword = async (event) => {
    event.preventDefault();
    if (passwords.newPassword.length < MIN_PASSWORD) return toast.error(`The new password must be at least ${MIN_PASSWORD} characters.`);
    if (passwords.newPassword !== passwords.confirm) return toast.error('The new passwords do not match.');
    setSavingPassword(true);
    const result = await changePassword({ currentPassword: passwords.currentPassword, newPassword: passwords.newPassword });
    setSavingPassword(false);
    if (!result.success) return toast.error(result.error);
    setPasswords(EMPTY);
    toast.success(user.hasPassword
      ? 'Password changed. Other devices have been signed out.'
      : 'Password added. You can now also sign in with your email and this password.');
    return undefined;
  };

  // For an admin who signed in with Google and no longer knows the old password.
  const emailResetLink = async () => {
    setSendingLink(true);
    try {
      const { data } = await authAPI.forgotPassword(user.email);
      toast.success(data.message);
    } catch (error) {
      toast.error(error);
    } finally {
      setSendingLink(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto md:py-4">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900">My Account</h1>
        <p className="mt-2 text-sm text-gray-600">Your name, how you sign in, and your password.</p>
      </div>

      <div className="space-y-8">
        <section className={`${CARD} p-6 md:p-8`} aria-labelledby="account-details">
          <h2 id="account-details" className={H2}>Your Details</h2>
          <form onSubmit={saveName} className="space-y-6">
            <div>
              <label htmlFor="account-name" className={LABEL}>Name</label>
              <input id="account-name" className={INPUT} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" required />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <p className={LABEL}>Email</p>
                <p className="text-black break-all">{user.email}</p>
                <p className={`text-sm mt-1 ${user.emailVerified ? 'text-green-700' : 'text-amber-700'}`}>{user.emailVerified ? 'Confirmed' : 'Not confirmed yet'}</p>
              </div>
              <div>
                <p className={LABEL}>Signs in with</p>
                <p className="text-black">{methods.length ? methods.join(' or ') : 'Email and password'}</p>
              </div>
            </div>
            <div className="flex justify-end pt-6 border-t border-gray-100">
              <button type="submit" disabled={savingName} className={BUTTON}>{savingName ? 'Saving...' : 'Save Name'}</button>
            </div>
          </form>
        </section>

        <section className={`${CARD} p-6 md:p-8`} aria-labelledby="account-password">
          <h2 id="account-password" className={H2}>{user.hasPassword ? 'Change Password' : 'Add a Password'}</h2>
          <p className="text-sm text-gray-600 -mt-2 mb-6">
            {user.hasPassword
              ? 'You stay signed in here; other devices are signed out.'
              : 'You sign in with Google. Add a password if you also want to sign in with your email address.'}
          </p>
          <form onSubmit={savePassword} className="space-y-6">
            {user.hasPassword && (
              <div>
                <label htmlFor="account-current-password" className={LABEL}>Current password</label>
                <PasswordInput id="account-current-password" className={INPUT} value={passwords.currentPassword} onChange={setField('currentPassword')} autoComplete="current-password" required />
                <p className="mt-1 text-xs text-gray-400">
                  Forgot it?{' '}
                  <button type="button" onClick={emailResetLink} disabled={sendingLink} className="inline-block py-2 -my-2 underline hover:text-black disabled:opacity-50">
                    {sendingLink ? 'Sending...' : 'Email me a reset link'}
                  </button>
                </p>
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label htmlFor="account-new-password" className={LABEL}>New password</label>
                <PasswordInput id="account-new-password" className={INPUT} value={passwords.newPassword} onChange={setField('newPassword')} minLength={MIN_PASSWORD} autoComplete="new-password" required aria-describedby="account-new-password-hint" />
                <p id="account-new-password-hint" className="mt-1 text-xs text-gray-400">At least {MIN_PASSWORD} characters.</p>
              </div>
              <div>
                <label htmlFor="account-confirm-password" className={LABEL}>Confirm new password</label>
                <PasswordInput id="account-confirm-password" className={INPUT} value={passwords.confirm} onChange={setField('confirm')} minLength={MIN_PASSWORD} autoComplete="new-password" required />
              </div>
            </div>
            <div className="flex justify-end pt-6 border-t border-gray-100">
              <button type="submit" disabled={savingPassword} className={BUTTON}>
                {savingPassword ? 'Saving...' : user.hasPassword ? 'Change Password' : 'Add Password'}
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
};

export default AdminAccount;
