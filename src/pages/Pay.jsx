// A client's private payment page at /pay/<token>: their invoices from Paralox, payable by card
// through PAYable (plus the digital service charge) or by bank transfer. The link is made in
// Paralox Hub → Invoices. Card payments are confirmed by PAYable's server notice, never by
// this page, so the page only shows what the server says.
import { useCallback, useEffect, useRef, useState } from 'react';
import { CONTACT } from '../data/content';
import '../styles/pay.css';

const money = (cur, v) => `${cur} ${Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const date = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const today = () => new Date().toISOString().slice(0, 10);
const COUNTRIES = { LKA: 'Sri Lanka', ARE: 'United Arab Emirates', AUS: 'Australia', CAN: 'Canada', GBR: 'United Kingdom', IND: 'India', MDV: 'Maldives', QAT: 'Qatar', SAU: 'Saudi Arabia', SGP: 'Singapore', USA: 'United States' };
const sumBy = (list, pick) => {
  const by = {};
  for (const i of list) by[i.currency] = (by[i.currency] || 0) + pick(i);
  return Object.entries(by).map(([c, v]) => money(c, v));
};

async function call(path, body) {
  const res = await fetch(`/api/pay/${path}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(out.error || 'Something went wrong. Please try again.'), { status: res.status });
  return out;
}

/** Loads PAYable's checkout script once. */
const scripts = {};
function loadScript(src) {
  scripts[src] ||= new Promise((resolve, reject) => {
    const s = Object.assign(document.createElement('script'), { src, async: true, onload: resolve, onerror: () => { delete scripts[src]; reject(new Error('Couldn’t load the card payment window. Check your connection and try again.')); } });
    document.head.appendChild(s);
  });
  return scripts[src];
}

function Ico({ n, size = 18 }) {
  const d = {
    card: 'M3 6.5A1.5 1.5 0 0 1 4.5 5h15A1.5 1.5 0 0 1 21 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5zM3 10h18M7 15h3',
    bank: 'M3 10h18L12 4zM5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18',
    file: 'M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8zM14 3v5h5M9 13h6M9 17h6',
    check: 'M5 12.5l4.5 4.5L19 7.5',
    lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
    copy: 'M9 9h10v10H9zM5 15V5h10',
    clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
    back: 'M15 6l-6 6 6 6',
  }[n];
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}

function CardPay({ token, inv, client, feePercent, onDone }) {
  const [f, setF] = useState(() => ({ name: client.name || '', email: client.email || '', phone: client.phone || '', address: client.address || '', city: client.city || '', country: client.country || 'LKA' }));
  const complete = f.name && f.email && f.phone && f.address && f.city;
  const [editing, setEditing] = useState(!complete);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF((v) => ({ ...v, [k]: e.target.value }));
  const pay = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const r = await call(`${token}/card`, { invoiceId: inv.id, customer: f });
      await loadScript(r.sdk);
      const start = window.payablePayment || window.payable?.startPayment;
      if (typeof start !== 'function') throw new Error('The card payment window didn’t open. Please try again in a moment.');
      start(r.payment);
      // PAYable takes over from here and returns to this page; its server notice marks the invoice paid.
      setTimeout(() => setBusy(false), 4000);
    } catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <form className="py-pay" onSubmit={pay}>
      <dl className="py-sum">
        <div><dt>Invoice {inv.number}</dt><dd>{money(inv.currency, inv.amount)}</dd></div>
        {inv.cardFee > 0 && <div><dt>Digital service charge ({feePercent}%)</dt><dd>{money(inv.currency, inv.cardFee)}</dd></div>}
        <div className="total"><dt>Total by card</dt><dd>{money(inv.currency, inv.cardTotal)}</dd></div>
      </dl>
      {inv.cardFee > 0 && <p className="py-hint">Prefer not to pay the digital service charge? Choose bank transfer instead.</p>}
      {editing ? (
        <div className="py-fields">
          <p className="py-label">Your details, for the card payment and receipt</p>
          <label>Name on the bill<input required value={f.name} onChange={set('name')} autoComplete="name" /></label>
          <label>Email<input required type="email" value={f.email} onChange={set('email')} autoComplete="email" /></label>
          <label>Mobile<input required type="tel" value={f.phone} onChange={set('phone')} autoComplete="tel" /></label>
          <label className="wide">Billing address<input required value={f.address} onChange={set('address')} autoComplete="street-address" /></label>
          <label>City<input required value={f.city} onChange={set('city')} autoComplete="address-level2" /></label>
          <label>Country<select value={f.country} onChange={set('country')}>{Object.entries(COUNTRIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        </div>
      ) : (
        <p className="py-who">Receipt to <b>{f.email}</b> · {f.name}, {f.city} <button type="button" className="py-text-btn" onClick={() => setEditing(true)}>Change</button></p>
      )}
      {err && <p className="py-err" role="alert">{err}</p>}
      <div className="py-actions">
        <button type="submit" className="btn btn-primary" disabled={busy}><Ico n="lock" /> {busy ? 'Opening secure payment…' : `Pay ${money(inv.currency, inv.cardTotal)}`}</button>
        <button type="button" className="py-text-btn" onClick={onDone}>Cancel</button>
      </div>
      <p className="py-secure"><Ico n="lock" size={14} /> Card details are entered on PAYable’s secure page. Paralox never sees your card number. Visa and Mastercard accepted.</p>
    </form>
  );
}

