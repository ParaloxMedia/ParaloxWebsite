// Bank statements (Hub → Statements): reading a Nations Trust Bank-style eStatement from its text
// rows, suggesting what each line is, and approving lines into invoices and expenses.
// Made-up account, names and amounts only: real statements never go into the repo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { parseStatement } from '../src/admin/readStatement.js';
import { payeeOf, suggestAll, suggestLine, lineId, decisionsFor } from '../src/data/statementSuggest.js';
import { onRequestPost as approve } from '../functions/api/admin/billing/statements/approve.js';
import { onRequestGet as state } from '../functions/api/admin/billing/statements/index.js';

// ---- A statement as PDF text rows: pieces with x positions, the table's columns from its header.
const COL = { entry: 30, details: 110, ref: 300 };
const RIGHT = { credit: 430, debit: 498, balance: 578 };
const amt = (s, k) => ({ x: RIGHT[k] - s.length * 5, w: s.length * 5, s });
const fmt = (c) => (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
let y = 800;
const row = (...parts) => ({ page: 1, y: (y -= 12), parts });
const txt = (x, s) => ({ x, w: s.length * 5, s });

function statement(lines, { opening = 20000000, tamper = null, summary = true } = {}) {
  y = 800;
  const rows = [
    row(txt(30, 'ACCOUNT eSTATEMENT')),
    row(txt(30, 'Account No : 000111222333-LKR')),
    row(txt(30, 'Period : 01-Jul-2026 To 31-Jul-2026')),
    row(txt(COL.entry, 'Entry Date'), txt(COL.details, 'Transaction Details'), txt(COL.ref, 'Reference'), txt(400, 'Credit'), txt(470, 'Debit'), txt(540, 'Balance')),
    row(txt(COL.entry, '01-Jul-2026'), txt(COL.details, 'B/F Balance'), amt(fmt(opening), 'balance')),
  ];
  let bal = opening, dr = 0, cr = 0, nd = 0, nc = 0;
  lines.forEach(([date, details, dir, cents, wrap], i) => {
    bal += dir === 'in' ? cents : -cents;
    if (dir === 'in') { cr += cents; nc++; } else { dr += cents; nd++; }
    const shown = tamper === i ? bal + 100 : bal;
    rows.push(row(txt(COL.entry, date), txt(COL.details, details), txt(COL.ref, `REF${i + 1}`),
      dir === 'in' ? amt(fmt(cents), 'credit') : amt('-', 'credit'), dir === 'out' ? amt(fmt(cents), 'debit') : amt('-', 'debit'), amt(fmt(shown), 'balance')));
    rows.push(row(txt(COL.entry, '10:15:00'), ...(wrap ? [txt(COL.details, wrap)] : [])));
  });
  rows.push(row(txt(COL.details, 'C/F Balance'), amt(fmt(bal), 'balance')));
  rows.push(row(txt(200, '*** END OF STATEMENT ***')));
  if (summary) {
    rows.push(row(txt(30, `Opening Balance : ${fmt(opening)}`), txt(300, `Total Debit : ${fmt(dr)}`)));
    rows.push(row(txt(30, `Total Credit : ${fmt(cr)}`), txt(300, `Closing Balance : ${fmt(bal)}`)));
    rows.push(row(txt(30, `Dr. Count : ${nd}`), txt(300, `Cr. Count : ${nc}`)));
  }
  return rows;
}

const SAMPLE = [
  ['02-Jul-2026', 'CEFTS/7001/EXAMPLE FOODS PVT LTD/Snack video', 'in', 3000000],
  ['03-Jul-2026', 'CEFTS Charges', 'out', 2500],
  ['05-Jul-2026', 'CEFTS/7002/Mr Kamal Sample/Salary July', 'out', 8000000],
  ['06-Jul-2026', 'CEFTS/7003/Lens Hire Co/Camera shoot 2026-0', 'out', 1500000, '7-04 balance'],
  ['07-Jul-2026', 'Google Workspace subscription', 'out', 450000],
  ['08-Jul-2026', 'SMS Alert Charges', 'out', 5000],
  ['09-Jul-2026', 'Director loan', 'in', 5000000],
];

test('reads every line, joins wrapped details and passes every check', () => {
  const s = parseStatement(statement(SAMPLE));
  assert.equal(s.accountTail, '2333');
  assert.equal(s.currency, 'LKR');
  assert.equal(s.from, '2026-07-01');
  assert.equal(s.to, '2026-07-31');
  assert.equal(s.opening, 20000000);
  assert.equal(s.lines.length, 7);
  assert.deepEqual(s.lines.map((l) => l.direction), ['in', 'out', 'out', 'out', 'out', 'out', 'in']);
  assert.equal(s.lines[0].cents, 3000000);
  assert.equal(s.lines[0].reference, 'REF1');
  assert.equal(s.lines[0].time, '10:15:00');
  assert.equal(s.lines[6].details, 'Director loan'); // the undated C/F row isn't joined to the last line
  assert.equal(s.lines[3].details, 'CEFTS/7003/Lens Hire Co/Camera shoot 2026-07-04 balance');
  assert.equal(s.moneyIn, 8000000);
  assert.equal(s.moneyOut, 9957500);
  assert.equal(s.closing, 20000000 + 8000000 - 9957500);
  assert.ok(s.checks.every((c) => c.ok), JSON.stringify(s.checks));
  assert.equal(s.ok, true);
});

test('a running balance that doesn’t add up is flagged on its line', () => {
  const s = parseStatement(statement(SAMPLE, { tamper: 2 }));
  assert.equal(s.ok, false);
  assert.equal(s.lines[2].balanceOk, false);
  assert.match(s.checks.find((c) => !c.ok).text, /lines 3, 4$/); // a wrong balance breaks its own line and the next
});

test('missing totals and an unknown layout are said plainly', () => {
  const s = parseStatement(statement(SAMPLE, { summary: false }));
  assert.equal(s.ok, false);
  assert.ok(s.checks.some((c) => /totals weren’t found/.test(c.text)));
  assert.throws(() => parseStatement([{ page: 1, y: 1, parts: [{ x: 0, w: 10, s: 'Some other bank' }] }]), /isn’t supported yet/);
});

// ---- Suggestions
const CLIENTS = [{ id: 'c1', name: 'Nimal Example', company: 'Example Foods' }, { id: 'c2', name: 'Ann Other', company: 'Other Studio' }];
const INVOICES = [
  { id: 'i1', clientId: 'c1', number: 'INV-000300', currency: 'LKR', amount: 30000, status: 'due', issueDate: '2026-06-25' },
  { id: 'i2', clientId: 'c2', number: 'INV-000301', currency: 'LKR', amount: 30000, status: 'due', issueDate: '2026-06-28' },
];

test('payee and memo come out of CEFTS details', () => {
  assert.deepEqual(payeeOf('CEFTS/7002/Mr Kamal Sample/Salary July'), { payee: 'Kamal Sample', memo: 'Salary July', key: 'kamal sample' });
  assert.equal(payeeOf('CEFTS Charges').payee, 'Bank');
  assert.deepEqual(decisionsFor('in'), ['match_invoice', 'invoice', 'transfer', 'not_business']);
});

test('each line gets a sensible suggestion, sure only when more than the amount matches', () => {
  const s = parseStatement(statement(SAMPLE));
  const g = suggestAll(s.lines, { invoices: INVOICES, expenses: [], clients: CLIENTS, rules: {}, taken: [], currency: 'LKR', account: 'bank' });
  assert.equal(g[0].decision, 'match_invoice');
  assert.equal(g[0].invoiceId, 'i1'); // the client named in the details, not the other 30,000 invoice
  assert.equal(g[0].sure, true);
  assert.deepEqual([g[1].decision, g[1].category, g[1].group], ['expense', 'fees', 'fees']);
  assert.deepEqual([g[2].category, g[2].sure], ['salaries', true]);
  assert.equal(g[2].title, 'Salary July – Kamal Sample');
  assert.equal(g[3].category, 'freelancers');
  assert.deepEqual([g[4].category, g[4].sure], ['software', true]);
  assert.equal(g[5].group, 'fees');
  assert.deepEqual([g[6].decision, g[6].sure], ['not_business', false]);
  // The amount alone (no name) is a match to check, never sure.
  const anon = suggestLine({ date: '2026-07-02', details: '82083558', direction: 'in', cents: 3000000 }, { invoices: INVOICES, clients: CLIENTS, currency: 'LKR' });
  assert.equal(anon.decision, 'match_invoice');
  assert.equal(anon.sure, false);
  // Money into the petty cash card is a top-up, and a learned rule is followed next month.
  assert.equal(suggestLine({ date: '2026-07-02', details: 'Top up', direction: 'in', cents: 100 }, { account: 'petty' }).decision, 'transfer');
  const ruled = suggestLine({ date: '2026-08-05', details: 'CEFTS/7010/Kamal Sample/August', direction: 'out', cents: 8000000 }, { rules: { 'out:kamal sample': { decision: 'expense', category: 'salaries' } } });
  assert.deepEqual([ruled.category, ruled.sure], ['salaries', true]);
  // An expense already added from its slip is matched, not added again.
  const dup = suggestLine({ date: '2026-07-07', details: 'Lunch', direction: 'out', cents: 450000 }, { expenses: [{ id: 'e1', currency: 'LKR', amount: 4500, date: '2026-07-06', title: 'Team lunch', category: 'meals' }], currency: 'LKR' });
  assert.deepEqual([dup.decision, dup.expenseId], ['match_expense', 'e1']);
});

// ---- Approving lines
function setup() {
  const db = new DatabaseSync(':memory:');
  for (const f of readdirSync(new URL('../migrations', import.meta.url)).filter((x) => x.endsWith('.sql')).sort()) db.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));
  const stmt = (sql, args = []) => ({ bind: (...a) => stmt(sql, a), first: async () => db.prepare(sql).get(...args) ?? null, all: async () => ({ results: db.prepare(sql).all(...args) }), run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }) });
  // All-or-nothing, as D1's batch is.
  const env = { DB: { prepare: (sql) => stmt(sql), batch: async (l) => { db.exec('BEGIN'); try { for (const s of l) await s.run(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } } } };
  const t = '2026-06-20T00:00:00.000Z';
  db.prepare('INSERT INTO billing_clients (id, token, created_at, updated_at, name, company) VALUES (?, ?, ?, ?, ?, ?)').run('c1', 'T'.repeat(32), t, t, 'Nimal Example', 'Example Foods');
  const add = (id, number, amount, status = 'due', data = {}) => db.prepare('INSERT INTO invoices (id, client_id, created_at, updated_at, number, currency, amount, issue_date, status, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(id, 'c1', t, t, number, 'LKR', amount, '2026-06-25', status, JSON.stringify(data));
  add('i1', 'INV-000300', 30000);
  add('ipro', 'PM/PI/2026/EXA-09', 20000, 'due', { doc: { fromPdf: true, kind: 'proforma', items: [{ title: 'Brand film', details: '', qty: 1, rate: 40000 }], terms: '50% advance' } });
  return { db, env };
}
const post = (env, body) => approve({ request: new Request('http://localhost/x', { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }), env, data: { admin: { email: 'tester@example.com' } } });
const ACC = { kind: 'bank', tail: '2333' };
const L = (n, date, details, direction, cents, extra) => ({ n, date, time: '10:15:00', details, reference: `REF${n}`, direction, cents, balance: 100000 + n, ...extra });

test('approving lines marks invoices paid, makes a paid invoice, adds expenses and one bank-charges expense', async () => {
  const { db, env } = setup();
  const lines = [
    L(1, '2026-07-02', 'CEFTS/7001/EXAMPLE FOODS PVT LTD/Snack video', 'in', 3000000, { decision: 'match_invoice', invoiceId: 'i1' }),
    L(2, '2026-07-04', 'CEFTS/7004/EXAMPLE FOODS PVT LTD/Extra cut', 'in', 1250000, { decision: 'invoice', clientId: 'c1', title: 'Extra cut' }),
    L(3, '2026-07-05', 'CEFTS/7002/Mr Kamal Sample/Salary July', 'out', 8000000, { decision: 'expense', category: 'salaries', title: 'Salary July – Kamal Sample' }),
    L(4, '2026-07-09', 'Director loan', 'in', 5000000, { decision: 'not_business', note: 'Director loan' }),
  ];
  const fees = [
    L(5, '2026-07-03', 'CEFTS Charges', 'out', 2500, { decision: 'expense', category: 'fees', group: 'fees' }),
    L(6, '2026-07-08', 'SMS Alert Charges', 'out', 5000, { decision: 'expense', category: 'fees', group: 'fees' }),
  ];
  const r1 = await post(env, { account: ACC, currency: 'LKR', lines });
  assert.equal(r1.status, 201, await r1.clone().text());
  assert.equal((await r1.json()).saved, 4);
  assert.equal((await (await post(env, { account: ACC, currency: 'LKR', lines: fees })).json()).saved, 2);

  const i1 = db.prepare('SELECT * FROM invoices WHERE id = ?').get('i1');
  assert.deepEqual([i1.status, i1.paid_at, i1.paid_method, i1.paid_amount], ['paid', '2026-07-02T12:00:00.000Z', 'transfer', 30000]);
  const made = db.prepare("SELECT * FROM invoices WHERE notes LIKE 'From the bank statement%'").get();
  assert.deepEqual([made.number, made.status, made.amount, made.client_id, made.issue_date], ['INV-000301', 'paid', 12500, 'c1', '2026-07-04']);
  assert.equal(JSON.parse(made.data).source, 'statement');
  const exps = db.prepare('SELECT * FROM expenses ORDER BY amount DESC').all();
  assert.equal(exps.length, 2);
  assert.deepEqual([exps[0].category, exps[0].amount, exps[0].spent_on, exps[0].source], ['salaries', 80000, '2026-07-05', 'statement']);
  assert.deepEqual([exps[1].category, exps[1].amount, exps[1].title, exps[1].spent_on], ['fees', 75, 'Bank charges · July 2026', '2026-07-08']);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM statement_lines').get().n, 6);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM statement_lines WHERE decision = 'not_business' AND record_id IS NULL").get().n, 1);
  // Rules learned for next month, and the state endpoint marks the lines as seen.
  assert.equal(db.prepare("SELECT category FROM statement_rules WHERE key = 'out:kamal sample'").get().category, 'salaries');
  assert.equal(db.prepare("SELECT client_id FROM statement_rules WHERE key = 'in:example foods'").get().client_id, 'c1');
  const st = await (await state({ request: new Request('http://localhost/x?from=2026-07-01&to=2026-07-31'), env })).json();
  assert.equal(st.lines.length, 6);
  assert.ok(st.linked.includes('i1'));
  const id1 = await lineId(ACC, lines[0]); // the Hub computes the same id to mark the line as approved
  assert.equal(st.lines.find((l) => l.id === id1).recordId, 'i1');

  // The same statement uploaded again: nothing is added twice.
  const again = await (await post(env, { account: ACC, currency: 'LKR', lines })).json();
  assert.equal(again.saved, 0);
  assert.equal(again.skipped.length, 4);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM expenses').get().n, 2);
});

test('a wrong amount or a doubly matched invoice saves nothing', async () => {
  const { db, env } = setup();
  const wrong = await post(env, { account: ACC, currency: 'LKR', lines: [
    L(1, '2026-07-05', 'CEFTS/7002/Mr Kamal Sample/Salary July', 'out', 8000000, { decision: 'expense', category: 'salaries' }),
    L(2, '2026-07-02', 'CEFTS/7001/Example/Video', 'in', 2999900, { decision: 'match_invoice', invoiceId: 'i1' }),
  ] });
  assert.equal(wrong.status, 409);
  assert.match((await wrong.json()).error, /Line 2: invoice INV-000300/);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM expenses').get().n, 0); // the salary wasn't saved either
  assert.equal(db.prepare("SELECT status FROM invoices WHERE id = 'i1'").get().status, 'due');

  const twice = await post(env, { account: ACC, currency: 'LKR', lines: [
    L(1, '2026-07-02', 'A', 'in', 3000000, { decision: 'match_invoice', invoiceId: 'i1' }),
    L(2, '2026-07-03', 'B', 'in', 3000000, { decision: 'match_invoice', invoiceId: 'i1' }),
  ] });
  assert.equal(twice.status, 409);
  assert.match((await twice.json()).error, /already matched/);

  const badDecision = await post(env, { account: ACC, currency: 'LKR', lines: [L(1, '2026-07-02', 'A', 'in', 100, { decision: 'expense', category: 'meals' })] });
  assert.equal(badDecision.status, 400);
});

test('a proforma paid through the statement drafts its final invoice', async () => {
  const { db, env } = setup();
  const r = await (await post(env, { account: ACC, currency: 'LKR', lines: [L(1, '2026-07-10', 'CEFTS/7005/Example Foods/Advance', 'in', 2000000, { decision: 'match_invoice', invoiceId: 'ipro' })] })).json();
  assert.equal(r.saved, 1);
  assert.equal(r.drafted.length, 1);
  const d = db.prepare("SELECT * FROM invoices WHERE status = 'draft'").get();
  assert.equal(d.number, r.drafted[0]);
  assert.equal(d.amount, 20000); // 40,000 less the 20,000 advance
});
