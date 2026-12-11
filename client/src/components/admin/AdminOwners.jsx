import { useState } from 'react';
import PageLoader from '../ui/PageLoader';
import { adminAPI, catalogAPI } from '../../utils/api';
import { confirmDialog } from '../../utils/confirm';
import { toast } from '../../utils/toast';
import { formatPhone, telLink, whatsappLink } from '../../utils/contact';
import useAsync from '../../utils/useAsync';
import { INPUT, LABEL } from './styles';

const loadOwners = () => adminAPI.getOwners().then((r) => r.data);
const loadStays = () => catalogAPI.list('stays').then((r) => r.data);

const Card = ({ children, className = '' }) => <div className={`bg-white rounded-xl shadow-sm border border-gray-100 ${className}`}>{children}</div>;
const BTN = 'px-3 py-1.5 text-xs font-bold uppercase tracking-wider rounded transition-colors';

// Add an owner (they get an email to choose a password) or change their stays.
const OwnerForm = ({ owner, stays, onClose, onSaved }) => {
  const [name, setName] = useState(owner?.name || '');
  const [email, setEmail] = useState(owner?.email || '');
  const [phone, setPhone] = useState(owner?.phone || '');
  const [chosen, setChosen] = useState(() => (owner?.stays || []).map((s) => s._id));
  const [saving, setSaving] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (!chosen.length) {
      toast.error('Choose the stays this owner manages.');
      return;
    }
    setSaving(true);
    try {
      const { data } = owner
        ? await adminAPI.updateOwner(owner._id, { name, phone, stays: chosen })
        : await adminAPI.createOwner({ name, email, phone, stays: chosen });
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
        <form onSubmit={submit} className="bg-white rounded-xl shadow-2xl w-full max-w-lg relative my-8" role="dialog" aria-modal="true" aria-labelledby="owner-form-title">
          <div className="p-6 border-b border-gray-100 flex justify-between items-center">
            <h2 id="owner-form-title" className="text-xl font-bold text-black">{owner ? 'Edit Owner' : 'Add an Owner'}</h2>
            <button type="button" onClick={onClose} className="text-gray-400 hover:text-black text-xl" aria-label="Close">&times;</button>
          </div>
          <div className="p-6 space-y-5">
            <div>
              <label htmlFor="owner-name" className={LABEL}>Name *</label>
              <input id="owner-name" className={INPUT} value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
            </div>
            <div>
              <label htmlFor="owner-email" className={LABEL}>Email *</label>
              <input id="owner-email" type="email" className={`${INPUT} ${owner ? 'opacity-60' : ''}`} value={email} onChange={(e) => setEmail(e.target.value)} required readOnly={Boolean(owner)} maxLength={120} />
              {!owner && <p className="mt-1 text-xs text-gray-400">They get an email with a link to choose a password (it works for 7 days).</p>}
            </div>
            <div>
              <label htmlFor="owner-phone" className={LABEL}>Phone (optional)</label>
              <input id="owner-phone" type="tel" className={INPUT} value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <fieldset>
              <legend className={LABEL}>Stays they manage *</legend>
              {stays.length === 0 ? <p className="text-sm text-gray-400">Add a stay first.</p> : (
                <div className="max-h-56 overflow-y-auto border border-gray-200 rounded-lg p-3 space-y-2 bg-gray-50" data-lenis-prevent>
                  {stays.map((s) => (
                    <label key={s._id} className="flex items-center gap-2 text-sm cursor-pointer text-black">
                      <input type="checkbox" className="w-4 h-4" checked={chosen.includes(s._id)} onChange={(e) => setChosen(e.target.checked ? [...chosen, s._id] : chosen.filter((id) => id !== s._id))} />
                      {s.name}{s.location ? ` (${s.location})` : ''}
                    </label>
                  ))}
                </div>
              )}
            </fieldset>
            <p className="text-xs text-gray-500 bg-gray-50 rounded-lg p-3">
              In the owner portal they can close nights, set how many rooms you may sell, and answer requests. They see guests&apos; first names and dates once you confirm, and what you pay them: never guests&apos; phone numbers, emails or your selling price.
            </p>
          </div>
          <div className="p-6 border-t border-gray-100 flex justify-end gap-3">
            <button type="button" onClick={onClose} className="px-5 py-2 border border-gray-300 rounded-lg text-black font-medium hover:bg-gray-50">Cancel</button>
            <button type="submit" disabled={saving} className="px-6 py-2 bg-black text-white rounded-lg font-bold hover:bg-gold hover:text-black transition-colors disabled:opacity-50">
              {saving ? 'Saving…' : owner ? 'Save Owner' : 'Add & Send Invitation'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

const AdminOwners = () => {
  const { data: owners, loading, error, reload } = useAsync('owners', loadOwners);
  const { data: stays } = useAsync('owner-stays', loadStays);
  const [editing, setEditing] = useState(null);

  if (loading && !owners) return <PageLoader fullScreen={false} />;
  if (error) return <Card className="max-w-7xl mx-auto p-12 text-center text-gray-600">Could not load owners. Please refresh the page.</Card>;

  const invite = async (owner) => {
    try {
      const { data } = await adminAPI.inviteOwner(owner._id);
      toast.success(data.message);
    } catch (err) {
      toast.error(err);
    }
  };

  const remove = async (owner) => {
    const ok = await confirmDialog({
      title: `Remove ${owner.name}'s access?`,
      message: 'They are signed out and can no longer change calendars or answer requests. Their account stays as a normal customer account.',
      confirmText: 'Remove Access',
      danger: true
    });
    if (!ok) return;
    try {
      const { data } = await adminAPI.removeOwner(owner._id);
      toast.success(data.message);
      reload();
    } catch (err) {
      toast.error(err);
    }
  };

  const ownedIds = new Set(owners.flatMap((o) => o.stays.map((s) => String(s._id))));
  const withoutOwner = (stays || []).filter((s) => s.isActive !== false && !ownedIds.has(String(s._id)));

  return (
    <div className="max-w-7xl mx-auto space-y-8">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-black">Stay Owners</h1>
          <p className="text-gray-500 text-sm">Owners keep their own calendars up to date and answer requests in the owner portal. Guests still only ever deal with you.</p>
        </div>
        <button type="button" onClick={() => setEditing('new')} className="self-start sm:self-auto px-6 py-2 bg-black text-white text-sm font-medium uppercase tracking-wider hover:bg-gold transition-colors duration-300 rounded">
          Add Owner
        </button>
      </div>

      <Card className="p-6">
        <h2 className="font-bold text-black mb-4">How the owner portal works</h2>
        <ol className="grid md:grid-cols-3 gap-4 text-sm text-gray-600">
          <li className="bg-gray-50 rounded-lg p-4"><span className="block text-gold font-bold text-lg mb-1">1</span>Add the owner with their stays. They get an email to choose a password.</li>
          <li className="bg-gray-50 rounded-lg p-4"><span className="block text-gold font-bold text-lg mb-1">2</span>They close nights or set the rooms you may sell. Every Monday they get a one-tap &quot;my calendar is right&quot; email.</li>
          <li className="bg-gray-50 rounded-lg p-4"><span className="block text-gold font-bold text-lg mb-1">3</span>New requests reach them without guest contacts; they answer Yes or No. You confirm the guest and pay them.</li>
        </ol>
      </Card>

      {owners.length === 0 ? (
        <Card className="p-12 text-center">
          <div className="text-4xl mb-4" aria-hidden="true">🔑</div>
          <h2 className="text-lg font-bold text-black mb-2">No Owners Yet</h2>
          <p className="text-gray-500">Add a stay owner so they can block dates themselves.</p>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-gray-100">
            {owners.map((o) => {
              const wa = whatsappLink(o.phone);
              return (
                <li key={o._id} className="p-6 flex flex-col lg:flex-row lg:items-center gap-4">
                  <div className="lg:w-72 shrink-0">
                    <p className="font-bold text-black">{o.name}</p>
                    <a href={`mailto:${o.email}`} className="block text-xs text-gray-500 hover:text-black break-all">{o.email}</a>
                    {o.phone && (
                      <p className="text-xs text-gray-500">
                        <a href={telLink(o.phone)} className="hover:text-black">{formatPhone(o.phone)}</a>
                        {wa && <> · <a href={wa} target="_blank" rel="noopener noreferrer" className="text-green-700 font-semibold hover:underline">WhatsApp</a></>}
                      </p>
                    )}
                  </div>
                  <div className="flex-1 flex flex-wrap gap-2">
                    {o.stays.map((s) => <span key={s._id} className="px-3 py-1 rounded-full bg-gray-100 text-gray-700 text-xs font-medium">{s.name || 'Removed stay'}</span>)}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wide ${o.active ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-800'}`}>{o.active ? 'Active' : 'Invited'}</span>
                    <button type="button" onClick={() => setEditing(o)} className={`${BTN} text-blue-600 hover:bg-blue-50`} aria-label={`Edit ${o.name}`}>Edit</button>
                    <button type="button" onClick={() => invite(o)} className={`${BTN} text-black hover:bg-gray-100`} aria-label={`Send ${o.name} a sign-in link`}>{o.active ? 'Send Reset Link' : 'Send Invitation'}</button>
                    <button type="button" onClick={() => remove(o)} className={`${BTN} text-red-600 hover:bg-red-50`} aria-label={`Remove ${o.name}'s access`}>Remove</button>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {withoutOwner.length > 0 && (
        <p className="text-sm text-gray-500">
          Stays you update yourself: {withoutOwner.map((s) => s.name).join(', ')}.
        </p>
      )}

      {editing && (
        <OwnerForm owner={editing === 'new' ? null : editing} stays={stays || []} onClose={() => setEditing(null)} onSaved={reload} />
      )}
    </div>
  );
};

export default AdminOwners;