function TransferPay({ token, inv, bank, onDone, onReported }) {
  const [ref, setRef] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(`${bank}\nReference: ${inv.number}`); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* ignore */ } };
  const send = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try { await call(`${token}/transfer`, { invoiceId: inv.id, reference: ref }); onReported(); } catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <form className="py-pay" onSubmit={send}>
      <dl className="py-sum"><div className="total"><dt>Amount to transfer</dt><dd>{money(inv.currency, inv.amount)}</dd></div></dl>
      {bank ? (
        <div className="py-bank">
          <pre>{bank}</pre>
          <p>Reference: <b>{inv.number}</b></p>
          <button type="button" className="py-text-btn" onClick={copy}><Ico n="copy" size={15} /> {copied ? 'Copied' : 'Copy bank details'}</button>
        </div>
      ) : (
        <p className="py-hint">Bank details aren’t on this page yet. Message us on <a href={CONTACT.whatsapp} target="_blank" rel="noopener noreferrer">WhatsApp</a> and we’ll send them.</p>
      )}
      <label className="py-ref">After you transfer, tell us the bank reference or the date you paid
        <input required value={ref} onChange={(e) => setRef(e.target.value)} placeholder="e.g. FT2412345678 or 24 Dec, Commercial Bank" maxLength={200} />
      </label>
      {err && <p className="py-err" role="alert">{err}</p>}
      <div className="py-actions">
        <button type="submit" className="btn btn-primary" disabled={busy || !ref.trim()}><Ico n="check" /> {busy ? 'Sending…' : 'I’ve made the transfer'}</button>
        <button type="button" className="py-text-btn" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}

