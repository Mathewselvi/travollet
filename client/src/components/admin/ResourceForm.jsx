import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import ImageUploader from './ImageUploader';
import PageLoader from '../ui/PageLoader';
import { catalogAPI } from '../../utils/api';
import { toast } from '../../utils/toast';
import useAsync from '../../utils/useAsync';

const LABEL = 'block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2';
const INPUT = 'w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:border-black transition-colors text-black placeholder-gray-400';
const HINT = 'mt-1 text-xs text-gray-400';
const GRID = { 1: 'grid grid-cols-1 gap-6', 2: 'grid grid-cols-1 md:grid-cols-2 gap-6', 3: 'grid grid-cols-1 md:grid-cols-3 gap-6' };
const FULL = { 1: '', 2: 'md:col-span-2', 3: 'md:col-span-3' };

const listToText = (items) => (Array.isArray(items) ? items.join('\n') : '');
const textToList = (text) => String(text || '').split('\n').map((s) => s.trim()).filter(Boolean);

// Saved item → form values.
const toFormValues = (resource, item) => Object.fromEntries(resource.fields.map((f) => {
  const v = item?.[f.name];
  switch (f.type) {
    case 'list': return [f.name, listToText(v)];
    case 'images': return [f.name, Array.isArray(v) ? v.filter(Boolean) : []];
    case 'ref': return [f.name, v?._id || v || ''];
    case 'refMulti': return [f.name, (v || []).map((x) => x?._id || x)];
    case 'checkboxGroup': return [f.name, v || []];
    case 'checkbox': return [f.name, v ?? f.default ?? false];
    case 'duration': return [f.name, { days: v?.days ?? 3, nights: v?.nights ?? 2 }];
    case 'itinerary': return [f.name, (v || []).map((d) => ({ day: d.day, title: d.title || '', description: d.description || '' }))];
    default: return [f.name, v ?? f.default ?? ''];
  }
}));

// Form values → what the server expects.
const toPayload = (resource, values) => Object.fromEntries(resource.fields.map((f) => {
  const v = values[f.name];
  switch (f.type) {
    case 'list': return [f.name, textToList(v)];
    case 'number':
    case 'money': return [f.name, v === '' ? null : Number(v)];
    case 'duration': return [f.name, { days: Number(v.days), nights: Number(v.nights) }];
    case 'itinerary': return [f.name, v.filter((d) => d.title.trim()).map((d) => ({ day: Number(d.day), title: d.title.trim(), description: d.description.trim() }))];
    case 'ref': return [f.name, v || null];
    case 'text':
    case 'textarea': return [f.name, String(v || '').trim()];
    default: return [f.name, v];
  }
}));

const validate = (resource, values) => {
  for (const f of resource.fields) {
    const v = values[f.name];
    if (f.required) {
      if (f.type === 'images' && !v.length) return `Add at least one photo (${f.label}).`;
      if (f.type === 'image' && !v) return `Add the ${f.label.toLowerCase()}.`;
      if (['text', 'textarea', 'select', 'ref'].includes(f.type) && !String(v || '').trim()) return `${f.label} is required.`;
      if (['number', 'money'].includes(f.type) && (v === '' || v === null)) return `${f.label} is required.`;
    }
    if (['number', 'money'].includes(f.type) && v !== '' && v !== null) {
      const n = Number(v);
      if (!Number.isFinite(n) || n < (f.min ?? 0)) return `${f.label} must be ${f.min ?? 0} or more.`;
      if (f.type === 'number' && !Number.isInteger(n)) return `${f.label} must be a whole number.`;
    }
    if (f.type === 'duration') {
      const days = Number(v.days);
      const nights = Number(v.nights);
      if (!Number.isInteger(days) || days < 1) return 'Days must be at least 1.';
      if (!Number.isInteger(nights) || nights < 0 || nights > days) return 'Nights must be between 0 and the number of days.';
    }
  }
  return null;
};

const loadItem = ([path, id]) => catalogAPI.get(path, id).then((r) => r.data);
const loadRefs = (paths) => Promise.all(paths.map((p) => catalogAPI.list(p).then((r) => [p, r.data]))).then(Object.fromEntries);

const labelText = (field) => `${field.label}${field.required ? ' *' : ''}`;
const Hint = ({ field }) => (field.hint ? <p className={HINT}>{field.hint}</p> : null);

