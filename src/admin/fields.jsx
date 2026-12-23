// Form controls for the CMS editor. Each field reads and writes one path of the item.
import { useRef, useState } from 'react';
import { storage, upload } from './api';
import { Icon } from './icons';

export const getPath = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
export function setPath(obj, path, v) {
  const [k, ...rest] = path.split('.');
  const next = Array.isArray(obj) ? [...obj] : { ...(obj || {}) };
  next[k] = rest.length ? setPath(next[k], rest.join('.'), v) : v;
  return next;
}

const opt = (o) => (Array.isArray(o) ? o : [o, o]);

function Upload({ accept, onDone, label = 'Upload', disabled }) {
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true); setErr('');
    try { onDone((await upload(file)).url); } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  return (
    <>
      <button type="button" className="adm-btn sm" onClick={() => ref.current?.click()} disabled={busy || disabled}>
        <Icon n="upload" /> {busy ? 'Uploading…' : label}
      </button>
      <input ref={ref} type="file" accept={accept} hidden onChange={pick} />
      {err && <span className="adm-err">{err}</span>}
    </>
  );
}

function Control({ f, value, onChange, readOnly }) {
  const common = { disabled: readOnly, id: f.id };
  switch (f.type) {
    case 'textarea':
      return <textarea {...common} rows={f.rows || 3} value={value ?? ''} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} />;
    case 'number':
      return <input {...common} type="number" value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} />;
    case 'date':
      return <input {...common} type="date" value={value ?? ''} onChange={(e) => onChange(e.target.value)} />;
    case 'select':
      return (
        <select {...common} value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
          <option value="">—</option>
          {f.options.map((o) => { const [v, l] = opt(o); return <option key={v} value={v}>{l}</option>; })}
          {value && !f.options.some((o) => opt(o)[0] === value) && <option value={value}>{value}</option>}
        </select>
      );
    case 'checkbox': {
      const on = f.defaultTrue ? value !== false : !!value;
      return (
        <label className="adm-switch">
          <input type="checkbox" disabled={readOnly} checked={on} onChange={(e) => onChange(e.target.checked)} />
          <span /> {on ? 'Yes' : 'No'}
        </label>
      );
    }
    case 'multi': {
      const list = Array.isArray(value) ? value : [];
      return (
        <div className="adm-chips">
          {f.options.map((o) => {
            const [v, l] = opt(o);
            const on = list.includes(v);
            return (
              <button type="button" key={v} disabled={readOnly} className={`adm-chip${on ? ' on' : ''}`}
                onClick={() => onChange(on ? list.filter((x) => x !== v) : [...list, v])}>
                {on && <Icon n="check" />}{l}
              </button>
            );
          })}
        </div>
      );
    }
    case 'tags':
      return <TagInput value={value} onChange={onChange} readOnly={readOnly} />;
    case 'lines':
      return <LinesInput value={value} onChange={onChange} readOnly={readOnly} />;
    case 'image':
    case 'video': {
      const isVideo = f.type === 'video';
      // Videos are not uploaded (no paid file storage): paste their address.
      const canUpload = !readOnly && (isVideo ? storage.files : storage.images);
      return (
        <div className="adm-media">
          <div className="adm-media-prev">
            {value ? (isVideo ? <video src={value} muted preload="metadata" /> : <img src={value} alt="" />) : <Icon n={isVideo ? 'play' : 'image'} />}
          </div>
          <div className="adm-media-side">
            <input type="text" disabled={readOnly} value={value ?? ''} placeholder={isVideo ? 'Video address, e.g. /work/…/film.mp4' : 'Upload, or paste an image URL'} onChange={(e) => onChange(e.target.value)} />
            {(canUpload || (value && !readOnly)) && (
              <div className="adm-row">
                {canUpload && <Upload accept={isVideo ? 'video/mp4,video/webm' : 'image/jpeg,image/png,image/webp,image/avif,image/gif'} onDone={onChange} label={value ? 'Replace' : 'Upload'} />}
                {value && !readOnly && <button type="button" className="adm-btn sm ghost" onClick={() => onChange('')}>Remove</button>}
              </div>
            )}
          </div>
        </div>
      );
    }
    case 'pairs': {
      const list = Array.isArray(value) ? value : [];
      const set = (i, j, v) => onChange(list.map((p, n) => (n === i ? Object.assign([...p], { [j]: v }) : p)));
      return (
        <div className="adm-pairs">
          {list.map((p, i) => (
            <div className="adm-pair" key={i}>
              <input disabled={readOnly} value={p[0] ?? ''} placeholder={f.labels?.[0]} onChange={(e) => set(i, 0, e.target.value)} />
              <input disabled={readOnly} value={p[1] ?? ''} placeholder={f.labels?.[1]} onChange={(e) => set(i, 1, e.target.value)} />
              {!readOnly && <button type="button" className="adm-icon-btn" aria-label="Remove" onClick={() => onChange(list.filter((_, n) => n !== i))}><Icon n="x" /></button>}
            </div>
          ))}
          {!readOnly && <button type="button" className="adm-btn sm ghost" onClick={() => onChange([...list, ['', '']])}><Icon n="plus" /> Add row</button>}
        </div>
      );
    }
    case 'object':
      return (
        <div className="adm-sub">
          {f.fields.map((sf) => (
            <Field key={sf.key} f={sf} readOnly={readOnly} value={value?.[sf.key]}
              onChange={(v) => onChange({ ...(value || {}), [sf.key]: v })} />
          ))}
        </div>
      );
    case 'list':
      return <ListField f={f} value={value} onChange={onChange} readOnly={readOnly} />;
    default:
      return <input {...common} type="text" value={value ?? ''} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} />;
  }
}