function Invoice({ inv, token, data, open, setOpen, reload }) {
  const due = inv.status === 'due' || inv.status === 'checking';
  const late = inv.status === 'due' && inv.dueDate && inv.dueDate < today();
  const status = inv.status === 'paid' ? ['paid', `Paid ${date(inv.paidAt)}`]
    : inv.status === 'checking' ? ['checking', 'Transfer being checked']
    : inv.status === 'refunded' ? ['muted', 'Refunded']
    : late ? ['late', 'Overdue'] : ['due', inv.dueDate ? `Due ${date(inv.dueDate)}` : 'Due'];
  return (
    <li id={`inv-${inv.id}`} className={`py-inv${due ? '' : ' done'}${open ? ' open' : ''}`}>
      <div className="py-inv-head">
        <div className="py-inv-info">
          <p className="py-inv-no mono">{inv.number}</p>
          <h3>{inv.title || 'Invoice'}</h3>
          <p className="py-inv-meta">{inv.issueDate && <span>Issued {date(inv.issueDate)}</span>}<span className={`py-status ${status[0]}`}>{status[1]}</span></p>
        </div>
        <div className="py-inv-amt">
          <b>{money(inv.currency, inv.status === 'paid' && inv.paidAmount ? inv.paidAmount : inv.amount)}</b>
          {inv.doc ? <a className="py-text-btn" href={`/pay/${token}/invoice/${inv.id}`}><Ico n="file" size={15} /> View invoice</a>
            : inv.pdf && <a className="py-text-btn" href={`/api/pay/${token}/pdf/${inv.id}`} target="_blank" rel="noopener noreferrer"><Ico n="file" size={15} /> View invoice</a>}
          {inv.doc && inv.pdf && <a className="py-text-btn" href={`/api/pay/${token}/pdf/${inv.id}`} target="_blank" rel="noopener noreferrer">PDF copy</a>}
        </div>
      </div>
      {due && !open && (
        <div className="py-choose">
          {inv.card && <button type="button" className="py-opt" onClick={() => setOpen({ id: inv.id, mode: 'card' })}><Ico n="card" /><span><b>Pay by card</b><small>{inv.cardFee > 0 ? `${money(inv.currency, inv.cardTotal)} incl. ${data.feePercent}% digital service charge` : 'Visa or Mastercard'}</small></span></button>}
          <button type="button" className="py-opt" onClick={() => setOpen({ id: inv.id, mode: 'transfer' })}><Ico n="bank" /><span><b>{inv.status === 'checking' ? 'Transfer details' : 'Bank transfer'}</b><small>{money(inv.currency, inv.amount)}, no digital service charge</small></span></button>
        </div>
      )}
      {inv.status === 'checking' && !open && <p className="py-note"><Ico n="clock" size={15} /> Thanks, you told us you paid{inv.transferRef ? ` (“${inv.transferRef}”)` : ''}. We’ll mark it paid once it reaches our account.</p>}
      {open?.mode === 'card' && <CardPay token={token} inv={inv} client={data.client} feePercent={data.feePercent} onDone={() => setOpen(null)} />}
      {open?.mode === 'transfer' && <TransferPay token={token} inv={inv} bank={data.bank} onDone={() => setOpen(null)} onReported={() => { setOpen(null); reload(); }} />}
    </li>
  );
}

