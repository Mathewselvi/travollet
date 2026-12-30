import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import ImageUploader from './ImageUploader';
import PageLoader from '../ui/PageLoader';
import { catalogAPI } from '../../utils/api';
import { splitCommas } from '../../utils/itemText';
import { toast } from '../../utils/toast';
import { imagesUploading } from '../../utils/upload';
import useAsync from '../../utils/useAsync';

const LABEL = 'block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2';
const INPUT = 'w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:border-black transition-colors text-black placeholder-gray-400';
const HINT = 'mt-1 text-xs text-gray-400';
const GRID = { 1: 'grid grid-cols-1 gap-6', 2: 'grid grid-cols-1 md:grid-cols-2 gap-6', 3: 'grid grid-cols-1 md:grid-cols-3 gap-6' };
const FULL = { 1: '', 2: 'md:col-span-2', 3: 'md:col-span-3' };

const SUB_LABEL = 'block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ROW_COLS = { 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3', 4: 'sm:grid-cols-2 lg:grid-cols-4', 5: 'sm:grid-cols-3 lg:grid-cols-5' };
const ROW_WIDE = { 2: 'sm:col-span-2', 3: 'sm:col-span-3', 4: 'sm:col-span-2 lg:col-span-4', 5: 'sm:col-span-3 lg:col-span-5' };

const listToText = (items) => (Array.isArray(items) ? items.join('\n') : '');
const textToList = (text) => String(text || '').split('\n').map((s) => s.trim()).filter(Boolean);
const blank = (v) => v === '' || v === null || v === undefined || (Array.isArray(v) && !v.length);
// "2026-12-24T00:00:00.000Z" → "2026-12-24" (dates are saved at midnight UTC).
const dayText = (v) => (v ? String(v).slice(0, 10) : '');
const pointText = (v) => (v && typeof v === 'object' && v.lat !== undefined && v.lat !== null ? `${v.lat}, ${v.lng}` : (typeof v === 'string' ? v : ''));

// One value inside a repeatable row (a room type, a start time…), saved → form and back.
const subToForm = (sub, v) => {
  if (sub.type === 'tags') return Array.isArray(v) ? v.join(', ') : '';
  if (sub.type === 'images') return Array.isArray(v) ? v.filter(Boolean) : [];
  if (sub.type === 'date') return dayText(v);
  return v ?? '';
};
const subToPayload = (sub, v) => {
  if (sub.type === 'tags') return splitCommas(v);
  if (sub.type === 'number' || sub.type === 'money') return blank(v) ? undefined : Number(v);
  if (sub.type === 'images') return v;
  if (sub.type === 'date') return v || undefined;
  return String(v ?? '').trim() || undefined;
};
const newRow = (field) => Object.fromEntries(field.fields.map((sub) => [sub.name, subToForm(sub, sub.default)]));

// A stay's full property: saved { _id, pricePerNight, costPerNight, maxGuests } (or nothing) →
// form values with `offered`, and back.
const wholeToForm = (v) => ({
  offered: Boolean(v),
  ...(v?._id ? { _id: v._id } : {}),
  pricePerNight: v?.pricePerNight ?? '',
  costPerNight: v?.costPerNight ?? '',
  maxGuests: v?.maxGuests ?? ''
});
const wholeToPayload = (v) => (v?.offered ? {
  ...(v._id ? { _id: v._id } : {}),
  pricePerNight: Number(v.pricePerNight),
  ...(blank(v.costPerNight) ? {} : { costPerNight: Number(v.costPerNight) }),
  maxGuests: Number(v.maxGuests)
} : null);
const wholeProblem = (v) => {
  if (!v?.offered) return null;
  if (blank(v.pricePerNight)) return 'Full property: add the price per night.';
  if (blank(v.maxGuests)) return 'Full property: add the most guests it takes.';
  return numberProblem('Full property: price per night', v.pricePerNight, {})
    || (blank(v.costPerNight) ? null : numberProblem('Full property: your cost per night', v.costPerNight, {}))
    || numberProblem('Full property: most guests', v.maxGuests, { min: 1, max: 200, whole: true });
};
const rowIsBlank = (field, row) => !row._id && field.fields.every((sub) => blank(row[sub.name]) || (sub.default !== undefined && String(row[sub.name]) === String(sub.default)));

