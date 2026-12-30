// Statements: /admin/statements. Upload the month's bank statement (or petty cash card statement);
// it's read in the browser, checked against its own totals, and every line gets a suggestion: an
// invoice it paid, a new paid invoice, an expense (with its category), a transfer between our own
// accounts, or not business. The team checks, changes what's wrong and approves. Only then are
// invoices marked paid or made and expenses added, and Profit & loss follows.
import { useMemo, useRef, useState } from 'react';
import { api } from './api';
import { Icon } from './icons';
import { Empty, Pill, fmtDate } from './ui';
import { CATEGORIES } from './Expenses';
import { DECISIONS, decisionsFor, lineId, payeeOf, suggestAll } from '../data/statementSuggest.js';

const ACCOUNTS = { bank: 'Bank account', petty: 'Petty cash card' };
const money = (c) => (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const daysApart = (a, b) => Math.abs(Date.parse(`${String(a).slice(0, 10)}T00:00:00Z`) - Date.parse(`${String(b).slice(0, 10)}T00:00:00Z`)) / 864e5;
const CHUNK = 10;

export function Statements({ billing, expenses, offline }) {
  const [kind, setKind] = useState('bank');
  const [stmt, setStmt] = useState(null);
  const [rows, setRows] = useState([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [tab, setTab] = useState('all');
  const [done, setDone] = useState('');
  const fileRef = useRef(null);
  const bd = billing.d, ed = expenses.d;
  const clients = useMemo(() => [...(bd?.clients || [])].sort((a, b) => (a.company || a.name).localeCompare(b.company || b.name)), [bd]);

  if (offline) return <Empty icon="info" title="Statements need the live Hub" />;
  if (!bd || !ed) return <div className="adm-loading"><span /><span /><span /></div>;

  const open = async (file) => {
    setErr(''); setDone(''); setStmt(null); setRows([]); setBusy('Reading the statement…');
    try {
      const { readStatement } = await import('./readStatement');
      const s = await readStatement(file);
      const state = await api(`billing/statements?from=${s.from || s.lines[0]?.date || ''}&to=${s.to || s.lines[s.lines.length - 1]?.date || ''}`);
      const account = { kind, tail: s.accountTail };
      const seen = new Map(state.lines.map((l) => [l.id, l]));
      const ids = await Promise.all(s.lines.map((l) => lineId(account, l)));
      const fresh = s.lines.filter((l, i) => !seen.has(ids[i]));
      const sug = suggestAll(fresh, { invoices: bd.invoices, expenses: ed.expenses || [], clients: bd.clients, rules: state.rules, taken: state.linked, currency: s.currency, account: kind });
      let k = 0;
      setRows(s.lines.map((l, i) => {
        const prior = seen.get(ids[i]);
        if (prior) return { ...l, id: ids[i], done: prior, decision: prior.decision, category: prior.category, sure: true, why: 'Approved before' };
        const g = sug[k++];
        return { ...l, ...g, id: ids[i], pick: true, newClient: '' };
      }));
      setStmt({ ...s, account });
    } catch (e) { setErr(e.message || 'The statement couldn’t be read.'); }
    setBusy('');
  };

  const set = (id, patch) => setRows((r) => r.map((x) => (x.id === id ? { ...x, ...patch, ...('pick' in patch ? {} : { sure: true, edited: true }) } : x)));
  const todo = rows.filter((r) => !r.done);
  const picked = todo.filter((r) => r.pick);
  const problem = (r) => (r.decision === 'expense' && !CATEGORIES[r.category] ? 'Choose a category'
    : r.decision === 'match_invoice' && !r.invoiceId ? 'Choose the invoice'
      : r.decision === 'match_expense' && !r.expenseId ? 'Choose the expense'
        : r.decision === 'invoice' && !(r.clientId && r.clientId !== 'new') && !(r.clientId === 'new' && r.newClient.trim()) ? 'Choose the client' : '');
  const tabs = [['all', 'All', () => true], ['check', 'To check', (r) => !r.done && (!r.sure || problem(r))], ['in', 'Money in', (r) => r.direction === 'in'], ['out', 'Money out', (r) => r.direction === 'out'], ['done', 'Approved', (r) => !!r.done]];
  const list = rows.filter(tabs.find((t) => t[0] === tab)[2]);

  const approve = async () => {
    const bad = picked.find(problem);
    if (bad) { setErr(`Line ${bad.n}: ${problem(bad)}.`); setTab('check'); return; }
    if (!stmt.ok && !window.confirm('Some checks on this statement didn’t pass (see the summary). Approve the chosen lines anyway?')) return;
    setErr(''); setBusy('Approving…');
    try {
      // New clients first (one per name), then the lines in small groups; bank charges go together.
      const made = {};
      for (const r of picked.filter((x) => x.decision === 'invoice' && x.clientId === 'new')) {
        const name = r.newClient.trim(), k = name.toLowerCase();
        if (!made[k]) { const c = await billing.actions.createClient({ name, company: name }); if (!c) throw new Error(`The client ${name} couldn’t be added.`); made[k] = c.id; }
      }
      const send = (l) => ({ ...l, clientId: l.clientId === 'new' ? made[l.newClient.trim().toLowerCase()] : l.clientId, remember: true });
      const fees = picked.filter((x) => x.group === 'fees' && x.decision === 'expense' && x.category === 'fees');
      const rest = picked.filter((x) => !fees.includes(x));
      const groups = [];
      for (let i = 0; i < rest.length; i += CHUNK) groups.push(rest.slice(i, i + CHUNK));
      if (fees.length) groups.push(fees);
      let saved = 0; const drafted = [];
      for (const g of groups) {
        const r = await api('billing/statements/approve', { method: 'POST', body: { account: stmt.account, currency: stmt.currency, lines: g.map(send) } });
        saved += r.saved; drafted.push(...r.drafted);
        const ids = new Set(g.map((x) => x.id));
        setRows((all) => all.map((x) => (ids.has(x.id) ? { ...x, done: { decision: x.decision }, pick: false } : x)));
      }
      billing.actions.load(); expenses.actions.load();
      const count = (d) => picked.filter((x) => x.decision === d).length;
      setDone(`Approved ${saved} line${saved === 1 ? '' : 's'}: ${[
        count('match_invoice') && `${count('match_invoice')} invoice${count('match_invoice') === 1 ? '' : 's'} paid`,
        count('invoice') && `${count('invoice')} new invoice${count('invoice') === 1 ? '' : 's'}`,
        (count('expense') - fees.length + (fees.length ? 1 : 0)) > 0 && `${count('expense') - fees.length + (fees.length ? 1 : 0)} expense${count('expense') - fees.length + (fees.length ? 1 : 0) === 1 ? '' : 's'}${fees.length ? ` (bank charges as one)` : ''}`,
        count('match_expense') && `${count('match_expense')} already in expenses`,
        count('transfer') && `${count('transfer')} transfer${count('transfer') === 1 ? '' : 's'}`,
        count('not_business') && `${count('not_business')} not business`,
      ].filter(Boolean).join(', ')}.${drafted.length ? ` Final invoice ${drafted.join(', ')} drafted for a proforma’s balance.` : ''} Profit & loss is up to date.`);
    } catch (e) { setErr(e.message); }
    setBusy('');
  };

  return (
    <div className="adm-stack">
      <section className="adm-card">
        <div className="adm-stmt-head">
          <div>
            <h2>Upload a statement</h2>
            <p className="adm-help">Each month, upload the bank statement and the petty cash card statement (PDF). The Hub reads it on this computer, checks it against its own totals and suggests what every line is. Nothing is saved until you approve; the statement file itself is never stored.</p>
          </div>
          <div className="adm-seg adm-seg2" role="radiogroup" aria-label="Account">
            {Object.entries(ACCOUNTS).map(([k, l]) => <button type="button" key={k} role="radio" aria-checked={kind === k} className={kind === k ? 'on' : ''} onClick={() => { setKind(k); setStmt(null); setRows([]); setDone(''); }}>{l}</button>)}
          </div>
        </div>
        <input ref={fileRef} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) open(f); }} />
        <button type="button" className="adm-drop" disabled={!!busy} onClick={() => fileRef.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) open(f); }}>
          {busy ? <><span className="adm-spin" /><b>{busy}</b></> : <><Icon n="upload" size={22} /><b>Choose the {kind === 'bank' ? 'bank' : 'petty cash card'} statement</b><small>PDF · or drop it here</small></>}
        </button>
        {kind === 'petty' && !stmt && <p className="adm-help">Petty cash card statements are read once their layout is added: share one card statement with your developer. Money into the card is treated as a top-up from the bank (a transfer, not income).</p>}
        {err && <p className="adm-inv-note amber"><Icon n="info" size={14} /> {err}</p>}
        {done && <p className="adm-inv-note green"><Icon n="check" size={14} /> {done}</p>}
      </section>

      {stmt && (
        <section className="adm-card">
          <div className="adm-stmt-sum">
            <div><span>{stmt.bank} · …{stmt.account.tail}</span><b>{fmtDate(stmt.from)} – {fmtDate(stmt.to)}</b></div>
            <div><span>Opening</span><b>{stmt.currency} {money(stmt.opening ?? 0)}</b></div>
            <div><span>Money in</span><b className="adm-in">+ {money(stmt.moneyIn)}</b></div>
            <div><span>Money out</span><b className="adm-out">− {money(stmt.moneyOut)}</b></div>
            <div><span>Closing</span><b>{stmt.currency} {money(stmt.closing ?? 0)}</b></div>
          </div>
          <ul className="adm-stmt-checks">{stmt.checks.map((c) => <li key={c.text} className={c.ok ? 'ok' : 'bad'}><Icon n={c.ok ? 'check' : 'info'} size={14} /> {c.text}</li>)}</ul>
        </section>
      )}

      {rows.length > 0 && (
        <section className="adm-card flush">
          <div className="adm-tabs">
            {tabs.map(([k, l, f]) => <button type="button" key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}<em>{rows.filter(f).length}</em></button>)}
          </div>
          <ul className="adm-stmt-lines">
            {list.map((r) => <Line key={r.id} r={r} set={set} clients={clients} invoices={bd.invoices} expenses={ed.expenses || []} currency={stmt.currency} problem={problem(r)} />)}
            {!list.length && <li className="adm-stmt-empty">Nothing here.</li>}
          </ul>
          {todo.length > 0 && (
            <div className="adm-stmt-foot">
              <span className="adm-help">{picked.length} of {todo.length} line{todo.length === 1 ? '' : 's'} chosen{todo.filter((r) => !r.sure).length ? ` · ${todo.filter((r) => !r.sure).length} to check` : ''}</span>
              <button type="button" className="adm-btn primary" disabled={!!busy || !picked.length} onClick={approve}><Icon n="check" size={16} /> {busy || `Approve ${picked.length} line${picked.length === 1 ? '' : 's'}`}</button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function Line({ r, set, clients, invoices, expenses, currency, problem }) {
  const { payee, memo } = payeeOf(r.details);
  const amount = Math.round;
  const invOpts = useMemo(() => invoices.filter((i) => i.currency === currency && ['due', 'checking', 'paid'].includes(i.status)
    && (amount(Number(i.amount) * 100) === r.cents || amount(Number(i.paidAmount ?? -1) * 100) === r.cents)), [invoices, currency, r.cents]);
  const expOpts = useMemo(() => expenses.filter((e) => e.currency === currency && amount(Number(e.amount) * 100) === r.cents && daysApart(e.date, r.date) <= 15), [expenses, currency, r.cents, r.date]);
  const client = (id) => { const c = clients.find((x) => x.id === id); return c ? c.company || c.name : ''; };
  const ed = !r.done;
  return (
    <li className={`adm-stmt-line${r.done ? ' done' : ''}${!r.done && (!r.sure || problem) ? ' check' : ''}`}>
      <label className="adm-stmt-pick">{ed ? <input type="checkbox" checked={!!r.pick} onChange={(e) => set(r.id, { pick: e.target.checked })} aria-label={`Approve line ${r.n}`} /> : <Icon n="check" size={16} />}</label>
      <div className="adm-stmt-what">
        <small>{fmtDate(r.date)}{r.time ? ` · ${r.time.slice(0, 5)}` : ''}{r.reference ? ` · ${r.reference}` : ''}</small>
        <b>{payee || memo || r.details}</b>
        {payee && memo && <span>{memo}</span>}
      </div>
      <b className={`adm-stmt-amt ${r.direction === 'in' ? 'adm-in' : 'adm-out'}`}>{r.direction === 'in' ? '+' : '−'} {money(r.cents)}</b>
      <div className="adm-stmt-do">
        <select value={r.decision} disabled={!ed} onChange={(e) => set(r.id, { decision: e.target.value })} aria-label="What this line is">
          {decisionsFor(r.direction).map((k) => <option key={k} value={k}>{DECISIONS[k].label}</option>)}
        </select>
        {ed && r.decision === 'match_invoice' && (
          <select value={r.invoiceId} onChange={(e) => set(r.id, { invoiceId: e.target.value })} aria-label="Invoice">
            <option value="">Choose the invoice…</option>
            {invOpts.map((i) => <option key={i.id} value={i.id}>{i.number} · {client(i.clientId)} · {i.status === 'paid' ? 'already paid' : 'open'}</option>)}
          </select>
        )}
        {ed && r.decision === 'invoice' && (<>
          <select value={r.clientId} onChange={(e) => set(r.id, { clientId: e.target.value })} aria-label="Client">
            <option value="">Choose the client…</option>
            <option value="new">New client…</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.company || c.name}</option>)}
          </select>
          {r.clientId === 'new' && <input value={r.newClient} onChange={(e) => set(r.id, { newClient: e.target.value })} placeholder={payee || 'Client name'} aria-label="New client name" />}
          <input value={r.title} onChange={(e) => set(r.id, { title: e.target.value })} placeholder="What it was for" aria-label="Invoice description" />
        </>)}
        {ed && r.decision === 'expense' && (<>
          <select value={r.category} onChange={(e) => set(r.id, { category: e.target.value, group: e.target.value === 'fees' ? r.group : '' })} aria-label="Category">
            <option value="">Category…</option>
            {Object.entries(CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          {r.group !== 'fees' && <input value={r.title} onChange={(e) => set(r.id, { title: e.target.value })} placeholder="What it was for" aria-label="Expense description" />}
        </>)}
        {ed && r.decision === 'match_expense' && (
          <select value={r.expenseId} onChange={(e) => set(r.id, { expenseId: e.target.value })} aria-label="Expense">
            <option value="">Choose the expense…</option>
            {expOpts.map((e) => <option key={e.id} value={e.id}>{e.title || e.vendor} · {e.date}</option>)}
          </select>
        )}
        {ed && ['transfer', 'not_business'].includes(r.decision) && <input value={r.note || ''} onChange={(e) => set(r.id, { note: e.target.value })} placeholder={r.decision === 'transfer' ? 'e.g. Petty cash card top-up' : 'e.g. Director loan'} aria-label="Note" />}
        <small className={problem ? 'adm-late' : ''}>{r.done ? 'Approved' : problem || r.why}</small>
      </div>
      <span className="adm-stmt-tag">{r.done ? <Pill tone="green">Done</Pill> : r.sure && !problem ? <Pill tone="green">Sure</Pill> : <Pill tone="amber">Check</Pill>}</span>
    </li>
  );
}
