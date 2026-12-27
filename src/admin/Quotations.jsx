// Quotations: /admin/quotations (billing access only).
// Type what the client asked for → the Hub reads it (with Gemini free-tier AI only when switched on) and checks each line against
// the private rate card → review and edit → save. Print it, or share its private link yourself
// by copy, WhatsApp or email: the Hub never sends anything on its own.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api';
import { Icon } from './icons';
import { A, Empty, Pill, fmtDate, go } from './ui';
import QuoteDoc from '../components/QuoteDoc';
import { DraftVia, clearHandoff, handOff, takeHandoff } from './Billing';
import { useFit } from '../pages/QuoteView';

export const QUOTE_STATUS = {
  draft: { label: 'Draft', tone: 'grey' },
  sent: { label: 'Sent', tone: 'violet' },
  accepted: { label: 'Accepted', tone: 'green' },
  declined: { label: 'Declined', tone: 'grey' },
  expired: { label: 'Expired', tone: 'amber' },
};
const fmt = (cur, v) => `${cur} ${Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const lkr = (n) => `LKR ${Number(n).toLocaleString('en-US')}`;
const round2 = (n) => Math.round(n * 100) / 100;
const quoteLink = (q) => `${window.location.origin}/quote/${q.token}`;
const waNumber = (p = '') => p.replace(/\D/g, '').replace(/^0/, '94');
const Input = ({ label, wide, help, children }) => <div className={`adm-field${wide ? ' wide' : ''}`}><label className="adm-label">{label}</label>{children}{help && <span className="adm-help">{help}</span>}</div>;
const StatusPill = ({ q }) => (q.expired && q.status !== 'expired' ? <Pill tone="amber">Expired</Pill> : <Pill tone={QUOTE_STATUS[q.status]?.tone}>{QUOTE_STATUS[q.status]?.label || q.status}</Pill>);

/* ---------- Data ---------- */

export function useQuotations(say, enabled) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [card, setCard] = useState(null); // rate card items, loaded when needed
  const load = useCallback(() => api('billing/quotations').then((r) => { setD(r); setErr(''); }).catch((e) => setErr(e.message)), []);
  useEffect(() => { if (enabled && !d) load(); }, [enabled, d, load]);
  const run = useCallback(async (fn, ok) => { try { const r = await fn(); if (ok) say(ok); return r; } catch (e) { say(e.message, true); return null; } }, [say]);
  const put = (q) => setD((v) => ({ ...v, quotations: v.quotations.some((x) => x.id === q.id) ? v.quotations.map((x) => (x.id === q.id ? q : x)) : [q, ...v.quotations] }));
  const actions = {
    load,
    draft: (text) => run(() => api('billing/quotations/draft', { method: 'POST', body: { text } })).then((r) => r?.draft || null),
    create: async (body) => { const r = await run(() => api('billing/quotations', { method: 'POST', body }), 'Quotation saved'); if (r) { put(r.quotation); load(); } return r?.quotation; },
    save: async (q, body, ok = 'Saved') => { const r = await run(() => api(`billing/quotations/${q.id}`, { method: 'PATCH', body }), ok); if (r) put(r.quotation); return r?.quotation; },
    remove: async (q) => { const r = await run(() => api(`billing/quotations/${q.id}`, { method: 'DELETE' }), 'Draft deleted'); if (r) setD((v) => ({ ...v, quotations: v.quotations.filter((x) => x.id !== q.id) })); return !!r; },
    loadCard: async () => { const r = await run(() => api('billing/rate-card')); if (r) { setCard(r.items); setD((v) => (v ? { ...v, rateCard: r.rateCard } : v)); } },
    uploadCard: async (text) => { const r = await run(() => api('billing/rate-card', { method: 'PUT', body: { text } }), 'Rate card loaded'); if (r) { setCard(r.items); setD((v) => ({ ...v, rateCard: r.rateCard })); } return !!r; },
    removeCard: async () => { const r = await run(() => api('billing/rate-card', { method: 'DELETE' }), 'Rate card removed'); if (r) { setCard([]); setD((v) => ({ ...v, rateCard: r.rateCard })); } },
  };
  return { d, err, card, actions };
}

/* ---------- List ---------- */

export function Quotations({ quotes, offline }) {
  const { d, err } = quotes;
  const [q, setQ] = useState('');
  const [tab, setTab] = useState('open');
  if (offline) return <Empty icon="info" title="Quotations need the live Hub">They are kept in the Hub’s database, so they can’t be opened offline.</Empty>;
  if (err) return <Empty icon="info" title="Couldn’t load quotations">{err}</Empty>;
  if (!d) return <div className="adm-loading"><span /><span /><span /></div>;
  const all = d.quotations;
  const inTab = (x) => (tab === 'all' ? true : tab === 'open' ? (x.status === 'draft' || x.status === 'sent') && !x.expired : tab === 'accepted' ? x.status === 'accepted' : x.status === 'declined' || x.status === 'expired' || x.expired);
  const list = all.filter(inTab).filter((x) => !q || `${x.number} ${x.company} ${x.contact} ${x.title}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="adm-stack">
      {d.setup && <div className="adm-alert"><Icon n="info" /> <span>{d.setup}</span></div>}
      <RateCardPanel quotes={quotes} />
      <section className="adm-card flush">
        <div className="adm-tabs">
          {[['open', 'Open'], ['accepted', 'Accepted'], ['closed', 'Declined or expired'], ['all', 'All']].map(([k, l]) => <button key={k} type="button" className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}<em>{all.filter((x) => (k === 'all' ? true : k === 'open' ? (x.status === 'draft' || x.status === 'sent') && !x.expired : k === 'accepted' ? x.status === 'accepted' : x.status === 'declined' || x.status === 'expired' || x.expired)).length}</em></button>)}
        </div>
        <div className="adm-toolbar">
          <label className="adm-input-ic"><Icon n="search" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search quotation, company" aria-label="Search quotations" /></label>
          <span className="grow" />
          <A to="/admin/quotations/new" className="adm-btn primary"><Icon n="pen" /> Create quotation</A>
        </div>
        {list.length ? (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead><tr><th>Quotation</th><th>For</th><th className="hide-sm">Valid until</th><th>Total</th><th>Status</th></tr></thead>
              <tbody>
                {list.map((x) => (
                  <tr key={x.id} onClick={() => go(`/admin/quotations/${x.id}`)}>
                    <td><b>{x.number}</b>{x.title && <small className="adm-sub-line">{x.title}</small>}</td>
                    <td>{x.company}{x.contact && <small className="adm-sub-line">{x.contact}</small>}</td>
                    <td className="muted hide-sm">{x.validUntil ? fmtDate(x.validUntil) : '—'}</td>
                    <td className="adm-nowrap">{fmt(x.currency, x.amount)}{x.items.some((it) => it.rate === null) && <small className="adm-sub-line">some lines unpriced</small>}</td>
                    <td><StatusPill q={x} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty icon="file" title={all.length ? 'Nothing here' : 'No quotations yet'}>{all.length ? 'Try another tab or search.' : 'Start one from what the client asked for: the Hub reads it and checks the rate card.'}</Empty>}
      </section>
    </div>
  );
}

function RateCardPanel({ quotes }) {
  const { d, actions } = quotes;
  const ref = useRef(null);
  const rc = d?.rateCard || { loaded: false };
  const pick = async (file) => {
    if (!file) return;
    if (file.size > 512 * 1024) { window.alert('That file is too large for a rate card (max 512 KB).'); return; }
    actions.uploadCard(await file.text());
  };
  return (
    <section className="adm-card adm-q-card">
      <div className="adm-q-card-row">
        <span><Icon n="layers" size={16} /> {rc.loaded
          ? <>Rate card <b>{rc.title || 'loaded'}</b>{rc.edition ? ` (${rc.edition})` : ''}: {rc.items} priced items, loaded {fmtDate(rc.uploadedAt)}{rc.uploadedBy ? ` by ${rc.uploadedBy}` : ''}.</>
          : <>No rate card loaded. Quotations use typed prices only until someone uploads <code>private/rate-card/card.json</code>.</>}</span>
        <span className="adm-row">
          <input ref={ref} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; pick(f); }} />
          <button type="button" className="adm-btn sm" onClick={() => ref.current?.click()}><Icon n="upload" size={16} /> {rc.loaded ? 'Replace rate card' : 'Upload rate card'}</button>
          {rc.loaded && <button type="button" className="adm-btn sm ghost" onClick={() => window.confirm('Remove the rate card from the Hub? Saved quotations keep their prices.') && actions.removeCard()}>Remove</button>}
        </span>
      </div>
      <p className="adm-help">Kept privately in the Hub (billing access only), never in the website code. Suggestions use a card price only when it is one fixed amount; ranges and “request a quote” items are left for you to price.</p>
    </section>
  );
}

