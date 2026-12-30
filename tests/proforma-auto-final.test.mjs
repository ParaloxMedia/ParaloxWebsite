// When a proforma's advance is paid, the Hub drafts its final invoice for the balance by itself:
// the same lines and discount, less the advance, with the next invoice number. The client can't see
// or pay the draft until the team sends it on delivery. Made-up clients and amounts only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { draftFinalInvoice } from '../functions/_lib/billing.js';
import { onRequestPatch } from '../functions/api/admin/billing/invoices/[id]/index.js';
import { onRequestGet as payLink } from '../functions/api/pay/[token]/index.js';

const TOKEN = 'T'.repeat(32);
const ITEMS = [{ title: 'Website design', details: 'Five pages', qty: 1, rate: 120000 }, { title: 'CMS setup', details: '', qty: 1, rate: 60000 }, { title: 'Photos', details: '', qty: 10, rate: 2000 }];
const PROFORMA_DOC = { fromPdf: true, kind: 'proforma', items: ITEMS, discount: { label: 'Sample discount', amount: 120000 }, quoteRef: 'PM/QT/2026/EXA-07', terms: '50% advance', note: '' };

function setup() {
  const db = new DatabaseSync(':memory:');
  for (const f of readdirSync(new URL('../migrations', import.meta.url)).filter((x) => x.endsWith('.sql')).sort()) db.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));
  const stmt = (sql, args = []) => ({ bind: (...a) => stmt(sql, a), first: async () => db.prepare(sql).get(...args) ?? null, all: async () => ({ results: db.prepare(sql).all(...args) }), run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }) });
  const env = { DB: { prepare: (sql) => stmt(sql), batch: async (l) => { for (const s of l) await s.run(); } } };
  const t = '2026-12-29T00:00:00.000Z';
  db.prepare('INSERT INTO billing_clients (id, token, created_at, updated_at, name, company) VALUES (?, ?, ?, ?, ?, ?)').run('c1', TOKEN, t, t, 'Jane Example', 'Example Academy');
  const add = (id, number, amount, data = {}, status = 'due') => db.prepare('INSERT INTO invoices (id, client_id, created_at, updated_at, number, currency, amount, issue_date, status, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(id, 'c1', t, t, number, 'LKR', amount, '2026-12-29', status, JSON.stringify(data));
  add('INVOLD', 'INV-000204', 5000);
  add('INVPRO', 'PM/PI/2026/EXA-07', 40000, { doc: PROFORMA_DOC });
  return { db, env, add };
}
const patch = (env, id, body) => onRequestPatch({ request: new Request('http://localhost/x', { method: 'PATCH', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }), env, params: { id }, data: { admin: { email: 'tester@example.com' } } });
const visible = async (env) => (await (await payLink({ env, params: { token: TOKEN } })).json()).invoices.map((i) => i.number);

