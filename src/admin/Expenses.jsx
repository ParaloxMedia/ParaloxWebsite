// Expenses (/admin/expenses): anyone on the Hub adds a bill (photo or PDF) with what it was for;
// it records who added it. Main admins and billing access see everyone's, and the profit & loss
// (/admin/profit-loss): paid invoices minus expenses, month by month.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api';
import { Icon } from './icons';
import { Empty, Pill, csvCell, downloadCsv, fmtDate } from './ui';
import { combinedLkr } from '../data/expenseTotals.js';

export const CATEGORIES = {
  software: 'Software & subscriptions',
  ads: 'Ad spend',
  production: 'Production & equipment',
  freelancers: 'Freelancers & contractors',
  salaries: 'Salaries',
  rent: 'Rent & utilities',
  internet: 'Internet & phone',
  travel: 'Travel & transport',
  meals: 'Food & meetings',
  marketing: 'Marketing & events',
  office: 'Office supplies',
  fees: 'Bank & payment fees',
  tax: 'Taxes & government',
  other: 'Other',
};
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const today = () => new Date().toISOString().slice(0, 10);
const money = (cur, v) => `${cur} ${Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const sum = (list, cur) => list.filter((x) => x.currency === cur).reduce((t, x) => t + (Number(x.amount) || 0), 0);
const totals = (list) => {
  const by = {};
  for (const x of list) by[x.currency] = (by[x.currency] || 0) + (Number(x.amount) || 0);
  const parts = Object.entries(by).map(([c, v]) => money(c, v));
  return parts.length ? parts.join(' · ') : money('LKR', 0);
};
const monthName = (ym) => { const [y, m] = ym.split('-'); return `${MONTHS[Number(m) - 1]} ${y}`; };
const who = (email = '') => email.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const Input = ({ label, wide, help, children }) => <div className={`adm-field${wide ? ' wide' : ''}`}><label className="adm-label">{label}</label>{children}{help && <span className="adm-help">{help}</span>}</div>;

const READ_MAX = 5 * 1024 * 1024;

// Phone photos of bills are made smaller (JPEG, at most 2000 px) so they upload fast and stay readable.
async function shrinkPhoto(file) {
  if (!/^image\//.test(file.type) || file.size < 900 * 1024) return file;
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return file;
  const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * scale), height: Math.round(bmp.height * scale) });
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82));
  return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
}

/* ---------- Data ---------- */

export function useExpenses(say, enabled) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [inbox, setInbox] = useState(null); // bills waiting for review
  const load = useCallback(() => api('expenses').then((r) => { setD(r); setErr(''); }).catch((e) => setErr(e.message)), []);
  const loadInbox = useCallback(() => api('expenses/inbox').then((r) => setInbox(r.items || [])).catch(() => setInbox([])), []);
  useEffect(() => { if (enabled && !d) load(); }, [enabled, d, load]);
  useEffect(() => { if (enabled && d && !d.setup && inbox === null) loadInbox(); }, [enabled, d, inbox, loadInbox]);
  const put = (x) => setD((v) => ({ ...v, expenses: v.expenses.some((y) => y.id === x.id) ? v.expenses.map((y) => (y.id === x.id ? x : y)) : [x, ...v.expenses] }));
  const run = async (fn, ok) => { try { const r = await fn(); if (ok) say(ok); return r; } catch (e) { say(e.message, true); return null; } };
  const actions = {
    load,
    create: async (fields, file, ok = 'Expense added') => {
      const form = new FormData();
      for (const [k, v] of Object.entries(fields)) form.append(k, v ?? '');
      if (file) form.append('file', await shrinkPhoto(file));
      const r = await run(() => api('expenses', { method: 'POST', form }), ok);
      if (r) put(r.expense);
      return r?.expense;
    },
    save: async (x, body, ok = 'Saved') => { const r = await run(() => api(`expenses/${x.id}`, { method: 'PATCH', body }), ok); if (r) put(r.expense); return r?.expense; },
    remove: async (x) => { const r = await run(() => api(`expenses/${x.id}`, { method: 'DELETE' }), 'Expense deleted'); if (r) setD((v) => ({ ...v, expenses: v.expenses.filter((y) => y.id !== x.id) })); return !!r; },
    attach: async (x, file) => { const form = new FormData(); form.append('file', await shrinkPhoto(file)); const r = await run(() => api(`expenses/${x.id}/file`, { method: 'POST', form }), 'Bill attached'); if (r) put(r.expense); return r?.expense; },
    read: async (file) => {
      const form = new FormData(); form.append('file', await shrinkPhoto(file));
      try { return (await api('expenses/read', { method: 'POST', form })).read; } catch (e) { return { error: e.message }; }
    },
    saveRegulars: async (regulars) => { const r = await run(() => api('expenses/regulars', { method: 'PUT', body: { regulars } }), 'Monthly payments saved'); if (r) setD((v) => ({ ...v, regulars: r.regulars })); return !!r; },
    // Bills read automatically: up to 10 per request. Photos are only made smaller when too large
    // to read, so the same file uploaded twice is recognised.
    ingest: async (files, paidWith) => {
      const out = [];
      for (let i = 0; i < files.length; i += 10) {
        const part = files.slice(i, i + 10);
        const form = new FormData();
        for (const fl of part) form.append('files', fl.size > READ_MAX ? await shrinkPhoto(fl) : fl);
        form.append('paidWith', paidWith);
        try { out.push(...(await api('expenses/inbox', { method: 'POST', form })).results); } catch (e) { out.push(...part.map((fl) => ({ name: fl.name, outcome: 'error', error: e.message }))); }
      }
      load(); loadInbox();
      return out;
    },
    approve: async (item, body) => {
      const r = await run(() => api(`expenses/inbox/${item.id}`, { method: 'POST', body }), 'Expense saved');
      if (r) { put(r.expense); setInbox((v) => (v || []).filter((y) => y.id !== item.id)); }
      return r?.expense;
    },
    dismiss: async (item) => {
      const r = await run(() => api(`expenses/inbox/${item.id}`, { method: 'DELETE' }), 'Bill dismissed');
      if (r) setInbox((v) => (v || []).filter((y) => y.id !== item.id));
      return !!r;
    },
    syncDrive: async () => {
      const r = await run(() => api('expenses/drive-sync', { method: 'POST' }));
      if (r) { load(); loadInbox(); }
      return r;
    },
    detach: async (x) => { const r = await run(() => api(`expenses/${x.id}/file`, { method: 'DELETE' }), 'Bill removed'); if (r) put(r.expense); return r?.expense; },
  };
  return { d, err, inbox, actions };
}

/* ---------- Expenses list ---------- */

export function Expenses({ expenses: ex, me, offline }) {
  const { d, err, inbox, actions } = ex;
  const [review, setReview] = useState(null); // an inbox item being finished
  const [syncing, setSyncing] = useState(false);
  const [q, setQ] = useState('');
  const [month, setMonth] = useState('');
  const [cat, setCat] = useState('');
  const [person, setPerson] = useState('');
  const [open, setOpen] = useState(null); // 'new', an expense, or { preset } for a monthly payment
  const [bulk, setBulk] = useState(false);
  if (err && !d) return <Empty icon="info" title="Expenses couldn’t load">{err}</Empty>;
  if (!d) return <div className="adm-loading"><span /><span /><span /></div>;
  const all = d.expenses;
  const months = [...new Set(all.map((x) => x.date.slice(0, 7)))].sort().reverse();
  const people = [...new Set(all.map((x) => x.createdBy))].sort();
  const list = all.filter((x) => (!month || x.date.startsWith(month)) && (!cat || x.category === cat) && (!person || x.createdBy === person)
    && (!q || `${x.title} ${x.vendor} ${x.notes} ${x.reference} ${CATEGORIES[x.category]} ${x.createdBy}`.toLowerCase().includes(q.toLowerCase())));
  const thisMonth = all.filter((x) => x.date.startsWith(today().slice(0, 7)));
  const thisYear = all.filter((x) => x.date.startsWith(today().slice(0, 4)));
  const payBack = all.filter((x) => x.paidWith === 'personal' && !x.reimbursedAt);
  const noBill = all.filter((x) => !x.file);
  const exportCsv = () => downloadCsv('paralox-expenses', [
    ['Date', 'Category', 'What for', 'Paid to', 'Currency', 'Amount', 'Reference', 'Monthly payment', 'For month', 'Paid with', 'Paid back', 'Added by', 'Bill attached', 'Notes'].map(csvCell).join(','),
    ...list.map((x) => [x.date, CATEGORIES[x.category] || x.category, x.title, x.vendor, x.currency, x.amount, x.reference, (d.regulars || []).find((r) => r.id === x.regularId)?.name || '', x.forMonth || '', x.paidWith === 'personal' ? 'Own money' : 'Company', x.reimbursedAt ? x.reimbursedAt.slice(0, 10) : '', x.createdBy, x.file ? 'Yes' : 'No', x.notes].map(csvCell).join(',')),
  ]);
  return (
    <>
      {d.setup && <div className="adm-alert"><Icon n="info" /> <span><b>Expenses aren’t switched on yet.</b> The expenses table needs to be added to the database (migration 0006, see CMS_SETUP.md).</span></div>}
      {!d.all && <div className="adm-alert"><Icon n="info" /> <span>Add every bill you pay for Paralox here: take a photo or upload the PDF. You see the expenses you added; finance sees everyone’s.</span></div>}
      <div className="adm-stats">
        <div className="adm-stat feature"><div className="adm-stat-head"><span>This month</span></div><div className="adm-stat-body"><b className="adm-stat-money">{totals(thisMonth)}</b><small>{thisMonth.length} expense{thisMonth.length === 1 ? '' : 's'}</small></div></div>
        <div className="adm-stat"><div className="adm-stat-head"><span>This year</span></div><div className="adm-stat-body"><b className="adm-stat-money">{totals(thisYear)}</b><small>{thisYear.length} expense{thisYear.length === 1 ? '' : 's'}</small></div></div>
        <div className="adm-stat"><div className="adm-stat-head"><span>To pay back</span></div><div className="adm-stat-body">{payBack.length ? <><b className="adm-stat-money adm-late">{totals(payBack)}</b><small>paid with own money</small></> : <><b>0</b><small>nothing owed to the team</small></>}</div></div>
        <div className="adm-stat"><div className="adm-stat-head"><span>Missing bills</span></div><div className="adm-stat-body"><b>{noBill.length}</b><small>expenses without a bill</small></div></div>
      </div>
      {inbox?.length > 0 && <ReviewQueue items={inbox} all={d.all} onOpen={setReview} />}
      {d.all && !d.setup && <MonthlyPayments d={d} actions={actions} offline={offline} onPay={(preset) => setOpen({ preset })} onOpen={(x) => setOpen(x)} />}
      <section className="adm-card flush">
        <div className="adm-toolbar adm-exp-toolbar">
          <label className="adm-input-ic"><Icon n="search" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search expenses" /></label>
          <select className="adm-btn" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month">
            <option value="">All months</option>
            {months.map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
          </select>
          <select className="adm-btn" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category">
            <option value="">All categories</option>
            {Object.entries(CATEGORIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          {d.all && people.length > 1 && (
            <select className="adm-btn" value={person} onChange={(e) => setPerson(e.target.value)} aria-label="Added by">
              <option value="">Everyone</option>
              {people.map((p) => <option key={p} value={p}>{who(p)}</option>)}
            </select>
          )}
          <span className="grow" />
          <button type="button" className="adm-btn" onClick={exportCsv} disabled={!list.length}><Icon n="download" /> Export CSV</button>
          {d.drive && <button type="button" className="adm-btn" disabled={offline || syncing} title="Read new bills from the Google Drive folder" onClick={async () => {
            setSyncing(true); const r = await actions.syncDrive(); setSyncing(false);
            if (r) window.alert(driveSummary(r));
          }}><Icon n="refresh" /> {syncing ? 'Checking Drive…' : 'Check Drive folder'}</button>}
          <button type="button" className="adm-btn" onClick={() => setBulk(true)} disabled={offline || d.setup}><Icon n="upload" /> Upload slips</button>
          <button type="button" className="adm-btn primary" onClick={() => setOpen('new')} disabled={offline || d.setup}><Icon n="plus" /> Add expense</button>
        </div>
        {list.length > 0 && (
          <>
            <div className="adm-exp-sum"><span>{list.length} expense{list.length === 1 ? '' : 's'}{month ? ` in ${monthName(month)}` : ''}</span><b>{totals(list)}</b></div>
            <CombinedTotal list={list} rate={d.usdToLkr} />
            <div className="adm-table-wrap">
              <table className="adm-table adm-exp-table">
                <thead><tr><th className="hide-sm">Date</th><th>What for</th><th className="hide-md">Category</th>{d.all && <th className="hide-sm">Added by</th>}<th>Amount</th><th className="hide-sm">Bill</th></tr></thead>
                <tbody>
                  {list.map((x) => (
                    <tr key={x.id} onClick={() => setOpen(x)}>
                      <td className="muted adm-nowrap hide-sm">{fmtDate(x.date)}</td>
                      <td><b>{x.title || x.vendor}</b>{x.title && x.vendor && <small className="adm-sub-line">{x.vendor}</small>}<small className="adm-sub-line show-sm-block">{fmtDate(x.date)} · {CATEGORIES[x.category]}{d.all ? ` · ${who(x.createdBy)}` : ''}</small></td>
                      <td className="muted hide-md">{CATEGORIES[x.category] || x.category}</td>
                      {d.all && <td className="muted hide-sm">{who(x.createdBy)}</td>}
                      <td className="adm-amt-cell">{money(x.currency, x.amount)}
                        {x.paidWith === 'personal' && <span className="adm-exp-tag">{x.reimbursedAt ? <Pill tone="green">Paid back</Pill> : <Pill tone="amber">Pay back</Pill>}</span>}
                      </td>
                      <td className="hide-sm">{x.file ? <Icon n="file" size={16} className="adm-ok-ic" /> : <span className="muted">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {!list.length && <Empty icon="file" title={all.length ? 'No expenses match' : 'No expenses yet'}>{all.length ? 'Try another month, category or search.' : 'Add your first bill: take a photo of it or upload the PDF, then say what it was for.'}</Empty>}
      </section>
      {open && <ExpenseModal x={open === 'new' || open.preset ? null : open} preset={open.preset} ex={ex} me={me} all={d.all} offline={offline} onClose={() => setOpen(null)} />}
      {bulk && (d.autoRead ? <AutoUpload ex={ex} onClose={() => setBulk(false)} onReview={(item) => { setBulk(false); setReview(item); }} /> : <BulkSlips ex={ex} onClose={() => setBulk(false)} />)}
      {review && <ReviewModal item={review} ex={ex} offline={offline} onClose={() => setReview(null)} />}
    </>
  );
}

/* ---------- Add / edit ---------- */

const blank = () => ({ date: today(), amount: '', currency: 'LKR', category: 'other', vendor: '', title: '', paidWith: 'company', notes: '', reference: '', regularId: '', forMonth: '' });
const pick = (x) => ({ date: x.date, amount: String(x.amount), currency: x.currency, category: x.category, vendor: x.vendor, title: x.title, paidWith: x.paidWith, notes: x.notes, reference: x.reference || '', regularId: x.regularId || '', forMonth: x.forMonth || '' });
// Fill in what the reader found, without overwriting what the person already typed.
const merge = (f, r, preset) => ({
  ...f,
  date: r.date || f.date,
  amount: f.amount && preset ? f.amount : r.amount ? String(r.amount) : f.amount,
  currency: r.amount ? r.currency : f.currency,
  vendor: f.vendor || r.vendor,
  title: f.title || r.title,
  reference: f.reference || r.reference,
  category: f.category !== 'other' ? f.category : r.category,
  regularId: f.regularId || r.regularId || '',
  forMonth: f.forMonth || (r.regularId && r.date ? r.date.slice(0, 7) : ''),
});
const lastMonths = (n) => { const out = []; const d = new Date(); d.setDate(1); for (let i = 0; i < n; i++) { out.push(d.toISOString().slice(0, 7)); d.setMonth(d.getMonth() - 1); } return out; };

function ExpenseModal({ x, preset, ex, all, offline, onClose }) {
  const { actions, d } = ex;
  const regulars = (d?.regulars || []).filter((r) => r.active !== false || r.id === x?.regularId);
  const [f, setF] = useState(() => (x ? pick(x) : { ...blank(), ...(preset || {}) }));
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState('');  // '', 'busy', 'done', or an error message
  const fileRef = useRef(null);
  const set = (k) => (e) => setF((v) => ({ ...v, [k]: e.target.value }));
  const preview = useMemo(() => (file && file.type.startsWith('image/') ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  const choose = (list) => {
    const fl = list[0]; if (!fl) return;
    if (!/^(image\/|application\/pdf$)/.test(fl.type)) { window.alert('Upload the bill as a PDF or a photo (JPG, PNG or WebP).'); return; }
    setFile(fl);
    if (d?.reader) {
      setReading('busy');
      actions.read(fl).then((r) => {
        if (!r || r.error) { setReading(r?.error || 'Couldn’t read this file.'); return; }
        setF((v) => merge(v, r, preset)); setReading(r.issues?.length ? `Filled in what was clear. Check: ${r.issues.map(issueText).join(' ')}` : 'done');
      });
    }
  };
  const linkRegular = (id) => {
    const r = regulars.find((y) => y.id === id);
    setF((v) => ({ ...v, regularId: id, forMonth: id ? v.forMonth || v.date.slice(0, 7) : '', ...(r && !v.title ? { title: r.name } : {}), ...(r && !v.vendor ? { vendor: r.payee } : {}), ...(r && v.category === 'other' ? { category: r.category } : {}) }));
  };
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    if (!x) { const r = await actions.create(f, file); setBusy(false); if (r) onClose(); return; }
    let r = await actions.save(x, f);
    if (r && file) r = await actions.attach(r, file);
    setBusy(false);
    if (r) onClose();
  };
  const billUrl = x?.file ? `/api/admin/expenses/${x.id}/file` : null;
  return (
    <div className="adm-modal" role="dialog" aria-modal="true" aria-label={x ? 'Edit expense' : 'Add expense'} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="adm-modal-card adm-exp-modal" onSubmit={save}>
        <div className="adm-modal-head">
          <div><h2>{x ? 'Expense' : 'Add expense'}</h2><p className="adm-help">{x ? `Added by ${x.createdBy} on ${fmtDate(x.createdAt)}${x.source === 'drive' ? ' · read from Google Drive' : x.source === 'upload' ? ' · read from an upload' : ''}` : 'Attach the bill, then fill in what it was for.'}</p></div>
          <button type="button" className="adm-icon-btn" aria-label="Close" onClick={onClose}><Icon n="x" /></button>
        </div>
        <input ref={fileRef} type="file" accept="image/*,application/pdf" hidden onChange={(e) => { choose([...e.target.files]); e.target.value = ''; }} />
        {file ? (
          <div className="adm-exp-file">
            {preview ? <img src={preview} alt="" /> : <span className="adm-exp-pdf"><Icon n="file" size={22} /></span>}
            <div><b>{file.name}</b><small>{(file.size / 1024 / 1024).toFixed(1)} MB · {x?.file ? 'replaces the current bill' : 'ready to upload'}</small></div>
            <button type="button" className="adm-link-btn" onClick={() => setFile(null)}>Remove</button>
          </div>
        ) : x?.file ? (
          <div className="adm-exp-file">
            {x.file.type.startsWith('image/') ? <img src={billUrl} alt="Bill" /> : <span className="adm-exp-pdf"><Icon n="file" size={22} /></span>}
            <div><b>{x.file.name}</b><small><a href={billUrl} target="_blank" rel="noopener noreferrer">Open bill</a></small></div>
            <span className="adm-row">
              <button type="button" className="adm-btn sm" disabled={offline} onClick={() => fileRef.current?.click()}>Replace</button>
              <button type="button" className="adm-icon-btn" aria-label="Remove bill" title="Remove bill" disabled={offline} onClick={() => window.confirm('Remove the bill from this expense?') && actions.detach(x)}><Icon n="trash" size={16} /></button>
            </span>
          </div>
        ) : (
          <button type="button" className="adm-drop" onClick={() => fileRef.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); choose([...e.dataTransfer.files]); }}>
            <Icon n="upload" size={22} /><b>Attach the bill</b><small>Photo or PDF · tap to take a photo on your phone</small>
          </button>
        )}
        {reading === 'busy' && <p className="adm-inv-note"><span className="adm-spin" /> Reading the slip…</p>}
        {reading === 'done' && <p className="adm-inv-note green"><Icon n="check" size={14} /> Filled in from the slip. Check the details before saving.</p>}
        {reading && reading !== 'busy' && reading !== 'done' && <p className="adm-inv-note amber"><Icon n="info" size={14} /> {reading}</p>}
        <div className="adm-form adm-exp-form">
          <Input label={<>Amount <i>*</i></>}>
            <div className="adm-money-in">
              <select value={f.currency} onChange={set('currency')} aria-label="Currency"><option>LKR</option><option>USD</option></select>
              <input inputMode="decimal" value={f.amount} onChange={set('amount')} placeholder="0.00" required />
            </div>
          </Input>
          <Input label={<>Date on the bill <i>*</i></>}><input type="date" value={f.date} max={today()} onChange={set('date')} required /></Input>
          <Input label="What was it for?" wide><input value={f.title} onChange={set('title')} placeholder="e.g. Canva Pro for December, shoot lunch for crew" maxLength={200} /></Input>
          <Input label="Paid to"><input value={f.vendor} onChange={set('vendor')} placeholder="Shop, company or person" maxLength={120} /></Input>
          <Input label="Category">
            <select value={f.category} onChange={set('category')}>{Object.entries(CATEGORIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </Input>
          <Input label="Reference"><input value={f.reference} onChange={set('reference')} placeholder="Bank or receipt number" maxLength={80} /></Input>
          {all && regulars.length > 0 ? (
            <Input label="Monthly payment">
              <div className="adm-reg-pick">
                <select value={f.regularId} onChange={(e) => linkRegular(e.target.value)}><option value="">Not a monthly payment</option>{regulars.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
                {f.regularId && <select value={f.forMonth} onChange={set('forMonth')} aria-label="For month" className="adm-month-in">{[...new Set([f.forMonth, ...lastMonths(14)].filter(Boolean))].map((m) => <option key={m} value={m}>{monthName(m)}</option>)}</select>}
              </div>
            </Input>
          ) : <span />}
          <Input label="Paid with" wide>
            <div className="adm-choice">
              <label className={f.paidWith === 'company' ? 'on' : ''}><input type="radio" name="paidWith" value="company" checked={f.paidWith === 'company'} onChange={set('paidWith')} /> Company money</label>
              <label className={f.paidWith === 'personal' ? 'on' : ''}><input type="radio" name="paidWith" value="personal" checked={f.paidWith === 'personal'} onChange={set('paidWith')} /> My own money (pay me back)</label>
            </div>
          </Input>
          <Input label="Notes" wide><textarea rows={2} value={f.notes} onChange={set('notes')} placeholder="Anything finance should know" maxLength={1000} /></Input>
        </div>
        {x && x.paidWith === 'personal' && (
          <div className="adm-exp-payback">
            {x.reimbursedAt ? <span><Icon n="check" size={15} /> Paid back on {fmtDate(x.reimbursedAt)}</span> : <span className="adm-due"><Icon n="info" size={15} /> Not paid back yet</span>}
            {all && <button type="button" className="adm-btn sm" disabled={offline} onClick={() => actions.save(x, { reimbursed: !x.reimbursedAt }, x.reimbursedAt ? 'Marked as not paid back' : 'Marked as paid back')}>{x.reimbursedAt ? 'Undo' : 'Mark as paid back'}</button>}
          </div>
        )}
        <div className="adm-modal-foot">
          {x && <button type="button" className="adm-btn danger ghost" disabled={offline || busy} onClick={async () => { if (window.confirm('Delete this expense and its bill?') && await actions.remove(x)) onClose(); }}><Icon n="trash" size={16} /> Delete</button>}
          <span className="grow" />
          <button type="button" className="adm-btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="adm-btn primary" disabled={offline || busy || !f.amount}>{busy ? 'Saving…' : x ? 'Save changes' : 'Add expense'}</button>
        </div>
      </form>
    </div>
  );
}

/* ---------- Monthly payments: salaries, rent, subscriptions ---------- */

// Each month, every active monthly payment needs its slip. Paid = an expense linked to it for that month.
function MonthlyPayments({ d, actions, offline, onPay, onOpen }) {
  const [month, setMonth] = useState(today().slice(0, 7));
  const [editing, setEditing] = useState(false);
  const regs = (d.regulars || []).filter((r) => r.active !== false);
  const shift = (n) => { const [y, m] = month.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1 + n, 1)); setMonth(t.toISOString().slice(0, 7)); };
  const paidFor = (r) => d.expenses.filter((x) => x.regularId === r.id && (x.forMonth || x.date.slice(0, 7)) === month);
  const rows = regs.map((r) => ({ r, paid: paidFor(r) }));
  const done = rows.filter((x) => x.paid.length);
  const left = rows.filter((x) => !x.paid.length);
  const leftTotal = totals(left.filter((x) => x.r.amount).map((x) => ({ currency: x.r.currency, amount: x.r.amount })));
  const paidTotal = totals(done.flatMap((x) => x.paid));
  const isPast = month < today().slice(0, 7);
  const lateDay = (r) => r.day && (isPast || (month === today().slice(0, 7) && Number(today().slice(8)) > r.day));
  return (
    <section className="adm-card adm-monthly">
      <div className="adm-monthly-head">
        <div>
          <h3 className="adm-h3">Monthly payments</h3>
          {regs.length > 0 && <p className="adm-monthly-sum"><b>{done.length} of {regs.length} paid</b>{done.length > 0 && <> · {paidTotal}</>}{left.length > 0 && <> · <span className="adm-due">{leftTotal !== money('LKR', 0) ? `${leftTotal} still to pay` : `${left.length} still to pay`}</span></>}</p>}
        </div>
        <div className="adm-monthly-nav">
          <button type="button" className="adm-icon-btn" aria-label="Previous month" onClick={() => shift(-1)}><Icon n="back" size={16} /></button>
          <b>{monthName(month)}</b>
          <button type="button" className="adm-icon-btn" aria-label="Next month" onClick={() => shift(1)} disabled={month >= today().slice(0, 7)}><Icon n="chev" size={16} /></button>
          <button type="button" className="adm-btn sm" onClick={() => setEditing(true)} disabled={offline}><Icon n="pen" size={15} /> {regs.length ? 'Edit list' : 'Set up'}</button>
        </div>
      </div>
      {regs.length ? (
        <>
          <div className="adm-monthly-bar" aria-hidden="true"><i style={{ width: `${(done.length / regs.length) * 100}%` }} /></div>
          <ul className="adm-monthly-list">
            {rows.map(({ r, paid }) => (
              <li key={r.id} className={paid.length ? 'paid' : ''}>
                <span className="adm-monthly-dot">{paid.length ? <Icon n="check" size={14} /> : null}</span>
                <div className="adm-monthly-what">
                  <b>{r.name}</b>
                  <small>{[CATEGORIES[r.category], r.payee, r.day ? `due on the ${r.day}${['th', 'st', 'nd', 'rd'][(r.day % 100 > 10 && r.day % 100 < 14) || r.day % 10 > 3 ? 0 : r.day % 10]}` : ''].filter(Boolean).join(' · ')}</small>
                </div>
                {paid.length ? (
                  <button type="button" className="adm-monthly-paid" onClick={() => onOpen(paid[0])}>
                    <b>{totals(paid)}</b><small>Paid {fmtDate(paid[0].date)}{paid[0].file ? '' : ' · no slip'}</small>
                  </button>
                ) : (
                  <div className="adm-monthly-todo">
                    {r.amount ? <b>{money(r.currency, r.amount)}</b> : null}
                    {lateDay(r) && <small className="adm-due">Not paid yet</small>}
                    <button type="button" className="adm-btn sm primary" disabled={offline} onClick={() => onPay({ regularId: r.id, forMonth: month, title: `${r.name} · ${monthName(month)}`, vendor: r.payee || '', category: r.category, currency: r.currency, amount: r.amount ? String(r.amount) : '', date: isPast ? `${month}-${String(Math.min(r.day || 28, 28)).padStart(2, '0')}` : today() })}><Icon n="upload" size={14} /> Add slip</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="adm-help">List what Paralox pays every month: each salary, rent, internet, software subscriptions. Every month this shows which are paid and which still need a slip.</p>
      )}
      {editing && <RegularsModal list={d.regulars || []} actions={actions} onClose={() => setEditing(false)} />}
    </section>
  );
}

function RegularsModal({ list, actions, onClose }) {
  const [rows, setRows] = useState(() => (list.length ? list : [{ name: '', payee: '', category: 'salaries', currency: 'LKR', amount: '', day: '' }]).map((r) => ({ ...r, amount: r.amount ?? '', day: r.day ?? '', key: r.id || Math.random() })));
  const [busy, setBusy] = useState(false);
  const set = (i, k) => (e) => setRows((v) => v.map((r, n) => (n === i ? { ...r, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value } : r)));
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    const ok = await actions.saveRegulars(rows.filter((r) => r.name.trim()).map(({ key, ...r }) => r));
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <div className="adm-modal" role="dialog" aria-modal="true" aria-label="Monthly payments" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="adm-modal-card adm-reg-modal" onSubmit={save}>
        <div className="adm-modal-head">
          <div><h2>Monthly payments</h2><p className="adm-help">What Paralox pays every month. Amounts are optional (leave them empty if they change). Only finance sees this list.</p></div>
          <button type="button" className="adm-icon-btn" aria-label="Close" onClick={onClose}><Icon n="x" /></button>
        </div>
        <ul className="adm-reg-list">
          {rows.map((r, i) => (
            <li key={r.key}>
              <div className="adm-form adm-reg-form">
                <Input label="Name"><input value={r.name} onChange={set(i, 'name')} placeholder="e.g. Salary · Rahmatullah, Office rent" maxLength={80} /></Input>
                <Input label="Paid to"><input value={r.payee} onChange={set(i, 'payee')} placeholder="Person, landlord or company" maxLength={120} /></Input>
                <Input label="Category"><select value={r.category} onChange={set(i, 'category')}>{Object.entries(CATEGORIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Input>
                <Input label="Usual amount">
                  <div className="adm-money-in">
                    <select value={r.currency} onChange={set(i, 'currency')} aria-label="Currency"><option>LKR</option><option>USD</option></select>
                    <input inputMode="decimal" value={r.amount} onChange={set(i, 'amount')} placeholder="Optional" />
                  </div>
                </Input>
                <Input label="Due day"><input type="number" min="1" max="31" value={r.day} onChange={set(i, 'day')} placeholder="e.g. 25" /></Input>
              </div>
              <div className="adm-reg-row-actions">
                <label className="adm-check"><input type="checkbox" checked={r.active !== false} onChange={set(i, 'active')} /> Active</label>
                <button type="button" className="adm-link-btn" onClick={() => setRows((v) => v.filter((_, n) => n !== i))}>Remove</button>
              </div>
            </li>
          ))}
        </ul>
        <button type="button" className="adm-btn" onClick={() => setRows((v) => [...v, { name: '', payee: '', category: 'other', currency: 'LKR', amount: '', day: '', key: Math.random() }])}><Icon n="plus" size={16} /> Add a monthly payment</button>
        <div className="adm-modal-foot">
          <span className="grow" />
          <button type="button" className="adm-btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="adm-btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save list'}</button>
        </div>
      </form>
    </div>
  );
}

/* ---------- Upload many slips at once ---------- */

function BulkSlips({ ex, onClose }) {
  const { actions, d } = ex;
  const regulars = (d.regulars || []).filter((r) => r.active !== false);
  const fileRef = useRef(null);
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const patch = (key, p) => setRows((v) => v.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const setF = (key, k) => (e) => setRows((v) => v.map((r) => (r.key === key ? { ...r, f: { ...r.f, [k]: e.target.value } } : r)));
  useEffect(() => { const k = (e) => e.key === 'Escape' && !busy && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose, busy]);
  const add = async (files) => {
    const ok = files.filter((fl) => /^(image\/|application\/pdf$)/.test(fl.type)).slice(0, 40);
    const fresh = ok.map((file) => ({ key: `${file.name}-${file.size}-${Math.random()}`, file, f: blank(), reading: !!d.reader, note: '' }));
    setRows((v) => [...v, ...fresh]);
    if (!d.reader) return;
    // Two at a time keeps it quick without flooding the reader.
    const queue = [...fresh];
    const worker = async () => {
      for (let r = queue.shift(); r; r = queue.shift()) {
        const out = await actions.read(r.file);
        if (!out || out.error) patch(r.key, { reading: false, note: out?.error || 'Couldn’t read this file.' });
        else setRows((v) => v.map((y) => (y.key === r.key ? { ...y, reading: false, f: merge(y.f, out), note: out.confidence === 'low' ? 'Hard to read: check carefully.' : '' } : y)));
      }
    };
    await Promise.all([worker(), worker()]);
  };
  const ready = (r) => !r.done && !r.reading && Number(String(r.f.amount).replace(/,/g, '')) > 0 && r.f.date && (r.f.title.trim() || r.f.vendor.trim());
  const saveAll = async () => {
    setBusy(true);
    for (const r of rows.filter(ready)) {
      const saved = await actions.create(r.f, r.file, null);
      patch(r.key, saved ? { done: true, note: '' } : { note: 'Not saved: see the message above.' });
    }
    setBusy(false);
  };
  const waiting = rows.filter((r) => !r.done);
  const n = rows.filter(ready).length;
  return (
    <div className="adm-modal" role="dialog" aria-modal="true" aria-label="Upload slips">
      <div className="adm-modal-card adm-upload adm-bulk">
        <div className="adm-modal-head">
          <div><h2>Upload slips</h2><p className="adm-help">{d.reader ? 'Choose bank slips, receipts and bills, as many as you like. Each one is read automatically: check the details, then save them all.' : 'Choose bank slips, receipts and bills, then fill in each one and save them all.'}</p></div>
          <button type="button" className="adm-icon-btn" aria-label="Close" onClick={onClose} disabled={busy}><Icon n="x" /></button>
        </div>
        <input ref={fileRef} type="file" accept="image/*,application/pdf" multiple hidden onChange={(e) => { const f = [...e.target.files]; e.target.value = ''; add(f); }} />
        <button type="button" className="adm-drop" onClick={() => fileRef.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); add([...e.dataTransfer.files]); }}>
          <Icon n="upload" size={22} /><b>Choose slips and bills</b><small>Photos or PDFs · or drop a whole month’s files here</small>
        </button>
        {rows.length > 0 && (
          <ul className="adm-up-list">
            {rows.map((r) => (
              <li key={r.key} className={r.done ? 'done' : ''}>
                <div className="adm-up-file"><Icon n={r.done ? 'check' : 'file'} size={16} /> <b>{r.file.name}</b>
                  {r.reading && <span className="muted"> <span className="adm-spin" /> Reading…</span>}
                  {r.done && <span className="adm-up-ok"> Saved</span>}
                </div>
                {r.note && <p className="adm-inv-note amber"><Icon n="info" size={14} /> {r.note}</p>}
                {!r.reading && !r.done && (
                  <div className="adm-form adm-bulk-form">
                    <Input label="Amount">
                      <div className="adm-money-in">
                        <select value={r.f.currency} onChange={setF(r.key, 'currency')} aria-label="Currency"><option>LKR</option><option>USD</option></select>
                        <input inputMode="decimal" value={r.f.amount} onChange={setF(r.key, 'amount')} placeholder="0.00" />
                      </div>
                    </Input>
                    <Input label="Date"><input type="date" value={r.f.date} onChange={setF(r.key, 'date')} /></Input>
                    <Input label="What for"><input value={r.f.title} onChange={setF(r.key, 'title')} maxLength={200} /></Input>
                    <Input label="Paid to"><input value={r.f.vendor} onChange={setF(r.key, 'vendor')} maxLength={120} /></Input>
                    <Input label="Category"><select value={r.f.category} onChange={setF(r.key, 'category')}>{Object.entries(CATEGORIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Input>
                    {d.all && regulars.length > 0 && (
                      <Input label="Monthly payment">
                        <select value={r.f.regularId} onChange={(e) => { const id = e.target.value; const g = regulars.find((y) => y.id === id); setRows((v) => v.map((y) => (y.key === r.key ? { ...y, f: { ...y.f, regularId: id, forMonth: id ? y.f.forMonth || y.f.date.slice(0, 7) : '', ...(g && y.f.category === 'other' ? { category: g.category } : {}) } } : y))); }}>
                          <option value="">Not a monthly payment</option>{regulars.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                        </select>
                      </Input>
                    )}
                    {r.f.regularId && (
                      <Input label="For month"><select value={r.f.forMonth} onChange={setF(r.key, 'forMonth')}>{[...new Set([r.f.forMonth, ...lastMonths(14)].filter(Boolean))].map((m) => <option key={m} value={m}>{monthName(m)}</option>)}</select></Input>
                    )}
                    <Input label="Reference"><input value={r.f.reference} onChange={setF(r.key, 'reference')} maxLength={80} /></Input>
                  </div>
                )}
                {!r.reading && !r.done && <button type="button" className="adm-link-btn" onClick={() => setRows((v) => v.filter((y) => y.key !== r.key))}>Remove</button>}
              </li>
            ))}
          </ul>
        )}
        <div className="adm-modal-foot">
          <span className="grow" />
          <button type="button" className="adm-btn" onClick={onClose} disabled={busy}>{rows.length && !waiting.length ? 'Done' : 'Cancel'}</button>
          <button type="button" className="adm-btn primary" disabled={busy || !n} onClick={saveAll}>{busy ? 'Saving…' : `Save ${n || ''} expense${n === 1 ? '' : 's'}`}</button>
        </div>
      </div>
    </div>
  );
}

/* ---------- Bills read automatically: upload, review, Google Drive ---------- */

const ISSUES = {
  not_a_bill: 'This doesn’t look like a bill, slip or receipt.',
  missing_date: 'No clear payment date.',
  future_date: 'The date is in the future.',
  old_date: 'The date is more than a year ago.',
  missing_amount: 'No clear amount.',
  missing_currency: 'The currency isn’t shown.',
  missing_payee: 'It doesn’t say who was paid or what for.',
  missing_category: 'Choose a category.',
  low_confidence: 'Parts of the bill were hard to read.',
  possible_duplicate: 'An expense with the same amount and date already exists: make sure this isn’t the same payment.',
  reader_off: 'Automatic reading is off: fill in the details.',
  reader_quota: 'The free AI limit was reached: fill in the details.',
  reader_failed: 'The bill couldn’t be read automatically: fill in the details.',
  too_large: 'Too large to read automatically: fill in the details.',
  invalid: 'Some details didn’t pass the checks.',
};
const FIELD_NAMES = { date: 'date', amount: 'amount', currency: 'currency', payee: 'who was paid', title: 'what it was for', reference: 'reference', category: 'category' };
const issueText = (c) => ISSUES[c] || (c.startsWith('unclear_') ? `The ${FIELD_NAMES[c.slice(8)] || c.slice(8)} is unclear.` : c);
const OUTCOME = { created: ['green', 'Saved automatically'], review: ['amber', 'Needs review'], duplicate: ['grey', 'Already added'], rejected: ['grey', 'Not a bill file'], error: ['grey', 'Failed'] };

// The filtered list's LKR and USD subtotals as one estimated LKR figure, at the fixed rate saved
// in Leads → Potential rules. Shown only when the list has USD; never replaces the real amounts.
export function CombinedTotal({ list, rate }) {
  const t = combinedLkr(list, rate);
  if (!t.needed) return null;
  if (t.combined === null) {
    return (
      <p className="adm-exp-est muted" role="note">
        {t.reason === 'other_currency'
          ? 'No combined LKR total: some of these expenses are in a currency other than LKR or USD.'
          : 'No combined LKR total: no valid USD → LKR rate is saved. Set “1 USD in LKR” in Leads → Potential rules to see an estimate.'}
      </p>
    );
  }
  const rateText = t.rate.toLocaleString('en-US', { maximumFractionDigits: 4 });
  return (
    <div className="adm-exp-est" role="note">
      <div className="adm-exp-est-line"><span>Estimated total in LKR</span><b>≈ {money('LKR', t.combined)}</b></div>
      <small>
        {money('LKR', t.lkr)} + {money('USD', t.usd)} × {rateText} = {money('LKR', t.combined)}.
        {' '}Estimate only, at 1 USD = LKR {rateText}: the fixed rate saved in Leads → Potential rules, not a live rate or the rate on each payment date. The amounts and subtotals above are as paid.
      </small>
    </div>
  );
}

function driveSummary(r) {
  if (!r.results.length) return r.more ? 'No new bills yet; more of the folder to look through: check again.' : r.checked ? 'No new bills in the Drive folder.' : 'The Drive folder is empty.';
  const n = (o) => r.results.filter((x) => x.outcome === o).length;
  return [`${n('created')} saved automatically`, `${n('review')} need review`, n('duplicate') && `${n('duplicate')} already added`, (n('rejected') + n('error')) && `${n('rejected') + n('error')} couldn’t be read`, r.remaining ? `${r.remaining} more waiting: check again` : r.more && 'more of the folder to look through: check again'].filter(Boolean).join(' · ');
}

function ReviewQueue({ items, all, onOpen }) {
  return (
    <section className="adm-card adm-review">
      <div className="adm-card-head"><h2><Icon n="inbox" /> Bills to review <Pill tone="amber">{items.length}</Pill></h2><p className="adm-help">Read automatically, but some details were missing or unclear. Check each one and save it.</p></div>
      <ul className="adm-review-list">
        {items.map((it) => (
          <li key={it.id}>
            <button type="button" onClick={() => onOpen(it)} disabled={it.status !== 'review'}>
              <Icon n="file" size={16} />
              <span><b>{it.extracted.vendor || it.extracted.title || it.sourceName}</b>
                <small>{it.source === 'drive' ? 'Google Drive' : 'Upload'} · {it.sourceName}{all ? ` · ${who(it.createdBy)}` : ''}</small></span>
              <span className="muted adm-review-why">{it.status === 'review' ? issueText(it.issues[0] || 'invalid') : 'Reading…'}</span>
              <span className="adm-btn sm">Review</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ReviewModal({ item, ex, offline, onClose }) {
  const { actions, d } = ex;
  const x = item.extracted || {};
  const regulars = (d?.regulars || []).filter((r) => r.active !== false);
  // Only what the reader found; blanks stay blank for the person to fill in.
  const [f, setF] = useState(() => ({ date: x.date || '', amount: x.amount ? String(x.amount) : '', currency: x.currency || '', category: x.category || 'other', vendor: x.vendor || '', title: x.title || '', reference: x.reference || '', paidWith: item.paidWith || 'company', notes: `From ${item.source === 'drive' ? 'Google Drive' : 'an upload'}: ${item.sourceName}`, regularId: x.regularId || '', forMonth: x.regularId && x.date ? x.date.slice(0, 7) : '' }));
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((v) => ({ ...v, [k]: e.target.value }));
  const unclear = new Set([...(item.issues || []).filter((c) => c.startsWith('unclear_')).map((c) => c.slice(8)), ...(item.issues || []).filter((c) => c.startsWith('missing_')).map((c) => c.slice(8))]);
  const mark = (k) => (unclear.has(k) || (k === 'vendor' && unclear.has('payee')) ? ' adm-field-check' : '');
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  const url = item.file ? `/api/admin/expenses/inbox/${item.id}/file` : null;
  const save = async (e) => { e.preventDefault(); setBusy(true); const r = await actions.approve(item, f); setBusy(false); if (r) onClose(); };
  return (
    <div className="adm-modal" role="dialog" aria-modal="true" aria-label="Review bill" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="adm-modal-card adm-exp-modal" onSubmit={save}>
        <div className="adm-modal-head">
          <div><h2>Review bill</h2><p className="adm-help">{item.sourceName} · {item.source === 'drive' ? 'from Google Drive' : 'uploaded'} by {who(item.createdBy)}</p></div>
          <button type="button" className="adm-icon-btn" aria-label="Close" onClick={onClose}><Icon n="x" /></button>
        </div>
        {url && (
          <div className="adm-exp-file">
            {item.file.type.startsWith('image/') ? <img src={url} alt="Bill" /> : <span className="adm-exp-pdf"><Icon n="file" size={22} /></span>}
            <div><b>{item.sourceName}</b><small><a href={url} target="_blank" rel="noopener noreferrer">Open bill</a></small></div>
          </div>
        )}
        {(item.issues || []).map((c) => <p key={c} className="adm-inv-note amber"><Icon n="info" size={14} /> {issueText(c)}</p>)}
        <div className="adm-form adm-exp-form">
          <Input label={<>Amount <i>*</i></>}>
            <div className={`adm-money-in${mark('amount')}${mark('currency')}`}>
              <select value={f.currency} onChange={set('currency')} aria-label="Currency" required><option value="" disabled>—</option><option>LKR</option><option>USD</option></select>
              <input inputMode="decimal" value={f.amount} onChange={set('amount')} placeholder="0.00" required />
            </div>
          </Input>
          <Input label={<>Date on the bill <i>*</i></>}><input className={mark('date')} type="date" value={f.date} max={today()} onChange={set('date')} required /></Input>
          <Input label="What was it for?" wide><input className={mark('title')} value={f.title} onChange={set('title')} maxLength={200} /></Input>
          <Input label="Paid to"><input className={mark('vendor')} value={f.vendor} onChange={set('vendor')} maxLength={120} /></Input>
          <Input label="Category"><select className={mark('category')} value={f.category} onChange={set('category')}>{Object.entries(CATEGORIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Input>
          <Input label="Reference"><input value={f.reference} onChange={set('reference')} maxLength={80} /></Input>
          {d?.all && regulars.length > 0 ? (
            <Input label="Monthly payment">
              <select value={f.regularId} onChange={(e) => setF((v) => ({ ...v, regularId: e.target.value, forMonth: e.target.value ? v.forMonth || (v.date || today()).slice(0, 7) : '' }))}>
                <option value="">Not a monthly payment</option>{regulars.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </Input>
          ) : <span />}
          <Input label="Paid with" wide>
            <div className="adm-choice">
              <label className={f.paidWith === 'company' ? 'on' : ''}><input type="radio" name="rpaid" value="company" checked={f.paidWith === 'company'} onChange={set('paidWith')} /> Company money</label>
              <label className={f.paidWith === 'personal' ? 'on' : ''}><input type="radio" name="rpaid" value="personal" checked={f.paidWith === 'personal'} onChange={set('paidWith')} /> Own money (pay back)</label>
            </div>
          </Input>
          <Input label="Notes" wide><textarea rows={2} value={f.notes} onChange={set('notes')} maxLength={1000} /></Input>
        </div>
        <div className="adm-modal-foot">
          <button type="button" className="adm-btn danger ghost" disabled={offline || busy} onClick={async () => { if (window.confirm('Dismiss this bill? It won’t be added as an expense.') && await actions.dismiss(item)) onClose(); }}><Icon n="trash" size={16} /> Not an expense</button>
          <span className="grow" />
          <button type="button" className="adm-btn" onClick={onClose}>Later</button>
          <button type="submit" className="adm-btn primary" disabled={offline || busy || !f.amount || !f.currency || !f.date}>{busy ? 'Saving…' : 'Save expense'}</button>
        </div>
      </form>
    </div>
  );
}

function AutoUpload({ ex, onClose, onReview }) {
  const { actions, inbox } = ex;
  const fileRef = useRef(null);
  const [paidWith, setPaidWith] = useState('company');
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState([]);
  useEffect(() => { const k = (e) => e.key === 'Escape' && !busy && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose, busy]);
  const add = async (files) => {
    const ok = files.filter((fl) => /^(image\/|application\/pdf$)/.test(fl.type)).slice(0, 40);
    if (!ok.length) return;
    setBusy(true);
    const out = await actions.ingest(ok, paidWith);
    setResults((v) => [...out, ...v]);
    setBusy(false);
  };
  const firstReview = results.find((r) => r.outcome === 'review')?.item;
  return (
    <div className="adm-modal" role="dialog" aria-modal="true" aria-label="Upload slips">
      <div className="adm-modal-card adm-upload adm-bulk">
        <div className="adm-modal-head">
          <div><h2>Upload slips</h2><p className="adm-help">Each bill is read automatically. When every detail is clear it’s saved at once; anything missing or unclear waits in <b>Bills to review</b>. The same bill is never added twice.</p></div>
          <button type="button" className="adm-icon-btn" aria-label="Close" onClick={onClose} disabled={busy}><Icon n="x" /></button>
        </div>
        <div className="adm-choice adm-auto-paid">
          <label className={paidWith === 'company' ? 'on' : ''}><input type="radio" name="apaid" value="company" checked={paidWith === 'company'} onChange={() => setPaidWith('company')} /> Paid with company money</label>
          <label className={paidWith === 'personal' ? 'on' : ''}><input type="radio" name="apaid" value="personal" checked={paidWith === 'personal'} onChange={() => setPaidWith('personal')} /> Paid with my own money</label>
        </div>
        <input ref={fileRef} type="file" accept="image/*,application/pdf" multiple hidden onChange={(e) => { const f = [...e.target.files]; e.target.value = ''; add(f); }} />
        <button type="button" className="adm-drop" disabled={busy} onClick={() => fileRef.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); add([...e.dataTransfer.files]); }}>
          {busy ? <><span className="adm-spin" /><b>Reading bills…</b><small>This takes a few seconds per bill</small></> : <><Icon n="upload" size={22} /><b>Choose slips and bills</b><small>Photos or PDFs · up to 40 at a time</small></>}
        </button>
        <p className="adm-help adm-auto-note"><Icon n="info" size={14} /> Bills are read by our AI service on a free plan, where the provider may use the content to improve its products.</p>
        {results.length > 0 && (
          <ul className="adm-up-list">
            {results.map((r, n) => (
              <li key={n} className={r.outcome === 'created' ? 'done' : ''}>
                <div className="adm-up-file"><Icon n={r.outcome === 'created' ? 'check' : 'file'} size={16} /> <b>{r.name}</b> <Pill tone={OUTCOME[r.outcome]?.[0] || 'grey'}>{OUTCOME[r.outcome]?.[1] || r.outcome}</Pill></div>
                {r.outcome === 'review' && <p className="adm-inv-note amber"><Icon n="info" size={14} /> {(r.item?.issues || []).map(issueText).join(' ')}</p>}
                {r.error && <p className="adm-inv-note amber"><Icon n="info" size={14} /> {r.error}</p>}
              </li>
            ))}
          </ul>
        )}
        <div className="adm-modal-foot">
          <span className="grow" />
          <button type="button" className="adm-btn" onClick={onClose} disabled={busy}>Done</button>
          {firstReview && (inbox || []).some((y) => y.id === firstReview.id) && <button type="button" className="adm-btn primary" disabled={busy} onClick={() => onReview(firstReview)}>Review now</button>}
        </div>
      </div>
    </div>
  );
}

/* ---------- Profit & loss ---------- */

// Income is what clients paid: invoices marked paid, counted in the month they were paid, at the
// invoice amount (the card service charge goes to PAYable, so it isn't income).
export function ProfitLoss({ expenses: ex, billing }) {
  const { d, err } = ex;
  const inv = billing.d?.invoices;
  const [year, setYear] = useState(today().slice(0, 4));
  const [cur, setCur] = useState('LKR');
  if ((err && !d) || (billing.err && !billing.d)) return <Empty icon="info" title="Profit & loss couldn’t load">{err || billing.err}</Empty>;
  if (!d || !inv) return <div className="adm-loading"><span /><span /><span /></div>;
  const income = inv.filter((i) => i.status === 'paid' && i.paidAt).map((i) => ({ ...i, date: i.paidAt.slice(0, 10) }));
  const spend = d.expenses;
  const years = [...new Set([today().slice(0, 4), ...income.map((i) => i.date.slice(0, 4)), ...spend.map((x) => x.date.slice(0, 4))])].sort().reverse();
  const currencies = [...new Set(['LKR', ...income.map((i) => i.currency), ...spend.map((x) => x.currency)])];
  const inYear = (list) => list.filter((x) => x.date.startsWith(year) && x.currency === cur);
  const yi = inYear(income), ye = inYear(spend);
  const rows = MONTHS.map((m, n) => {
    const ym = `${year}-${String(n + 1).padStart(2, '0')}`;
    const a = sum(yi.filter((i) => i.date.startsWith(ym)), cur), b = sum(ye.filter((x) => x.date.startsWith(ym)), cur);
    return { ym, label: m, income: a, spend: b, net: a - b };
  });
  // From the first month with anything in it, up to this month (or the year's end for past years).
  const firstAt = rows.findIndex((r) => r.income || r.spend);
  const nowM = today().slice(0, 7);
  const shownRows = rows.filter((r, n) => (firstAt === -1 ? r.ym === nowM : n >= firstAt) && (r.ym <= nowM || r.income || r.spend));
  const tIn = sum(yi, cur), tEx = sum(ye, cur), tNet = tIn - tEx;
  const margin = tIn ? Math.round((tNet / tIn) * 100) : null;
  const byCat = Object.entries(ye.reduce((g, x) => { g[x.category] = (g[x.category] || 0) + x.amount; return g; }, {})).sort((a, b) => b[1] - a[1]);
  const top = byCat[0]?.[1] || 1;
  const nowYm = today().slice(0, 7);
  const exportCsv = () => downloadCsv(`paralox-profit-loss-${year}-${cur}`, [
    ['Month', `Income (${cur})`, `Expenses (${cur})`, `Profit (${cur})`].map(csvCell).join(','),
    ...shownRows.map((r) => [monthName(r.ym), r.income.toFixed(2), r.spend.toFixed(2), r.net.toFixed(2)].map(csvCell).join(',')),
    ['Total', tIn.toFixed(2), tEx.toFixed(2), tNet.toFixed(2)].map(csvCell).join(','),
  ]);
  const signed = (v) => (v < 0 ? `− ${money(cur, -v)}` : money(cur, v));
  const num = (v) => Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const sNum = (v) => (v < 0 ? `−${num(-v)}` : num(v));
  return (
    <>
      {d.setup && <div className="adm-alert"><Icon n="info" /> <span><b>Expenses aren’t switched on yet.</b> Profit & loss shows income only until the expenses table is added (migration 0006).</span></div>}
      <div className="adm-toolbar adm-pl-bar">
        <select className="adm-btn" value={year} onChange={(e) => setYear(e.target.value)} aria-label="Year">{years.map((y) => <option key={y}>{y}</option>)}</select>
        {currencies.length > 1 && <div className="adm-choice sm">{currencies.map((c) => <label key={c} className={cur === c ? 'on' : ''}><input type="radio" name="plcur" checked={cur === c} onChange={() => setCur(c)} /> {c}</label>)}</div>}
        <span className="grow" />
        <button type="button" className="adm-btn" onClick={exportCsv}><Icon n="download" /> Export CSV</button>
      </div>
      <div className="adm-stats adm-pl-stats">
        <div className="adm-stat"><div className="adm-stat-head"><span>Income {year}</span></div><div className="adm-stat-body"><b className="adm-stat-money">{money(cur, tIn)}</b><small>{yi.length} paid invoice{yi.length === 1 ? '' : 's'}</small></div></div>
        <div className="adm-stat"><div className="adm-stat-head"><span>Expenses {year}</span></div><div className="adm-stat-body"><b className="adm-stat-money">{money(cur, tEx)}</b><small>{ye.length} expense{ye.length === 1 ? '' : 's'}</small></div></div>
        <div className="adm-stat feature"><div className="adm-stat-head"><span>{tNet < 0 ? 'Loss' : 'Profit'} {year}</span></div><div className="adm-stat-body"><b className={`adm-stat-money${tNet < 0 ? ' adm-late' : ''}`}>{signed(tNet)}</b><small>{margin === null ? 'no income yet' : `${margin}% margin`}</small></div></div>
      </div>
      <div className="adm-pl-grid">
        <section className="adm-card flush">
          <h3 className="adm-h3 adm-pad">Month by month</h3>
          <div className="adm-table-wrap">
            <table className="adm-table adm-pl-table">
              <thead><tr><th>Month</th><th>Income <span className="muted">{cur}</span></th><th>Expenses <span className="muted">{cur}</span></th><th>Profit <span className="muted">{cur}</span></th></tr></thead>
              <tbody>
                {shownRows.map((r) => (
                  <tr key={r.ym} className={`static${r.ym === nowYm ? ' now' : ''}`}>
                    <td><b>{r.label}</b>{r.ym === nowYm && <small className="adm-sub-line">so far</small>}</td>
                    <td>{r.income ? num(r.income) : <span className="muted">—</span>}</td>
                    <td>{r.spend ? num(r.spend) : <span className="muted">—</span>}</td>
                    <td className={r.net < 0 ? 'adm-late' : r.net > 0 ? 'adm-gain' : 'muted'}><b>{r.income || r.spend ? sNum(r.net) : '—'}</b></td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td><b>Total</b></td><td><b>{num(tIn)}</b></td><td><b>{num(tEx)}</b></td><td className={tNet < 0 ? 'adm-late' : 'adm-gain'}><b>{sNum(tNet)}</b></td></tr></tfoot>
            </table>
          </div>
        </section>
        <section className="adm-card">
          <h3 className="adm-h3">Where the money went</h3>
          {byCat.length ? (
            <ul className="adm-pl-cats">
              {byCat.map(([k, v]) => (
                <li key={k}>
                  <div><span>{CATEGORIES[k] || k}</span><b>{money(cur, v)}</b></div>
                  <i><em style={{ width: `${Math.max(3, (v / top) * 100)}%` }} /></i>
                  <small>{tEx ? Math.round((v / tEx) * 100) : 0}% of expenses</small>
                </li>
              ))}
            </ul>
          ) : <p className="adm-help">No {cur} expenses in {year} yet.</p>}
        </section>
      </div>
      <p className="adm-help adm-pl-note">Income is invoices marked paid, counted in the month they were paid (without the card service charge). Expenses are every bill added in Expenses, by the date on the bill. Add all bills to keep this accurate.</p>
    </>
  );
}
