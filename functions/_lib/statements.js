// Approving bank / petty cash card statement lines (Hub → Statements). Each approved line becomes, at
// once and all-or-nothing per request: an invoice marked paid, a new paid invoice, an expense, or a
// recorded transfer / non-business line. The same line is never approved twice (its id is a hash).
import { EXPENSE_CATEGORIES, cleanExpense } from './expenses.js';
import { cleanInvoice, draftFinalInvoice, newInvoiceId } from './billing.js';
import { newId } from './util.js';
import { DECISIONS, decisionsFor, lineId, payeeOf } from '../../src/data/statementSuggest.js';
import { nextNumber } from '../../src/data/invoiceNumbers.js';

export const MAX_LINES = 40;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const str = (v, max) => String(v ?? '').trim().slice(0, max);
const monthName = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const fail = (error) => ({ error });

/** The lines as sent, checked. */
export function cleanLines(body) {
  const kind = body?.account?.kind;
  if (!['bank', 'petty'].includes(kind)) return fail('Choose the account: bank or petty cash card.');
  const account = { kind, tail: str(body.account.tail, 4).replace(/\D/g, '') };
  const currency = body.currency === 'USD' ? 'USD' : 'LKR';
  if (!Array.isArray(body.lines) || !body.lines.length || body.lines.length > MAX_LINES) return fail(`Send between 1 and ${MAX_LINES} lines at a time.`);
  const lines = [];
  for (const [i, l] of body.lines.entries()) {
    const n = l?.n || i + 1;
    const cents = Number(l?.cents);
    if (!DATE_RE.test(l?.date || '') || !['in', 'out'].includes(l?.direction) || !Number.isSafeInteger(cents) || cents <= 0 || cents > 1e13) return fail(`Line ${n}: date, direction or amount is missing.`);
    if (!DECISIONS[l.decision] || !decisionsFor(l.direction).includes(l.decision)) return fail(`Line ${n}: choose what this ${l.direction === 'in' ? 'money in' : 'payment'} is.`);
    if (l.decision === 'expense' && !EXPENSE_CATEGORIES[l.category]) return fail(`Line ${n}: choose the expense category.`);
    if (l.decision === 'match_invoice' && !str(l.invoiceId, 40)) return fail(`Line ${n}: choose the invoice it paid.`);
    if (l.decision === 'match_expense' && !str(l.expenseId, 40)) return fail(`Line ${n}: choose the expense.`);
    if (l.decision === 'invoice' && !str(l.clientId, 60)) return fail(`Line ${n}: choose the client for the new invoice.`);
    lines.push({
      n, date: l.date, time: str(l.time, 8), details: str(l.details, 300), reference: str(l.reference, 60), direction: l.direction, cents,
      balance: Number.isSafeInteger(Number(l.balance)) ? Number(l.balance) : null,
      decision: l.decision, category: l.decision === 'expense' ? l.category : '', title: str(l.title, 200), vendor: str(l.vendor, 120),
      clientId: str(l.clientId, 60), invoiceId: str(l.invoiceId, 40), expenseId: str(l.expenseId, 40), number: str(l.number, 60),
      group: l.group === 'fees' && l.decision === 'expense' && l.category === 'fees' ? 'fees' : '', note: str(l.note, 300),
      remember: l.remember !== false,
    });
  }
  return { account, currency, lines };
}

const placeholders = (n) => Array.from({ length: n }, () => '?').join(', ');

/**
 * Saves the approved lines. Returns { saved, skipped, drafted } or { error }.
 * At most a handful of reads, then one batch: everything in the request is saved, or nothing.
 */