// Saved item → form values.
const toFormValues = (resource, item) => Object.fromEntries(resource.fields.map((f) => {
  const v = item?.[f.name];
  switch (f.type) {
    case 'list': return [f.name, listToText(v)];
    case 'date': return [f.name, dayText(v)];
    case 'coordinates': return [f.name, pointText(v)];
    case 'rows': return [f.name, ((v && v.length ? v : f.fromItem?.(item)) || []).map((row) => ({
      ...(row._id ? { _id: row._id } : {}),
      ...Object.fromEntries(f.fields.map((sub) => [sub.name, subToForm(sub, row[sub.name])]))
    }))];
    case 'wholeProperty': return [f.name, wholeToForm(v)];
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
    case 'date': return [f.name, v || null];
    case 'coordinates': return [f.name, String(v || '').trim() || null];
    case 'checkbox': return [f.name, Boolean(v)];
    case 'wholeProperty': return [f.name, wholeToPayload(v)];
    case 'rows': return [f.name, v.filter((row) => !rowIsBlank(f, row)).map((row) => {
      const out = row._id ? { _id: row._id } : {};
      for (const sub of f.fields) {
        const value = subToPayload(sub, row[sub.name]);
        if (value !== undefined) out[sub.name] = value;
      }
      return out;
    })];
    case 'text':
    case 'textarea': return [f.name, String(v || '').trim()];
    default: return [f.name, v];
  }
}));

const numberProblem = (label, v, { min = 0, max, whole }) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < min) return `${label} must be ${min} or more.`;
  if (max !== undefined && n > max) return `${label} must be ${max} or less.`;
  if (whole && !Number.isInteger(n)) return `${label} must be a whole number.`;
  return null;
};

const rowsProblem = (field, rows) => {
  for (const [index, row] of rows.entries()) {
    if (rowIsBlank(field, row)) continue;
    const where = `${field.itemLabel || field.label} ${index + 1}`;
    for (const sub of field.fields) {
      const v = row[sub.name];
      if (sub.required && (blank(v) || String(v).trim() === '')) return `${where}: ${sub.label} is required.`;
      if ((sub.type === 'number' || sub.type === 'money') && !blank(v)) {
        const problem = numberProblem(`${where}: ${sub.label}`, v, { min: sub.min ?? 0, max: sub.max, whole: sub.type === 'number' });
        if (problem) return problem;
      }
      if (sub.type === 'monthDay' && !blank(v) && !/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v)) return `${where}: choose the month and the day for ${sub.label.toLowerCase()}.`;
    }
    if (field.check) {
      const problem = field.check(row);
      if (problem) return `${where}: ${problem}`;
    }
  }
  if (field.unique) {
    const keys = rows.filter((row) => !rowIsBlank(field, row)).map((row) => row[field.unique]);
    if (new Set(keys).size !== keys.length) return `${field.label}: each ${field.uniqueLabel || field.unique} can be added once.`;
  }
  return null;
};

const fieldOf = (resource, name) => resource.fields.find((f) => f.name === name);