// Paragraphs, one per line. Keeps its own text so blank lines survive while typing.
function LinesInput({ value, onChange, readOnly }) {
  const [draft, setDraft] = useState(() => (Array.isArray(value) ? value.join('\n\n') : value ?? ''));
  const parse = (t) => t.split(/\n+/).map((s) => s.trim()).filter(Boolean);
  return (
    <textarea disabled={readOnly} rows={Math.min(16, Math.max(3, draft.split('\n').length + 1))} value={draft}
      placeholder="Write each paragraph on its own line…"
      onChange={(e) => { setDraft(e.target.value); onChange(parse(e.target.value)); }} />
  );
}

function TagInput({ value, onChange, readOnly }) {
  const list = Array.isArray(value) ? value : [];
  const [draft, setDraft] = useState('');
  const add = () => { const t = draft.trim().replace(/,$/, ''); if (t && !list.includes(t)) onChange([...list, t]); setDraft(''); };
  return (
    <div className="adm-tags">
      {list.map((t) => (
        <span className="adm-tag" key={t}>{t}{!readOnly && <button type="button" aria-label={`Remove ${t}`} onClick={() => onChange(list.filter((x) => x !== t))}><Icon n="x" /></button>}</span>
      ))}
      {!readOnly && (
        <input value={draft} placeholder="Type and press Enter" onChange={(e) => setDraft(e.target.value)} onBlur={add}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); } else if (e.key === 'Backspace' && !draft && list.length) onChange(list.slice(0, -1)); }} />
      )}
    </div>
  );
}

function ListField({ f, value, onChange, readOnly }) {
  const list = Array.isArray(value) ? value : [];
  const set = (i, v) => onChange(list.map((x, n) => (n === i ? v : x)));
  const move = (i, d) => { const j = i + d; if (j < 0 || j >= list.length) return; const next = [...list]; [next[i], next[j]] = [next[j], next[i]]; onChange(next); };
  return (
    <div className="adm-list">
      {list.map((item, i) => (
        <div className="adm-list-item" key={i}>
          <div className="adm-list-head">
            <span>{f.item} {i + 1}{item?.title || item?.name || item?.q ? ` · ${item.title || item.name || item.q}` : ''}</span>
            {!readOnly && (
              <span className="adm-row">
                <button type="button" className="adm-icon-btn" aria-label="Move up" onClick={() => move(i, -1)} disabled={i === 0}><Icon n="up" /></button>
                <button type="button" className="adm-icon-btn" aria-label="Move down" onClick={() => move(i, 1)} disabled={i === list.length - 1}><Icon n="down" /></button>
                <button type="button" className="adm-icon-btn danger" aria-label="Remove" onClick={() => onChange(list.filter((_, n) => n !== i))}><Icon n="trash" /></button>
              </span>
            )}
          </div>
          <div className="adm-sub">
            {f.fields.map((sf) => (
              <Field key={sf.key} f={sf} readOnly={readOnly} value={item?.[sf.key]} onChange={(v) => set(i, { ...(item || {}), [sf.key]: v })} />
            ))}
          </div>
        </div>
      ))}
      {!readOnly && <button type="button" className="adm-btn sm ghost" onClick={() => onChange([...list, {}])}><Icon n="plus" /> Add {f.item}</button>}
    </div>
  );
}

export function Field({ f, value, onChange, readOnly }) {
  const wide = ['textarea', 'lines', 'list', 'pairs', 'object', 'image', 'video', 'tags', 'multi'].includes(f.type);
  return (
    <div className={`adm-field${wide ? ' wide' : ''}`}>
      <label className="adm-label">{f.label}{f.required && <i> *</i>}</label>
      <Control f={f} value={value} onChange={onChange} readOnly={readOnly} />
      {f.help && <small className="adm-help">{f.help}</small>}
    </div>
  );
}

/** Fields the form doesn't list, edited as JSON (only shown when an item has any). */
export function OtherFields({ value, known, onChange, readOnly }) {
  const extra = Object.fromEntries(Object.entries(value || {}).filter(([k]) => !known.includes(k) && k !== 'id'));
  const text = JSON.stringify(extra, null, 2);
  const [draft, setDraft] = useState(null);
  const [err, setErr] = useState('');
  if (!Object.keys(extra).length && draft === null) return null;
  return (
    <details className="adm-advanced">
      <summary>Other fields <small>({Object.keys(extra).length}, as JSON)</small></summary>
      <textarea className="mono" rows={Math.min(24, text.split('\n').length + 1)} disabled={readOnly} value={draft ?? text}
        onChange={(e) => {
          setDraft(e.target.value);
          try {
            const parsed = JSON.parse(e.target.value || '{}');
            if (typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Must be a JSON object');
            setErr('');
            const kept = Object.fromEntries(Object.entries(value || {}).filter(([k]) => known.includes(k) || k === 'id'));
            onChange({ ...kept, ...parsed });
          } catch (x) { setErr(x.message); }
        }} />
      {err && <small className="adm-err">{err}</small>}
    </details>
  );
}
