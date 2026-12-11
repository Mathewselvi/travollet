import { useState } from 'react';
import { Link } from 'react-router-dom';
import CalendarModal from './CalendarModal';
import PageLoader from '../ui/PageLoader';
import VehicleBoard from '../common/VehicleBoard';
import VehicleCalendarEditor from '../common/VehicleCalendarEditor';
import { adminAPI, catalogAPI } from '../../utils/api';
import { confirmDialog } from '../../utils/confirm';
import { formatPhone, telLink, whatsappLink } from '../../utils/contact';
import { daysSince, formatMoney, plural, timeAgo, vehicleTypeLabel } from '../../utils/format';
import { toast } from '../../utils/toast';
import useAsync from '../../utils/useAsync';
import { INPUT, LABEL } from './styles';

const loadAgencies = () => adminAPI.getAgencies().then((r) => r.data);
const loadVehicles = () => catalogAPI.list('transportation').then((r) => r.data);

const Card = ({ children, className = '' }) => <div className={`bg-white rounded-xl shadow-sm border border-gray-100 ${className}`}>{children}</div>;
const BTN = 'px-3 py-1.5 text-xs font-bold uppercase tracking-wider rounded transition-colors';
const SMALL = 'text-xs font-bold text-gray-400 uppercase tracking-wider mb-2';

