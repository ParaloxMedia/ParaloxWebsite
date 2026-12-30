// Invoices: /admin/invoices. Each client gets one private payment link (/pay/<token>) that
// lists their invoices; they pay by card (PAYable, plus the digital service charge) or bank
// transfer. Card payments mark themselves paid; transfers are confirmed here.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api';
import { PDF_ACCEPT, isPdfFile } from '../data/pdfBytes.js';
import { uploadBody } from './readInvoice';
import { nextNumber } from '../data/invoiceNumbers.js';
import { Icon } from './icons';
import { A, Empty, Pill, csvCell, downloadCsv, fmtDate, fmtTime, go, initials } from './ui';

export const INVOICE_STATUS = {
  draft: { label: 'Draft · not sent', tone: 'grey' },
  due: { label: 'Due', tone: 'violet' },
  checking: { label: 'Check transfer', tone: 'amber' },
  paid: { label: 'Paid', tone: 'green' },
  refunded: { label: 'Refunded', tone: 'grey' },
  void: { label: 'Void', tone: 'grey' },
};
const ENTITIES = { media: 'Paralox Media' }; // invoices are for Paralox Media only
const METHODS = { card: 'Card (PAYable)', transfer: 'Bank transfer', cash: 'Cash', other: 'Other' };
const COUNTRIES = { LKA: 'Sri Lanka', ARE: 'United Arab Emirates', AUS: 'Australia', CAN: 'Canada', GBR: 'United Kingdom', IND: 'India', MDV: 'Maldives', QAT: 'Qatar', SAU: 'Saudi Arabia', SGP: 'Singapore', USA: 'United States' };

