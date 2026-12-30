// A paid proforma (the advance) → its final invoice for the balance: the same lines and discount,
// "Less: advance received" with the proforma's number and payment date, and Balance Due as the
// amount the client pays. Made-up client, numbers and amounts only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { cleanInvoice, publicInvoice } from '../functions/_lib/billing.js';
import { onRequestPost as createInvoice } from '../functions/api/admin/billing/invoices/index.js';

const ITEMS = [
  { title: 'Website design', details: 'Five pages, mobile-first', qty: 1, rate: 120000 },
  { title: 'CMS setup', details: '', qty: 1, rate: 60000 },
  { title: 'Photos', details: '', qty: 10, rate: 2000 },
]; // 200,000
const PROFORMA = {
  id: 'p1', clientId: 'c1', number: 'PM/PI/2026/EXA-07', title: '', currency: 'LKR', amount: 40000, status: 'paid', paidAt: '2027-01-05T09:30:00.000Z', paidMethod: 'card', paidAmount: 41320,
  doc: { fromPdf: true, kind: 'proforma', items: ITEMS, discount: { label: 'Sample sector discount', amount: 120000 }, quoteRef: 'PM/QT/2026/EXA-07', terms: '50% advance', note: 'Advance first.' },
};

let m;
async function load() {
  if (m) return m;
  const { build } = await import('esbuild');
  const dir = mkdtempSync(join(tmpdir(), 'final-'));
  try {
    const outfile = join(dir, 'b.cjs');
    await build({
      stdin: { contents: "export { finalFrom, nextNumber } from './src/admin/Billing.jsx'; export { default as InvoiceDoc } from './src/components/InvoiceDoc.jsx'; export { renderToStaticMarkup } from 'react-dom/server'; export { createElement } from 'react';", resolveDir: new URL('..', import.meta.url).pathname, loader: 'js' },
      bundle: true, format: 'cjs', platform: 'node', outfile, jsx: 'automatic', loader: { '.js': 'jsx', '.css': 'empty', '.png': 'empty', '.jpg': 'empty', '.svg': 'empty', '.webp': 'empty', '.jpeg': 'empty', '.gif': 'empty', '.avif': 'empty', '.mp4': 'empty', '.woff2': 'empty' }, define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'silent',
    });
    m = createRequire(import.meta.url)(outfile);
    return m;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test('the final invoice starts from the proforma: lines, discount, quotation ref, less the advance billed', async () => {
  const { finalFrom } = await load();
  const d = { invoices: [{ number: 'INV-000204' }, PROFORMA], settings: { note: 'Thank you for your business.' } };
  const f = finalFrom(PROFORMA, d);
  assert.equal(f.number, 'INV-000205');
  assert.equal(f.currency, 'LKR');
  assert.equal(f.doc.items.length, 3);
  assert.equal(f.doc.items[0].details, 'Five pages, mobile-first');
  assert.deepEqual(f.doc.discount, { label: 'Sample sector discount', amount: 120000 });
  assert.equal(f.doc.quoteRef, 'PM/QT/2026/EXA-07');
  // The advance is what the proforma billed (40,000), not what the card took with its charge.
  assert.deepEqual(f.doc.advance, { amount: 40000, ref: 'PM/PI/2026/EXA-07', paidAt: '2027-01-05' });
  assert.equal(f.doc.terms, 'Net 7');
  assert.equal(f.doc.note, 'Thank you for your business.');
});

test('the server makes the balance the amount due, and refuses an advance that covers it all', () => {
  const body = { number: 'INV-000205', items: ITEMS, discount: { label: 'Sample sector discount', amount: 120000 }, advance: { amount: 40000, ref: 'PM/PI/2026/EXA-07', paidAt: '2027-01-05' }, quoteRef: 'PM/QT/2026/EXA-07' };
  const ok = cleanInvoice(body);
  assert.equal(ok.error, undefined);
  assert.equal(ok.fields.amount, 40000); // 200,000 − 120,000 − 40,000
  assert.deepEqual(ok.fields.doc.advance, { amount: 40000, ref: 'PM/PI/2026/EXA-07', paidAt: '2027-01-05' });
  assert.equal(ok.fields.doc.quoteRef, 'PM/QT/2026/EXA-07');
  assert.equal(cleanInvoice({ ...body, advance: { amount: 80000 } }).error.status, 400);
  assert.equal(cleanInvoice({ ...body, discount: { amount: 250000 } }).error.status, 400);
  assert.equal(cleanInvoice({ ...body, advance: { amount: 40000, paidAt: 'soon' } }).fields.doc.advance.paidAt, '');
  const plain = cleanInvoice({ number: 'INV-1', items: ITEMS });
  assert.equal(plain.fields.amount, 200000);
  assert.equal(plain.fields.doc.discount, undefined);
  assert.equal(plain.fields.doc.advance, undefined);
});

test('the client’s invoice shows the whole job, the advance taken off, and the balance due', async () => {
  const { InvoiceDoc, renderToStaticMarkup, createElement } = await load();
  const inv = { number: 'INV-000205', currency: 'LKR', amount: 40000, status: 'due', issueDate: '2027-02-01', dueDate: '2027-02-08',
    doc: { items: ITEMS, discount: { label: 'Sample sector discount', amount: 120000 }, advance: { amount: 40000, ref: 'PM/PI/2026/EXA-07', paidAt: '2027-01-05' }, quoteRef: 'PM/QT/2026/EXA-07', terms: 'Net 7' } };
  const html = renderToStaticMarkup(createElement(InvoiceDoc, { inv, client: { name: 'Example Academy' } })).replace(/<!-- -->/g, '');
  assert.match(html, /<dt>Sub Total<\/dt><dd>200,000.00<\/dd>/);
  assert.match(html, /<dt>Sample sector discount<\/dt><dd>\(-\) 120,000.00<\/dd>/);
  assert.match(html, /<dt>Total<\/dt><dd>LKR 80,000.00<\/dd>/);
  assert.match(html, /Less: advance received<small>Proforma PM\/PI\/2026\/EXA-07, paid 05 Jan 2027<\/small><\/dt><dd>\(-\) 40,000.00/);
  assert.match(html, /<dt>Balance Due<\/dt><dd>LKR 40,000.00<\/dd>/);
  assert.match(html, /Quotation Ref. :<\/dt><dd>PM\/QT\/2026\/EXA-07/);
  assert.match(html, /Proforma Ref. :<\/dt><dd>PM\/PI\/2026\/EXA-07/);
  // An ordinary invoice is unchanged: Sub Total and Total are its amount.
  const plain = renderToStaticMarkup(createElement(InvoiceDoc, { inv: { number: 'INV-1', currency: 'LKR', amount: 200000, status: 'due', doc: { items: ITEMS } }, client: { name: 'X' } })).replace(/<!-- -->/g, '');
  assert.match(plain, /<dt>Sub Total<\/dt><dd>200,000.00<\/dd>/);
  assert.match(plain, /<dt>Total<\/dt><dd>LKR 200,000.00<\/dd>/);
  assert.doesNotMatch(plain, /advance received|discount/i);
});

test('saved and shown on the client’s link with the balance to pay', async () => {
  const db = new DatabaseSync(':memory:');
  for (const f of readdirSync(new URL('../migrations', import.meta.url)).filter((x) => x.endsWith('.sql')).sort()) db.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));
  const stmt = (sql, args = []) => ({ bind: (...a) => stmt(sql, a), first: async () => db.prepare(sql).get(...args) ?? null, all: async () => ({ results: db.prepare(sql).all(...args) }), run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }) });
  db.prepare('INSERT INTO billing_clients (id, token, created_at, updated_at, name) VALUES (?, ?, ?, ?, ?)').run('c1', 'tok', 'x', 'x', 'Example Academy');
  const env = { DB: { prepare: (sql) => stmt(sql), batch: async (l) => { for (const s of l) await s.run(); } } };
  const { finalFrom } = await load();
  const f = finalFrom(PROFORMA, { invoices: [PROFORMA] });
  assert.equal(f.number, 'INV-000001'); // the invoice series, not the next proforma number
  const body = { clientId: 'c1', number: f.number, currency: f.currency, issueDate: f.issueDate, dueDate: f.dueDate, items: f.doc.items, discount: f.doc.discount, advance: f.doc.advance, quoteRef: f.doc.quoteRef, terms: f.doc.terms, note: '' };
  const res = await createInvoice({ request: new Request('http://localhost/x', { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }), env, data: { admin: { email: 'tester@example.com' } } });
  assert.equal(res.status, 201, await res.clone().text());
  const row = db.prepare('SELECT * FROM invoices').get();
  assert.equal(row.amount, 40000);
  const pub = publicInvoice(row, { feePercent: 3.3 }, true);
  assert.equal(pub.doc.advance.ref, 'PM/PI/2026/EXA-07'); // the client sees the Hub's sheet with the advance
  assert.equal(pub.amount, 40000);
});

test('the Hub offers the final invoice on a paid proforma, once', () => {
  const src = readFileSync(new URL('../src/admin/Billing.jsx', import.meta.url), 'utf8');
  assert.match(src, /proforma && inv\.status === 'paid' && !finalInv && <button[^>]*>.*Final invoice<\/button>/);
  assert.match(src, /siblings\.find\(\(x\) => x\.doc\?\.advance\?\.ref === inv\.number\)/);
});
