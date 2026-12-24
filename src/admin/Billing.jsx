// Invoices: /admin/invoices. Each client gets one private payment link (/pay/<token>) that
// lists their invoices; they pay by card (PAYable, plus the online service charge) or bank
// transfer. Card payments mark themselves paid; transfers are confirmed here.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api';
import { Icon } from './icons';
import { A, Empty, Pill, csvCell, downloadCsv, fmtDate, fmtTime, go, initials } from './ui';

export const INVOICE_STATUS = {
  due: { label: 'Due', tone: 'violet' },
  checking: { label: 'Check transfer', tone: 'amber' },
  paid: { label: 'Paid', tone: 'green' },
  refunded: { label: 'Refunded', tone: 'grey' },
  void: { label: 'Void', tone: 'grey' },
};
const ENTITIES = { media: 'Paralox Media', global: 'Paralox Global' };
const METHODS = { card: 'Card (PAYable)', transfer: 'Bank transfer', cash: 'Cash', other: 'Other' };
const COUNTRIES = { LKA: 'Sri Lanka', ARE: 'United Arab Emirates', AUS: 'Australia', CAN: 'Canada', GBR: 'United Kingdom', IND: 'India', MDV: 'Maldives', QAT: 'Qatar', SAU: 'Saudi Arabia', SGP: 'Singapore', USA: 'United States' };