export const fmtMoney = (cur, v) => (v || v === 0 ? `${cur} ${Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—');
const today = () => new Date().toISOString().slice(0, 10);
const overdue = (i) => i.status === 'due' && i.dueDate && i.dueDate < today();
// Overdue first (most overdue at the top), then the newest invoices.
const byUrgency = (a, b) => {
  const oa = !!overdue(a), ob = !!overdue(b);
  if (oa !== ob) return oa ? -1 : 1;
  if (oa) return (a.dueDate || '').localeCompare(b.dueDate || '');
  return (b.issueDate || b.createdAt || '').localeCompare(a.issueDate || a.createdAt || '') || String(b.number || '').localeCompare(String(a.number || ''), undefined, { numeric: true });
};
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
  const putClient = (c) => setD((v) => ({ ...v, clients: v.clients.some((x) => x.id === c.id) ? v.clients.map((x) => (x.id === c.id ? { ...c, logoAt: c.logoAt !== undefined ? c.logoAt : x.logoAt } : x)) : [c, ...v.clients] }));
  const putInvoice = (i) => setD((v) => ({ ...v, invoices: v.invoices.some((x) => x.id === i.id) ? v.invoices.map((x) => (x.id === i.id ? i : x)) : [i, ...v.invoices] }));
  const actions = {
    load,
    createClient: async (body) => { const r = await run(() => api('billing/clients', { method: 'POST', body }), 'Client added'); if (r) putClient(r.client); return r?.client; },
    saveClient: async (c, body, ok = 'Saved') => { const r = await run(() => api(`billing/clients/${c.id}`, { method: 'PATCH', body }), ok); if (r) putClient(r.client); return r?.client; },
    deleteClient: async (c) => { const r = await run(() => api(`billing/clients/${c.id}`, { method: 'DELETE' }), 'Client deleted'); if (r) setD((v) => ({ ...v, clients: v.clients.filter((x) => x.id !== c.id) })); return !!r; },
    createInvoice: async (body) => { const r = await run(() => api('billing/invoices', { method: 'POST', body }), 'Invoice added'); if (r) putInvoice(r.invoice); return r?.invoice; },
    saveInvoice: async (i, body, ok = 'Saved') => {
      const r = await run(() => api(`billing/invoices/${i.id}`, { method: 'PATCH', body }), ok);
      if (r) putInvoice(r.invoice);
      // A proforma marked paid: the server drafts its final invoice for the balance.
      if (r?.drafted) { putInvoice(r.drafted); say(`Final invoice ${r.drafted.number} drafted for the balance (${fmtMoney(r.drafted.currency, r.drafted.amount)}). Send it when the work is delivered.`); }
      return r?.invoice;
    },
    deleteInvoice: async (i) => { const r = await run(() => api(`billing/invoices/${i.id}`, { method: 'DELETE' }), 'Invoice deleted'); if (r) setD((v) => ({ ...v, invoices: v.invoices.filter((x) => x.id !== i.id) })); return !!r; },
    uploadPdf: async (i, file) => { const form = new FormData(); form.append('file', file); const r = await run(() => api(`billing/invoices/${i.id}/pdf`, { method: 'POST', form }), 'PDF attached'); if (r) putInvoice(r.invoice); return !!r; },
    removePdf: async (i) => { const r = await run(() => api(`billing/invoices/${i.id}/pdf`, { method: 'DELETE' }), 'PDF removed'); if (r) putInvoice(r.invoice); },
    uploadLogo: async (c, file) => { const form = new FormData(); form.append('file', file); const r = await run(() => api(`billing/clients/${c.id}/logo`, { method: 'POST', form }), 'Logo saved'); if (r) putClient({ ...c, logoAt: r.logoAt }); },
    removeLogo: async (c) => { const r = await run(() => api(`billing/clients/${c.id}/logo`, { method: 'DELETE' }), 'Logo removed'); if (r) putClient({ ...c, logoAt: null }); },
    saveSettings: async (body) => { const r = await run(() => api('billing/settings', { method: 'PUT', body }), 'Payment settings saved'); if (r) setD((v) => ({ ...v, settings: r.settings })); },
  };
  return { d, err, actions, say };
}

/** The client's logo, or their initials when there isn't one. */
function ClientMark({ c }) {
  return c.logoAt
    ? <i className="adm-logo-mark"><img src={`/api/admin/billing/clients/${c.id}/logo?v=${encodeURIComponent(c.logoAt)}`} alt="" /></i>
    : <i>{initials(c.company || c.name)}</i>;
}

/* ---------- Overview ---------- */

function exportInvoices(list, clients) {
  const name = (id) => clients.find((c) => c.id === id);
  const head = ['number', 'client', 'company', 'brand', 'po', 'title', 'currency', 'amount', 'issueDate', 'dueDate', 'status', 'paidMethod', 'paidAmount', 'fee', 'paidAt'];
  downloadCsv('paralox-invoices', [head.map(csvCell).join(','), ...list.map((i) => [i.number, name(i.clientId)?.name, name(i.clientId)?.company, i.brand, i.po, i.title, i.currency, i.amount, i.issueDate, i.dueDate, i.status, i.paidMethod, i.paidAmount, i.fee, i.paidAt].map(csvCell).join(','))]);
}

export function Billing({ billing, offline }) {
  const { d, err } = billing;
  const [tab, setTab] = useState('open');
  const [q, setQ] = useState('');
  const [uploading, setUploading] = useState(false);
  if (err && !d) return <Empty icon="info" title="Invoices aren’t available">{err.includes('no such table') ? 'The invoices table isn’t set up yet: apply the database migration (CMS_SETUP.md).' : err}</Empty>;
  if (!d) return <div className="adm-loading"><span /><span /><span /></div>;
  const { clients, invoices } = d;
  const client = (id) => clients.find((c) => c.id === id) || {};
  const match = (i) => !q || `${i.number} ${i.title} ${i.brand} ${i.po} ${client(i.clientId).name} ${client(i.clientId).company}`.toLowerCase().includes(q.toLowerCase());
  const open = invoices.filter((i) => i.status === 'due' || i.status === 'checking');
  const late = invoices.filter(overdue);
  const month = new Date().toISOString().slice(0, 7);
  const paidMonth = invoices.filter((i) => i.status === 'paid' && (i.paidAt || '').startsWith(month));
  const tabs = [['open', 'Open', (i) => i.status === 'due' || i.status === 'checking'], ['checking', 'Check transfer', (i) => i.status === 'checking'], ['overdue', 'Overdue', overdue], ['paid', 'Paid', (i) => i.status === 'paid'], ['draft', 'Drafts', (i) => i.status === 'draft'], ['all', 'All', () => true]];
  const list = tab === 'clients' ? [] : invoices.filter(tabs.find((t) => t[0] === tab)[2]).filter(match).sort(byUrgency);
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
        <div className="adm-stat"><div className="adm-stat-head"><span>Overdue</span></div><div className="adm-stat-body">{late.length ? <><b className="adm-stat-money adm-late">{totals(late)}</b><small>{late.length} invoice{late.length === 1 ? '' : 's'} past due</small></> : <><b>0</b><small>past their due date</small></>}</div></div>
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
          <button type="button" className="adm-btn" onClick={() => setUploading(true)} disabled={offline}><Icon n="upload" /> Upload invoices</button>
          <button type="button" className="adm-btn" onClick={() => go('/admin/invoices/new')} disabled={offline}><Icon n="plus" /> Add client</button>
          <button type="button" className="adm-btn primary" onClick={() => go('/admin/invoices/create')} disabled={offline}><Icon n="pen" /> Create invoice</button>
        </div>
        {tab === 'clients' ? (
          cq.length > 0 && (
            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead><tr><th>Client</th><th className="hide-sm">Email or phone</th><th className="hide-sm">Open invoices</th><th>Outstanding</th></tr></thead>
                <tbody>
                  {cq.map((c) => {
                    const mine = invoices.filter((i) => i.clientId === c.id && (i.status === 'due' || i.status === 'checking'));
                    return (
                      <tr key={c.id} onClick={() => go(`/admin/invoices/${c.id}`)}>
                        <td><span className="adm-person"><ClientMark c={c} /><span><b>{c.company || c.name}</b><small>{[c.company ? c.name : '', c.email || c.phone].filter(Boolean).join(' · ')}</small></span></span></td>
                        <td className="muted hide-sm">{c.email || c.phone || '—'}</td>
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
              <thead><tr><th>Invoice</th><th className="hide-sm">Client</th><th className="hide-md">Issued</th><th className="hide-sm">Due</th><th>Amount</th><th className="hide-sm">Status</th></tr></thead>
              <tbody>
                {list.map((i) => {
                  const c = client(i.clientId);
                  return (
                    <tr key={i.id} onClick={() => go(`/admin/invoices/${i.clientId}`)}>
                      <td><b>{i.number}</b><small className="adm-sub-line">{i.title || '—'}</small><small className="adm-sub-line show-sm-block">{c.company || c.name}{i.brand ? ` · ${i.brand}` : ''}</small></td>
                      <td className="muted hide-sm">{c.company || c.name || '—'}{i.brand && <small className="adm-sub-line">{i.brand}</small>}</td>
                      <td className="muted hide-md">{fmtDate(i.issueDate)}</td>
                      <td className={`hide-sm ${overdue(i) ? 'adm-due' : 'muted'}`}>{fmtDate(i.dueDate)}</td>
                      <td className="adm-amt-cell">{fmtMoney(i.currency, i.amount)}<span className="show-sm-block"><StatusPill s={i.status} i={i} /></span></td>
                      <td className="hide-sm"><StatusPill s={i.status} i={i} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {tab === 'clients' && !cq.length && <Empty icon="users" title={clients.length ? 'No clients match' : 'No clients yet'}>{clients.length ? 'Try another search.' : 'Add a client to make their payment link, then add their invoices.'}</Empty>}
        {tab !== 'clients' && !list.length && <Empty icon="file" title={invoices.length ? 'Nothing here' : 'No invoices yet'}>{invoices.length ? 'Try another tab or search.' : 'Upload your invoice PDFs, or add a client and create invoices on their page. They appear on the client’s payment link straight away.'}</Empty>}
      </section>
      {uploading && <UploadInvoices billing={billing} onClose={() => setUploading(false)} />}
    </>
  );
}

/* ---------- Create invoice from a sentence ---------- */

const INVOICE_EXAMPLE = 'For Elite, this month’s invoice\n\nor, with new work:\nWPP Media, Sunsilk, January\n- 10 static posts at 9,000 each\n- 2 reels at 27,500 each';

/** How a draft was read: AI wording (Gemini free tier) or the built-in reader. */
export function DraftVia({ via }) {
  return via === 'ai' ? <Pill tone="blue">AI draft</Pill> : <Pill tone="grey">Built-in reader</Pill>;
}

const SOURCE_TEXT = { typed: 'as typed', previous: 'from the previous invoice', rate_card: 'rate card' };
/** Text handed between Create invoice and Create quotation when the team picks the other one. */
export const HANDOFF_KEY = 'plx-assist-text';
export const takeHandoff = () => { try { return sessionStorage.getItem(HANDOFF_KEY) || ''; } catch { return ''; } };
export const clearHandoff = () => { try { sessionStorage.removeItem(HANDOFF_KEY); } catch { /* private mode */ } };
export const handOff = (text, to) => { try { sessionStorage.setItem(HANDOFF_KEY, text); } catch { /* private mode */ } go(to); };

export function InvoiceCreate({ billing, offline }) {
  const { d, actions } = billing;
  const [text, setText] = useState(takeHandoff);
  const [reading, setReading] = useState(false);
  const [draft, setDraft] = useState(null);
  const [clientId, setClientId] = useState('');
  // Opened from a client's page: that client is used when the text doesn't name one ("for this client").
  const [hint] = useState(() => new URLSearchParams(window.location.search).get('client') || '');
  useEffect(clearHandoff, []);
  const [err, setErr] = useState('');
  const [n, setN] = useState(0);
  if (offline) return <Empty icon="info" title="Creating invoices needs the live Hub" />;
  if (!d) return <div className="adm-loading"><span /><span /><span /></div>;
  const read = async () => {
    setReading(true); setErr('');
    try { const r = await api('billing/invoices/draft', { method: 'POST', body: { text, clientId: hint || undefined } }); setDraft(r.draft); setClientId(r.draft.clientId || ''); setN((x) => x + 1); } catch (e) { setErr(e.message); }
    setReading(false);
  };
  const clients = [...d.clients].sort((a, b) => (a.company || a.name).localeCompare(b.company || b.name));
  if (draft) {
    const brands = [...new Set(d.invoices.filter((i) => i.clientId === clientId).map((i) => i.brand).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const initial = { title: draft.title, brand: draft.brand, po: draft.po, currency: draft.currency, issueDate: draft.issueDate, dueDate: draft.dueDate, notes: '', doc: draft.doc };
    const priced = draft.lines.map((l, i) => ({ ...l, i })).filter((l) => l.title && (l.note || l.source || l.options?.length));
    // Choosing a rate-card item for a line: its name and its one fixed price. The form is refreshed with it.
    const pickOption = (i, o) => {
      setDraft((v) => ({
        ...v,
        doc: { ...v.doc, items: v.doc.items.map((it, n) => (n === i ? { ...it, title: o.name, rate: o.lkr } : it)) },
        lines: v.lines.map((l, n) => (n === i ? { ...l, title: o.name, source: 'rate_card', note: `From the rate card: ${o.name}, ${o.text}.`, options: [] } : l)),
        warnings: v.warnings.filter((w) => !/still needs? a price/.test(w)),
      }));
      setN((x) => x + 1);
    };
    const curName = (id) => { const c = d.clients.find((x) => x.id === id); return c ? c.company || c.name : ''; };
    return (
      <div className="adm-stack">
        <section className="adm-card adm-q-review">
          <h2>Check the invoice before adding it</h2>
          <p className="adm-help"><DraftVia via={draft.via} /> {draft.basedOn ? `Lines repeated from ${draft.basedOn.number}${draft.basedOn.period ? ` (${draft.basedOn.period})` : ''} and moved to ${draft.doc.period}, with the same prices.` : 'Made from what you typed.'} Nothing is saved or sent until you add it.</p>
          {draft.aiNote && <p className="adm-help">{draft.aiNote}</p>}
          {draft.warnings?.length > 0 && <ul className="adm-q-warn">{draft.warnings.map((w) => <li key={w}><Icon n="info" size={14} /> {w}</li>)}</ul>}
          {draft.suggestKind === 'quotation' && <p className="adm-help"><Icon n="info" size={14} /> This sounds like a quotation. <button type="button" className="adm-link-btn" onClick={() => handOff(text, '/admin/quotations/new')}>Make a quotation instead</button></p>}
          {draft.clientOptions?.length > 0 && (
            <div className="adm-q-choose"><span>Which client?</span>{draft.clientOptions.map((c) => <button type="button" key={c.id} className={`adm-btn sm${clientId === c.id ? ' primary' : ''}`} onClick={() => setClientId(c.id)}>{c.name}</button>)}</div>
          )}
          {priced.length > 0 && <ul className="adm-q-lines">{priced.map((l) => (
            <li key={l.i}><b>{l.title}</b>{l.source && <Pill tone={l.source === 'rate_card' ? 'amber' : 'green'}>{SOURCE_TEXT[l.source]}</Pill>}{l.note && <small>{l.note}</small>}
              {l.options?.length > 0 && <span className="adm-q-opts">{l.options.map((o) => (o.lkr != null
                ? <button type="button" key={o.ref} className="adm-btn sm" onClick={() => pickOption(l.i, o)}>Use {o.name} · {fmtMoney('LKR', o.lkr)}{o.unit ? ` ${o.unit}` : ''}</button>
                : <span key={o.ref} className="adm-q-opt-text">{o.name}: {o.text}</span>))}</span>}
            </li>
          ))}</ul>}
          <div className="adm-form" style={{ marginTop: 14 }}>
            <Input label={<>Client<i> *</i></>} help={draft.clientId && clientId !== draft.clientId ? `The lines were made for ${curName(draft.clientId)}: check them.` : ''}>
              <select value={clientId} onChange={(e) => setClientId(e.target.value)}>
                <option value="">Choose the client…</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.company || c.name}{c.company ? ` (${c.name})` : ''}</option>)}
              </select>
            </Input>
          </div>
        </section>
        <section className="adm-card">
          <InvoiceForm key={n} initial={initial} brands={brands} suggest={nextNumber(d.invoices)} defaultNote={d.settings?.note} submitLabel="Add invoice" onCancel={() => setDraft(null)}
            onSubmit={async (body) => {
              if (!clientId) { billing.say?.('Choose the client first.', true); return false; }
              const r = await actions.createInvoice({ ...body, clientId });
              if (r) go(`/admin/invoices/${clientId}`);
              return !!r;
            }} />
        </section>
      </div>
    );
  }
  return (
    <section className="adm-card">
      <h2>Create invoice</h2>
      <p className="adm-help">Type the work and who it’s for in your own words, e.g. “we did three static posts for WPP Media, give an invoice”{hint ? ` (or “for this client”: ${d.clients.find((c) => c.id === hint)?.company || d.clients.find((c) => c.id === hint)?.name || 'this client'})` : ''}. With no work typed, the client’s last invoice is repeated for the month at the same prices. Prices are only ones you typed, one fixed rate-card price or the previous invoice: nothing is guessed, and nothing is saved or sent until you check it.{d.ai ? ' AI (Gemini free tier) reads it and words the lines.' : ' Read by the built-in reader (AI is not switched on).'}</p>
      {err && <div className="adm-alert"><Icon n="info" /> <span>{err}</span></div>}
      <textarea className="adm-q-text" rows={7} value={text} onChange={(e) => setText(e.target.value)} placeholder={INVOICE_EXAMPLE} aria-label="Who the invoice is for" />
      <div className="adm-row end">
        <A to="/admin/invoices" className="adm-btn ghost">Cancel</A>
        <button type="button" className="adm-btn primary" disabled={!text.trim() || reading} onClick={read}>{reading ? 'Preparing…' : 'Prepare invoice'}</button>
      </div>
    </section>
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

const TERMS = { 'Due on receipt': 0, 'Net 7': 7, 'Net 15': 15, 'Net 30': 30 };
const addDays = (d, n) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const monthName = (d) => new Date(`${d || today()}T00:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
const blankItem = () => ({ title: '', details: '', qty: '1', rate: '' });

export { nextNumber };

function InvoiceForm({ initial, onSubmit, onCancel, submitLabel, suggest, defaultNote, lockedTotal, brands = [] }) {
  // An uploaded-PDF invoice keeps its PDF: edit only its details, not line items.
  const simple = !!initial && !!initial.pdfName && (!initial.doc || !!initial.doc.fromPdf);
  const [f, setF] = useState(() => {
    const start = { number: suggest || '', title: '', brand: '', po: '', currency: 'LKR', issueDate: today(), dueDate: addDays(today(), 7), terms: 'Net 7', period: monthName(today()), note: defaultNote || '', conditions: '', notes: '', items: [blankItem()] };
    if (!initial) return start;
    const doc = initial.doc;
    return {
      ...start, ...initial,
      terms: doc?.terms ?? '', period: doc?.period ?? '', note: doc?.note ?? '', conditions: doc?.conditions ?? '',
      brand: initial.brand || '', po: initial.po || '',
      discount: doc?.discount ? { label: doc.discount.label, amount: String(doc.discount.amount) } : null,
      advance: doc?.advance ? { ...doc.advance, amount: String(doc.advance.amount) } : null, quoteRef: doc?.quoteRef || '',
      amount: initial.amount != null ? String(initial.amount) : '',
      items: (doc?.items?.length ? doc.items : [{ title: initial.title || 'Services', details: '', qty: 1, rate: initial.amount }]).map((it) => ({ title: it.title, details: it.details || '', qty: String(it.qty), rate: String(it.rate) })),
    };
  });
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setF((v) => ({ ...v, [k]: e.target.value }));
  const setItem = (n, k) => (e) => setF((v) => ({ ...v, items: v.items.map((it, i) => (i === n ? { ...it, [k]: e.target.value } : it)) }));
  const setTerms = (e) => { const t = e.target.value; setF((v) => ({ ...v, terms: t, dueDate: t in TERMS && v.issueDate ? addDays(v.issueDate, TERMS[t]) : v.dueDate })); };
  const setIssue = (e) => { const d = e.target.value; setF((v) => ({ ...v, issueDate: d, dueDate: v.terms in TERMS && d ? addDays(d, TERMS[v.terms]) : v.dueDate })); };
  const lines = f.items.filter((it) => it.title.trim() || it.details.trim());
  const subtotal = lines.reduce((t, it) => t + Math.round((Number(it.qty) || 0) * (Number(it.rate) || 0) * 100) / 100, 0);
  const discount = Number(f.discount?.amount) || 0, advance = Number(f.advance?.amount) || 0;
  // What this invoice asks for: the lines, less a discount, less an advance already received.
  const total = simple ? Number(f.amount) || 0 : Math.round((subtotal - discount - advance) * 100) / 100;
  const setMoney = (k, field) => (e) => setF((v) => ({ ...v, [k]: { ...v[k], [field]: e.target.value } }));
  const submit = async (e) => {
    e.preventDefault(); setSaving(true);
    const base = { number: f.number, title: f.title, currency: f.currency, issueDate: f.issueDate || null, dueDate: f.dueDate || null, notes: f.notes, brand: f.brand, po: f.po };
    const ok = await onSubmit(simple ? { ...base, amount: Number(f.amount) } : {
      ...base, period: f.period, terms: f.terms, note: f.note, conditions: f.conditions, items: lines.map((it) => ({ title: it.title, details: it.details, qty: Number(it.qty), rate: Number(it.rate) })),
      discount: discount > 0 ? { label: f.discount.label, amount: discount } : null,
      advance: advance > 0 ? { amount: advance, ref: f.advance.ref || '', paidAt: f.advance.paidAt || '' } : null,
      quoteRef: f.quoteRef || '',
    });
    setSaving(false);
    if (ok && !initial) setF((v) => ({ ...v, number: '', title: '', items: [blankItem()], notes: '' }));
  };
  return (
    <form className="adm-inv-form" onSubmit={submit}>
      <div className="adm-form">
        <Input label={<>Invoice number<i> *</i></>}><input required value={f.number} onChange={set('number')} placeholder="INV-000158" /></Input>
        <Input label="Subtitle" help="Under the invoice number, e.g. Monthly Retainer - December 2026."><input value={f.title} onChange={set('title')} placeholder={`Monthly Retainer - ${monthName(f.issueDate)}`} /></Input>
        {!simple && <Input label="Billing period"><input value={f.period} onChange={set('period')} placeholder="December 2026" /></Input>}
        <Input label="Brand / end client" help="For agencies: the brand this work is for. Leave empty otherwise.">
          <input value={f.brand} onChange={set('brand')} list="adm-brands" placeholder="e.g. Sunsilk" maxLength={120} />
          <datalist id="adm-brands">{brands.map((b) => <option key={b} value={b} />)}</datalist>
        </Input>
        <Input label="PO number" help="The client’s purchase order, if they gave one."><input value={f.po} onChange={set('po')} placeholder="e.g. 4500123456" maxLength={80} /></Input>
        <Input label="Invoice date"><input type="date" value={f.issueDate || ''} onChange={setIssue} /></Input>
        {!simple && (
        <Input label="Terms">
          <select value={f.terms in TERMS ? f.terms : (f.terms ? 'custom' : '')} onChange={(e) => (e.target.value === 'custom' ? setF((v) => ({ ...v, terms: 'Custom' })) : setTerms(e))}>
            <option value="">None</option>{Object.keys(TERMS).map((t) => <option key={t}>{t}</option>)}<option value="custom">Other…</option>
          </select>
          {f.terms && !(f.terms in TERMS) && <input value={f.terms === 'Custom' ? '' : f.terms} onChange={set('terms')} placeholder="e.g. 50% upfront" style={{ marginTop: 6 }} />}
        </Input>
        )}
        <Input label="Due date"><input type="date" value={f.dueDate || ''} onChange={set('dueDate')} /></Input>
      </div>

      {simple ? (
        <div className="adm-form" style={{ marginTop: 16 }}>
          <Input label="Amount" help="This invoice uses your uploaded PDF, so clients see the PDF. Change the PDF from the ⋯ menu.">
            <span className="adm-money-in">
              <select value={f.currency} onChange={set('currency')} aria-label="Currency" disabled={lockedTotal != null}><option>LKR</option><option>USD</option></select>
              <input type="number" min="0.01" step="0.01" required value={f.amount} onChange={set('amount')} disabled={lockedTotal != null} aria-label="Amount" />
            </span>
          </Input>
          <Input label="Private note" help="Only your team sees this."><input value={f.notes} onChange={set('notes')} /></Input>
          {initial?.doc?.fromPdf && <ReadDetails f={{ ...initial.doc, amount: initial.amount }} currency={f.currency} />}
        </div>
      ) : (<>
        <div className="adm-items">
          <div className="adm-items-head"><span>Item &amp; description</span><span>Qty</span><span>Rate ({f.currency})</span><span>Amount</span><span /></div>
          {f.items.map((it, n) => (
            <div className="adm-item" key={n}>
              <div className="adm-item-desc">
                <input value={it.title} onChange={setItem(n, 'title')} placeholder="Digital Marketing Monthly Retainer - December 2026" aria-label="Item" />
                <textarea rows={3} value={it.details} onChange={setItem(n, 'details')} placeholder={'Details, one per line (optional)\n- Social media management\n- Meta campaign management'} aria-label="Details" />
              </div>
              <input type="number" min="0.01" step="0.01" value={it.qty} onChange={setItem(n, 'qty')} aria-label="Quantity" />
              <input type="number" min="0" step="0.01" value={it.rate} onChange={setItem(n, 'rate')} placeholder="0.00" aria-label="Rate" />
              <b className="adm-item-amt">{fmtMoney('', (Number(it.qty) || 0) * (Number(it.rate) || 0)).trim()}</b>
              <button type="button" className="adm-icon-btn" aria-label="Remove line" disabled={f.items.length === 1} onClick={() => setF((v) => ({ ...v, items: v.items.filter((_, i) => i !== n) }))}><Icon n="x" size={16} /></button>
            </div>
          ))}
          <div className="adm-items-foot">
            <button type="button" className="adm-btn sm ghost" onClick={() => setF((v) => ({ ...v, items: [...v.items, blankItem()] }))}><Icon n="plus" size={16} /> Add line</button>
            {!f.discount && <button type="button" className="adm-btn sm ghost" onClick={() => setF((v) => ({ ...v, discount: { label: 'Discount', amount: '' } }))}><Icon n="plus" size={16} /> Add discount</button>}
            <span className="adm-items-total">
              <select value={f.currency} onChange={set('currency')} aria-label="Currency"><option>LKR</option><option>USD</option></select>
              <span>{discount || advance ? 'Balance due' : 'Total'}</span><b>{fmtMoney(f.currency, total)}</b>
            </span>
          </div>
          {(f.discount || f.advance) && (
            <dl className="adm-items-sums">
              <div><dt>Sub total</dt><dd>{fmtMoney(f.currency, subtotal)}</dd></div>
              {f.discount && <div><dt><input value={f.discount.label} onChange={setMoney('discount', 'label')} aria-label="Discount name" maxLength={80} /></dt>
                <dd>(−) <input type="number" min="0" step="0.01" value={f.discount.amount} onChange={setMoney('discount', 'amount')} aria-label="Discount amount" />
                  <button type="button" className="adm-icon-btn" aria-label="Remove discount" onClick={() => setF((v) => ({ ...v, discount: null }))}><Icon n="x" size={14} /></button></dd></div>}
              <div className="strong"><dt>Total</dt><dd>{fmtMoney(f.currency, subtotal - discount)}</dd></div>
              {f.advance && <div><dt>Less: advance received{f.advance.ref ? ` (Proforma ${f.advance.ref}${f.advance.paidAt ? `, paid ${fmtDate(f.advance.paidAt)}` : ''})` : ''}</dt>
                <dd>(−) <input type="number" min="0" step="0.01" value={f.advance.amount} onChange={setMoney('advance', 'amount')} aria-label="Advance received" /></dd></div>}
              <div className="strong"><dt>Balance due</dt><dd>{fmtMoney(f.currency, total)}</dd></div>
            </dl>
          )}
        </div>
  
        <div className="adm-form">
          <Input label="Terms and conditions" wide help="Review and edit before sharing."><textarea rows={5} value={f.conditions} onChange={set('conditions')} /></Input>
          <Input label="Notes on the invoice" wide help="The client sees this, e.g. what isn’t included."><textarea rows={2} value={f.note} onChange={set('note')} placeholder="Meta ad spend is not included in this retainer and is billed separately at actuals.&#10;Thank you for your business." /></Input>
          <Input label="Private note" wide help="Only your team sees this."><input value={f.notes} onChange={set('notes')} /></Input>
        </div>
      </>)}
      {lockedTotal != null && <p className="adm-help">Paid by card, so the total stays {fmtMoney(f.currency, lockedTotal)}. You can still change the wording, dates and notes.</p>}
      <div className="adm-row end">
        {onCancel && <button type="button" className="adm-btn ghost" onClick={onCancel}>Cancel</button>}
        <button type="submit" className="adm-btn primary" disabled={saving || !f.number.trim() || !(total > 0) || (!simple && lines.some((it) => !it.title.trim()))}>{saving ? 'Saving…' : submitLabel}</button>
      </div>
    </form>
  );
}

function InvoiceRow({ inv, billing, feePercent, token, brands = [], siblings = [] }) {
  const { actions } = billing;
  const [edit, setEdit] = useState(false);
  const [final, setFinal] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const proforma = inv.doc?.kind === 'proforma';
  const finalInv = proforma ? siblings.find((x) => x.doc?.advance?.ref === inv.number) : null;
  const act = async (fn) => { setBusy(true); await fn(); setBusy(false); };
  const markPaid = (method) => act(() => actions.saveInvoice(inv, { status: 'paid', paidMethod: method }, 'Marked as paid'));
  const settled = ['paid', 'refunded', 'void'].includes(inv.status);
  const cardPaid = inv.status === 'paid' && inv.paidMethod === 'card';
  // Invoices reported together in one bank transfer (same reference, still being checked).
  const group = inv.status === 'checking' && inv.transferRef ? siblings.filter((x) => x.status === 'checking' && x.transferRef === inv.transferRef) : [];
  const confirmGroup = () => act(async () => { for (const x of group) await actions.saveInvoice(x, { status: 'paid', paidMethod: 'transfer' }, null); billing.say?.(`${group.length} invoices marked as paid`); });
  if (edit) {
    return (
      <li className="adm-inv editing">
        <InvoiceForm brands={brands} initial={{ number: inv.number, title: inv.title, currency: inv.currency, amount: inv.amount, issueDate: inv.issueDate, dueDate: inv.dueDate, notes: inv.notes, doc: inv.doc, pdfName: inv.pdfName, brand: inv.brand, po: inv.po }}
          submitLabel="Save changes" onCancel={() => setEdit(false)} lockedTotal={cardPaid ? inv.amount : null}
          onSubmit={async (body) => { const r = await actions.saveInvoice(inv, body, 'Invoice saved'); if (r) setEdit(false); return !!r; }} />
      </li>
    );
  }
  if (final) {
    return (
      <li className="adm-inv editing">
        <p className="adm-help"><b>Final invoice for {inv.number}.</b> The same lines and discount, less the advance received on the proforma: the client pays the balance. Check it, then add it.</p>
        <InvoiceForm brands={brands} initial={finalFrom(inv, billing.d)} submitLabel="Add final invoice" onCancel={() => setFinal(false)}
          onSubmit={async (body) => { const r = await actions.createInvoice({ ...body, clientId: inv.clientId }); if (r) setFinal(false); return !!r; }} />
      </li>
    );
  }
  return (
    <li className={`adm-inv${settled ? ' settled' : ''}`}>
      <div className="adm-inv-main">
        <div className="adm-inv-title"><b>{inv.number}</b><StatusPill s={inv.status} i={inv} />{inv.doc?.kind === 'proforma' && <span className="adm-brand-tag">Proforma</span>}{inv.brand && <span className="adm-brand-tag">{inv.brand}</span>}</div>
        <p className="muted">{inv.title || inv.doc?.items?.map((it) => it.title).join(', ') || 'No description'}</p>
        <p className="adm-inv-meta">
          <span>Issued {fmtDate(inv.issueDate)}</span>
          {inv.po && <span>{/^p\.?o\b/i.test(inv.po) ? inv.po : `PO ${inv.po}`}</span>}
          {inv.dueDate && <span className={overdue(inv) ? 'adm-due' : ''}>Due {fmtDate(inv.dueDate)}</span>}
          {inv.status !== 'void' && inv.status !== 'draft' && <a className="adm-link" href={`/pay/${token}/invoice/${inv.id}`} target="_blank" rel="noopener noreferrer"><Icon n="file" size={14} /> View invoice</a>}
          {inv.pdfName && <a className="adm-link" href={`/api/admin/billing/invoices/${inv.id}/pdf`} target="_blank" rel="noopener noreferrer"><Icon n="file" size={14} /> Uploaded PDF</a>}
        </p>
        {inv.status === 'checking' && <p className="adm-inv-note amber"><Icon n="info" size={14} /> Client says they paid by transfer{inv.transferRef ? `: “${inv.transferRef}”` : ''}{group.length > 1 ? `, one transfer for ${group.length} invoices (${totals(group)})` : ''}. Check your bank, then confirm.</p>}
        {inv.status === 'paid' && (
          <p className="adm-inv-note green"><Icon n="check" size={14} /> Paid {fmtTime(inv.paidAt)} · {METHODS[inv.paidMethod] || inv.paidMethod}
            {inv.paidAmount != null && ` · received ${fmtMoney(inv.currency, inv.paidAmount)}`}{inv.fee ? ` (incl. ${fmtMoney(inv.currency, inv.fee)} digital service charge)` : ''}</p>
        )}
        {inv.notes && <p className="adm-inv-note"><Icon n="info" size={14} /> {inv.notes}</p>}
        {inv.status === 'draft' && <p className="adm-inv-note"><Icon n="info" size={14} /> Drafted by the Hub when the advance was paid. The client can’t see it yet: check it, then send it when the work is delivered.</p>}
        {proforma && inv.status === 'paid' && (finalInv
          ? finalInv.status === 'draft'
            ? <p className="adm-inv-note"><Icon n="info" size={14} /> Final invoice {finalInv.number} is drafted for the balance ({fmtMoney(finalInv.currency, finalInv.amount)}). Send it when the work is delivered.</p>
            : <p className="adm-inv-note green"><Icon n="check" size={14} /> Final invoice {finalInv.number} sent for the balance ({fmtMoney(finalInv.currency, finalInv.amount)}).</p>
          : <p className="adm-inv-note"><Icon n="info" size={14} /> Advance received. When the work is delivered, make the final invoice for the balance.</p>)}
        {inv.doc?.advance && <p className="adm-inv-note"><Icon n="info" size={14} /> Final invoice: {fmtMoney(inv.currency, inv.doc.advance.amount)} advance received{inv.doc.advance.ref ? ` on proforma ${inv.doc.advance.ref}` : ''} is taken off.</p>}
      </div>
      <div className="adm-inv-side">
        <b className="adm-inv-amt">{fmtMoney(inv.currency, inv.amount)}</b>
        {!settled && feePercent > 0 && <small className="muted">{fmtMoney(inv.currency, Math.round(inv.amount * (100 + feePercent)) / 100)} by card</small>}
        <div className="adm-inv-actions">
          {inv.status === 'checking' && (group.length > 1
            ? <button type="button" className="adm-btn sm primary" disabled={busy} onClick={() => window.confirm(`Mark all ${group.length} invoices in this transfer as paid (${totals(group)})?`) && confirmGroup()}><Icon n="check" size={16} /> Confirm transfer ({group.length})</button>
            : <button type="button" className="adm-btn sm primary" disabled={busy} onClick={() => markPaid('transfer')}><Icon n="check" size={16} /> Confirm transfer</button>)}
          {inv.status === 'due' && (
            <select className="adm-btn sm" value="" disabled={busy} onChange={(e) => e.target.value && markPaid(e.target.value)} aria-label="Mark as paid">
              <option value="">Mark as paid…</option><option value="transfer">Paid by bank transfer</option><option value="cash">Paid in cash</option><option value="other">Paid another way</option>
            </select>
          )}
          {inv.status === 'draft' && <button type="button" className="adm-btn sm primary" disabled={busy} onClick={() => window.confirm(`Send ${inv.number} to the client? It appears on their link, dated today and due in 7 days, ready to pay.`) && act(() => actions.saveInvoice(inv, { status: 'due', issueDate: today(), dueDate: addDays(today(), 7) }, `${inv.number} sent: it’s on the client’s link`))}><Icon n="check" size={15} /> Send to client</button>}
          {proforma && inv.status === 'paid' && !finalInv && <button type="button" className="adm-btn sm primary" disabled={busy} onClick={() => setFinal(true)}><Icon n="file" size={15} /> Final invoice</button>}
          {inv.status !== 'void' && <button type="button" className="adm-btn sm" disabled={busy} onClick={() => setEdit(true)}><Icon n="pen" size={15} /> Edit</button>}
          <input ref={fileRef} type="file" accept={PDF_ACCEPT} hidden onChange={(e) => { const file = e.target.files[0]; e.target.value = ''; if (file) act(() => actions.uploadPdf(inv, file)); }} />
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
  const [uploading, setUploading] = useState(false);
  const logoRef = useRef(null);
  const [saving, setSaving] = useState(false);
  const [brand, setBrand] = useState('');
  useEffect(() => setF(pick(c)), [c]); // eslint-disable-line react-hooks/exhaustive-deps
  const invoices = useMemo(() => (d?.invoices || []).filter((i) => i.clientId === id).sort(byUrgency), [d, id]);
  if (!d) return <div className="adm-loading"><span /><span /><span /></div>;
  if (!c) return <Empty icon="info" title="Client not found" />;
  const set = (k) => (e) => setF((v) => ({ ...v, [k]: e.target.value }));
  const changed = Object.keys(f).filter((k) => String(f[k] ?? '') !== String(pick(c)[k] ?? ''));
  const link = payLink(c);
  const open = invoices.filter((i) => i.status === 'due' || i.status === 'checking');
  const late = invoices.filter(overdue);
  const who = c.name.split(/\s+/)[0];
  const msg = `Hi ${who}, here ${open.length === 1 ? 'is your invoice' : 'are your invoices'} from Paralox Media. You can view, download and pay ${open.length === 1 ? 'it' : 'them'} here (card or bank transfer): ${link}`;
  const copy = async (text, ok) => { try { await navigator.clipboard.writeText(text); billing.say?.(ok); } catch { window.prompt('Copy this:', text); } };
  const feePercent = d.settings?.feePercent ?? 3.3;
  const brands = [...new Set(invoices.map((i) => i.brand).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const shown = brand ? invoices.filter((i) => (brand === '—' ? !i.brand : i.brand === brand)) : invoices;
  return (
    <div className="adm-detail">
      <div className="adm-detail-main">
        <section className="adm-card">
          <div className="adm-applicant">
            <ClientMark c={c} />
            <div style={{ flex: 1, minWidth: 0 }}><h2>{c.company || c.name}</h2><p>{[c.company ? c.name : '', open.length ? `${totals(open)} outstanding` : 'Nothing outstanding', late.length ? `${totals(late)} overdue (${late.length})` : ''].filter(Boolean).join(' · ')}</p></div>
            <input ref={logoRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { const file = e.target.files[0]; e.target.value = ''; if (!file) return; if (file.size > 1024 * 1024) { billing.say?.('That image is too large (max 1 MB).', true); return; } actions.uploadLogo(c, file); }} />
            <span className="adm-row">
              <button type="button" className="adm-btn sm" disabled={offline} onClick={() => logoRef.current?.click()}><Icon n="image" size={15} /> {c.logoAt ? 'Change logo' : 'Add logo'}</button>
              {c.logoAt && <button type="button" className="adm-icon-btn" aria-label="Remove logo" title="Remove logo" disabled={offline} onClick={() => window.confirm('Remove this client’s logo?') && actions.removeLogo(c)}><Icon n="trash" size={16} /></button>}
            </span>
          </div>
        </section>
        <section className="adm-card">
          <div className="adm-row between"><h3 className="adm-h3" style={{ margin: 0 }}>Invoices</h3>
            {!adding && <span className="adm-row">
              <button type="button" className="adm-btn sm" onClick={() => setUploading(true)} disabled={offline}><Icon n="upload" size={16} /> Upload PDF</button>
              <button type="button" className="adm-btn sm" onClick={() => go(`/admin/invoices/create?client=${c.id}`)} disabled={offline}><Icon n="pen" size={16} /> Create with AI</button>
              <button type="button" className="adm-btn primary sm" onClick={() => setAdding(true)} disabled={offline}><Icon n="plus" size={16} /> Create invoice</button>
            </span>}
          </div>
          {adding && (
            <div className="adm-inv-new">
              <InvoiceForm brands={brands} submitLabel="Add invoice" suggest={nextNumber(d.invoices)} defaultNote={d.settings?.note} onCancel={() => setAdding(false)} onSubmit={async (body) => { const r = await actions.createInvoice({ ...body, clientId: c.id }); if (r) setAdding(false); return !!r; }} />
              <p className="adm-help">The invoice is made from these details in your Paralox layout. You can also attach your own PDF from its ⋯ menu.</p>
            </div>
          )}
          {brands.length > 0 && (
            <div className="adm-brand-filter" role="group" aria-label="Filter by brand">
              {[['', 'All'], ...brands.map((b) => [b, b]), ...(invoices.some((i) => !i.brand) ? [['—', 'No brand']] : [])].map(([k, l]) => {
                const mine = k ? invoices.filter((i) => (k === '—' ? !i.brand : i.brand === k)) : invoices;
                const due = mine.filter((i) => i.status === 'due' || i.status === 'checking');
                return <button type="button" key={k || 'all'} className={brand === k ? 'on' : ''} onClick={() => setBrand(k)}>{l}<em>{due.length ? totals(due) : mine.length}</em></button>;
              })}
            </div>
          )}
          {invoices.length ? <ul className="adm-invs">{shown.map((i) => <InvoiceRow key={i.id} inv={i} billing={billing} feePercent={feePercent} token={c.token} brands={brands} siblings={invoices} />)}</ul>
            : !adding && <Empty icon="file" title="No invoices yet">Add one and it shows on {who}’s payment link straight away.</Empty>}
        </section>
      </div>
      {uploading && <UploadInvoices billing={billing} presetClient={c} onClose={() => setUploading(false)} />}
      <aside className="adm-detail-side">
        <section className="adm-card adm-paylink">
          <h3 className="adm-h3">Payment link</h3>
          <p className="adm-help">One link for all of {who}’s invoices. Anyone with it can see them, so share it only with the client.</p>
          <code className="adm-paylink-url">{link}</code>
          <div className="adm-paylink-btns">
            <button type="button" className="adm-btn sm primary" onClick={() => copy(link, 'Link copied')}><Icon n="link" size={16} /> Copy link</button>
            {c.phone && <a className="adm-btn sm" href={`https://wa.me/${waNumber(c.phone)}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
            {c.email && <a className="adm-btn sm" href={`mailto:${c.email}?subject=${encodeURIComponent('Your invoices from Paralox Media')}&body=${encodeURIComponent(msg)}`}><Icon n="mail" size={16} /> Email</a>}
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
  useEffect(() => { if (d?.settings) setF({ feePercent: String(d.settings.feePercent), cardUsd: !!d.settings.cardUsd, bank: { ...d.settings.bank }, company: JSON.parse(JSON.stringify(d.settings.company || {})), note: d.settings.note || '' }); }, [d]);
  const setCo = (k, field) => (e) => setF((v) => ({ ...v, company: { ...v.company, [k]: { ...(v.company[k] || {}), [field]: e.target.value } } }));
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
          <h3 className="adm-h3">Digital service charge</h3>
          <div className="adm-form">
            <Input label="Added to card payments (%)" help={`A LKR 100,000 invoice is LKR ${(100000 * (1 + fee / 100)).toLocaleString('en-US', { maximumFractionDigits: 2 })} by card. Clients see it only on the card payment step, before they pay; invoices and the invoice list show the invoice amount. Bank transfers pay the invoice amount. Set 0 to turn it off.`}>
              <input type="number" min="0" max="10" step="0.1" value={f.feePercent} onChange={(e) => setF((v) => ({ ...v, feePercent: e.target.value }))} />
            </Input>
            <Input label="Card payments in USD" help="Only turn on after PAYable confirms your account settles USD.">
              <label className="adm-check"><input type="checkbox" checked={f.cardUsd} onChange={(e) => setF((v) => ({ ...v, cardUsd: e.target.checked }))} /> Allow card payments for USD invoices</label>
            </Input>
          </div>
        </section>
        <section className="adm-card">
          <h3 className="adm-h3">On the invoice</h3>
          <p className="adm-help top">The Paralox Media “from” block at the top of each invoice.</p>
          <div className="adm-form">
            <Input label="Legal name"><input value={f.company.media?.legal || ''} onChange={setCo('media', 'legal')} /></Input>
            <Input label="Website"><input value={f.company.media?.web || ''} onChange={setCo('media', 'web')} /></Input>
            <Input label="Address" wide><input value={f.company.media?.address || ''} onChange={setCo('media', 'address')} /></Input>
            <Input label="Email"><input type="email" value={f.company.media?.email || ''} onChange={setCo('media', 'email')} /></Input>
            <Input label="Phone"><input value={f.company.media?.phone || ''} onChange={setCo('media', 'phone')} /></Input>
            <Input label="Default note on new invoices" wide><textarea rows={2} value={f.note} onChange={(e) => setF((v) => ({ ...v, note: e.target.value }))} placeholder="Thank you for your business." /></Input>
          </div>
        </section>
        <section className="adm-card">
          <h3 className="adm-h3">Bank details for transfers</h3>
          <p className="adm-help top">Shown on every invoice and payment link. Write one detail per line as <b>Label: value</b> to get the table layout, e.g. “Account Number: 1001…”.</p>
          <textarea rows={5} value={f.bank.media || ''} onChange={(e) => setF((v) => ({ ...v, bank: { ...v.bank, media: e.target.value } }))} aria-label="Bank details" placeholder={'Account Name: Paralox Media (Private) Limited\nAccount Number: …\nBank: …\nBranch: …'} />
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

/** A paid proforma's final invoice, ready to check: its lines and discount, less the advance it
 *  collected (what was billed, not any card charge), with the next invoice number. */
export function finalFrom(inv, d = {}) {
  const doc = inv.doc || {};
  const day = new Date().toISOString().slice(0, 10);
  const due = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  return {
    number: nextNumber((d.invoices || []).filter((x) => x.doc?.kind !== 'proforma')), title: inv.title || '', currency: inv.currency, issueDate: day, dueDate: due, notes: '', brand: inv.brand || '', po: inv.po || '',
    doc: {
      items: (doc.items || []).map((it) => ({ title: it.title, details: it.details || '', qty: it.qty, rate: it.rate })),
      discount: doc.discount || null, quoteRef: doc.quoteRef || '', period: '', terms: 'Net 7', conditions: '', note: d.settings?.note || '',
      advance: { amount: inv.amount, ref: inv.number, paidAt: (inv.paidAt || '').slice(0, 10) },
    },
  };
}

/* ---------- Upload invoice PDFs ---------- */

/** The rest of what was read from the PDF, to check before saving: lines, totals, notes, references. */
function ReadDetails({ f, currency }) {
  if (!f || !(f.items?.length || f.note || f.quoteRef || f.contact || f.brand)) return null;
  const m = (v) => fmtMoney('', v).trim();
  const facts = [f.contact && ['Contact', f.contact], f.brand && ['Brand', f.brand], f.quoteRef && ['Quotation ref.', f.quoteRef]].filter(Boolean);
  return (
    <div className="adm-up-read">
      {facts.length > 0 && <p className="adm-help">{facts.map(([k, v]) => <span key={k}><b>{k}:</b> {v} </span>)}</p>}
      {f.items?.length > 0 && (
        <table className="adm-up-items">
          <thead><tr><th>Item &amp; description</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
          <tbody>
            {f.items.map((it, i) => <tr key={i}><td><b>{it.title}</b>{it.details && <small>{it.details}</small>}</td><td>{m(it.qty)}</td><td>{m(it.rate)}</td><td>{m(it.qty * it.rate)}</td></tr>)}
          </tbody>
          <tfoot>
            {f.subtotal != null && <tr><td colSpan={3}>Sub Total</td><td>{m(f.subtotal)}</td></tr>}
            {f.discount && <tr><td colSpan={3}>{f.discount.label}</td><td>(−) {m(f.discount.amount)}</td></tr>}
            {f.total != null && <tr><td colSpan={3}>Total</td><td>{currency} {m(f.total)}</td></tr>}
            {f.dueLabel && f.dueLabel !== 'Total' && <tr className="due"><td colSpan={3}>{f.dueLabel}</td><td>{currency} {m(f.amount)}</td></tr>}
          </tfoot>
        </table>
      )}
      {f.note && <p className="adm-help"><b>Notes:</b> {f.note}</p>}
    </div>
  );
}

// Reads each PDF, finds the client (by the Bill To name), number, amount and dates, and lets
// you check them before saving. New clients are created; the PDF is attached to the invoice.
export function UploadInvoices({ billing, presetClient, onClose }) {
  const { d, actions } = billing;
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const clients = d?.clients || [];

  const addFiles = async (files) => {
    const { pdfLines, parseInvoice, matchClient } = await import('./readInvoice');
    for (const file of files) {
      const key = `${file.name}-${file.size}-${Math.random()}`;
      setRows((r) => [...r, { key, file, reading: true }]);
      let found = {};
      let note = '';
      // Judged by the file's first bytes: a real PDF often comes with a blank or generic type
      // (phones, WhatsApp downloads, some Windows setups), which used to block it here.
      const pdf = await isPdfFile(file);
      try {
        if (!pdf) throw new Error('Not a PDF');
        if (file.size > 10 * 1024 * 1024) note = 'This PDF is over 10 MB, so it can’t be stored. Export it smaller.';
        found = parseInvoice(await pdfLines(file), file.name);
      } catch (e) { note = e.message === 'Not a PDF' ? 'This file isn’t a PDF.' : 'Couldn’t read this PDF. Fill in the details by hand.'; }
      const match = presetClient || matchClient(clients, found.client);
      setRows((r) => r.map((x) => {
        if (x.key !== key) return x;
        // No number on the page or in the file name: the next number after the Hub's own.
        const auto = !found.number;
        const number = found.number || nextNumber([...(d?.invoices || []), ...r.filter((y) => y.number).map((y) => ({ number: y.number }))]);
        return {
          ...x, reading: false, note, pdf,
          clientId: match ? match.id : (found.client ? 'new' : ''), newName: found.client || '',
          number, numberFrom: auto ? 'auto' : found.numberFrom, title: found.title || '', currency: found.currency || 'LKR', amount: found.amount ?? '',
          issueDate: found.issueDate || today(), dueDate: found.dueDate || '', po: found.po || '', brand: found.brand || '', period: found.period || '', terms: found.terms || '',
          detected: found,
        };
      }));
    }
  };
  const set = (key, k) => (e) => setRows((r) => r.map((x) => (x.key === key ? { ...x, [k]: e.target.value, error: '' } : x)));
  const ready = (x) => !x.reading && !x.done && x.number.trim() && Number(x.amount) > 0 && (x.clientId && (x.clientId !== 'new' || x.newName.trim())) && x.file.size <= 10 * 1024 * 1024 && x.pdf;

  const saveAll = async () => {
    setBusy(true);
    const made = {}; // new client name → id, so two invoices for the same new client share it
    for (const x of rows.filter(ready)) {
      let clientId = x.clientId;
      if (clientId === 'new') {
        const k = x.newName.trim().toLowerCase();
        const f = x.detected || {};
        const same = f.client && f.client.trim().toLowerCase() === k;
        if (!made[k]) { const c = await actions.createClient({ name: (same && f.contact) || x.newName.trim(), company: x.newName.trim(), ...(same && f.address ? { address: f.address } : {}), ...(same && f.country ? { country: f.country } : {}) }); if (!c) continue; made[k] = c.id; }
        clientId = made[k];
      }
      const inv = await actions.createInvoice(uploadBody(x, clientId));
      if (!inv) { setRows((r) => r.map((y) => (y.key === x.key ? { ...y, error: 'Not saved: see the message above.' } : y))); continue; }
      const attached = await actions.uploadPdf(inv, x.file);
      // The invoice exists either way, so the row is done; say plainly when its PDF isn't on it.
      setRows((r) => r.map((y) => (y.key === x.key ? { ...y, done: true, savedClient: clientId, error: attached ? '' : `Invoice ${inv.number} was saved without its PDF (see the message above). Open it and choose ⋯ → Attach PDF to try again.` } : y)));
    }
    setBusy(false);
  };

  const left = rows.filter((x) => !x.done);
  return (
    <div className="adm-modal" role="dialog" aria-modal="true" aria-label="Upload invoices">
      <div className="adm-modal-card adm-upload">
        <div className="adm-modal-head">
          <div><h2>Upload invoices</h2><p className="adm-help">PDFs in the Paralox invoice layout are read automatically. Check the details, then save. Each PDF is stored with its invoice and shown on the client’s link.</p></div>
          <button type="button" className="adm-icon-btn" aria-label="Close" onClick={onClose}><Icon n="x" /></button>
        </div>
        <input ref={fileRef} type="file" accept={PDF_ACCEPT} multiple hidden onChange={(e) => { const f = [...e.target.files]; e.target.value = ''; addFiles(f); }} />
        <button type="button" className="adm-drop" onClick={() => fileRef.current?.click()}
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addFiles([...e.dataTransfer.files]); }}>
          <Icon n="upload" size={22} /><b>Choose invoice PDFs</b><small>or drop them here</small>
        </button>
        {rows.length > 0 && (
          <ul className="adm-up-list">
            {rows.map((x) => (
              <li key={x.key} className={x.done ? 'done' : ''}>
                <div className="adm-up-file"><Icon n={x.done ? 'check' : 'file'} size={16} /> <b>{x.file.name}</b>{x.detected?.kind === 'proforma' && <span className="adm-brand-tag">Proforma</span>}
                  {x.reading && <span className="muted"> Reading…</span>}
                  {x.done && <span className="adm-up-ok"> {x.error ? 'Saved without PDF' : 'Saved'}{x.savedClient && <> · <A to={`/admin/invoices/${x.savedClient}`} onClick={onClose}>open client</A></>}</span>}
                </div>
                {x.note && <p className="adm-inv-note amber"><Icon n="info" size={14} /> {x.note}</p>}
                {x.error && <p className="adm-inv-note amber"><Icon n="info" size={14} /> {x.error}</p>}
                {!x.reading && !x.done && (
                  <div className="adm-form adm-up-form">
                    <Input label="Client">
                      <select value={x.clientId} onChange={set(x.key, 'clientId')} disabled={!!presetClient}>
                        <option value="">Choose…</option>
                        <option value="new">{x.newName ? `New client: ${x.newName}` : 'New client…'}</option>
                        {clients.map((c) => <option key={c.id} value={c.id}>{c.company || c.name}</option>)}
                      </select>
                      {x.clientId === 'new' && <>
                        <input value={x.newName} onChange={set(x.key, 'newName')} placeholder="Client name" style={{ marginTop: 6 }} />
                        <span className="adm-help">Will be added as a new client.</span>
                      </>}
                    </Input>
                    <Input label={x.detected?.kind === 'proforma' ? 'Proforma number' : 'Invoice number'} help={x.numberFrom === 'auto' ? 'Not on the PDF: the next Hub number.' : x.numberFrom === 'file' ? 'Not on the page: taken from the file name.' : undefined}><input value={x.number} onChange={set(x.key, 'number')} /></Input>
                    <Input label={x.detected?.dueLabel && x.detected.dueLabel !== 'Total' ? `Amount (${x.detected.dueLabel})` : 'Amount'}>
                      <span className="adm-money-in">
                        <select value={x.currency} onChange={set(x.key, 'currency')} aria-label="Currency"><option>LKR</option><option>USD</option></select>
                        <input type="number" min="0.01" step="0.01" value={x.amount} onChange={set(x.key, 'amount')} />
                      </span>
                    </Input>
                    <Input label="Subtitle"><input value={x.title} onChange={set(x.key, 'title')} /></Input>
                    <Input label="Invoice date"><input type="date" value={x.issueDate} onChange={set(x.key, 'issueDate')} /></Input>
                    <Input label="Due date"><input type="date" value={x.dueDate} onChange={set(x.key, 'dueDate')} /></Input>
                    <Input label="Billing period"><input value={x.period} onChange={set(x.key, 'period')} /></Input>
                    <Input label="Terms"><input value={x.terms} onChange={set(x.key, 'terms')} /></Input>
                    <Input label="PO number"><input value={x.po} onChange={set(x.key, 'po')} maxLength={80} /></Input>
                  </div>
                )}
                {!x.reading && !x.done && <ReadDetails f={x.detected} currency={x.currency} />}
                {!x.done && <button type="button" className="adm-link-btn" onClick={() => setRows((r) => r.filter((y) => y.key !== x.key))}>Remove</button>}
              </li>
            ))}
          </ul>
        )}
        <div className="adm-row end">
          <button type="button" className="adm-btn ghost" onClick={onClose}>{left.length ? 'Cancel' : 'Done'}</button>
          <button type="button" className="adm-btn primary" disabled={busy || !rows.some(ready)} onClick={saveAll}>{busy ? 'Saving…' : `Save ${rows.filter(ready).length || ''} invoice${rows.filter(ready).length === 1 ? '' : 's'}`}</button>
        </div>
      </div>
    </div>
  );
}