// Add a rental agency (with a login for its panel) or change it.
const AgencyForm = ({ agency, vehicles, onClose, onSaved }) => {
  const [form, setForm] = useState({
    name: agency?.name || '',
    contactName: agency?.contactName || '',
    phone: agency?.phone || '',
    whatsapp: agency?.whatsapp || '',
    location: agency?.location || '',
    payoutDetails: agency?.payoutDetails || '',
    notes: agency?.notes || '',
    email: ''
  });
  const [chosen, setChosen] = useState(() => (agency?.vehicles || []).map((v) => v._id));
  const [saving, setSaving] = useState(false);
  const set = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const body = { ...form, vehicles: chosen };
      const { data } = agency ? await adminAPI.updateAgency(agency._id, body) : await adminAPI.createAgency(body);
      toast.success(data.message);
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] overflow-y-auto bg-black/50" data-lenis-prevent>
      <div className="flex min-h-full items-center justify-center p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        <form onSubmit={submit} className="bg-white rounded-xl shadow-2xl w-full max-w-xl relative my-8" role="dialog" aria-modal="true" aria-labelledby="agency-form-title">
          <div className="p-6 border-b border-gray-100 flex justify-between items-center">
            <h2 id="agency-form-title" className="text-xl font-bold text-black">{agency ? 'Edit Agency' : 'Add a Bike Agency'}</h2>
            <button type="button" onClick={onClose} className="text-gray-400 hover:text-black text-xl" aria-label="Close">&times;</button>
          </div>
          <div className="p-6 space-y-5">
            <div className="grid sm:grid-cols-2 gap-5">
              <div className="sm:col-span-2">
                <label htmlFor="agency-name" className={LABEL}>Agency Name *</label>
                <input id="agency-name" className={INPUT} value={form.name} onChange={set('name')} required maxLength={80} placeholder="e.g. Hill Riders Munnar" />
              </div>
              <div>
                <label htmlFor="agency-contact" className={LABEL}>Owner&apos;s Name</label>
                <input id="agency-contact" className={INPUT} value={form.contactName} onChange={set('contactName')} maxLength={80} />
              </div>
              <div>
                <label htmlFor="agency-location" className={LABEL}>Where They Are</label>
                <input id="agency-location" className={INPUT} value={form.location} onChange={set('location')} maxLength={200} placeholder="e.g. Near Munnar bus stand" />
              </div>
              <div>
                <label htmlFor="agency-phone" className={LABEL}>Phone</label>
                <input id="agency-phone" type="tel" className={INPUT} value={form.phone} onChange={set('phone')} />
              </div>
              <div>
                <label htmlFor="agency-whatsapp" className={LABEL}>WhatsApp</label>
                <input id="agency-whatsapp" type="tel" className={INPUT} value={form.whatsapp} onChange={set('whatsapp')} placeholder="If different from the phone" />
              </div>
              {!agency && (
                <div className="sm:col-span-2">
                  <label htmlFor="agency-email" className={LABEL}>Email for Their Panel</label>
                  <input id="agency-email" type="email" className={INPUT} value={form.email} onChange={set('email')} maxLength={120} />
                  <p className="mt-1 text-xs text-gray-400">They get an email with a link to choose a password. Leave empty to update their bikes yourself.</p>
                </div>
              )}
              <div className="sm:col-span-2">
                <label htmlFor="agency-payout" className={LABEL}>How You Pay Them</label>
                <input id="agency-payout" className={INPUT} value={form.payoutDetails} onChange={set('payoutDetails')} maxLength={300} placeholder="e.g. UPI id, or cash every Sunday" />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="agency-notes" className={LABEL}>Your Notes</label>
                <textarea id="agency-notes" rows={2} className={INPUT} value={form.notes} onChange={set('notes')} maxLength={1000} />
              </div>
            </div>
            <fieldset>
              <legend className={LABEL}>Bikes from this agency</legend>
              {vehicles.length === 0 ? <p className="text-sm text-gray-500">Add bikes in Transport first, then tick them here.</p> : (
                <div className="max-h-56 overflow-y-auto border border-gray-200 rounded-lg p-3 space-y-2 bg-gray-50" data-lenis-prevent>
                  {vehicles.map((v) => {
                    const other = v.agency && v.agency._id !== agency?._id ? v.agency.name : '';
                    return (
                      <label key={v._id} className="flex items-center gap-2 text-sm cursor-pointer text-black">
                        <input type="checkbox" className="w-4 h-4 shrink-0" checked={chosen.includes(v._id)} onChange={(e) => setChosen(e.target.checked ? [...chosen, v._id] : chosen.filter((id) => id !== v._id))} />
                        <span>{v.name} <span className="text-gray-500">({vehicleTypeLabel(v.type)}, {v.totalQuantity || 1}){other ? ` · now with ${other}` : ''}</span></span>
                      </label>
                    );
                  })}
                </div>
              )}
            </fieldset>
            <p className="text-xs text-gray-500 bg-gray-50 rounded-lg p-3">
              Only you see the agency. Guests never see who the bikes come from, and the agency never sees guests&apos; phone numbers, emails or your selling price: only what you pay them.
            </p>
          </div>
          <div className="p-6 border-t border-gray-100 flex justify-end gap-3">
            <button type="button" onClick={onClose} className="px-5 py-2 border border-gray-300 rounded-lg text-black font-medium hover:bg-gray-50">Cancel</button>
            <button type="submit" disabled={saving} className="px-6 py-2 bg-black text-white rounded-lg font-bold hover:bg-gold hover:text-black transition-colors disabled:opacity-50">
              {saving ? 'Saving…' : agency ? 'Save Agency' : 'Add Agency'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// Who can open the agency's panel.
const Logins = ({ agency, onChanged }) => {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (call) => {
    setBusy(true);
    try {
      const { data } = await call();
      toast.success(data.message);
      onChanged();
      return true;
    } catch (err) {
      toast.error(err);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const add = async (event) => {
    event.preventDefault();
    if (await run(() => adminAPI.addAgencyLogin(agency._id, email))) setEmail('');
  };
  const remove = async (login) => {
    const ok = await confirmDialog({
      title: `Remove ${login.email}?`,
      message: "They can no longer open this agency's panel.",
      confirmText: 'Remove',
      danger: true
    });
    if (ok) run(() => adminAPI.removeAgencyLogin(agency._id, login._id));
  };

  return (
    <div>
      <p className={SMALL}>Panel login</p>
      {agency.accounts.length > 0 && (
        <ul className="space-y-2 mb-3">
          {agency.accounts.map((login) => (
            <li key={login._id} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="break-all text-black">{login.email}</span>
              <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wide ${login.active ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-800'}`}>{login.active ? 'Active' : 'Invited'}</span>
              <button type="button" disabled={busy} onClick={() => run(() => adminAPI.inviteAgencyLogin(agency._id, login._id))} className={`${BTN} text-black hover:bg-gray-100`} aria-label={`Send ${login.email} a sign-in link`}>{login.active ? 'Send Reset Link' : 'Send Invitation'}</button>
              <button type="button" disabled={busy} onClick={() => remove(login)} className={`${BTN} text-red-600 hover:bg-red-50`} aria-label={`Remove ${login.email}`}>Remove</button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="flex flex-col sm:flex-row gap-2">
        <label htmlFor={`login-${agency._id}`} className="sr-only">Email for {agency.name}</label>
        <input id={`login-${agency._id}`} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder={agency.accounts.length ? 'Add another email' : "Agency's email"} maxLength={120} className="w-full sm:max-w-xs px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-base md:text-sm focus:outline-none focus:border-black" />
        <button type="submit" disabled={busy} className="self-start sm:self-auto px-4 py-2 bg-black text-white rounded-lg text-xs font-bold uppercase tracking-wider hover:bg-gold hover:text-black transition-colors disabled:opacity-50">
          Give Login
        </button>
      </form>
    </div>
  );
};

const AgencyCard = ({ agency, onEdit, onRemove, onCalendar, onChanged }) => {
  const number = agency.whatsapp || agency.phone;
  const ask = whatsappLink(number, `Hi${agency.contactName ? ` ${agency.contactName}` : ''}! Which bikes and scooties do you have free this week? You can also update it yourself here: ${window.location.origin}/owner`);
  return (
    <Card className="overflow-hidden">
      <div className="p-6 flex flex-col md:flex-row md:items-start justify-between gap-4 border-b border-gray-100">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-black break-words">{agency.name}</h2>
          <p className="text-sm text-gray-600">
            {[agency.contactName, agency.location].filter(Boolean).join(' · ')}
          </p>
          {agency.phone && <p className="text-sm"><a href={telLink(agency.phone)} className="text-gray-600 hover:text-black">{formatPhone(agency.phone)}</a></p>}
          {agency.payoutDetails && <p className="text-xs text-gray-500 mt-1">Paid by: {agency.payoutDetails}</p>}
          {agency.notes && <p className="text-xs text-gray-500 mt-1 whitespace-pre-line">{agency.notes}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {ask && <a href={ask} target="_blank" rel="noopener noreferrer" className="px-3 py-1.5 bg-green-600 text-white rounded text-xs font-bold hover:bg-green-700">Ask What&apos;s Free</a>}
          <button type="button" onClick={onEdit} className={`${BTN} text-blue-600 hover:bg-blue-50`} aria-label={`Edit ${agency.name}`}>Edit</button>
          <button type="button" onClick={onRemove} className={`${BTN} text-red-600 hover:bg-red-50`} aria-label={`Remove ${agency.name}`}>Remove</button>
        </div>
      </div>

      {agency.vehicles.length === 0 ? (
        <p className="p-6 text-sm text-gray-500">No bikes yet. Add them in <Link to="/admin/transportation/new" className="underline hover:text-black">Transport</Link>, then tap Edit to tick them.</p>
      ) : (
        <ul className="divide-y divide-gray-100">
          {agency.vehicles.map((v) => {
            const stale = daysSince(v.availabilityUpdatedAt) > 7;
            return (
              <li key={v._id} className="px-6 py-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
                <div className="min-w-[10rem] flex-1">
                  <p className="font-bold text-black">{v.name}{v.isActive ? '' : <span className="font-normal text-gray-400"> (hidden)</span>}</p>
                  <p className="text-xs text-gray-500">
                    {vehicleTypeLabel(v.type)} · {formatMoney(v.pricePerDay)} a day{typeof v.costPerDay === 'number' ? ` · costs you ${formatMoney(v.costPerDay)}` : ' · cost not set'}
                  </p>
                </div>
                <p className="w-36"><strong className={`text-lg ${v.freeToday ? 'text-green-700' : 'text-red-600'}`}>{v.freeToday}</strong> <span className="text-gray-500">of {v.total} free today</span></p>
                <p className={`w-36 text-xs font-medium ${stale ? 'text-red-600' : 'text-green-700'}`}>
                  {v.availabilityUpdatedAt ? `Checked ${timeAgo(v.availabilityUpdatedAt)}` : 'Not checked yet'}
                  {v.availabilityUpdatedBy === 'owner' && <span className="block text-gray-400 font-normal">by the agency</span>}
                </p>
                <button type="button" onClick={() => onCalendar(v)} className="px-4 py-2 border border-gray-300 rounded-lg text-xs font-bold text-black hover:bg-gray-50" aria-label={`Calendar for ${v.name}`}>Calendar</button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="p-6 border-t border-gray-100 bg-gray-50/50"><Logins agency={agency} onChanged={onChanged} /></div>
    </Card>
  );
};

// Bike rental agencies: who they are, the bikes that come from them, what is free day by day,
// and who can open their panel.
const AdminAgencies = () => {
  const { data: agencies, loading, error, reload } = useAsync('agencies', loadAgencies);
  const vehicles = useAsync('agency-vehicles', loadVehicles);
  const [editing, setEditing] = useState(null);
  const [calendar, setCalendar] = useState(null);
  const [version, setVersion] = useState(0);

  if (loading && !agencies) return <PageLoader fullScreen={false} />;
  if (error && !agencies) return <Card className="max-w-7xl mx-auto p-12 text-center text-gray-600">Could not load the agencies. Please refresh the page.</Card>;

  const refresh = () => {
    reload();
    vehicles.reload();
    setVersion((n) => n + 1);
  };

  const remove = async (agency) => {
    const ok = await confirmDialog({
      title: `Remove ${agency.name}?`,
      message: `${agency.vehicles.length ? `${plural(agency.vehicles.length, 'bike stays', 'bikes stay')} on the website without an agency. ` : ''}Their logins can no longer open the panel.`,
      confirmText: 'Remove Agency',
      danger: true
    });
    if (!ok) return;
    try {
      const { data } = await adminAPI.removeAgency(agency._id);
      toast.success(data.message);
      refresh();
    } catch (err) {
      toast.error(err);
    }
  };

  const without = (vehicles.data || []).filter((v) => v.isActive && !v.agency);

  return (
    <div className="max-w-7xl mx-auto space-y-8">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-black">Bike Agencies</h1>
          <p className="text-gray-500 text-sm">The rental shops your scooties and bikes come from. Guests only ever deal with you.</p>
        </div>
        <button type="button" onClick={() => setEditing('new')} className="self-start sm:self-auto px-6 py-2 bg-black text-white text-sm font-medium uppercase tracking-wider hover:bg-gold transition-colors duration-300 rounded">
          Add Agency
        </button>
      </div>

      {agencies.length === 0 && (
        <Card className="p-6">
          <h2 className="font-bold text-black mb-4">How it works</h2>
          <ol className="grid md:grid-cols-3 gap-4 text-sm text-gray-600">
            <li className="bg-gray-50 rounded-lg p-4"><span className="block text-gold font-bold text-lg mb-1">1</span>Add their bikes in Transport, with how many they have and what they charge you. Then add the agency here and tick its bikes.</li>
            <li className="bg-gray-50 rounded-lg p-4"><span className="block text-gold font-bold text-lg mb-1">2</span>The agency signs in to its own panel and notes which bikes are out. Guests only see what is free.</li>
            <li className="bg-gray-50 rounded-lg p-4"><span className="block text-gold font-bold text-lg mb-1">3</span>When a guest asks, you ask the agency from the booking. They answer Yes or No, you confirm the guest and pay the agency.</li>
          </ol>
        </Card>
      )}

      {(vehicles.data || []).some((v) => v.isActive) && (
        <Card className="p-5 sm:p-6">
          <h2 className="font-bold text-black mb-4">What Is Free</h2>
          <VehicleBoard audience="admin" version={version} onPick={(vehicle, day) => setCalendar({ _id: vehicle._id, name: vehicle.name, day })} />
        </Card>
      )}

      {agencies.map((agency) => (
        <AgencyCard
          key={agency._id}
          agency={agency}
          onEdit={() => setEditing(agency)}
          onRemove={() => remove(agency)}
          onCalendar={(vehicle) => setCalendar({ _id: vehicle._id, name: vehicle.name, day: '' })}
          onChanged={refresh}
        />
      ))}

      {without.length > 0 && (
        <p className="text-sm text-gray-500">Not linked to an agency: {without.map((v) => v.name).join(', ')}.</p>
      )}

      {editing && (
        <AgencyForm agency={editing === 'new' ? null : editing} vehicles={vehicles.data || []} onClose={() => setEditing(null)} onSaved={refresh} />
      )}
      {calendar && (
        <CalendarModal name={calendar.name} onClose={() => setCalendar(null)}>
          <VehicleCalendarEditor vehicleId={calendar._id} audience="admin" startDay={calendar.day} onChanged={refresh} />
        </CalendarModal>
      )}
    </div>
  );
};

export default AdminAgencies;