export const fmtMoney = (cur, v) => (v || v === 0 ? `${cur} ${Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—');
const today = () => new Date().toISOString().slice(0, 10);
const overdue = (i) => i.status === 'due' && i.dueDate && i.dueDate < today();
const payLink = (c) => `${window.location.origin}/pay/${c.token}`;
const waNumber = (p = '') => p.replace(/\D/g, '').replace(/^0/, '94');
/** Totals per currency, e.g. "LKR 250,000.00 · USD 1,200.00". */
const totals = (list, pick = (i) => i.amount) => {
  const by = {};
  for (const i of list) by[i.currency] = (by[i.currency] || 0) + (Number(pick(i)) || 0);
  const parts = Object.entries(by).map(([c, v]) => fmtMoney(c, v));
  return parts.length ? parts.join(' · ') : '—';
};

const Input = ({ label, wide, help, children }) => <div className={`adm-field${wide ? ' wide' : ''}`}><label className="adm-label">{label}</label>{children}{help && <span className="adm-help">{help}</span>}</div>;
const StatusPill = ({ s, i }) => (overdue(i || {}) ? <Pill tone="amber">Overdue</Pill> : <Pill tone={INVOICE_STATUS[s]?.tone}>{INVOICE_STATUS[s]?.label || s}</Pill>);

/* ---------- Data ---------- */

export function useBilling(say, enabled) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const load = useCallback(() => api('billing').then((r) => { setD(r); setErr(''); }).catch((e) => setErr(e.message)), []);
  useEffect(() => { if (enabled && !d) load(); }, [enabled, d, load]);
  const run = useCallback(async (fn, ok) => {
    try { const r = await fn(); if (ok) say(ok); return r; } catch (e) { say(e.message, true); return null; }
  }, [say]);
  const putClient = (c) => setD((v) => ({ ...v, clients: v.clients.some((x) => x.id === c.id) ? v.clients.map((x) => (x.id === c.id ? c : x)) : [c, ...v.clients] }));
  const putInvoice = (i) => setD((v) => ({ ...v, invoices: v.invoices.some((x) => x.id === i.id) ? v.invoices.map((x) => (x.id === i.id ? i : x)) : [i, ...v.invoices] }));
  const actions = {
    load,
    createClient: async (body) => { const r = await run(() => api('billing/clients', { method: 'POST', body }), 'Client added'); if (r) putClient(r.client); return r?.client; },
    saveClient: async (c, body, ok = 'Saved') => { const r = await run(() => api(`billing/clients/${c.id}`, { method: 'PATCH', body }), ok); if (r) putClient(r.client); return r?.client; },
    deleteClient: async (c) => { const r = await run(() => api(`billing/clients/${c.id}`, { method: 'DELETE' }), 'Client deleted'); if (r) setD((v) => ({ ...v, clients: v.clients.filter((x) => x.id !== c.id) })); return !!r; },
    createInvoice: async (body) => { const r = await run(() => api('billing/invoices', { method: 'POST', body }), 'Invoice added'); if (r) putInvoice(r.invoice); return r?.invoice; },
    saveInvoice: async (i, body, ok = 'Saved') => { const r = await run(() => api(`billing/invoices/${i.id}`, { method: 'PATCH', body }), ok); if (r) putInvoice(r.invoice); return r?.invoice; },
    deleteInvoice: async (i) => { const r = await run(() => api(`billing/invoices/${i.id}`, { method: 'DELETE' }), 'Invoice deleted'); if (r) setD((v) => ({ ...v, invoices: v.invoices.filter((x) => x.id !== i.id) })); return !!r; },
    uploadPdf: async (i, file) => { const form = new FormData(); form.append('file', file); const r = await run(() => api(`billing/invoices/${i.id}/pdf`, { method: 'POST', form }), 'PDF attached'); if (r) putInvoice(r.invoice); },
    removePdf: async (i) => { const r = await run(() => api(`billing/invoices/${i.id}/pdf`, { method: 'DELETE' }), 'PDF removed'); if (r) putInvoice(r.invoice); },
    saveSettings: async (body) => { const r = await run(() => api('billing/settings', { method: 'PUT', body }), 'Payment settings saved'); if (r) setD((v) => ({ ...v, settings: r.settings })); },
  };
  return { d, err, actions };
}

/* ---------- Overview ---------- */

function exportInvoices(list, clients) {
  const name = (id) => clients.find((c) => c.id === id);
  const head = ['number', 'client', 'company', 'title', 'currency', 'amount', 'issueDate', 'dueDate', 'status', 'paidMethod', 'paidAmount', 'fee', 'paidAt'];
  downloadCsv('paralox-invoices', [head.map(csvCell).join(','), ...list.map((i) => [i.number, name(i.clientId)?.name, name(i.clientId)?.company, i.title, i.currency, i.amount, i.issueDate, i.dueDate, i.status, i.paidMethod, i.paidAmount, i.fee, i.paidAt].map(csvCell).join(','))]);
}

export function Billing({ billing, offline }) {
  const { d, err } = billing;
  const [tab, setTab] = useState('open');
  const [q, setQ] = useState('');
  if (err && !d) return <Empty icon="info" title="Invoices aren’t available">{err.includes('no such table') ? 'The invoices table isn’t set up yet: apply the database migration (CMS_SETUP.md).' : err}</Empty>;
  if (!d) return <div className="adm-loading"><span /><span /><span /></div>;
  const { clients, invoices } = d;
  const client = (id) => clients.find((c) => c.id === id) || {};
  const match = (i) => !q || `${i.number} ${i.title} ${client(i.clientId).name} ${client(i.clientId).company}`.toLowerCase().includes(q.toLowerCase());
  const open = invoices.filter((i) => i.status === 'due' || i.status === 'checking');
  const month = new Date().toISOString().slice(0, 7);
  const paidMonth = invoices.filter((i) => i.status === 'paid' && (i.paidAt || '').startsWith(month));
  const tabs = [['open', 'Open', (i) => i.status === 'due' || i.status === 'checking'], ['checking', 'Check transfer', (i) => i.status === 'checking'], ['overdue', 'Overdue', overdue], ['paid', 'Paid', (i) => i.status === 'paid'], ['all', 'All', () => true]];
  const list = tab === 'clients' ? [] : invoices.filter(tabs.find((t) => t[0] === tab)[2]).filter(match);
  const cq = clients.filter((c) => !q || `${c.name} ${c.company} ${c.email}`.toLowerCase().includes(q.toLowerCase()));
  const gw = d.gateways || {};
  return (
    <>
      {!gw.media && (
        <div className="adm-alert"><Icon n="info" /> <span><b>Card payments are off.</b> Clients can still see invoices and pay by bank transfer. Card payments turn on once the PAYable merchant key and token are added to Cloudflare (CMS_SETUP.md, “Invoices”).</span></div>
      )}
      {gw.media === 'sandbox' && <div className="adm-alert"><Icon n="info" /> <span><b>PAYable test mode.</b> Card payments go to PAYable’s sandbox: no real money moves. Set PAYABLE_MODE to live in Cloudflare when you’re ready.</span></div>}
      <div className="adm-stats">
        <div className="adm-stat feature"><div className="adm-stat-head"><span>Outstanding</span></div><div className="adm-stat-body"><b className="adm-stat-money">{totals(open)}</b><small>{open.length} open invoice{open.length === 1 ? '' : 's'}</small></div></div>
        <div className="adm-stat"><div className="adm-stat-head"><span>Overdue</span></div><div className="adm-stat-body"><b>{invoices.filter(overdue).length}</b><small>past their due date</small></div></div>
        <div className="adm-stat"><div className="adm-stat-head"><span>Check transfer</span></div><div className="adm-stat-body"><b>{invoices.filter((i) => i.status === 'checking').length}</b><small>clients say they paid</small></div></div>
        <div className="adm-stat"><div className="adm-stat-head"><span>Paid this month</span></div><div className="adm-stat-body"><b className="adm-stat-money">{totals(paidMonth, (i) => i.paidAmount ?? i.amount)}</b><small>{paidMonth.length} payment{paidMonth.length === 1 ? '' : 's'}</small></div></div>
      </div>
      <section className="adm-card flush">
        <div className="adm-tabs">
          {tabs.map(([k, l, f]) => <button type="button" key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}<em>{invoices.filter(f).length}</em></button>)}
          <button type="button" className={tab === 'clients' ? 'on' : ''} onClick={() => setTab('clients')}>Clients<em>{clients.length}</em></button>
        </div>
        <div className="adm-toolbar">
          <label className="adm-input-ic"><Icon n="search" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tab === 'clients' ? 'Search clients' : 'Search invoice, client'} /></label>
          <span className="grow" />
          {tab !== 'clients' && <button type="button" className="adm-btn" onClick={() => exportInvoices(list, clients)} disabled={!list.length}><Icon n="download" /> Export CSV</button>}
          <button type="button" className="adm-btn primary" onClick={() => go('/admin/invoices/new')} disabled={offline}><Icon n="plus" /> Add client</button>
        </div>
        {tab === 'clients' ? (
          cq.length > 0 && (
            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead><tr><th>Client</th><th className="hide-sm">Billed by</th><th className="hide-sm">Open invoices</th><th>Outstanding</th></tr></thead>
                <tbody>
                  {cq.map((c) => {
                    const mine = invoices.filter((i) => i.clientId === c.id && (i.status === 'due' || i.status === 'checking'));
                    return (
                      <tr key={c.id} onClick={() => go(`/admin/invoices/${c.id}`)}>
                        <td><span className="adm-person"><i>{initials(c.company || c.name)}</i><span><b>{c.company || c.name}</b><small>{[c.company ? c.name : '', c.email || c.phone].filter(Boolean).join(' · ')}</small></span></span></td>
                        <td className="muted hide-sm">{ENTITIES[c.entity]}</td>
                        <td className="muted hide-sm">{mine.length}</td>
                        <td>{mine.length ? totals(mine) : <span className="muted">Nothing due</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : list.length > 0 && (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead><tr><th>Invoice</th><th className="hide-sm">Client</th><th className="hide-md">Issued</th><th className="hide-sm">Due</th><th>Amount</th><th>Status</th></tr></thead>
              <tbody>
                {list.map((i) => {
                  const c = client(i.clientId);
                  return (
                    <tr key={i.id} onClick={() => go(`/admin/invoices/${i.clientId}`)}>
                      <td><b>{i.number}</b><small className="adm-sub-line">{i.title || '—'}</small></td>
                      <td className="muted hide-sm">{c.company || c.name || '—'}</td>
                      <td className="muted hide-md">{fmtDate(i.issueDate)}</td>
                      <td className={`hide-sm ${overdue(i) ? 'adm-due' : 'muted'}`}>{fmtDate(i.dueDate)}</td>
                      <td>{fmtMoney(i.currency, i.amount)}</td>
                      <td><StatusPill s={i.status} i={i} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {tab === 'clients' && !cq.length && <Empty icon="users" title={clients.length ? 'No clients match' : 'No clients yet'}>{clients.length ? 'Try another search.' : 'Add a client to make their payment link, then add their invoices.'}</Empty>}
        {tab !== 'clients' && !list.length && <Empty icon="file" title={invoices.length ? 'Nothing here' : 'No invoices yet'}>{invoices.length ? 'Try another tab or search.' : 'Add a client, then add invoices on their page. They appear on the client’s payment link straight away.'}</Empty>}
      </section>
    </>
  );
}

/* ---------- Client: new and detail ---------- */

const blankClient = { name: '', company: '', entity: 'media', email: '', phone: '', address: '', city: '', country: 'LKA', notes: '' };

function ClientFields({ f, set }) {
  return (
    <div className="adm-form">
      <Input label={<>Contact name<i> *</i></>}><input required value={f.name} onChange={set('name')} /></Input>
      <Input label="Company"><input value={f.company} onChange={set('company')} /></Input>
      <Input label="Email" help="For PAYable’s receipt."><input type="email" value={f.email} onChange={set('email')} /></Input>
      <Input label="Mobile" help="Also used to share the link on WhatsApp."><input type="tel" value={f.phone} onChange={set('phone')} placeholder="077 123 4567" /></Input>
      <Input label="Billing address"><input value={f.address} onChange={set('address')} /></Input>
      <Input label="City"><input value={f.city} onChange={set('city')} /></Input>
      <Input label="Country"><select value={f.country} onChange={set('country')}>{Object.entries(COUNTRIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Input>
      <Input label="Billed by"><select value={f.entity} onChange={set('entity')}>{Object.entries(ENTITIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Input>
    </div>
  );
}

export function ClientNew({ billing, offline }) {
  const [f, setF] = useState(blankClient);
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setF((v) => ({ ...v, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault(); setSaving(true);
    const c = await billing.actions.createClient(f);
    if (c) go(`/admin/invoices/${c.id}`); else setSaving(false);
  };
  return (
    <form className="adm-card adm-lead-new" onSubmit={submit}>
      <p className="adm-help top">Their payment link is made when you add them. The address and email are optional here; if they’re missing, the client fills them in before paying by card.</p>
      <ClientFields f={f} set={set} />
      <div className="adm-row end">
        <A to="/admin/invoices" className="adm-btn ghost">Cancel</A>
        <button type="submit" className="adm-btn primary" disabled={saving || offline || !f.name.trim()}>{saving ? 'Adding…' : 'Add client'}</button>
      </div>
    </form>
  );
}

function InvoiceForm({ initial, onSubmit, onCancel, submitLabel }) {
  const [f, setF] = useState(() => ({ number: '', title: '', currency: 'LKR', amount: '', issueDate: today(), dueDate: '', notes: '', ...initial }));
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setF((v) => ({ ...v, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault(); setSaving(true);
    const ok = await onSubmit({ ...f, amount: Number(f.amount), issueDate: f.issueDate || null, dueDate: f.dueDate || null });
    setSaving(false);
    if (ok && !initial) setF((v) => ({ ...v, number: '', title: '', amount: '', notes: '' }));
  };
  return (
    <form className="adm-inv-form" onSubmit={submit}>
      <div className="adm-form">
        <Input label={<>Invoice number<i> *</i></>}><input required value={f.number} onChange={set('number')} placeholder="PM-2026-014" /></Input>
        <Input label="For"><input value={f.title} onChange={set('title')} placeholder="Social media retainer, December" /></Input>
        <Input label={<>Amount<i> *</i></>}>
          <span className="adm-money-in">
            <select value={f.currency} onChange={set('currency')} aria-label="Currency"><option>LKR</option><option>USD</option></select>
            <input required type="number" min="0.01" step="0.01" value={f.amount} onChange={set('amount')} placeholder="0.00" />
          </span>
        </Input>
        <Input label="Issued"><input type="date" value={f.issueDate || ''} onChange={set('issueDate')} /></Input>
        <Input label="Due"><input type="date" value={f.dueDate || ''} onChange={set('dueDate')} /></Input>
        <Input label="Private note" help="Only your team sees this."><input value={f.notes} onChange={set('notes')} /></Input>
      </div>
      <div className="adm-row end">
        {onCancel && <button type="button" className="adm-btn ghost" onClick={onCancel}>Cancel</button>}
        <button type="submit" className="adm-btn primary" disabled={saving || !f.number.trim() || !(Number(f.amount) > 0)}>{saving ? 'Saving…' : submitLabel}</button>
      </div>
    </form>
  );
}

function InvoiceRow({ inv, billing, feePercent }) {
  const { actions } = billing;
  const [edit, setEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const act = async (fn) => { setBusy(true); await fn(); setBusy(false); };
  const markPaid = (method) => act(() => actions.saveInvoice(inv, { status: 'paid', paidMethod: method }, 'Marked as paid'));
  const settled = ['paid', 'refunded', 'void'].includes(inv.status);
  const cardPaid = inv.status === 'paid' && inv.paidMethod === 'card';
  if (edit) {
    return (
      <li className="adm-inv editing">
        <InvoiceForm initial={{ number: inv.number, title: inv.title, currency: inv.currency, amount: inv.amount, issueDate: inv.issueDate, dueDate: inv.dueDate, notes: inv.notes }}
          submitLabel="Save invoice" onCancel={() => setEdit(false)}
          onSubmit={async (body) => { const r = await actions.saveInvoice(inv, cardPaid ? { ...body, amount: undefined, currency: undefined } : body); if (r) setEdit(false); return !!r; }} />
      </li>
    );
  }
  return (
    <li className={`adm-inv${settled ? ' settled' : ''}`}>
      <div className="adm-inv-main">
        <div className="adm-inv-title"><b>{inv.number}</b><StatusPill s={inv.status} i={inv} /></div>
        <p className="muted">{inv.title || 'No description'}</p>
        <p className="adm-inv-meta">
          <span>Issued {fmtDate(inv.issueDate)}</span>
          {inv.dueDate && <span className={overdue(inv) ? 'adm-due' : ''}>Due {fmtDate(inv.dueDate)}</span>}
          {inv.pdfName && <a className="adm-link" href={`/api/admin/billing/invoices/${inv.id}/pdf`} target="_blank" rel="noopener noreferrer"><Icon n="file" size={14} /> PDF</a>}
        </p>
        {inv.status === 'checking' && <p className="adm-inv-note amber"><Icon n="info" size={14} /> Client says they paid by transfer{inv.transferRef ? `: “${inv.transferRef}”` : ''}. Check your bank, then confirm.</p>}
        {inv.status === 'paid' && (
          <p className="adm-inv-note green"><Icon n="check" size={14} /> Paid {fmtTime(inv.paidAt)} · {METHODS[inv.paidMethod] || inv.paidMethod}
            {inv.paidAmount != null && ` · received ${fmtMoney(inv.currency, inv.paidAmount)}`}{inv.fee ? ` (incl. ${fmtMoney(inv.currency, inv.fee)} service charge)` : ''}</p>
        )}
        {inv.notes && <p className="adm-inv-note"><Icon n="info" size={14} /> {inv.notes}</p>}
      </div>
      <div className="adm-inv-side">
        <b className="adm-inv-amt">{fmtMoney(inv.currency, inv.amount)}</b>
        {!settled && feePercent > 0 && <small className="muted">{fmtMoney(inv.currency, Math.round(inv.amount * (100 + feePercent)) / 100)} by card</small>}
        <div className="adm-inv-actions">
          {inv.status === 'checking' && <button type="button" className="adm-btn sm primary" disabled={busy} onClick={() => markPaid('transfer')}><Icon n="check" size={16} /> Confirm transfer</button>}
          {inv.status === 'due' && (
            <select className="adm-btn sm" value="" disabled={busy} onChange={(e) => e.target.value && markPaid(e.target.value)} aria-label="Mark as paid">
              <option value="">Mark as paid…</option><option value="transfer">Paid by bank transfer</option><option value="cash">Paid in cash</option><option value="other">Paid another way</option>
            </select>
          )}
          <input ref={fileRef} type="file" accept="application/pdf" hidden onChange={(e) => { const file = e.target.files[0]; e.target.value = ''; if (file) act(() => actions.uploadPdf(inv, file)); }} />
          <details className="adm-more">
            <summary className="adm-icon-btn" aria-label="More actions"><Icon n="dots" /></summary>
            <div className="adm-menu">
              <button type="button" onClick={() => setEdit(true)}>Edit invoice</button>
              <button type="button" onClick={() => fileRef.current?.click()}>{inv.pdfName ? 'Replace PDF' : 'Attach PDF'}</button>
              {inv.pdfName && <button type="button" onClick={() => act(() => actions.removePdf(inv))}>Remove PDF</button>}
              {(inv.status === 'checking' || (inv.status === 'paid' && !cardPaid) || inv.status === 'void' || inv.status === 'refunded') && <button type="button" onClick={() => act(() => actions.saveInvoice(inv, { status: 'due' }, 'Marked as due'))}>Mark as due again</button>}
              {inv.status !== 'void' && !cardPaid && <button type="button" onClick={() => window.confirm(`Void ${inv.number}? It disappears from the client’s link.`) && act(() => actions.saveInvoice(inv, { status: 'void' }, 'Invoice voided'))}>Void (hide from client)</button>}
              {!cardPaid && <button type="button" className="danger" onClick={() => window.confirm(`Delete ${inv.number}? This can’t be undone.`) && act(() => actions.deleteInvoice(inv))}>Delete</button>}
            </div>
          </details>
        </div>
      </div>
    </li>
  );
}

export function ClientDetail({ billing, id, offline }) {
  const { d, actions } = billing;
  const c = d?.clients.find((x) => x.id === id);
  const pick = (x) => Object.fromEntries(Object.keys(blankClient).map((k) => [k, x?.[k] ?? '']));
  const [f, setF] = useState(() => pick(c));
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => setF(pick(c)), [c]); // eslint-disable-line react-hooks/exhaustive-deps
  const invoices = useMemo(() => (d?.invoices || []).filter((i) => i.clientId === id), [d, id]);
  if (!d) return <div className="adm-loading"><span /><span /><span /></div>;
  if (!c) return <Empty icon="info" title="Client not found" />;
  const set = (k) => (e) => setF((v) => ({ ...v, [k]: e.target.value }));
  const changed = Object.keys(f).filter((k) => String(f[k] ?? '') !== String(pick(c)[k] ?? ''));
  const link = payLink(c);
  const open = invoices.filter((i) => i.status === 'due' || i.status === 'checking');
  const who = c.name.split(/\s+/)[0];
  const msg = `Hi ${who}, here ${open.length === 1 ? 'is your invoice' : 'are your invoices'} from ${ENTITIES[c.entity]}. You can view, download and pay ${open.length === 1 ? 'it' : 'them'} here (card or bank transfer): ${link}`;
  const copy = async (text, ok) => { try { await navigator.clipboard.writeText(text); billing.say?.(ok); } catch { window.prompt('Copy this:', text); } };
  const feePercent = d.settings?.feePercent ?? 3;
  return (
    <div className="adm-detail">
      <div className="adm-detail-main">
        <section className="adm-card">
          <div className="adm-applicant">
            <i>{initials(c.company || c.name)}</i>
            <div><h2>{c.company || c.name}</h2><p>{[c.company ? c.name : '', ENTITIES[c.entity], open.length ? `${totals(open)} outstanding` : 'Nothing outstanding'].filter(Boolean).join(' · ')}</p></div>
          </div>
        </section>
        <section className="adm-card">
          <div className="adm-row between"><h3 className="adm-h3" style={{ margin: 0 }}>Invoices</h3>
            {!adding && <button type="button" className="adm-btn primary sm" onClick={() => setAdding(true)} disabled={offline}><Icon n="plus" size={16} /> Add invoice</button>}
          </div>
          {adding && (
            <div className="adm-inv-new">
              <InvoiceForm submitLabel="Add invoice" onCancel={() => setAdding(false)} onSubmit={async (body) => { const r = await actions.createInvoice({ ...body, clientId: c.id }); if (r) setAdding(false); return !!r; }} />
              <p className="adm-help">Attach the PDF from the invoice’s ⋯ menu after adding it.</p>
            </div>
          )}
          {invoices.length ? <ul className="adm-invs">{invoices.map((i) => <InvoiceRow key={i.id} inv={i} billing={billing} feePercent={feePercent} />)}</ul>
            : !adding && <Empty icon="file" title="No invoices yet">Add one and it shows on {who}’s payment link straight away.</Empty>}
        </section>
      </div>
      <aside className="adm-detail-side">
        <section className="adm-card adm-paylink">
          <h3 className="adm-h3">Payment link</h3>
          <p className="adm-help">One link for all of {who}’s invoices. Anyone with it can see them, so share it only with the client.</p>
          <code className="adm-paylink-url">{link}</code>
          <div className="adm-paylink-btns">
            <button type="button" className="adm-btn sm primary" onClick={() => copy(link, 'Link copied')}><Icon n="link" size={16} /> Copy link</button>
            {c.phone && <a className="adm-btn sm" href={`https://wa.me/${waNumber(c.phone)}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
            {c.email && <a className="adm-btn sm" href={`mailto:${c.email}?subject=${encodeURIComponent(`Your invoices from ${ENTITIES[c.entity]}`)}&body=${encodeURIComponent(msg)}`}><Icon n="mail" size={16} /> Email</a>}
            <a className="adm-btn sm ghost" href={link} target="_blank" rel="noopener noreferrer"><Icon n="external" size={16} /> Open</a>
          </div>
          <button type="button" className="adm-link-btn" onClick={() => window.confirm('Make a new link? The current link stops working straight away.') && actions.saveClient(c, { newLink: true }, 'New link made. The old one no longer works.')}><Icon n="refresh" size={14} /> Replace link</button>
        </section>
        <section className="adm-card">
          <h3 className="adm-h3">Details</h3>
          <div className="adm-form one"><ClientFields f={f} set={set} />
            <Input label="Notes" wide><textarea rows={3} value={f.notes} onChange={set('notes')} placeholder="Retainer terms, billing contact…" /></Input>
          </div>
          <div className="adm-row end"><button type="button" className="adm-btn primary" disabled={saving || !changed.length || !f.name.trim()} onClick={async () => { setSaving(true); await actions.saveClient(c, Object.fromEntries(changed.map((k) => [k, f[k]]))); setSaving(false); }}>Save details</button></div>
          {c.updatedBy && <p className="adm-help" style={{ marginTop: 8 }}>Last change by {c.updatedBy.split('@')[0]}, {fmtTime(c.updatedAt)}</p>}
        </section>
        <button type="button" className="adm-btn danger ghost block" disabled={invoices.length > 0} title={invoices.length ? 'Delete their invoices first' : ''}
          onClick={async () => { if (window.confirm(`Delete ${c.company || c.name}? Their payment link stops working.`) && await actions.deleteClient(c)) go('/admin/invoices'); }}><Icon n="trash" /> Delete client</button>
      </aside>
    </div>
  );
}

