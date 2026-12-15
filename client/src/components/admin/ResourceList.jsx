import { useState } from 'react';
import { Link } from 'react-router-dom';
import PageLoader from '../ui/PageLoader';
import CalendarModal from './CalendarModal';
import StayCalendarEditor from '../common/StayCalendarEditor';
import VehicleCalendarEditor from '../common/VehicleCalendarEditor';
import { catalogAPI } from '../../utils/api';
import { confirmDialog } from '../../utils/confirm';
import { toast } from '../../utils/toast';
import { daysInRange, daysSince, formatDate, formatMoney, timeAgo, todayInput } from '../../utils/format';
import { handleImageError, optimizedImage } from '../../utils/images';
import useAsync from '../../utils/useAsync';
import { budgetName } from '../../utils/budgets';

const loadList = (path) => catalogAPI.list(path).then((r) => r.data);

const TH = 'px-6 py-4 text-left text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap';
const CATEGORY = { basic: 'bg-green-100 text-green-800', premium: 'bg-blue-100 text-blue-800', luxury: 'bg-purple-100 text-purple-800' };
const PLACE = { 'Hidden Gem': 'bg-purple-50 text-purple-700 border-purple-100', 'Popular Spot': 'bg-blue-50 text-blue-700 border-blue-100' };

const firstImage = (item, key) => (Array.isArray(item[key]) ? item[key][0] : item[key]);

