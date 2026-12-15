import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/hooks';
import { authAPI } from '../utils/api';
import { toast } from '../utils/toast';
import { isValidPhone, PHONE_HINT } from '../utils/contact';
import usePageMeta from '../utils/usePageMeta';
import PasswordInput from '../components/common/PasswordInput';

const MIN_PASSWORD = 8;
const labelClass = 'block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2';
const inputClass = 'w-full px-4 py-3 bg-white border border-gray-300 text-black rounded-lg focus:outline-none focus:border-black focus:ring-1 focus:ring-black transition-colors';
const cardClass = 'bg-white rounded-3xl p-6 md:p-8 shadow-sm border border-gray-100';

const ProfilePage = () => {
  usePageMeta('My profile');
  const { user, updateUser, changePassword, logout } = useAuth();
  const [details, setDetails] = useState({ name: user?.name || '', phone: user?.phone || '' });
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [saving, setSaving] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [sendingLink, setSendingLink] = useState(false);

  const saveDetails = async (event) => {
    event.preventDefault();
    if (details.phone && !isValidPhone(details.phone)) {
      toast.error(`Please enter a valid phone number: ${PHONE_HINT}.`);
      return;
    }
    setSaving(true);
    try {
      const { data } = await authAPI.updateProfile(details);
      updateUser(data.user);
      setDetails({ name: data.user.name, phone: data.user.phone });
      toast.success('Profile saved');
    } catch (error) {
      toast.error(error);
    } finally {
      setSaving(false);
    }
  };

  const savePassword = async (event) => {
    event.preventDefault();
    if (passwords.newPassword.length < MIN_PASSWORD) return toast.error(`New password must be at least ${MIN_PASSWORD} characters.`);
    if (passwords.newPassword !== passwords.confirm) return toast.error('The new passwords do not match.');
    setSavingPassword(true);
    const result = await changePassword({ currentPassword: passwords.currentPassword, newPassword: passwords.newPassword });
    setSavingPassword(false);
    if (!result.success) return toast.error(result.error);
    setPasswords({ currentPassword: '', newPassword: '', confirm: '' });
    toast.success(result.data.message);
    return undefined;
  };

  const resendLink = async () => {
    setSendingLink(true);
    try {
      const { data } = await authAPI.resendVerification();
      toast.success(data.message);
    } catch (error) {
      toast.error(error);
    } finally {
      setSendingLink(false);
    }
  };

  if (!user) return null;

  return (
    <div className="min-h-screen bg-gray-50 pt-32 pb-20 px-6">
      <div className="max-w-3xl mx-auto">
        <div className="flex flex-col md:flex-row justify-between md:items-end gap-6 mb-12 border-b border-gray-200 pb-8">
          <div>
            <p className="text-gray-500 uppercase tracking-widest text-sm mb-2">My Profile</p>
            <h1 className="text-4xl md:text-5xl font-serif font-bold text-black break-words">{user.name}</h1>
          </div>
          {user.role === 'admin'
            ? <Link to="/admin/account" className="btn-unified self-start md:self-auto">Admin Panel</Link>
            : <Link to="/dashboard" className="btn-unified self-start md:self-auto">My Dashboard</Link>}
        </div>

        <div className="space-y-8">
          <section className={cardClass}>
            <h2 className="text-2xl font-serif font-bold text-black mb-6">Your Details</h2>
            <form onSubmit={saveDetails} className="space-y-6">
              <div>
                <label htmlFor="profile-name" className={labelClass}>Full Name</label>
                <input id="profile-name" value={details.name} onChange={(e) => setDetails((d) => ({ ...d, name: e.target.value }))} className={inputClass} required maxLength={80} autoComplete="name" />
              </div>
              <div>
                <label htmlFor="profile-phone" className={labelClass}>Phone (WhatsApp)</label>
                <input id="profile-phone" type="tel" value={details.phone} onChange={(e) => setDetails((d) => ({ ...d, phone: e.target.value }))} className={inputClass} autoComplete="tel" placeholder="98470 12345" aria-describedby="profile-phone-hint" />
                <p id="profile-phone-hint" className="mt-1 text-xs text-gray-500">Needed to confirm bookings. {PHONE_HINT}.</p>
              </div>
              <div>
                <p className={labelClass}>Email</p>
                <p className="text-black break-all">{user.email}</p>
                {user.emailVerified ? (
                  <p className="text-sm text-green-700 mt-1">Confirmed</p>
                ) : (
                  <p className="text-sm text-amber-700 mt-1">
                    Not confirmed yet.{' '}
                    <button type="button" onClick={resendLink} disabled={sendingLink} className="inline-block py-2 -my-2 underline font-semibold">{sendingLink ? 'Sending…' : 'Send the link again'}</button>
                  </p>
                )}
              </div>
              <button type="submit" className="btn-unified disabled:opacity-50" disabled={saving}>{saving ? 'Saving...' : 'Save Details'}</button>
            </form>
          </section>

          <section className={cardClass}>
            <h2 className="text-2xl font-serif font-bold text-black mb-2">{user.hasPassword ? 'Change Password' : 'Add a Password'}</h2>
            <p className="text-sm text-gray-500 mb-6">
              {user.hasPassword
                ? 'You will stay signed in here and be signed out on other devices.'
                : 'You sign in with Google. Add a password if you also want to sign in with your email.'}
            </p>
            <form onSubmit={savePassword} className="space-y-6">
              {user.hasPassword && (
                <div>
                  <label htmlFor="current-password" className={labelClass}>Current Password</label>
                  <PasswordInput id="current-password" value={passwords.currentPassword} onChange={(e) => setPasswords((p) => ({ ...p, currentPassword: e.target.value }))} className={inputClass} required autoComplete="current-password" />
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div>
                  <label htmlFor="new-password" className={labelClass}>New Password</label>
                  <PasswordInput id="new-password" value={passwords.newPassword} onChange={(e) => setPasswords((p) => ({ ...p, newPassword: e.target.value }))} className={inputClass} required minLength={MIN_PASSWORD} autoComplete="new-password" />
                </div>
                <div>
                  <label htmlFor="confirm-new-password" className={labelClass}>Confirm New Password</label>
                  <PasswordInput id="confirm-new-password" value={passwords.confirm} onChange={(e) => setPasswords((p) => ({ ...p, confirm: e.target.value }))} className={inputClass} required minLength={MIN_PASSWORD} autoComplete="new-password" />
                </div>
              </div>
              <button type="submit" className="btn-unified disabled:opacity-50" disabled={savingPassword}>{savingPassword ? 'Saving...' : 'Save Password'}</button>
            </form>
          </section>

          <section className={`${cardClass} flex flex-wrap items-center justify-between gap-4`}>
            <p className="text-sm text-gray-600">Want your account deleted? <Link to="/contact" className="underline hover:text-black">Contact us</Link> and we&apos;ll remove it.</p>
            <button type="button" onClick={logout} className="btn-unified">Logout</button>
          </section>
        </div>
      </div>
    </div>
  );
};

export default ProfilePage;