/* ---------- Payment settings ---------- */

export function BillingSettings({ billing, offline }) {
  const { d, err, actions } = billing;
  const [f, setF] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (d?.settings) setF({ feePercent: String(d.settings.feePercent), cardUsd: !!d.settings.cardUsd, bank: { ...d.settings.bank } }); }, [d]);
  if (err && !d) return <Empty icon="info" title="Payment settings aren’t available">{err}</Empty>;
  if (!f) return <div className="adm-loading"><span /><span /><span /></div>;
  const gw = d.gateways || {};
  const fee = Number(f.feePercent) || 0;
  const submit = async (e) => { e.preventDefault(); setSaving(true); await actions.saveSettings({ ...f, feePercent: fee }); setSaving(false); };
  const recent = d.payments || [];
  return (
    <div className="adm-detail">
      <form className="adm-detail-main" onSubmit={submit}>
        <section className="adm-card">
          <h3 className="adm-h3">Online service charge</h3>
          <div className="adm-form">
            <Input label="Added to card payments (%)" help={`A LKR 100,000 invoice is LKR ${(100000 * (1 + fee / 100)).toLocaleString('en-US', { maximumFractionDigits: 2 })} by card. Bank transfers pay the invoice amount. Set 0 to turn it off.`}>
              <input type="number" min="0" max="10" step="0.1" value={f.feePercent} onChange={(e) => setF((v) => ({ ...v, feePercent: e.target.value }))} />
            </Input>
            <Input label="Card payments in USD" help="Only turn on after PAYable confirms your account settles USD.">
              <label className="adm-check"><input type="checkbox" checked={f.cardUsd} onChange={(e) => setF((v) => ({ ...v, cardUsd: e.target.checked }))} /> Allow card payments for USD invoices</label>
            </Input>
          </div>
        </section>
        <section className="adm-card">
          <h3 className="adm-h3">Bank details for transfers</h3>
          <p className="adm-help top">Shown on the payment link of clients billed by that company.</p>
          <div className="adm-form">
            {Object.entries(ENTITIES).map(([k, name]) => (
              <Input key={k} label={name}>
                <textarea rows={5} value={f.bank[k]} onChange={(e) => setF((v) => ({ ...v, bank: { ...v.bank, [k]: e.target.value } }))} placeholder={'Account name\nBank and branch\nAccount number\nSWIFT (for overseas)'} />
              </Input>
            ))}
          </div>
          <div className="adm-row end"><button type="submit" className="adm-btn primary" disabled={saving || offline}>{saving ? 'Saving…' : 'Save payment settings'}</button></div>
        </section>
      </form>
      <aside className="adm-detail-side">
        <section className="adm-card">
          <h3 className="adm-h3">PAYable</h3>
          <ul className="adm-contact">
            {Object.entries(ENTITIES).map(([k, name]) => (
              <li key={k}><Icon n={gw[k] ? 'check' : 'info'} /> <span><b>{name}</b><br /><small className="muted">{gw[k] === 'live' ? 'Live: real card payments' : gw[k] === 'sandbox' ? 'Test mode (sandbox)' : 'Not connected: bank transfer only'}</small></span></li>
            ))}
          </ul>
          <p className="adm-help" style={{ marginTop: 10 }}>The merchant key and token are kept as Cloudflare secrets, not here. See CMS_SETUP.md, “Invoices”.</p>
        </section>
        <section className="adm-card">
          <h3 className="adm-h3">Latest card notices</h3>
          {recent.length ? (
            <ul className="adm-notices">
              {recent.slice(0, 12).map((p) => (
                <li key={p.id}><span className={p.verified ? (p.statusCode === 1 ? 'ok' : 'warn') : 'bad'} />
                  <span><b>{p.statusCode === 1 ? 'Success' : p.statusCode === 2 ? 'Failed' : p.statusCode === 7 ? 'Refunded' : `Status ${p.statusCode ?? '?'}`}</b> {p.amount != null && fmtMoney(p.currency || 'LKR', p.amount)}
                    <small className="muted">{fmtTime(p.createdAt)}{p.scheme ? ` · ${p.scheme} ${p.card || ''}` : ''}{p.verified ? '' : ' · not verified, ignored'}</small></span>
                </li>
              ))}
            </ul>
          ) : <p className="adm-help">PAYable’s payment notices appear here.</p>}
        </section>
      </aside>
    </div>
  );
}