/* ---------- New: type → read → review → save ---------- */

const EXAMPLE = 'For WPP Media, a 60 second corporate video for the Sunsilk launch, LKR 350,000\n\nor, one item per line:\nQuotation for Acme Holdings (Ravi Perera)\n- 10 static social media posts\n- Logo design\n- Company website LKR 450,000\nvalid 14 days';

export function QuoteNew({ quotes, billing, offline }) {
  const { d, actions } = quotes;
  const [text, setText] = useState(takeHandoff);
  const [reading, setReading] = useState(false);
  const [draft, setDraft] = useState(null);
  useEffect(clearHandoff, []);
  if (offline) return <Empty icon="info" title="Quotations need the live Hub" />;
  if (!d) return <div className="adm-loading"><span /><span /><span /></div>;
  const read = async () => {
    setReading(true);
    const r = await actions.draft(text);
    setReading(false);
    if (r) setDraft({ ...r, number: d.nextNumber, status: 'draft', instruction: text, notes: '' });
  };
  if (draft) {
    return (
      <div className="adm-stack">
        <section className="adm-card adm-q-review">
          <h2>Check the quotation before saving</h2>
          <p className="adm-help"><DraftVia via={draft.via} /> {draft.via === 'ai' ? 'Worded by AI from what you typed' : 'Read from what you typed'}{draft.rateCard ? ' and checked against the rate card' : ' (no rate card loaded)'}. Prices are only ones you typed or a fixed rate-card price. Nothing is saved or sent until you save it.</p>
          {draft.aiNote && <p className="adm-help">{draft.aiNote}</p>}
          {draft.suggestKind === 'invoice' && <p className="adm-help"><Icon n="info" size={14} /> This sounds like an invoice. <button type="button" className="adm-link-btn" onClick={() => handOff(text, '/admin/invoices/create')}>Make an invoice instead</button></p>}
          {draft.clientOptions?.length > 0 && (
            <div className="adm-q-choose"><span>Which client?</span>{draft.clientOptions.map((o) => (
              <button type="button" key={o.id} className={`adm-btn sm${draft.clientId === o.id ? ' primary' : ''}`} onClick={() => {
                const c = (billing?.d?.clients || []).find((x) => x.id === o.id);
                setDraft((v) => ({ ...v, clientId: o.id, company: c ? c.company || c.name : o.name, contact: c && c.company ? c.name : v.contact, email: c?.email || v.email, phone: c?.phone || v.phone, warnings: v.warnings.filter((w) => !w.startsWith('Which client?')) }));
              }}>{o.name}</button>
            ))}</div>
          )}
          {draft.warnings?.length > 0 && <ul className="adm-q-warn">{draft.warnings.map((w) => <li key={w}><Icon n="info" size={14} /> {w}</li>)}</ul>}
        </section>
        <QuoteForm quotes={quotes} billing={billing} initial={draft} submitLabel="Save quotation" onCancel={() => setDraft(null)} cancelLabel="Back to the text"
          onSubmit={async (body) => { const q = await actions.create(body); if (q) go(`/admin/quotations/${q.id}`); return !!q; }} />
      </div>
    );
  }
  return (
    <section className="adm-card">
      <h2>Create quotation</h2>
      <p className="adm-help">Type who it’s for, what they asked for and any price you already know: a sentence or one item per line. Lines without a price are checked against the rate card; nothing is priced from a guess.{d.ai ? ' AI (Gemini free tier) writes a professional subject and line wording.' : ''}</p>
      <textarea className="adm-q-text" rows={9} value={text} onChange={(e) => setText(e.target.value)} placeholder={EXAMPLE} aria-label="What the client asked for" />
      <div className="adm-row end">
        <A to="/admin/quotations" className="adm-btn ghost">Cancel</A>
        <button type="button" className="adm-btn ghost" onClick={() => setDraft({ number: d.nextNumber, status: 'draft', company: '', contact: '', email: '', phone: '', title: '', currency: 'LKR', issueDate: new Date().toISOString().slice(0, 10), validUntil: '', items: [{ title: '', details: '', qty: 1, rate: null, unit: '' }], note: '', terms: '', instruction: text, notes: '', rateCard: d.rateCard?.loaded, warnings: [] })}>Start blank</button>
        <button type="button" className="adm-btn primary" disabled={!text.trim() || reading} onClick={read}>{reading ? 'Preparing…' : 'Prepare quotation'}</button>
      </div>
    </section>
  );
}

