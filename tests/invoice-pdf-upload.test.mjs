// Hub → Invoices → Upload invoices / Attach PDF. A real PDF often reaches the browser with a blank
// or generic type (phones, WhatsApp downloads, some Windows setups); it used to be refused by both
// the Hub ("This file isn't a PDF") and the server ("Upload a PDF."). The file's bytes decide now.
// Synthetic bytes and an in-memory database only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { onRequestPost, onRequestGet } from '../functions/api/admin/billing/invoices/[id]/pdf.js';
import { isPdfBytes, isPdfFile, PDF_ACCEPT } from '../src/data/pdfBytes.js';

const PDF = Buffer.concat([Buffer.from('%PDF-1.7\n%âãÏÓ\n1 0 obj << /Type /Catalog >> endobj\n'), Buffer.alloc(3000, 0x20), Buffer.from('\n%%EOF\n')]);
const LATE = Buffer.concat([Buffer.alloc(200, 0x20), PDF]); // junk before the header, allowed in the first 1 KB
const TOO_LATE = Buffer.concat([Buffer.alloc(2000, 0x20), PDF]);
const TEXT = Buffer.from('Invoice INV-0001: this is plain text, not a PDF');

function makeD1() {
  const db = new DatabaseSync(':memory:');
  for (const f of readdirSync(new URL('../migrations', import.meta.url)).filter((x) => x.endsWith('.sql')).sort()) db.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));
  const conv = (a) => a.map((v) => (v instanceof ArrayBuffer ? new Uint8Array(v) : v));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...conv(args)) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...conv(args)) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...conv(args)).changes) } }),
  });
  const t = '2026-12-30T00:00:00Z';
  db.prepare('INSERT INTO billing_clients (id, token, created_at, updated_at, name) VALUES (?, ?, ?, ?, ?)').run('c1', 'tok', t, t, 'Example Test Co');
  db.prepare('INSERT INTO invoices (id, client_id, created_at, updated_at, number, amount) VALUES (?, ?, ?, ?, ?, ?)').run('i1', 'c1', t, t, 'INV-0001', 1000);
  return { db, prepare: (sql) => stmt(sql), batch: async (l) => { for (const s of l) await s.run(); } };
}

const post = (env, bytes, type, name = 'invoice.pdf') => {
  const form = new FormData();
  form.append('file', new File([bytes], name, type === undefined ? {} : { type }));
  return onRequestPost({ request: new Request('http://localhost/api/admin/billing/invoices/i1/pdf', { method: 'POST', body: form }), env, params: { id: 'i1' }, data: { admin: { email: 'tester@example.com' } } });
};

test('a PDF is recognised by its bytes, whatever its type says', async () => {
  assert.equal(isPdfBytes(PDF), true);
  assert.equal(isPdfBytes(new Uint8Array(PDF).buffer), true);
  assert.equal(isPdfBytes(LATE), true);
  assert.equal(isPdfBytes(TOO_LATE), false);
  assert.equal(isPdfBytes(TEXT), false);
  assert.equal(isPdfBytes(new Uint8Array(0)), false);
  assert.equal(await isPdfFile(new File([PDF], 'scan', { type: '' })), true);
  assert.equal(await isPdfFile(new File([PDF], 'x.pdf', { type: 'application/octet-stream' })), true);
  assert.equal(await isPdfFile(new File([TEXT], 'fake.pdf', { type: 'application/pdf' })), false);
  assert.match(PDF_ACCEPT, /\.pdf/); // the picker also lists PDFs the system doesn't label
});

for (const type of ['application/pdf', '', 'application/octet-stream', 'application/x-pdf']) {
  test(`the server stores a real PDF sent as "${type || 'no type'}"`, async () => {
    const env = { DB: makeD1() };
    const res = await post(env, PDF, type);
    assert.equal(res.status, 200, await res.clone().text());
    assert.equal((await res.json()).invoice.pdfName, 'invoice.pdf');
    const got = await onRequestGet({ env, params: { id: 'i1' } });
    assert.equal(got.status, 200);
    assert.deepEqual(Buffer.from(await got.arrayBuffer()), PDF);
  });
}

test('the server still refuses a file that is not a PDF, even labelled as one', async () => {
  const env = { DB: makeD1() };
  const res = await post(env, TEXT, 'application/pdf');
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /isn’t a PDF/);
  assert.equal(env.DB.db.prepare('SELECT COUNT(*) n FROM invoice_files').get().n, 0);
  assert.equal(env.DB.db.prepare('SELECT pdf_key FROM invoices').get().pdf_key, null);
});

test('the Hub checks the bytes, not the type, and says when a saved invoice has no PDF', () => {
  const src = readFileSync(new URL('../src/admin/Billing.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /file\.type\s*!==?\s*'application\/pdf'/);
  assert.doesNotMatch(src, /accept="application\/pdf"/);
  assert.match(src, /isPdfFile\(file\)/);
  assert.match(src, /saved without its PDF/);
});