test('marking the proforma paid drafts the final invoice for the balance, hidden from the client', async () => {
  const { db, env } = setup();
  const res = await patch(env, 'INVPRO', { status: 'paid', paidMethod: 'transfer' });
  assert.equal(res.status, 200);
  const out = await res.json();
  assert.equal(out.invoice.status, 'paid');
  const f = out.drafted;
  assert.ok(f, 'a final invoice was drafted');
  assert.equal(f.status, 'draft');
  assert.equal(f.number, 'INV-000205'); // the invoice series, not the proforma's
  assert.equal(f.amount, 40000); // 200,000 − 120,000 discount − 40,000 advance
  assert.equal(f.doc.items.length, 3);
  assert.deepEqual(f.doc.discount, { label: 'Sample discount', amount: 120000 });
  assert.equal(f.doc.advance.ref, 'PM/PI/2026/EXA-07');
  assert.equal(f.doc.advance.amount, 40000);
  assert.match(f.doc.advance.paidAt, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(f.doc.quoteRef, 'PM/QT/2026/EXA-07');
  assert.equal(f.doc.terms, 'Net 7');
  assert.equal(f.doc.fromPdf, undefined); // a Hub invoice: the client sees the full sheet once sent
  // The client sees the paid proforma, not the draft.
  assert.deepEqual((await visible(env)).sort(), ['INV-000204', 'PM/PI/2026/EXA-07']);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM invoices WHERE status = 'draft'").get().n, 1);
});

test('sending the draft puts it on the client’s link, ready to pay', async () => {
  const { env } = setup();
  const { drafted } = await (await patch(env, 'INVPRO', { status: 'paid', paidMethod: 'transfer' })).json();
  const sent = await (await patch(env, drafted.id, { status: 'due', issueDate: '2027-02-01', dueDate: '2027-02-08' })).json();
  assert.equal(sent.invoice.status, 'due');
  assert.equal(sent.invoice.dueDate, '2027-02-08');
  assert.equal(sent.drafted, undefined);
  assert.ok((await visible(env)).includes('INV-000205'));
});

test('only once, only for proformas, and not when the advance was the whole amount', async () => {
  const { db, env, add } = setup();
  await patch(env, 'INVPRO', { status: 'paid', paidMethod: 'transfer' });
  // Back to due and paid again (a correction): no second final invoice.
  await patch(env, 'INVPRO', { status: 'due' });
  const again = await (await patch(env, 'INVPRO', { status: 'paid', paidMethod: 'transfer' })).json();
  assert.equal(again.drafted, undefined);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM invoices WHERE status = 'draft'").get().n, 1);
  // An ordinary invoice paid: nothing drafted.
  assert.equal((await (await patch(env, 'INVOLD', { status: 'paid', paidMethod: 'cash' })).json()).drafted, undefined);
  // A proforma billed in full (no balance left): nothing drafted.
  add('INVFULL', 'PM/PI/2026/EXA-08', 80000, { doc: PROFORMA_DOC });
  assert.equal((await (await patch(env, 'INVFULL', { status: 'paid', paidMethod: 'transfer' })).json()).drafted, undefined);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM invoices WHERE status = 'draft'").get().n, 1);
});

test('a card payment drafts it too (PAYable notice)', async () => {
  const { db, env } = setup();
  db.prepare("UPDATE invoices SET status = 'paid', paid_at = ?, paid_method = 'card' WHERE id = 'INVPRO'").run('2027-01-05T09:30:00.000Z');
  const row = await draftFinalInvoice(env, db.prepare("SELECT * FROM invoices WHERE id = 'INVPRO'").get(), 'PAYable');
  assert.equal(row.status, 'draft');
  assert.equal(row.updated_by, 'PAYable');
  assert.equal(JSON.parse(row.data).doc.advance.paidAt, '2027-01-05');
  assert.equal(JSON.parse(row.data).autoFrom, 'INVPRO');
  const src = readFileSync(new URL('../functions/api/payable-notify.js', import.meta.url), 'utf8');
  assert.match(src, /await draftFinalInvoice\(env, await env\.DB\.prepare\('SELECT \* FROM invoices WHERE id = \?'\)\.bind\(inv\.id\)\.first\(\), 'PAYable'\)/);
});

test('drafts never reach a client: invoice page, PDF and the Hub’s client link all skip them', () => {
  for (const f of ['../functions/pay/[[path]].js', '../functions/api/pay/[token]/pdf/[invoice].js', '../functions/api/pay/[token]/index.js']) {
    assert.match(readFileSync(new URL(f, import.meta.url), 'utf8'), /status NOT IN \('void', 'draft'\)/, f);
  }
  const card = readFileSync(new URL('../functions/api/pay/[token]/card.js', import.meta.url), 'utf8');
  assert.match(card, /\['due', 'checking'\]\.includes\(inv\.status\)/); // a draft can't be paid by card
  const hub = readFileSync(new URL('../src/admin/Billing.jsx', import.meta.url), 'utf8');
  assert.match(hub, /inv\.status === 'draft' && <button[^>]*>.*Send to client<\/button>/);
  assert.match(hub, /\['draft', 'Drafts', \(i\) => i\.status === 'draft'\]/);
});