/* ---------- The form (review, edit) ---------- */

const toForm = (q) => ({
  number: q.number || '', clientId: q.clientId || '', company: q.company || '', contact: q.contact || '', email: q.email || '', phone: q.phone || '',
  title: q.title || '', currency: q.currency || 'LKR', issueDate: q.issueDate || '', validUntil: q.validUntil || '', status: q.status || 'draft',
  note: q.note || '', terms: q.terms || '', notes: q.notes || '', instruction: q.instruction || '',
  items: (q.items?.length ? q.items : [{ title: '', qty: 1, rate: null }]).map((it) => ({
    title: it.title || '', details: it.details || '', qty: String(it.qty ?? 1), rate: it.rate === null || it.rate === undefined ? '' : String(it.rate), unit: it.unit || '',
    source: it.source || 'manual', ref: it.ref || null, note: it.note || '', suggestions: it.suggestions || [],
  })),
});
const toBody = (f) => ({
  number: f.number, clientId: f.clientId || null, company: f.company, contact: f.contact, email: f.email, phone: f.phone, title: f.title, currency: f.currency,
  issueDate: f.issueDate || null, validUntil: f.validUntil || null, status: f.status, note: f.note, terms: f.terms, notes: f.notes, instruction: f.instruction,
  items: f.items.filter((it) => it.title.trim()).map((it) => ({ title: it.title, details: it.details, qty: Number(it.qty), rate: it.rate === '' ? null : Number(it.rate), unit: it.unit, source: it.source, ref: it.ref })),
});