const Field = ({ field, value, onChange, refs }) => {
  const id = `field-${field.name}`;
  const label = <label htmlFor={id} className={LABEL}>{labelText(field)}</label>;

  switch (field.type) {
    case 'textarea':
      return <div>{label}<textarea id={id} rows={field.rows || 4} className={INPUT} value={value} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} /><Hint field={field} /></div>;
    case 'number':
      return <div>{label}<input id={id} type="number" inputMode="numeric" min={field.min ?? 0} step="1" className={INPUT} value={value} onChange={(e) => onChange(e.target.value)} /><Hint field={field} /></div>;
    case 'money':
      return (
        <div>
          {label}
          <div className="relative">
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true">₹</span>
            <input id={id} type="number" inputMode="numeric" min="0" step="1" className={`${INPUT} pl-8`} value={value} onChange={(e) => onChange(e.target.value)} />
          </div>
          <Hint field={field} />
        </div>
      );
    case 'select':
      return (
        <div>
          {label}
          <select id={id} className={INPUT} value={value} onChange={(e) => onChange(e.target.value)}>
            {field.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <Hint field={field} />
        </div>
      );
    case 'list':
      return <div>{label}<textarea id={id} rows={4} className={INPUT} value={value} onChange={(e) => onChange(e.target.value)} /><Hint field={field} /></div>;
    case 'images':
    case 'image':
      return (
        <div>
          <p className={LABEL}>{labelText(field)}</p>
          <ImageUploader value={value} onChange={onChange} multiple={field.type === 'images'} hint={field.hint} />
        </div>
      );
    case 'ref': {
      const options = refs?.[field.resource] || [];
      return (
        <div>
          {label}
          <select id={id} className={INPUT} value={value} onChange={(e) => onChange(e.target.value)}>
            <option value="">{field.required ? 'Choose…' : 'None (optional)'}</option>
            {options.map((o) => <option key={o._id} value={o._id}>{o.name || o.title || o.vehicleType}{o.location ? ` - ${o.location}` : ''}{o.isActive === false ? ' (hidden)' : ''}</option>)}
          </select>
          <Hint field={field} />
        </div>
      );
    }
    case 'refMulti': {
      const options = refs?.[field.resource] || [];
      return (
        <fieldset>
          <legend className={LABEL}>{labelText(field)}</legend>
          {options.length === 0 ? <p className="text-sm text-gray-400">Nothing to choose yet.</p> : (
            <div className="max-h-48 overflow-y-auto border border-gray-200 rounded-lg p-3 space-y-2 bg-gray-50" data-lenis-prevent>
              {options.map((o) => (
                <label key={o._id} className="flex items-center gap-2 text-sm cursor-pointer text-black">
                  <input type="checkbox" className="w-4 h-4" checked={value.includes(o._id)} onChange={(e) => onChange(e.target.checked ? [...value, o._id] : value.filter((v) => v !== o._id))} />
                  {o.name || o.title}{o.location ? ` (${o.location})` : ''}{o.isActive === false ? ' (hidden)' : ''}
                </label>
              ))}
            </div>
          )}
        </fieldset>
      );
    }
    case 'checkboxGroup':
      return (
        <fieldset>
          <legend className={LABEL}>{labelText(field)}</legend>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {field.options.map((o) => (
              <label key={o.value} className="flex items-center gap-2 text-sm cursor-pointer text-black">
                <input type="checkbox" className="w-4 h-4" checked={value.includes(o.value)} onChange={(e) => onChange(e.target.checked ? [...value, o.value] : value.filter((v) => v !== o.value))} />
                {o.label}
              </label>
            ))}
          </div>
        </fieldset>
      );
    case 'duration':
      return (
        <fieldset>
          <legend className={LABEL}>{labelText(field)}</legend>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="sr-only">Days</span>
              <span className="relative block">
                <input type="number" min="1" className={`${INPUT} pr-16`} value={value.days} onChange={(e) => onChange({ ...value, days: e.target.value })} />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400 uppercase" aria-hidden="true">Days</span>
              </span>
            </label>
            <label className="block">
              <span className="sr-only">Nights</span>
              <span className="relative block">
                <input type="number" min="0" className={`${INPUT} pr-16`} value={value.nights} onChange={(e) => onChange({ ...value, nights: e.target.value })} />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400 uppercase" aria-hidden="true">Nights</span>
              </span>
            </label>
          </div>
        </fieldset>
      );
    case 'itinerary':
      return (
        <fieldset>
          <legend className={LABEL}>{labelText(field)}</legend>
          <div className="space-y-4">
            {value.length === 0 && <p className="text-sm text-gray-400">No days added yet.</p>}
            {value.map((day, index) => (
              <div key={index} className="grid grid-cols-[72px_1fr_auto] gap-3 items-start bg-gray-50 border border-gray-100 rounded-lg p-3">
                <label className="block">
                  <span className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Day</span>
                  <input type="number" min="1" className={`${INPUT} px-3`} aria-label="Day number" value={day.day} onChange={(e) => onChange(value.map((d, i) => (i === index ? { ...d, day: e.target.value } : d)))} />
                </label>
                <div className="space-y-2 pt-5">
                  <input className={INPUT} aria-label={`Day ${day.day} title`} placeholder="Title, e.g. Kochi to Munnar" value={day.title} onChange={(e) => onChange(value.map((d, i) => (i === index ? { ...d, title: e.target.value } : d)))} />
                  <textarea className={INPUT} rows={2} aria-label={`Day ${day.day} plan`} placeholder="What happens that day" value={day.description} onChange={(e) => onChange(value.map((d, i) => (i === index ? { ...d, description: e.target.value } : d)))} />
                </div>
                <button type="button" onClick={() => onChange(value.filter((_, i) => i !== index))} className="mt-5 p-2 text-red-600 hover:bg-red-50 rounded text-sm" aria-label={`Remove day ${day.day}`}>Remove</button>
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() => onChange([...value, { day: (Number(value[value.length - 1]?.day) || 0) + 1, title: '', description: '' }])}
            className="mt-4 px-4 py-2 bg-gray-200 text-gray-700 text-xs font-bold uppercase tracking-wider rounded hover:bg-gray-300 transition-colors"
          >
            + Add a Day
          </button>
        </fieldset>
      );
    default:
      return <div>{label}<input id={id} className={INPUT} value={value} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} /><Hint field={field} /></div>;
  }
};

const FormBody = ({ resource, initial, id, refs }) => {
  const navigate = useNavigate();
  const [values, setValues] = useState(initial);
  const [saving, setSaving] = useState(false);
  const fieldByName = Object.fromEntries(resource.fields.map((f) => [f.name, f]));
  const set = (name) => (v) => setValues((prev) => ({ ...prev, [name]: v }));

  const submit = async (event) => {
    event.preventDefault();
    const problem = validate(resource, values);
    if (problem) return toast.error(problem);
    setSaving(true);
    try {
      const payload = toPayload(resource, values);
      if (id) await catalogAPI.update(resource.path, id, payload);
      else await catalogAPI.create(resource.path, payload);
      toast.success(`${resource.label} saved`);
      navigate(`/admin/${resource.path}`);
    } catch (error) {
      toast.error(error);
    } finally {
      setSaving(false);
    }
    return undefined;
  };

  return (
    <form onSubmit={submit} className="p-6 md:p-8 space-y-8">
      {resource.sections.map((section) => (
        <div key={section.title}>
          <h2 className="text-lg font-bold text-black border-b border-gray-100 pb-2 mb-6">{section.title}</h2>
          <div className={GRID[section.cols]}>
            {section.fields.map((name) => {
              const field = fieldByName[name];
              return (
                <div key={name} className={field.full ? FULL[section.cols] : ''}>
                  <Field field={field} value={values[name]} refs={refs} onChange={set(name)} />
                </div>
              );
            })}
          </div>
        </div>
      ))}

      {'isActive' in values && (
        <div className="pt-6 border-t border-gray-100">
          <label className="flex items-center space-x-3 cursor-pointer">
            <input type="checkbox" className="h-5 w-5 rounded border-gray-300 shrink-0" checked={Boolean(values.isActive)} onChange={(e) => set('isActive')(e.target.checked)} />
            <span>
              <span className="text-gray-900 font-bold block">{resource.active.title}</span>
              <span className="text-gray-500 text-sm">{resource.active.text}</span>
            </span>
          </label>
        </div>
      )}

      <div className="flex items-center justify-end gap-4 pt-6 border-t border-gray-100">
        <Link to={`/admin/${resource.path}`} className="px-6 py-3 border border-gray-200 text-gray-600 font-bold uppercase tracking-wider text-sm rounded-lg hover:bg-gray-50 transition-colors">Cancel</Link>
        <button
          type="submit"
          disabled={saving}
          className="px-8 py-3 bg-black text-white font-bold uppercase tracking-wider text-sm rounded-lg hover:bg-gold hover:text-black transition-all shadow-lg hover:shadow-xl disabled:opacity-50"
        >
          {saving ? 'Saving...' : `${id ? 'Update' : 'Create'} ${resource.label}`}
        </button>
      </div>
    </form>
  );
};

const ResourceForm = ({ resource }) => {
  const { id } = useParams();
  const refPaths = [...new Set(resource.fields.filter((f) => f.type === 'ref' || f.type === 'refMulti').map((f) => f.resource))];
  const item = useAsync(id ? [resource.path, id] : null, loadItem);
  const refs = useAsync(refPaths.length ? refPaths : null, loadRefs);
  const back = `/admin/${resource.path}`;

  if (item.loading || refs.loading) return <PageLoader fullScreen={false} />;
  if (item.error) {
    return (
      <div className="max-w-3xl mx-auto bg-white rounded-xl p-12 text-center border border-gray-100 shadow-sm">
        <p className="text-gray-600 mb-6">This {resource.label.toLowerCase()} could not be found. It may have been deleted.</p>
        <Link to={back} className="text-gold font-bold uppercase tracking-wider text-xs hover:text-black transition-colors">← Back to {resource.navLabel}</Link>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto md:py-4">
      <div className="mb-8 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">{id ? `Edit ${resource.label}` : `Add New ${resource.label}`}</h1>
          <p className="mt-2 text-sm text-gray-600">{id ? resource.editText : resource.createText}</p>
        </div>
        <Link to={back} className="text-gray-500 hover:text-black font-medium text-sm flex items-center self-start sm:self-auto">
          <span className="mr-2" aria-hidden="true">←</span> Back to {resource.navLabel}
        </Link>
      </div>

      <div className="bg-white rounded-xl shadow-lg border border-gray-100 overflow-hidden">
        <FormBody key={item.data?._id || 'new'} resource={resource} id={id} refs={refs.data} initial={toFormValues(resource, item.data)} />
      </div>
    </div>
  );
};

export default ResourceForm;
