import { useState } from 'react';
import { useSettings } from '../../context/hooks';
import PageLoader from '../ui/PageLoader';
import AdminSetupStatus from './AdminSetupStatus';
import { adminAPI } from '../../utils/api';
import { toast } from '../../utils/toast';
import useAsync from '../../utils/useAsync';
import { BUTTON, CARD, H2, INPUT, LABEL } from './styles';

const loadSettings = () => adminAPI.getSettings().then((r) => r.data);

const SECTIONS = [
  {
    title: 'Contact Details',
    fields: [
      { name: 'businessName', label: 'Business name', placeholder: 'Travollet' },
      { name: 'email', label: 'Email', type: 'email', placeholder: 'hello@yourdomain.com' },
      { name: 'phone', label: 'Phone number', type: 'tel', placeholder: '98470 12345', hint: 'Shown on the website for calls.' },
      { name: 'whatsappNumber', label: 'WhatsApp number', type: 'tel', placeholder: '98470 12345', hint: 'Turns on the WhatsApp buttons across the site.' },
      { name: 'address', label: 'Address', placeholder: 'Office address in Munnar', full: true },
      { name: 'mapUrl', label: 'Google Maps link', type: 'url', placeholder: 'https://maps.app.goo.gl/...', full: true }
    ]
  },
  {
    title: 'Social & Reviews',
    fields: [
      { name: 'instagramUrl', label: 'Instagram link', type: 'url', placeholder: 'https://instagram.com/...' },
      { name: 'facebookUrl', label: 'Facebook link', type: 'url', placeholder: 'https://facebook.com/...' },
      { name: 'googleReviewUrl', label: 'Google review link', type: 'url', placeholder: 'https://g.page/r/.../review', hint: 'Sent to customers after their trip is marked completed.', full: true },
      { name: 'googleRating', label: 'Your Google rating', type: 'number', step: '0.1', min: 0, max: 5, placeholder: 'e.g. 4.8', hint: 'Shown on the website next to the Google link. Leave empty to hide it.' },
      { name: 'googleReviewCount', label: 'Number of Google reviews', type: 'number', step: '1', min: 0, placeholder: 'e.g. 126' }
    ]
  }
];

const SettingsForm = ({ initial }) => {
  const { refreshSettings } = useSettings();
  const [values, setValues] = useState(initial);
  const [saving, setSaving] = useState(false);
  const set = (name, value) => setValues((prev) => ({ ...prev, [name]: value }));

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      await adminAPI.saveSettings({
        ...values,
        requestHoldHours: Number(values.requestHoldHours),
        advancePercent: Number(values.advancePercent ?? 30),
        googleRating: values.googleRating === '' || values.googleRating === null || values.googleRating === undefined ? null : Number(values.googleRating),
        googleReviewCount: values.googleReviewCount === '' || values.googleReviewCount === null || values.googleReviewCount === undefined ? null : Number(values.googleReviewCount),
        autoAskOwners: Boolean(values.autoAskOwners)
      });
      await refreshSettings();
      toast.success('Settings saved. The website now shows your details.');
    } catch (error) {
      toast.error(error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="p-6 md:p-8 space-y-8">
      {SECTIONS.map((section) => (
        <div key={section.title}>
          <h2 className={H2}>{section.title}</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {section.fields.map((f) => (
              <div key={f.name} className={f.full ? 'md:col-span-2' : ''}>
                <label htmlFor={`setting-${f.name}`} className={LABEL}>{f.label}</label>
                <input id={`setting-${f.name}`} type={f.type || 'text'} step={f.step} min={f.min} max={f.max} className={INPUT} value={values[f.name] ?? ''} placeholder={f.placeholder} onChange={(e) => set(f.name, e.target.value)} />
                {f.hint && <p className="mt-1 text-xs text-gray-400">{f.hint}</p>}
              </div>
            ))}
          </div>
        </div>
      ))}

      <div>
        <h2 className={H2}>About Page</h2>
        <label htmlFor="setting-aboutText" className={LABEL}>About us</label>
        <textarea
          id="setting-aboutText"
          rows={6}
          className={INPUT}
          value={values.aboutText || ''}
          onChange={(e) => set('aboutText', e.target.value)}
          placeholder="Who you are and why travellers should book with you. Leave empty to use the default text."
        />
      </div>

      <div>
        <h2 className={H2}>Booking Requests</h2>
        <div className="max-w-xs">
          <label htmlFor="setting-hold" className={LABEL}>Hold requests for (hours)</label>
          <input id="setting-hold" type="number" min="1" max="336" className={INPUT} value={values.requestHoldHours ?? 48} onChange={(e) => set('requestHoldHours', e.target.value)} />
        </div>
        <p className="mt-1 text-xs text-gray-400">A new request keeps the rooms reserved this long while you confirm it.</p>

        <div className="max-w-xs mt-6">
          <label htmlFor="setting-advance" className={LABEL}>Advance to confirm (%)</label>
          <input id="setting-advance" type="number" min="0" max="100" step="1" className={INPUT} value={values.advancePercent ?? 30} onChange={(e) => set('advancePercent', e.target.value)} />
        </div>
        <p className="mt-1 text-xs text-gray-400">
          Guests see this before they request and pay it to you directly (UPI or cash) once you confirm, rounded up to the next ₹100. Nothing
          is paid on the website. Keep it at or above your margin, so your commission is safe even if a guest pays the rest at the property.
        </p>

        <label className="flex items-start gap-3 cursor-pointer mt-6">
          <input type="checkbox" className="h-5 w-5 mt-0.5 rounded border-gray-300 shrink-0" checked={Boolean(values.autoAskOwners)} onChange={(e) => set('autoAskOwners', e.target.checked)} />
          <span>
            <span className="text-gray-900 font-bold block text-sm">Ask owners and bike agencies straight away</span>
            <span className="text-gray-500 text-sm">
              New requests are emailed to the stay&apos;s owner or the bike&apos;s agency (if they have a login) with Yes / No buttons. Guests&apos; phone
              numbers, emails and your prices are never included. Leave off to ask them yourself from each booking.
            </span>
          </span>
        </label>
      </div>

      <div className="flex justify-end pt-6 border-t border-gray-100">
        <button type="submit" disabled={saving} className={BUTTON}>
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </div>
    </form>
  );
};

const AdminSettings = () => {
  const { data, loading, error } = useAsync('settings', loadSettings);
  return (
    <div className="max-w-3xl mx-auto md:py-4">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900">Site Settings</h1>
        <p className="mt-2 text-sm text-gray-600">Your contact details appear in the header, footer, contact page, WhatsApp buttons and emails.</p>
      </div>
      {loading ? <PageLoader fullScreen={false} /> : error ? (
        <p className="text-gray-600">Could not load settings. Please refresh the page.</p>
      ) : (
        <div className={CARD}>
          <SettingsForm initial={data} />
        </div>
      )}
      <div className="mt-8">
        <AdminSetupStatus />
      </div>
    </div>
  );
};

export default AdminSettings;