function QuoteForm({ quotes, billing, initial, onSubmit, onCancel, submitLabel, cancelLabel = 'Cancel' }) {
  const [f, setF] = useState(() => toForm(initial));
  const [saving, setSaving] = useState(false);
  const clients = billing?.d?.clients || [];
  useEffect(() => setF(toForm(initial)), [initial]);
  const set = (k) => (e) => setF((v) => ({ ...v, [k]: e.target.value }));
  const setItem = (n, k, val, extra = {}) => setF((v) => ({ ...v, items: v.items.map((it, i) => (i === n ? { ...it, [k]: val, ...extra } : it)) }));
  const lines = f.items.filter((it) => it.title.trim());
  const total = round2(lines.reduce((t, it) => t + (it.rate === '' ? 0 : round2((Number(it.qty) || 0) * (Number(it.rate) || 0))), 0));
  const unpriced = lines.filter((it) => it.rate === '');
  const pickClient = (e) => {
    const c = clients.find((x) => x.id === e.target.value);
    setF((v) => ({ ...v, clientId: e.target.value, ...(c ? { company: c.company || c.name, contact: c.company ? c.name : v.contact, email: c.email || v.email, phone: c.phone || v.phone } : {}) }));
  };
  const problems = [
    !f.number.trim() && 'Add a quotation number.',
    !f.company.trim() && 'Add who the quotation is for.',
    !lines.length && 'Add at least one line.',
    f.items.some((it) => !it.title.trim() && (it.rate !== '' || it.details.trim())) && 'Every line needs a description.',
    lines.some((it) => !(Number(it.qty) > 0)) && 'Every quantity must be more than 0.',
    f.validUntil && f.issueDate && f.validUntil < f.issueDate && '“Valid until” can’t be before the quotation date.',
    f.status !== 'draft' && unpriced.length && `Price every line before marking it ${QUOTE_STATUS[f.status].label.toLowerCase()}, or keep it as a draft.`,
  ].filter(Boolean);
  const submit = async (e) => {
    e.preventDefault();
    if (problems.length) return;
    setSaving(true);
    await onSubmit(toBody(f));
    setSaving(false);
  };
  return (
    <form className="adm-card adm-q-form" onSubmit={submit}>
      <div className="adm-form">
        <Input label="Quotation number"><input value={f.number} onChange={set('number')} /></Input>
        <Input label="Status" help={f.status === 'sent' ? 'Only records that you sent it yourself.' : undefined}>
          <select value={f.status} onChange={set('status')}>{Object.entries(QUOTE_STATUS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}</select>
        </Input>
        <Input label="Existing client" help="Optional. Choosing one fills in their details.">
          <select value={f.clientId} onChange={pickClient}><option value="">Not a client yet</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.company || c.name}</option>)}</select>
        </Input>
        <Input label="Company / prepared for"><input value={f.company} onChange={set('company')} /></Input>
        <Input label="Contact person"><input value={f.contact} onChange={set('contact')} /></Input>
        <Input label="Email" help="For your email app when sharing. Not shown on the quotation."><input type="email" value={f.email} onChange={set('email')} /></Input>
        <Input label="Mobile" help="For WhatsApp when sharing. Not shown on the quotation."><input type="tel" value={f.phone} onChange={set('phone')} /></Input>
        <Input label="Title" help="What the quotation is for."><input value={f.title} onChange={set('title')} placeholder="Website and branding" /></Input>
        <Input label="Quotation date"><input type="date" value={f.issueDate} onChange={set('issueDate')} /></Input>
        <Input label="Valid until"><input type="date" value={f.validUntil} onChange={set('validUntil')} /></Input>
        <Input label="Terms and conditions" help="Review and edit before sharing."><textarea rows={5} value={f.terms} onChange={set('terms')} /></Input>
      </div>

      <RatePicker quotes={quotes} currency={f.currency} onPick={(line) => setF((v) => ({ ...v, items: [...v.items.filter((it) => it.title.trim() || it.rate !== ''), line] }))} />

      <div className="adm-items">
        <div className="adm-items-head"><span>Item &amp; description</span><span>Qty</span><span>Rate ({f.currency})</span><span>Amount</span><span /></div>
        {f.items.map((it, n) => (
          <div className="adm-item" key={n}>
            <div className="adm-item-desc">
              <input value={it.title} onChange={(e) => setItem(n, 'title', e.target.value)} placeholder="Item" aria-label="Item" />
              <textarea rows={2} value={it.details} onChange={(e) => setItem(n, 'details', e.target.value)} placeholder="Details (optional)" aria-label="Details" />
              <input value={it.unit} onChange={(e) => setItem(n, 'unit', e.target.value)} placeholder="Unit, e.g. per month (optional)" aria-label="Unit" className="adm-q-unit" />
              {(it.note || it.suggestions.length > 0) && <LineHelp it={it} currency={f.currency} onUse={(rate, s) => setItem(n, 'rate', String(rate), { source: 'rate_card', ref: s.ref, unit: it.unit || s.unit || '' })} />}
              <small className="adm-q-src">{it.rate === '' ? 'No price yet' : it.source === 'typed' ? 'Price as typed' : it.source === 'rate_card' ? 'Price from the rate card' : 'Price entered by hand'}</small>
            </div>
            <input type="number" min="0.01" step="0.01" value={it.qty} onChange={(e) => setItem(n, 'qty', e.target.value)} aria-label="Quantity" />
            <input type="number" min="0" step="0.01" value={it.rate} onChange={(e) => setItem(n, 'rate', e.target.value, { source: 'manual' })} placeholder="No price" aria-label="Rate" className={it.rate === '' ? 'adm-q-empty' : ''} />
            <b className="adm-item-amt">{it.rate === '' ? '—' : fmt('', (Number(it.qty) || 0) * (Number(it.rate) || 0)).trim()}</b>
            <button type="button" className="adm-icon-btn" aria-label="Remove line" disabled={f.items.length === 1} onClick={() => setF((v) => ({ ...v, items: v.items.filter((_, i) => i !== n) }))}><Icon n="x" size={16} /></button>
          </div>
        ))}
        <div className="adm-items-foot">
          <button type="button" className="adm-btn sm ghost" onClick={() => setF((v) => ({ ...v, items: [...v.items, { title: '', details: '', qty: '1', rate: '', unit: '', source: 'manual', ref: null, note: '', suggestions: [] }] }))}><Icon n="plus" size={16} /> Add line</button>
          <span className="adm-items-total">
            <select value={f.currency} onChange={set('currency')} aria-label="Currency"><option>LKR</option><option>USD</option></select>
            <span>Total</span><b>{fmt(f.currency, total)}</b>
          </span>
        </div>
      </div>
      {unpriced.length > 0 && <p className="adm-help adm-q-amber"><Icon n="info" size={14} /> {unpriced.length} line{unpriced.length === 1 ? '' : 's'} without a price {unpriced.length === 1 ? 'is' : 'are'} not in the total and show as “To be confirmed”.</p>}

      <div className="adm-form">
        <Input label="Notes on the quotation" wide help="The client sees this, e.g. what isn’t included."><textarea rows={2} value={f.note} onChange={set('note')} /></Input>
        <Input label="Private note" wide help="Only your team sees this."><input value={f.notes} onChange={set('notes')} /></Input>
        {f.instruction && <Input label="What was typed" wide help="Kept with the quotation for your team; never shown to the client."><textarea rows={3} value={f.instruction} readOnly /></Input>}
      </div>
      {problems.length > 0 && <ul className="adm-q-warn">{problems.map((p) => <li key={p}><Icon n="info" size={14} /> {p}</li>)}</ul>}
      <div className="adm-row end">
        {onCancel && <button type="button" className="adm-btn ghost" onClick={onCancel}>{cancelLabel}</button>}
        <button type="submit" className="adm-btn primary" disabled={saving || problems.length > 0}>{saving ? 'Saving…' : submitLabel}</button>
      </div>
    </form>
  );
}