const validate = (resource, values) => {
  for (const f of resource.fields) {
    if (f.showWhen && !f.showWhen(values)) continue;
    const v = values[f.name];
    // e.g. a stay's own price is worked out from its room types when it has some.
    const covered = f.requiredUnless && values[f.requiredUnless]?.some((row) => !rowIsBlank(fieldOf(resource, f.requiredUnless), row));
    if (f.required && !covered) {
      if (f.type === 'images' && !v.length) return `Add at least one photo (${f.label}).`;
      if (f.type === 'image' && !v) return `Add the ${f.label.toLowerCase()}.`;
      if (['text', 'textarea', 'select', 'ref'].includes(f.type) && !String(v || '').trim()) return `${f.label} is required.`;
      if (['number', 'money'].includes(f.type) && (v === '' || v === null)) return `${f.label} is required.`;
    }
    if (['number', 'money'].includes(f.type) && v !== '' && v !== null) {
      const problem = numberProblem(f.label, v, { min: f.min ?? 0, max: f.max, whole: f.type === 'number' && !f.decimals });
      if (problem) return problem;
    }
    if (f.type === 'rows') {
      const problem = rowsProblem(f, v);
      if (problem) return problem;
    }
    if (f.type === 'wholeProperty') {
      const problem = wholeProblem(v);
      if (problem) return problem;
    }
    if (f.type === 'duration') {
      const days = Number(v.days);
      const nights = Number(v.nights);
      if (!Number.isInteger(days) || days < 1) return 'Days must be at least 1.';
      if (!Number.isInteger(nights) || nights < 0 || nights > days) return 'Nights must be between 0 and the number of days.';
    }
  }
  return resource.check?.(values) || null;
};

const loadItem = ([path, id]) => catalogAPI.get(path, id).then((r) => r.data);
const loadRefs = (paths) => Promise.all(paths.map((p) => catalogAPI.list(p).then((r) => [p, r.data]))).then(Object.fromEntries);

const labelText = (field) => `${field.label}${field.required ? ' *' : ''}`;
const Hint = ({ field }) => (field.hint ? <p className={HINT}>{field.hint}</p> : null);