export async function approveLines(env, { account, currency, lines }, by) {
  const db = env.DB, at = new Date().toISOString();
  for (const l of lines) l.id = await lineId(account, l);
  const ids = lines.map((l) => l.id);
  const done = new Set((await db.prepare(`SELECT id FROM statement_lines WHERE id IN (${placeholders(ids.length)})`).bind(...ids).all()).results.map((r) => r.id));
  const todo = lines.filter((l) => !done.has(l.id));
  if (!todo.length) return { saved: 0, skipped: [...done], drafted: [] };

  const want = (k) => [...new Set(todo.map((l) => l[k]).filter(Boolean))];
  const fetch = async (table, list) => (list.length ? (await db.prepare(`SELECT * FROM ${table} WHERE id IN (${placeholders(list.length)})`).bind(...list).all()).results : []);
  const invoices = new Map((await fetch('invoices', want('invoiceId'))).map((r) => [r.id, r]));
  const expenses = new Map((await fetch('expenses', want('expenseId'))).map((r) => [r.id, r]));
  const clients = new Set((await fetch('billing_clients', want('clientId'))).map((r) => r.id));
  const linked = new Set(want('invoiceId').concat(want('expenseId')).length
    ? (await db.prepare(`SELECT record_id FROM statement_lines WHERE record_id IN (${placeholders(want('invoiceId').concat(want('expenseId')).length)})`).bind(...want('invoiceId'), ...want('expenseId')).all()).results.map((r) => r.record_id)
    : []);

  let numbers = null;
  const nextInvoiceNumber = async () => {
    if (!numbers) numbers = (await db.prepare('SELECT number, data FROM invoices').all()).results.filter((r) => { try { return JSON.parse(r.data || '{}').doc?.kind !== 'proforma'; } catch { return true; } }).map((r) => ({ number: r.number }));
    const n = nextNumber(numbers);
    numbers.push({ number: n });
    return n;
  };

  const ops = [], paidProformas = [], used = new Set();
  const record = (l, recordId) => ops.push(db.prepare(
    `INSERT INTO statement_lines (id, account, account_tail, entry_date, details, reference, direction, currency, amount, balance, decision, category, record_id, note, approved_at, approved_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(l.id, account.kind, account.tail, l.date, l.details, l.reference, l.direction, currency, l.cents / 100, l.balance == null ? null : l.balance / 100, l.decision, l.category, recordId, l.note, at, by));
  const sameAmount = (v, l) => Math.round(Number(v) * 100) === l.cents;

  for (const l of todo.filter((x) => !x.group)) {
    if (l.decision === 'match_invoice') {
      const inv = invoices.get(l.invoiceId);
      if (!inv || inv.currency !== currency) return fail(`Line ${l.n}: that invoice wasn’t found.`);
      if (used.has(inv.id) || linked.has(inv.id)) return fail(`Line ${l.n}: invoice ${inv.number} is already matched to another statement line.`);
      used.add(inv.id);
      if (['due', 'checking'].includes(inv.status)) {
        if (!sameAmount(inv.amount, l)) return fail(`Line ${l.n}: invoice ${inv.number} is ${inv.currency} ${inv.amount}, not this amount. Choose another, or a new invoice.`);
        ops.push(db.prepare("UPDATE invoices SET status = 'paid', paid_at = ?, paid_method = 'transfer', paid_amount = ?, updated_at = ?, updated_by = ? WHERE id = ?")
          .bind(`${l.date}T12:00:00.000Z`, l.cents / 100, at, by, inv.id));
        paidProformas.push(inv.id);
      } else if (inv.status === 'paid') {
        if (!sameAmount(inv.paid_amount ?? inv.amount, l) && !sameAmount(inv.amount, l)) return fail(`Line ${l.n}: invoice ${inv.number} was paid with a different amount.`);
      } else return fail(`Line ${l.n}: invoice ${inv.number} is ${inv.status}, so it can’t be matched.`);
      record(l, inv.id);
    } else if (l.decision === 'invoice') {
      if (!clients.has(l.clientId)) return fail(`Line ${l.n}: that client wasn’t found.`);
      const title = l.title || 'Payment received';
      const { fields: f, error } = cleanInvoice({ number: l.number || await nextInvoiceNumber(), title, currency, issueDate: l.date, items: [{ title, details: '', qty: 1, rate: l.cents / 100 }] });
      if (error) return fail(`Line ${l.n}: the invoice couldn’t be made.`);
      const id = newInvoiceId();
      ops.push(db.prepare(
        `INSERT INTO invoices (id, client_id, created_at, updated_at, updated_by, number, title, currency, amount, issue_date, due_date, status, paid_at, paid_method, paid_amount, notes, data)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'paid', ?, 'transfer', ?, ?, ?)`,
      ).bind(id, l.clientId, at, at, by, f.number, f.title, currency, f.amount, l.date, `${l.date}T12:00:00.000Z`, f.amount, `From the bank statement: ${l.details}`.slice(0, 500), JSON.stringify({ doc: f.doc, source: 'statement' })));
      record(l, id);
    } else if (l.decision === 'expense') {
      const { fields: f, error } = cleanExpense({ date: l.date, amount: l.cents / 100, currency, category: l.category, paidWith: 'company', vendor: l.vendor, title: l.title || l.details, notes: l.note, reference: l.reference });
      if (error) return fail(`Line ${l.n}: ${error}`);
      const id = newId();
      ops.push(insertExpense(db, id, f, by, at, l.id, account));
      record(l, id);
    } else if (l.decision === 'match_expense') {
      const e = expenses.get(l.expenseId);
      if (!e || e.currency !== currency || !sameAmount(e.amount, l)) return fail(`Line ${l.n}: that expense wasn’t found, or its amount is different.`);
      if (used.has(e.id) || linked.has(e.id)) return fail(`Line ${l.n}: that expense is already matched to another statement line.`);
      used.add(e.id);
      record(l, e.id);
    } else {
      record(l, null);
    }
  }

  // Bank charges: one expense per month for all of them, so the expense list isn't full of 25.00s.
  const fees = todo.filter((x) => x.group);
  for (const month of [...new Set(fees.map((l) => l.date.slice(0, 7)))]) {
    const ls = fees.filter((l) => l.date.startsWith(month));
    const total = ls.reduce((t, l) => t + l.cents, 0) / 100;
    const last = ls.map((l) => l.date).sort().pop();
    const { fields: f } = cleanExpense({ date: last, amount: total, currency, category: 'fees', paidWith: 'company', vendor: account.kind === 'bank' ? 'Bank' : 'Card issuer', title: `Bank charges · ${monthName(last)}`, notes: `${ls.length} charge${ls.length === 1 ? '' : 's'} on the ${account.kind === 'bank' ? 'bank' : 'petty cash card'} statement${account.tail ? ` (…${account.tail})` : ''}.`, reference: '' });
    const id = newId();
    ops.push(insertExpense(db, id, f, by, at, ls[0].id, account));
    for (const l of ls) record(l, id);
  }

  // Remember what was decided for each payee, for next month's suggestions.
  for (const l of todo) {
    const key = payeeOf(l.details).key;
    if (!l.remember || l.group || !key || l.decision === 'match_expense') continue;
    const decision = l.decision === 'match_invoice' ? 'invoice' : l.decision;
    const inv = invoices.get(l.invoiceId);
    ops.push(db.prepare(`INSERT INTO statement_rules (key, decision, category, client_id, title, updated_at, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (key) DO UPDATE SET decision = excluded.decision, category = excluded.category, client_id = excluded.client_id, title = excluded.title, updated_at = excluded.updated_at, updated_by = excluded.updated_by`)
      .bind(`${l.direction}:${key}`, decision, l.category, l.clientId || inv?.client_id || null, l.decision === 'expense' ? l.title : '', at, by));
  }

  await db.batch(ops);
  // A proforma paid through the statement gets its final invoice drafted, as when it's marked paid.
  const drafted = [];
  for (const id of paidProformas) {
    const row = await db.prepare('SELECT * FROM invoices WHERE id = ?').bind(id).first();
    const d = await draftFinalInvoice(env, row, by).catch(() => null);
    if (d) drafted.push(d.number);
  }
  return { saved: todo.length, skipped: [...done], drafted };
}

function insertExpense(db, id, f, by, at, ref, account) {
  return db.prepare(
    `INSERT INTO expenses (id, created_at, created_by, updated_at, updated_by, spent_on, vendor, category, title, currency, amount, paid_with, notes, reference, source, source_ref)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'company', ?, ?, ?, ?)`,
  ).bind(id, at, by || 'statement', at, by, f.spent_on, f.vendor || '', f.category, f.title || '', f.currency, f.amount, f.notes || '', f.reference || '', account.kind === 'bank' ? 'statement' : 'card', ref);
}

/** Lines already approved between two dates, and the payee rules: the Hub marks lines it has seen. */
export async function statementState(env, from, to) {
  const lines = DATE_RE.test(from || '') && DATE_RE.test(to || '')
    ? (await env.DB.prepare('SELECT id, account, entry_date, decision, category, record_id FROM statement_lines WHERE entry_date BETWEEN ? AND ? LIMIT 5000').bind(from, to).all()).results
    : [];
  const linked = (await env.DB.prepare('SELECT record_id FROM statement_lines WHERE record_id IS NOT NULL').all()).results.map((r) => r.record_id);
  const rules = {};
  for (const r of (await env.DB.prepare('SELECT * FROM statement_rules LIMIT 5000').all()).results) rules[r.key] = { decision: r.decision, category: r.category, clientId: r.client_id || '', title: r.title };
  return { lines: lines.map((r) => ({ id: r.id, account: r.account, date: r.entry_date, decision: r.decision, category: r.category, recordId: r.record_id })), linked: [...new Set(linked)], rules };
}