/** Why a line has (or lacks) a price, and rate-card amounts you may choose to use. */
function LineHelp({ it, currency, onUse }) {
  return (
    <div className="adm-q-help">
      {it.note && <p>{it.note}</p>}
      {currency === 'LKR' && it.suggestions.map((s) => (
        <span key={s.ref} className="adm-q-sugg">
          <span>{s.name} · {s.text}</span>
          {s.kind === 'fixed' && <button type="button" className="adm-link-btn" onClick={() => onUse(s.lkr, s)}>Use {lkr(s.lkr)}</button>}
          {s.kind === 'range' && <><button type="button" className="adm-link-btn" onClick={() => onUse(s.lkr, s)}>Use {lkr(s.lkr)}</button><button type="button" className="adm-link-btn" onClick={() => onUse(s.to, s)}>Use {lkr(s.to)}</button></>}
          {s.kind === 'from' && <button type="button" className="adm-link-btn" onClick={() => onUse(s.lkr, s)}>Use the starting price {lkr(s.lkr)}</button>}
        </span>
      ))}
    </div>
  );
}

/** Search the rate card and add an item as a line. */
function RatePicker({ quotes, currency, onPick }) {
  const { d, card, actions } = quotes;
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const tried = useRef(false); // one load per page visit, even if it fails
  useEffect(() => { if (open && card === null && !tried.current) { tried.current = true; actions.loadCard(); } }, [open, card, actions]);
  if (!d?.rateCard?.loaded) return null;
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = (card || []).filter((it) => words.every((w) => `${it.name} ${it.context}`.toLowerCase().includes(w))).slice(0, 8);
  const add = (it) => {
    const fixed = it.kind === 'fixed' && currency === 'LKR';
    onPick({ title: it.name, details: '', qty: '1', rate: fixed ? String(it.lkr) : '', unit: it.unit || '', source: fixed ? 'rate_card' : 'manual', ref: it.ref, note: fixed ? `From the rate card: ${it.text}.` : `Rate card: ${it.text}. ${currency === 'LKR' ? 'Choose the price.' : `The card is in LKR: enter the ${currency} price.`}`, suggestions: [{ ...it }] });
    setQ(''); setOpen(false);
  };
  return (
    <div className="adm-q-picker">
      {!open ? <button type="button" className="adm-btn sm ghost" onClick={() => setOpen(true)}><Icon n="search" size={16} /> Add from the rate card</button> : (
        <>
          <input type="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the rate card, e.g. logo" aria-label="Search the rate card" />
          {card === null ? <p className="adm-help">{tried.current ? 'Couldn’t load the rate card. Close and try again.' : 'Loading the rate card…'}</p> : (
            <ul>{hits.map((it) => <li key={it.ref}><button type="button" onClick={() => add(it)}><b>{it.name}</b><small>{it.context}</small><span>{it.text}</span></button></li>)}{!hits.length && <li className="muted">Nothing matches.</li>}</ul>
          )}
          <button type="button" className="adm-link-btn" onClick={() => { setOpen(false); if (card === null) tried.current = false; }}>Close</button>
        </>
      )}
    </div>
  );
}