// "MM-DD": a day that comes back every year.
const MonthDay = ({ value, onChange, label }) => {
  const [month = '', day = ''] = String(value || '').split('-');
  return (
    <div className="grid grid-cols-[1fr_88px] gap-2">
      <select aria-label={`${label}: month`} className={`${INPUT} px-3`} value={month} onChange={(e) => onChange(`${e.target.value}-${day || '01'}`)}>
        <option value="">Month</option>
        {MONTHS.map((name, i) => <option key={name} value={String(i + 1).padStart(2, '0')}>{name}</option>)}
      </select>
      <select aria-label={`${label}: day`} className={`${INPUT} px-3`} value={day} onChange={(e) => onChange(`${month || '01'}-${e.target.value}`)}>
        <option value="">Day</option>
        {Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0')).map((d) => <option key={d} value={d}>{Number(d)}</option>)}
      </select>
    </div>
  );
};

// One input inside a repeatable row.
const SubField = ({ sub, value, onChange, label }) => {
  const common = { 'aria-label': label, className: `${INPUT} px-3`, value, onChange: (e) => onChange(e.target.value) };
  switch (sub.type) {
    case 'number':
      return <input type="number" inputMode="numeric" min={sub.min ?? 0} max={sub.max} step="1" placeholder={sub.placeholder} {...common} />;
    case 'money':
      return (
        <span className="relative block">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true">₹</span>
          <input type="number" inputMode="numeric" min="0" step="1" placeholder={sub.placeholder} {...common} className={`${INPUT} pl-7 pr-3`} />
        </span>
      );
    case 'date':
      return <input type="date" {...common} />;
    case 'time':
      return <input type="time" {...common} />;
    case 'select':
      return (
        <select {...common}>
          {!sub.required && <option value="">{sub.empty || 'Choose…'}</option>}
          {sub.required && !value && <option value="">Choose…</option>}
          {sub.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      );
    case 'monthDay':
      return <MonthDay value={value} onChange={onChange} label={label} />;
    case 'images':
      return <ImageUploader value={value} onChange={onChange} multiple hint={sub.hint} />;
    case 'textarea':
      return <textarea rows={2} placeholder={sub.placeholder} {...common} />;
    default:
      return <input placeholder={sub.placeholder} {...common} />;
  }
};

// A list of small records edited in place: room types, meal plans, seasons, start times…
const Rows = ({ field, value, onChange }) => {
  const cols = field.cols || Math.min(field.fields.filter((sub) => !sub.wide).length, 4);
  const update = (index, name, v) => onChange(value.map((row, i) => (i === index ? { ...row, [name]: v } : row)));
  const itemLabel = field.itemLabel || field.label;
  return (
    <fieldset>
      <legend className={LABEL}>{field.label}</legend>
      {field.hint && <p className={`${HINT} -mt-1 mb-3`}>{field.hint}</p>}
      <div className="space-y-3">
        {value.length === 0 && <p className="text-sm text-gray-400">{field.emptyText || 'None added yet.'}</p>}
        {value.map((row, index) => (
          <div key={row._id || index} className="bg-gray-50 border border-gray-100 rounded-lg p-3">
            <div className="flex items-center justify-between gap-3 mb-2">
              <p className="text-xs font-bold text-gray-500">{itemLabel} {index + 1}{field.titleOf?.(row) ? `: ${field.titleOf(row)}` : ''}</p>
              <button type="button" onClick={() => onChange(value.filter((_, i) => i !== index))} className="px-2 py-1 text-red-600 hover:bg-red-50 rounded text-sm" aria-label={`Remove ${itemLabel.toLowerCase()} ${index + 1}`}>Remove</button>
            </div>
            <div className={`grid grid-cols-1 ${ROW_COLS[cols] || ''} gap-3`}>
              {field.fields.map((sub) => (
                <div key={sub.name} className={sub.wide ? ROW_WIDE[cols] || '' : ''}>
                  <span className={SUB_LABEL} aria-hidden="true">{sub.label}{sub.required ? ' *' : ''}</span>
                  <SubField sub={sub} value={row[sub.name]} onChange={(v) => update(index, sub.name, v)} label={`${itemLabel} ${index + 1}: ${sub.label}`} />
                  {sub.hint && sub.type !== 'images' && <p className={HINT}>{sub.hint}</p>}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={() => onChange([...value, newRow(field)])}
        className="mt-4 px-4 py-2 bg-gray-200 text-gray-700 text-xs font-bold uppercase tracking-wider rounded hover:bg-gray-300 transition-colors"
      >
        + {field.addLabel || `Add ${itemLabel}`}
      </button>
    </fieldset>
  );
};

// "Can guests book the full property?" Yes shows its price, our cost and the most guests.
const WholePropertyField = ({ field, value, onChange }) => {
  const set = (patch) => onChange({ ...value, ...patch });
  const choices = [[true, 'Yes'], [false, 'No, rooms only']];
  return (
    <fieldset>
      <legend className={LABEL}>{field.label}</legend>
      <div className="grid max-w-sm grid-cols-2 gap-2" role="radiogroup" aria-label={field.label}>
        {choices.map(([yes, text]) => (
          <button
            key={text}
            type="button"
            role="radio"
            aria-checked={value.offered === yes}
            onClick={() => set({ offered: yes })}
            className={`rounded-lg border px-4 py-3 text-sm font-bold transition-colors ${value.offered === yes ? 'border-black bg-black text-white' : 'border-gray-200 bg-gray-50 text-gray-600 hover:border-black'}`}
          >
            {text}
          </button>
        ))}
      </div>
      {value.offered && (
        <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-3">
          <div>
            <label htmlFor="whole-price" className={LABEL}>Price per Night *</label>
            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true">₹</span>
              <input id="whole-price" type="number" inputMode="numeric" min="0" step="1" className={`${INPUT} pl-8`} value={value.pricePerNight} onChange={(e) => set({ pricePerNight: e.target.value })} />
            </div>
            <p className={HINT}>One price for the whole place</p>
          </div>
          <div>
            <label htmlFor="whole-cost" className={LABEL}>Your Cost per Night</label>
            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true">₹</span>
              <input id="whole-cost" type="number" inputMode="numeric" min="0" step="1" className={`${INPUT} pl-8`} value={value.costPerNight} onChange={(e) => set({ costPerNight: e.target.value })} />
            </div>
            <p className={HINT}>What the owner charges you. Only you see this.</p>
          </div>
          <div>
            <label htmlFor="whole-guests" className={LABEL}>Most Guests *</label>
            <input id="whole-guests" type="number" inputMode="numeric" min="1" max="200" step="1" placeholder="e.g. 25" className={INPUT} value={value.maxGuests} onChange={(e) => set({ maxGuests: e.target.value })} />
            <p className={HINT}>With extra beds</p>
          </div>
        </div>
      )}
    </fieldset>
  );
};

const Field = ({ field, value, onChange, refs }) => {
  const id = `field-${field.name}`;
  const label = <label htmlFor={id} className={LABEL}>{labelText(field)}</label>;

  switch (field.type) {
    case 'textarea':
      return <div>{label}<textarea id={id} rows={field.rows || 4} className={INPUT} value={value} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} /><Hint field={field} /></div>;
    case 'number':
      return <div>{label}<input id={id} type="number" inputMode={field.decimals ? 'decimal' : 'numeric'} min={field.min ?? 0} max={field.max} step={field.decimals ? 'any' : '1'} className={INPUT} value={value} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} /><Hint field={field} /></div>;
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
    case 'date':
      return <div>{label}<input id={id} type="date" className={INPUT} value={value} onChange={(e) => onChange(e.target.value)} /><Hint field={field} /></div>;
    case 'coordinates':
      return <div>{label}<input id={id} className={INPUT} value={value} inputMode="decimal" placeholder={field.placeholder || '10.0889, 77.0595'} onChange={(e) => onChange(e.target.value)} /><Hint field={field} /></div>;
    case 'checkbox':
      return (
        <label htmlFor={id} className="flex items-start gap-3 cursor-pointer">
          <input id={id} type="checkbox" className="h-5 w-5 mt-0.5 rounded border-gray-300 shrink-0" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} />
          <span>
            <span className="text-gray-900 font-bold block text-sm">{field.label}</span>
            {field.hint && <span className="text-gray-500 text-sm">{field.hint}</span>}
          </span>
        </label>
      );
    case 'rows':
      return <Rows field={field} value={value} onChange={onChange} />;
    case 'wholeProperty':
      return <WholePropertyField field={field} value={value} onChange={onChange} />;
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

// Whether the open form has changes not saved yet (for the "Back" link above the form).
let pendingChanges = false;
const confirmLeave = (event) => {
  if (pendingChanges && !window.confirm('You have changes that are not saved. Leave without saving?')) event.preventDefault();
};

const FormBody = ({ resource, initial, id, refs }) => {
  const navigate = useNavigate();
  const [values, setValues] = useState(initial);
  // What was last saved (or loaded), to tell whether there are changes not saved yet.
  const [savedValues, setSavedValues] = useState(initial);
  const [saving, setSaving] = useState(false);
  const formRef = useRef(null);
  const closeAfterSave = useRef(false);
  const fieldByName = Object.fromEntries(resource.fields.map((f) => [f.name, f]));
  const set = (name) => (v) => setValues((prev) => ({ ...prev, [name]: v }));
  const unsaved = JSON.stringify(values) !== JSON.stringify(savedValues);
  const back = `/admin/${resource.path}`;

  useEffect(() => {
    pendingChanges = unsaved;
    return () => { pendingChanges = false; };
  }, [unsaved]);

  // Closing the tab or reloading with changes not saved: the browser asks first.
  useEffect(() => {
    if (!unsaved) return undefined;
    const warn = (event) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  // Ctrl + S / Cmd + S saves, as in other editors.
  useEffect(() => {
    const onKey = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        closeAfterSave.current = false;
        formRef.current?.requestSubmit();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    const close = closeAfterSave.current;
    closeAfterSave.current = false;
    const problem = validate(resource, values);
    if (problem) return toast.error(problem);
    if (imagesUploading()) return toast.error('A photo is still being added. Please wait a moment, then save.');
    setSaving(true);
    try {
      const payload = toPayload(resource, values);
      const { data } = id ? await catalogAPI.update(resource.path, id, payload) : await catalogAPI.create(resource.path, payload);
      setSavedValues(values);
      toast.success(`${resource.label} saved`);
      if (close) navigate(back);
      // A new item: keep editing it, now as a saved one.
      else if (!id && data?.item?._id) navigate(`${back}/${data.item._id}`, { replace: true });
    } catch (error) {
      toast.error(error);
    } finally {
      setSaving(false);
    }
    return undefined;
  };

  return (
    <form ref={formRef} onSubmit={submit} className="space-y-8 p-6 pb-0 md:p-8 md:pb-0">
      {resource.sections.map((section) => {
        if (section.showWhen && !section.showWhen(values)) return null;
        return (
          <div key={section.title}>
            <h2 className={`text-lg font-bold text-black border-b border-gray-100 pb-2 ${section.note ? 'mb-3' : 'mb-6'}`}>{section.title}</h2>
            {section.note && <p className="text-sm text-gray-500 mb-6">{section.note}</p>}
            <div className={GRID[section.cols]}>
              {section.fields.map((name) => {
                const field = fieldByName[name];
                if (field.showWhen && !field.showWhen(values)) return null;
                return (
                  <div key={name} className={field.full ? FULL[section.cols] : ''}>
                    <Field field={field} value={values[name]} refs={refs} onChange={set(name)} />
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}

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

      {/* Always in view at the bottom of the screen, however long the form is. */}
      <div className="sticky bottom-0 z-20 -mx-6 flex flex-col gap-3 rounded-b-xl border-t border-gray-200 bg-white/95 px-6 py-4 backdrop-blur sm:flex-row sm:items-center sm:justify-between md:-mx-8 md:px-8">
        <p className="flex items-center gap-2 text-sm" aria-live="polite">
          {unsaved ? (
            <><span className="h-2.5 w-2.5 rounded-full bg-amber-500" aria-hidden="true" /><span className="font-medium text-amber-700">Not saved yet</span></>
          ) : id ? (
            <><span className="h-2.5 w-2.5 rounded-full bg-green-500" aria-hidden="true" /><span className="text-gray-500">All changes saved</span></>
          ) : (
            <span className="text-gray-500">Fill in the form, then save</span>
          )}
          <span className="hidden text-xs text-gray-400 lg:inline">· Ctrl + S to save</span>
        </p>
        <div className="grid grid-cols-3 gap-2 sm:flex sm:items-center sm:justify-end sm:gap-3">
          <Link to={back} onClick={confirmLeave} className="px-2 py-3 text-center border border-gray-200 text-gray-600 font-bold uppercase tracking-wide text-[11px] rounded-lg hover:bg-gray-50 transition-colors sm:px-5 sm:tracking-wider sm:text-xs">Cancel</Link>
          <button
            type="submit"
            disabled={saving}
            onClick={() => { closeAfterSave.current = true; }}
            className="px-2 py-3 border border-black text-black font-bold uppercase tracking-wide text-[11px] rounded-lg hover:bg-black hover:text-white transition-colors disabled:opacity-50 sm:px-5 sm:tracking-wider sm:text-xs"
          >
            Save &amp; Close
          </button>
          <button
            type="submit"
            disabled={saving}
            onClick={() => { closeAfterSave.current = false; }}
            className="px-2 py-3 bg-black text-white font-bold uppercase tracking-wide text-[11px] rounded-lg hover:bg-gold hover:text-black transition-all shadow-lg disabled:opacity-50 sm:px-6 sm:tracking-wider sm:text-xs"
          >
            {saving ? 'Saving…' : <>Save<span className="hidden sm:inline"> Changes</span></>}
          </button>
        </div>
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
        <Link to={back} onClick={confirmLeave} className="text-gray-500 hover:text-black font-medium text-sm flex items-center self-start sm:self-auto">
          <span className="mr-2" aria-hidden="true">←</span> Back to {resource.navLabel}
        </Link>
      </div>

      <div className="bg-white rounded-xl shadow-lg border border-gray-100">
        <FormBody key={item.data?._id || 'new'} resource={resource} id={id} refs={refs.data} initial={toFormValues(resource, item.data)} />
      </div>
    </div>
  );
};

export default ResourceForm;