export default function Pay({ token }) {
  const [state, setState] = useState({ status: 'loading' });
  const [open, setOpen] = useState(null);
  const [returned] = useState(() => (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('paid') : null));
  const [wantPay] = useState(() => (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('pay') : null));
  const polls = useRef(0);
  const load = useCallback(() => call(token).then((data) => setState({ status: 'ok', data })).catch((e) => setState({ status: e.status === 404 ? 'invalid' : 'error', message: e.message })), [token]);
  useEffect(() => { load(); }, [load]);

  // "Pay now" from the invoice page: open that invoice's payment options.
  useEffect(() => {
    const inv = wantPay && state.data?.invoices.find((i) => i.id === wantPay && (i.status === 'due' || i.status === 'checking'));
    if (!inv || open) return;
    setOpen({ id: inv.id, mode: inv.card ? 'card' : 'transfer' });
    setTimeout(() => document.getElementById(`inv-${inv.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
  }, [wantPay, state.data]); // eslint-disable-line react-hooks/exhaustive-deps

  // Back from PAYable: its notice can take a few seconds to arrive, so check again briefly.
  const back = returned && state.data?.invoices.find((i) => i.id === returned);
  useEffect(() => {
    if (!back || back.status === 'paid' || polls.current >= 10) return undefined;
    const t = setTimeout(() => { polls.current += 1; load(); }, 3000);
    return () => clearTimeout(t);
  }, [back, load, state]);

  if (state.status !== 'ok') {
    return (
      <section className="py py-gate">
        <div className="py-glow" aria-hidden="true" />
        <div className="wrap py-body">
          <p className="py-chip mono">Paralox · Invoices</p>
          {state.status === 'loading' ? <h1 className="py-title">Loading your invoices…</h1> : (
            <>
              <h1 className="py-title">{state.status === 'invalid' ? 'This link isn’t available.' : 'We couldn’t load your invoices.'}</h1>
              <p className="py-lede">{state.status === 'invalid' ? 'It may have been replaced with a new one. Ask us for your current link.' : state.message}</p>
              <p className="py-lede"><a href={CONTACT.whatsapp} target="_blank" rel="noopener noreferrer">WhatsApp {CONTACT.phone}</a> · <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a></p>
            </>
          )}
        </div>
      </section>
    );
  }

  const { data } = state;
  const dueList = data.invoices.filter((i) => i.status === 'due' || i.status === 'checking');
  const doneList = data.invoices.filter((i) => !(i.status === 'due' || i.status === 'checking'));
  const first = (data.client.name || '').split(/\s+/)[0];
  const outstanding = sumBy(dueList.filter((i) => i.status === 'due'), (i) => i.amount);
  return (
    <section className="py">
      <div className="py-glow" aria-hidden="true" />
      <div className="wrap py-body">
        <header className="py-head">
          {data.client.logo && <img className="py-logo" src={data.client.logo} alt={data.client.company || data.client.name} />}
          <p className="py-chip mono"><span aria-hidden="true">●</span> Private · {data.entityName || data.client.entityName}</p>
          <h1 className="py-title">{first ? `Hi ${first}` : 'Your invoices'}<span className="dot">.</span></h1>
          <p className="py-lede">{data.client.company ? `Invoices for ${data.client.company}. ` : ''}{outstanding.length ? <>Outstanding: <b>{outstanding.join(' · ')}</b></> : 'You’re all paid up. Thank you!'}</p>
        </header>

        {back && (
          <div className={`py-banner ${back.status === 'paid' ? 'ok' : ''}`} role="status">
            <Ico n={back.status === 'paid' ? 'check' : 'clock'} />
            {back.status === 'paid' ? <span><b>Payment received for {back.number}.</b> Thank you! A receipt is on its way to your email.</span>
              : polls.current >= 10 ? <span><b>We haven’t received the confirmation for {back.number} yet.</b> If your card was charged, it will show as paid shortly. Message us if it doesn’t.</span>
              : <span><b>Confirming your payment for {back.number}…</b> This takes a few seconds.</span>}
          </div>
        )}

        {dueList.length > 0 && (
          <>
            <h2 className="py-h2">To pay</h2>
            <ul className="py-list">{dueList.map((i) => <Invoice key={i.id} inv={i} token={token} data={data} open={open?.id === i.id ? open : null} setOpen={setOpen} reload={load} />)}</ul>
          </>
        )}
        {doneList.length > 0 && (
          <>
            <h2 className="py-h2">Paid</h2>
            <ul className="py-list">{doneList.map((i) => <Invoice key={i.id} inv={i} token={token} data={data} open={null} setOpen={setOpen} reload={load} />)}</ul>
          </>
        )}
        {!data.invoices.length && <p className="py-empty">No invoices here yet.</p>}

        <footer className="py-foot">
          <p>Questions about an invoice? <a href={CONTACT.whatsapp} target="_blank" rel="noopener noreferrer">WhatsApp {CONTACT.phone}</a> or <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a>.</p>
          {data.card && <p className="py-secure"><Ico n="lock" size={14} /> Card payments are processed securely by PAYable.{!data.card.live && ' (Test mode: no real money is charged.)'}</p>}
        </footer>
      </div>
    </section>
  );
}