/* ---------- One quotation ---------- */

export function QuoteDetail({ quotes, billing, id, offline }) {
  const { d, actions } = quotes;
  const [sharing, setSharing] = useState(false);
  const q = d?.quotations.find((x) => x.id === id);
  if (offline) return <Empty icon="info" title="Quotations need the live Hub" />;
  if (!d) return <div className="adm-loading"><span /><span /><span /></div>;
  if (!q) return <Empty icon="info" title="Quotation not found" />;
  return (
    <div className="adm-stack">
      <section className="adm-card adm-q-head">
        <div><h2>{q.number} <StatusPill q={q} /></h2><p className="adm-help">{[q.company, fmt(q.currency, q.amount), q.validUntil && `valid until ${fmtDate(q.validUntil)}`, q.sentAt && `marked sent ${fmtDate(q.sentAt)}`].filter(Boolean).join(' · ')}</p></div>
        <span className="adm-row">
          <a className="adm-btn" href={`/admin/quotations/${q.id}?print=1`} target="_blank" rel="noopener noreferrer"><Icon n="eye" size={16} /> Preview &amp; print</a>
          <button type="button" className="adm-btn primary" onClick={() => setSharing(true)}><Icon n="link" size={16} /> Share</button>
          {q.status === 'draft' && <button type="button" className="adm-btn ghost" onClick={async () => { if (window.confirm(`Delete draft ${q.number}?`) && await actions.remove(q)) go('/admin/quotations'); }}><Icon n="trash" size={16} /></button>}
        </span>
      </section>
      <QuoteForm quotes={quotes} billing={billing} initial={q} submitLabel="Save changes" onSubmit={(body) => actions.save(q, body)} />
      {sharing && <ShareQuote q={q} actions={actions} onClose={() => setSharing(false)} />}
    </div>
  );
}