const Cell = ({ column, item, resource }) => {
  const value = typeof column.value === 'function' ? column.value(item) : item[column.key];
  switch (column.type) {
    case 'name': {
      const sub = column.subFormat ? column.subFormat(item) : item[column.sub];
      return (
        <div className="flex items-center gap-4">
          <img src={optimizedImage(firstImage(item, column.image), 120)} alt="" className="w-12 h-12 rounded object-cover shrink-0 bg-gray-100" onError={handleImageError} />
          <div className="min-w-0 max-w-[16rem]">
            <div className="font-bold text-black">{value}</div>
            {sub && <div className="text-xs text-gray-500">{sub}</div>}
          </div>
        </div>
      );
    }
    case 'category':
      return <span className={`inline-flex px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${CATEGORY[value] || 'bg-gray-100 text-gray-700'}`}>{budgetName(value) || value}</span>;
    case 'place':
      return <span className={`px-2 py-1 rounded text-xs font-medium border ${PLACE[value] || 'bg-gray-50 text-gray-700 border-gray-100'}`}>{value}</span>;
    case 'money': {
      // Our buying price and margin under the selling price (admins only).
      const cost = column.costKey ? item[column.costKey] : undefined;
      return (
        <span className="font-medium text-black">
          {formatMoney(value)}
          {column.unit && <span className="text-gray-400 text-xs font-normal"> / {column.unit}</span>}
          {column.costKey && (
            <span className="block text-xs text-gray-400 font-normal whitespace-nowrap">
              {typeof cost === 'number' ? `Cost ${formatMoney(cost)} · Margin ${formatMoney(value - cost)}` : 'Cost not set'}
            </span>
          )}
        </span>
      );
    }
    case 'active':
      return (
        <span className={`inline-flex items-center px-2 py-1 rounded text-xs font-medium ${value ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
          {value ? resource.active?.on || 'Active' : resource.active?.off || 'Inactive'}
        </span>
      );
    case 'checked': {
      // When the calendar was last checked: guests see this too, so old dates cost bookings.
      const stale = daysSince(value) > 14;
      return (
        <span className={`text-xs font-medium ${stale ? 'text-red-600' : 'text-green-700'}`}>
          {value ? `Checked ${timeAgo(value)}` : 'Not checked yet'}
          {item.availabilityUpdatedBy === 'owner' && <span className="block text-gray-400 font-normal">by the {resource.calendar === 'vehicle' ? 'agency' : 'owner'}</span>}
        </span>
      );
    }
    case 'truncate':
      return <span className="block max-w-xs truncate text-sm text-gray-600">{(column.format ? column.format(value) : value) || '—'}</span>;
    case 'text':
      return <span className="block max-w-[14rem] truncate text-sm text-gray-600" title={value || undefined}>{value || '—'}</span>;
    default:
      return <span className="text-sm text-gray-700">{(column.format ? column.format(value, item) : value) ?? '—'}</span>;
  }
};

// Block the dates an activity is unavailable (closed, full elsewhere, maintenance).
// Every change is saved straight away.
const AvailabilityModal = ({ resource, item, onClose, onSaved }) => {
  const name = item[resource.titleField];
  const [dates, setDates] = useState(() => (item.unavailableDates || []).map((d) => String(d).slice(0, 10)).sort());
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [saving, setSaving] = useState(false);
  const today = todayInput();

  const persist = async (next, message) => {
    setSaving(true);
    try {
      await catalogAPI.update(resource.path, item._id, { unavailableDates: next });
      setDates(next);
      toast.success(message);
      onSaved();
      return true;
    } catch (error) {
      toast.error(error);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const add = async () => {
    if (!from) return toast.error('Choose the first date to block.');
    const end = to || from;
    if (end < from) return toast.error('The end date must be after the start date.');
    if (daysInRange(from, end).length > 366) return toast.error('Please block up to a year at a time.');
    if (await persist([...new Set([...dates, ...daysInRange(from, end)])].sort(), 'Blocked dates saved')) {
      setFrom('');
      setTo('');
    }
    return undefined;
  };

  return (
    <div className="fixed inset-0 z-[70] overflow-y-auto bg-black/50" data-lenis-prevent>
      <div className="flex min-h-full items-center justify-center p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        <div className="bg-white rounded-xl shadow-2xl w-full max-w-md relative my-8" role="dialog" aria-modal="true" aria-labelledby="avail-title">
          <div className="p-6 border-b border-gray-100 flex justify-between items-center">
            <h2 id="avail-title" className="text-xl font-bold text-black">Manage Availability</h2>
            <button type="button" onClick={onClose} className="text-gray-400 hover:text-black text-xl" aria-label="Close">&times;</button>
          </div>
          <div className="p-6">
            <p className="text-sm text-gray-500 mb-4">Block dates for <strong>{name}</strong>. Customers can&apos;t book these dates; existing bookings are not affected.</p>
            <div className="mb-6 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="block-from" className="block text-xs font-bold text-gray-500 uppercase mb-1">Start Date</label>
                  <input id="block-from" type="date" value={from} min={today} onChange={(e) => setFrom(e.target.value)} className="w-full px-3 py-2 border border-gray-300 rounded focus:outline-none focus:border-black transition-colors" />
                </div>
                <div>
                  <label htmlFor="block-to" className="block text-xs font-bold text-gray-500 uppercase mb-1">End Date (Optional)</label>
                  <input id="block-to" type="date" value={to} min={from || today} onChange={(e) => setTo(e.target.value)} className="w-full px-3 py-2 border border-gray-300 rounded focus:outline-none focus:border-black transition-colors" />
                </div>
              </div>
              <button type="button" onClick={add} disabled={saving} className="w-full py-2 bg-black text-white rounded font-bold text-sm hover:bg-gray-800 transition-colors disabled:opacity-50">
                {saving ? 'Saving...' : 'Block Dates'}
              </button>
            </div>

            <h3 className="font-bold text-sm mb-3">Blocked Dates</h3>
            <div className="max-h-48 overflow-y-auto space-y-2">
              {dates.length > 0 ? dates.map((d) => (
                <div key={d} className={`flex justify-between items-center bg-gray-50 p-2 rounded ${d < today ? 'text-gray-400' : ''}`}>
                  <span className="text-sm">{formatDate(d, { weekday: 'short' })}</span>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => persist(dates.filter((x) => x !== d), 'Date unblocked')}
                    className="text-red-500 text-xs hover:underline disabled:opacity-50"
                    aria-label={`Remove ${formatDate(d)}`}
                  >
                    Remove
                  </button>
                </div>
              )) : (
                <p className="text-xs text-gray-400 italic">No dates blocked.</p>
              )}
            </div>
          </div>
          <div className="p-6 border-t border-gray-100 flex justify-end">
            <button type="button" onClick={onClose} className="px-6 py-2 border border-gray-300 rounded-lg text-black font-medium hover:bg-gray-50">Done</button>
          </div>
        </div>
      </div>
    </div>
  );
};

const RowActions = ({ resource, item, onBlock, onToggle, onDelete, className = 'justify-end flex-nowrap' }) => {
  const name = item[resource.titleField];
  return (
    <div className={`flex gap-1 ${className}`}>
      {resource.availability && (
        <button
          type="button"
          onClick={() => onBlock(item)}
          className="p-2 text-gold hover:bg-yellow-50 rounded transition-colors"
          title={resource.calendar ? 'Calendar' : 'Manage Availability'}
          aria-label={resource.calendar ? `Calendar for ${name}` : `Block dates for ${name}`}
        >
          <span aria-hidden="true">📅</span>
        </button>
      )}
      <Link to={`/admin/${resource.path}/${item._id}`} className="p-2 text-blue-600 hover:bg-blue-50 rounded transition-colors" aria-label={`Edit ${name}`}>Edit</Link>
      <button type="button" onClick={() => onToggle(item)} className="p-2 text-gray-500 hover:bg-gray-100 rounded transition-colors" aria-label={`${item.isActive ? 'Hide' : 'Show'} ${name}`}>
        {item.isActive ? 'Hide' : 'Show'}
      </button>
      <button type="button" onClick={() => onDelete(item)} className="p-2 text-red-600 hover:bg-red-50 rounded transition-colors" aria-label={`Delete ${name}`}>Delete</button>
    </div>
  );
};

const PackageCard = ({ resource, item, onToggle, onDelete }) => (
  <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden group hover:shadow-lg transition-all duration-300">
    <div className="h-48 overflow-hidden relative bg-gray-100">
      <img src={optimizedImage(item.image, 700)} alt="" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" onError={handleImageError} />
      {!item.isActive && (
        <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
          <span className="text-white font-bold tracking-wider border-2 border-white px-4 py-1">INACTIVE</span>
        </div>
      )}
    </div>
    <div className="p-6">
      <h3 className="text-lg font-bold text-black mb-2">{item.title}</h3>
      <p className="text-sm text-gray-500 line-clamp-2 mb-4">{item.description}</p>
      <div className="flex justify-between items-center text-sm text-gray-600 mb-2">
        <span>{item.duration?.days}D / {item.duration?.nights}N</span>
        <span className="font-bold text-black text-lg">{formatMoney(item.price)}</span>
      </div>
      <p className="text-xs text-gray-400 mb-1">
        {typeof item.costPerPerson === 'number'
          ? `Cost ${formatMoney(item.costPerPerson)} · Margin ${formatMoney(item.price - item.costPerPerson)} per person`
          : 'Cost: added up from the stay, vehicle and experiences'}
      </p>
      {item.stayId?.name
        ? <p className="text-xs text-gray-400">Stay: {item.stayId.name}</p>
        : <p className="text-xs font-bold text-red-600">No stay chosen: customers can&apos;t request this package yet.</p>}
      <div className="flex gap-2 mt-4 pt-4 border-t border-gray-100">
        <Link to={`/admin/${resource.path}/${item._id}`} className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-sm font-medium hover:bg-gray-50 text-black text-center" aria-label={`Edit ${item.title}`}>Edit</Link>
        <button type="button" onClick={() => onToggle(item)} className="px-4 py-2 bg-gray-50 text-gray-600 rounded-lg text-sm font-medium hover:bg-gray-100" aria-label={`${item.isActive ? 'Hide' : 'Show'} ${item.title}`}>
          {item.isActive ? 'Hide' : 'Show'}
        </button>
        <button type="button" onClick={() => onDelete(item)} className="px-4 py-2 bg-red-50 text-red-600 rounded-lg text-sm font-medium hover:bg-red-100" aria-label={`Delete ${item.title}`}>Delete</button>
      </div>
    </div>
  </div>
);

const ResourceList = ({ resource }) => {
  const { data: items, loading, error, reload } = useAsync(resource.path, loadList);
  const [query, setQuery] = useState('');
  const [availabilityItem, setAvailabilityItem] = useState(null);
  const cards = resource.layout === 'cards';
  const newPath = `/admin/${resource.path}/new`;

  if (loading && !items) return <PageLoader fullScreen={false} />;
  if (error) {
    return <div className="max-w-7xl mx-auto bg-white rounded-xl p-12 text-center border border-gray-100 shadow-sm text-gray-600">Could not load this list. Please refresh the page.</div>;
  }

  const q = query.trim().toLowerCase();
  const visible = items.filter((item) => String(item[resource.titleField] || '').toLowerCase().includes(q));

  const toggle = async (item) => {
    try {
      await catalogAPI.update(resource.path, item._id, { isActive: !item.isActive });
      toast.success(item.isActive ? 'Hidden from the website' : 'Now live on the website');
      reload();
    } catch (err) {
      toast.error(err);
    }
  };

  const remove = async (item) => {
    const ok = await confirmDialog({
      title: `Delete "${item[resource.titleField]}"?`,
      message: 'If bookings or packages use it, it will be hidden instead so their details stay intact.',
      confirmText: 'Delete',
      danger: true
    });
    if (!ok) return;
    try {
      const { data } = await catalogAPI.remove(resource.path, item._id);
      toast.success(data.message);
      reload();
    } catch (err) {
      toast.error(err);
    }
  };

  const actionProps = { resource, onBlock: setAvailabilityItem, onToggle: toggle, onDelete: remove };

  return (
    <div className="max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-bold text-black">{resource.heading}</h1>
          <p className="text-gray-500 text-sm">{resource.subtitle}</p>
        </div>
        {cards ? (
          <Link to={newPath} className="self-start sm:self-auto bg-black text-white px-6 py-2 rounded-lg font-medium hover:bg-gray-800 transition-colors flex items-center gap-2">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" /></svg>
            {resource.addLabel}
          </Link>
        ) : (
          <Link to={newPath} className="self-start sm:self-auto px-6 py-2 bg-black text-white text-sm font-medium uppercase tracking-wider hover:bg-gold transition-colors duration-300 rounded">
            {resource.addLabel}
          </Link>
        )}
      </div>

      {items.length > 5 && (
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name..."
          aria-label={`Search ${resource.navLabel.toLowerCase()}`}
          className="w-full max-w-sm bg-white border border-gray-200 text-black py-2 px-4 rounded-lg focus:outline-none focus:border-black transition-colors mb-6"
        />
      )}

      {items.length === 0 ? (
        <div className="bg-white rounded-xl p-12 text-center border border-gray-100 shadow-sm">
          <div className="text-4xl mb-4" aria-hidden="true">{resource.emoji}</div>
          <h2 className="text-lg font-bold text-black mb-2">{resource.emptyTitle}</h2>
          <p className="text-gray-500 mb-6">{resource.emptyText}</p>
          <Link to={newPath} className="text-gold font-bold uppercase tracking-wider text-xs hover:text-black transition-colors">Add Your First {resource.label}</Link>
        </div>
      ) : visible.length === 0 ? (
        <div className="bg-white rounded-xl p-12 text-center border border-gray-100 shadow-sm text-gray-500">Nothing matches &quot;{query}&quot;.</div>
      ) : cards ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {visible.map((item) => <PackageCard key={item._id} item={item} {...actionProps} />)}
        </div>
      ) : (
        <>
          <div className="hidden md:block bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50">
                  <tr>
                    {resource.columns.map((c) => <th key={c.key} scope="col" className={`${TH} ${c.wideOnly ? 'hidden 2xl:table-cell' : ''}`}>{c.label}</th>)}
                    <th scope="col" className={`${TH} text-right sticky right-0 bg-gray-50`}>Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {visible.map((item) => (
                    <tr key={item._id} className="group hover:bg-gray-50 transition-colors">
                      {resource.columns.map((c) => (
                        <td key={c.key} className={`px-6 py-4 ${c.type === 'name' || c.type === 'truncate' ? '' : 'whitespace-nowrap'} ${c.wideOnly ? 'hidden 2xl:table-cell' : ''}`}>
                          <Cell column={c} item={item} resource={resource} />
                        </td>
                      ))}
                      <td className="px-6 py-4 text-right whitespace-nowrap sticky right-0 bg-white group-hover:bg-gray-50 transition-colors">
                        <RowActions item={item} {...actionProps} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <ul className="md:hidden space-y-4">
            {visible.map((item) => (
              <li key={item._id} className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 space-y-4">
                <Cell column={resource.columns[0]} item={item} resource={resource} />
                <dl className="grid grid-cols-2 gap-3">
                  {resource.columns.slice(1).map((c) => (
                    <div key={c.key} className="min-w-0">
                      <dt className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">{c.label}</dt>
                      <dd><Cell column={c} item={item} resource={resource} /></dd>
                    </div>
                  ))}
                </dl>
                <div className="pt-3 border-t border-gray-100"><RowActions item={item} {...actionProps} className="justify-start flex-wrap -ml-2" /></div>
              </li>
            ))}
          </ul>
        </>
      )}

      {availabilityItem && !resource.calendar && (
        <AvailabilityModal resource={resource} item={availabilityItem} onClose={() => setAvailabilityItem(null)} onSaved={reload} />
      )}
      {/* Stays and vehicles have a calendar, the same one their owner or agency sees in the owner portal. */}
      {availabilityItem && resource.calendar && (
        <CalendarModal name={availabilityItem.name} onClose={() => setAvailabilityItem(null)}>
          {resource.calendar === 'stay'
            ? <StayCalendarEditor stayId={availabilityItem._id} audience="admin" onChanged={reload} />
            : <VehicleCalendarEditor vehicleId={availabilityItem._id} audience="admin" onChanged={reload} />}
        </CalendarModal>
      )}
    </div>
  );
};

export default ResourceList;
