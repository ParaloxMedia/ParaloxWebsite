// Expenses (/admin/expenses): anyone on the Hub adds a bill (photo or PDF) with what it was for;
// it records who added it. Main admins and billing access see everyone's, and the profit & loss
// (/admin/profit-loss): paid invoices minus expenses, month by month.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api';
import { Icon } from './icons';
import { Empty, Pill, csvCell, downloadCsv, fmtDate } from './ui';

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
  const load = useCallback(() => api('expenses').then((r) => { setD(r); setErr(''); }).catch((e) => setErr(e.message)), []);
  useEffect(() => { if (enabled && !d) load(); }, [enabled, d, load]);
  const put = (x) => setD((v) => ({ ...v, expenses: v.expenses.some((y) => y.id === x.id) ? v.expenses.map((y) => (y.id === x.id ? x : y)) : [x, ...v.expenses] }));
  const run = async (fn, ok) => { try { const r = await fn(); if (ok) say(ok); return r; } catch (e) { say(e.message, true); return null; } };
  const actions = {
    load,
    create: async (fields, file) => {
      const form = new FormData();
      for (const [k, v] of Object.entries(fields)) form.append(k, v ?? '');
      if (file) form.append('file', await shrinkPhoto(file));
      const r = await run(() => api('expenses', { method: 'POST', form }), 'Expense added');
      if (r) put(r.expense);
      return r?.expense;
    },
    save: async (x, body, ok = 'Saved') => { const r = await run(() => api(`expenses/${x.id}`, { method: 'PATCH', body }), ok); if (r) put(r.expense); return r?.expense; },
    remove: async (x) => { const r = await run(() => api(`expenses/${x.id}`, { method: 'DELETE' }), 'Expense deleted'); if (r) setD((v) => ({ ...v, expenses: v.expenses.filter((y) => y.id !== x.id) })); return !!r; },
    attach: async (x, file) => { const form = new FormData(); form.append('file', await shrinkPhoto(file)); const r = await run(() => api(`expenses/${x.id}/file`, { method: 'POST', form }), 'Bill attached'); if (r) put(r.expense); return r?.expense; },
    detach: async (x) => { const r = await run(() => api(`expenses/${x.id}/file`, { method: 'DELETE' }), 'Bill removed'); if (r) put(r.expense); return r?.expense; },
  };
  return { d, err, actions };
}

/* ---------- Expenses list ---------- */

export function Expenses({ expenses: ex, me, offline }) {
  const { d, err, actions } = ex;
  const [q, setQ] = useState('');
  const [month, setMonth] = useState('');
  const [cat, setCat] = useState('');
  const [person, setPerson] = useState('');
  const [open, setOpen] = useState(null); // 'new' or an expense
  if (err && !d) return <Empty icon="info" title="Expenses couldn’t load">{err}</Empty>;
  if (!d) return <div className="adm-loading"><span /><span /><span /></div>;
  const all = d.expenses;
  const months = [...new Set(all.map((x) => x.date.slice(0, 7)))].sort().reverse();
  const people = [...new Set(all.map((x) => x.createdBy))].sort();
  const list = all.filter((x) => (!month || x.date.startsWith(month)) && (!cat || x.category === cat) && (!person || x.createdBy === person)
    && (!q || `${x.title} ${x.vendor} ${x.notes} ${CATEGORIES[x.category]} ${x.createdBy}`.toLowerCase().includes(q.toLowerCase())));
  const thisMonth = all.filter((x) => x.date.startsWith(today().slice(0, 7)));
  const thisYear = all.filter((x) => x.date.startsWith(today().slice(0, 4)));
  const payBack = all.filter((x) => x.paidWith === 'personal' && !x.reimbursedAt);
  const noBill = all.filter((x) => !x.file);
  const exportCsv = () => downloadCsv('paralox-expenses', [
    ['Date', 'Category', 'What for', 'Paid to', 'Currency', 'Amount', 'Paid with', 'Paid back', 'Added by', 'Bill attached', 'Notes'].map(csvCell).join(','),
    ...list.map((x) => [x.date, CATEGORIES[x.category] || x.category, x.title, x.vendor, x.currency, x.amount, x.paidWith === 'personal' ? 'Own money' : 'Company', x.reimbursedAt ? x.reimbursedAt.slice(0, 10) : '', x.createdBy, x.file ? 'Yes' : 'No', x.notes].map(csvCell).join(',')),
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
          <button type="button" className="adm-btn primary" onClick={() => setOpen('new')} disabled={offline || d.setup}><Icon n="plus" /> Add expense</button>
        </div>
        {list.length > 0 && (
          <>
            <div className="adm-exp-sum"><span>{list.length} expense{list.length === 1 ? '' : 's'}{month ? ` in ${monthName(month)}` : ''}</span><b>{totals(list)}</b></div>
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
      {open && <ExpenseModal x={open === 'new' ? null : open} ex={ex} me={me} all={d.all} offline={offline} onClose={() => setOpen(null)} />}
    </>
  );
}

/* ---------- Add / edit ---------- */

const blank = () => ({ date: today(), amount: '', currency: 'LKR', category: 'other', vendor: '', title: '', paidWith: 'company', notes: '' });
const pick = (x) => ({ date: x.date, amount: String(x.amount), currency: x.currency, category: x.category, vendor: x.vendor, title: x.title, paidWith: x.paidWith, notes: x.notes });

function ExpenseModal({ x, ex, all, offline, onClose }) {
  const { actions } = ex;
  const [f, setF] = useState(() => (x ? pick(x) : blank()));
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const set = (k) => (e) => setF((v) => ({ ...v, [k]: e.target.value }));
  const preview = useMemo(() => (file && file.type.startsWith('image/') ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  const choose = (list) => {
    const fl = list[0]; if (!fl) return;
    if (!/^(image\/|application\/pdf$)/.test(fl.type)) { window.alert('Upload the bill as a PDF or a photo (JPG, PNG or WebP).'); return; }
    setFile(fl);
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
          <div><h2>{x ? 'Expense' : 'Add expense'}</h2><p className="adm-help">{x ? `Added by ${x.createdBy} on ${fmtDate(x.createdAt)}` : 'Attach the bill, then fill in what it was for.'}</p></div>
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