/** Share by link: copy it, or open WhatsApp or your email app with a message. Never sends by itself. */
function ShareQuote({ q, actions, onClose }) {
  const [busy, setBusy] = useState(false);
  const live = q.status !== 'draft';
  const link = quoteLink(q);
  const who = (q.contact || '').split(/\s+/)[0];
  const msg = `Hi${who ? ` ${who}` : ''}, here is quotation ${q.number}${q.title ? ` for ${q.title}` : ''} from Paralox Media. You can view and download it here: ${link}`;
  const copy = async (text) => { try { await navigator.clipboard.writeText(text); window.alert('Copied.'); } catch { window.prompt('Copy this:', text); } };
  const unpriced = q.items.filter((it) => it.rate === null).length;
  return (
    <div className="adm-modal" role="dialog" aria-modal="true" aria-label="Share quotation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="adm-modal-card adm-q-share">
        <div className="adm-modal-head"><h2>Share {q.number}</h2><button type="button" className="adm-icon-btn" aria-label="Close" onClick={onClose}><Icon n="x" /></button></div>
        {!live ? (
          <>
            <p>This is a draft, so its link doesn’t open yet. Mark it as sent when it’s ready: that only records it in the Hub. Then copy the link or open WhatsApp or email to send it yourself.</p>
            {unpriced > 0 && <p className="adm-q-amber"><Icon n="info" size={14} /> {unpriced} line{unpriced === 1 ? '' : 's'} still need{unpriced === 1 ? 's' : ''} a price before it can be marked sent.</p>}
            <div className="adm-row end">
              <button type="button" className="adm-btn ghost" onClick={onClose}>Not yet</button>
              <button type="button" className="adm-btn primary" disabled={busy || unpriced > 0} onClick={async () => { setBusy(true); await actions.save(q, { status: 'sent' }, 'Marked as sent'); setBusy(false); }}>Mark as sent</button>
            </div>
          </>
        ) : (
          <>
            <p className="adm-help">Anyone with this link can see the quotation, so share it only with the client. These buttons open your own WhatsApp or email app with the message ready; the Hub doesn’t send anything.</p>
            <div className="adm-q-link"><code>{link}</code></div>
            <div className="adm-row">
              <button type="button" className="adm-btn sm primary" onClick={() => copy(link)}><Icon n="link" size={16} /> Copy link</button>
              <button type="button" className="adm-btn sm" onClick={() => copy(msg)}>Copy message</button>
              {q.phone && <a className="adm-btn sm" href={`https://wa.me/${waNumber(q.phone)}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
              {q.email && <a className="adm-btn sm" href={`mailto:${q.email}?subject=${encodeURIComponent(`Quotation ${q.number} from Paralox Media`)}&body=${encodeURIComponent(msg)}`}><Icon n="mail" size={16} /> Email</a>}
              <a className="adm-btn sm ghost" href={link} target="_blank" rel="noopener noreferrer"><Icon n="external" size={16} /> Open</a>
            </div>
            <p className="adm-help">Sent the wrong link? <button type="button" className="adm-link-btn" onClick={() => window.confirm('Replace the link? The old link stops working.') && actions.save(q, { newLink: true }, 'New link made')}>Make a new link</button> (the old one stops working).</p>
          </>
        )}
      </div>
    </div>
  );
}

/* ---------- Print view: /admin/quotations/<id>?print=1 ---------- */

export function QuotePrint({ id, billing }) {
  const [state, setState] = useState({ status: 'loading' });
  const { frame, fit } = useFit(state.status === 'ok');
  useEffect(() => {
    api(`billing/quotations/${id}`).then((r) => { setState({ status: 'ok', q: r.quotation }); document.title = `Quotation ${r.quotation.number}`; }).catch(() => setState({ status: 'missing' }));
  }, [id]);
  const company = useMemo(() => billing?.d?.settings?.company?.media || {}, [billing]);
  if (state.status !== 'ok') return <div className="iv-page"><p className="iv-msg">{state.status === 'loading' ? 'Loading the quotation…' : 'Quotation not found, or you don’t have billing access.'}</p></div>;
  return (
    <div className="iv-page">
      <div className="iv-bar">
        <a href={`/admin/quotations/${id}`}>← <span className="hide-sm">Back to the Hub</span></a>
        <span className="grow" />
        {state.q.status === 'draft' && <span className="iv-bar-note">Draft preview</span>}
        <button type="button" onClick={() => window.print()}>Print / Save PDF</button>
      </div>
      <div className="iv-frame" ref={frame} style={{ height: fit.height ? `${fit.height}px` : undefined }}>
        <div className="iv-sheet-wrap" style={{ transform: `scale(${fit.scale})`, transformOrigin: 'top left', width: 794 }}>
          <QuoteDoc q={state.q} company={company} />
        </div>
      </div>
    </div>
  );
}
