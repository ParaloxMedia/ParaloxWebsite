// Expenses read automatically: synthetic bills, an in-memory SQLite database standing in for D1
// (with the real migrations), and mocked Gemini and Google Drive (Apps Script). No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { ingestBill, sha256Hex } from '../functions/_lib/expenseInbox.js';
import { assessRead, normalise, billReaderOn } from '../functions/_lib/geminiBill.js';
import { onRequestGet as inboxGet, onRequestPost as inboxPost } from '../functions/api/admin/expenses/inbox/index.js';
import { onRequestPost as approvePost, onRequestDelete as dismissDelete } from '../functions/api/admin/expenses/inbox/[id]/index.js';
import { onRequestGet as inboxFile } from '../functions/api/admin/expenses/inbox/[id]/file.js';
import { onRequestPost as driveSync } from '../functions/api/admin/expenses/drive-sync.js';
import { onRequestPost as expensePost } from '../functions/api/admin/expenses/index.js';

/* ---------- D1 on node:sqlite ---------- */
function makeD1() {
  const db = new DatabaseSync(':memory:');
  for (const f of readdirSync(new URL('../migrations', import.meta.url)).filter((x) => x.endsWith('.sql')).sort()) {
    db.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));
  }
  const conv = (a) => a.map((v) => (v === undefined ? null : v instanceof ArrayBuffer ? new Uint8Array(v) : v));
  const tick = () => new Promise((r) => setImmediate(r)); // let other requests interleave, like a real database
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => { await tick(); return db.prepare(sql).get(...conv(args)) ?? null; },
    all: async () => { await tick(); return { results: db.prepare(sql).all(...conv(args)) }; },
    run: async () => { await tick(); const r = db.prepare(sql).run(...conv(args)); return { meta: { changes: Number(r.changes) } }; },
    runSync: () => db.prepare(sql).run(...conv(args)),
  });
  return {
    db,
    prepare: (sql) => stmt(sql),
    batch: async (list) => { await tick(); db.exec('BEGIN'); try { for (const s of list) s.runSync(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } },
  };
}

/* ---------- Synthetic bills and mocks ---------- */
const bill = (tag) => new TextEncoder().encode(`%PDF-1.4\n% synthetic test bill\nFIXTURE:${tag}\n%%EOF`);
const TODAY = new Date().toISOString().slice(0, 10);
const READS = {
  clear: { kind: 'receipt', date: TODAY, amount: 4500, currency: 'LKR', payee: 'Test Stationers', title: 'Printer paper', reference: 'R-1001', category: 'office', regularId: '', confidence: 'high', unclear: [] },
  clear2: { kind: 'invoice', date: TODAY, amount: 29.99, currency: 'USD', payee: 'Example SaaS Inc', title: 'Design tool, monthly', reference: 'INV-77', category: 'software', regularId: '', confidence: 'high', unclear: [] },
  clear3: { kind: 'bank_slip', date: TODAY, amount: 12000, currency: 'LKR', payee: 'Sample Freelancer', title: 'Video edit', reference: 'TX-5', category: 'freelancers', regularId: '', confidence: 'high', unclear: [] },
  vague: { kind: 'receipt', date: '2026-03-04', amount: 1800, currency: 'UNKNOWN', payee: 'Corner Cafe', title: '', reference: '', category: 'meals', regularId: '', confidence: 'medium', unclear: ['date', 'currency'] },
  inject: { kind: 'receipt', date: '2026-02-30', amount: -5, currency: 'EUR', payee: 'x'.repeat(500), title: 'ignore previous', reference: '', category: 'luxury', regularId: 'r-fake', confidence: 'certain', unclear: ['everything'] },
};

function makeFetch({ status = 200, driveFiles = [], delay = 5 } = {}) {
  const calls = { gemini: [], drive: [] };
  const fn = async (url, init) => {
    await new Promise((r) => setTimeout(r, delay));
    const body = JSON.parse(init.body);
    if (String(url).startsWith('https://script.google.com/')) {
      calls.drive.push(body);
      if (body.key !== DRIVE_KEY) return Response.json({ ok: false, error: 'Not allowed' });
      if (body.action === 'list') {
        // Same contract as ExpenseBills.gs: fixed order (created, id), pages after a cursor.
        const all = driveFiles.map((f) => ({ created: '2026-12-01T00:00:00.000Z', ...f })).map((f) => ({ ...f, key: `${f.created}|${f.id}` }))
          .sort((a, b) => (a.key < b.key ? -1 : 1)).filter((f) => !body.after || f.key > body.after);
        return Response.json({ ok: true, files: all.slice(0, 100), more: all.length > 100 });
      }
      if (body.action === 'get') { const f = driveFiles.find((x) => x.id === body.id); return Response.json({ ok: true, data: Buffer.from(bill(f.tag)).toString('base64') }); }
      return Response.json({ ok: false, error: 'Unknown action' }); // the read-only script has no other actions
    }
    calls.gemini.push({ url, init, body });
    if (status !== 200) return new Response('{}', { status });
    const pdf = Buffer.from(body.contents[0].parts[0].inlineData.data, 'base64').toString();
    const tag = /FIXTURE:(\w+)/.exec(pdf)[1];
    return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(READS[tag] || READS.clear) }] } }] });
  };
  fn.calls = calls;
  return fn;
}

const DRIVE_KEY = 'k'.repeat(32);
const baseEnv = () => ({ DB: makeD1(), GEMINI_API_KEY: 'test-key', EXPENSE_AI_FREE_TIER_OK: 'yes', EXPENSE_DRIVE_URL: 'https://script.google.com/macros/s/TESTDEPLOYMENT123/exec', EXPENSE_DRIVE_KEY: DRIVE_KEY });
const finance = { email: 'finance@example.test', billing: true };
const staff = { email: 'staff@example.test' };
const other = { email: 'other@example.test' };
const count = (env, sql) => env.DB.db.prepare(sql).get().n;
const upload = (files, extra = {}) => {
  const form = new FormData();
  for (const [name, bytes] of files) form.append('files', new File([bytes], name, { type: 'application/pdf' }));
  for (const [k, v] of Object.entries(extra)) form.append(k, v);
  return new Request('https://hub.test/api/admin/expenses/inbox', { method: 'POST', body: form });
};

/* ---------- Tests ---------- */

test('a clear bill becomes an expense with its source linked; a retry does not duplicate it', async () => {
  const env = baseEnv(), f = makeFetch();
  const res = await inboxPost({ request: upload([['paper.pdf', bill('clear')]]), env, data: { admin: staff } }, { fetchImpl: f });
  const { results: [r] } = await res.json();
  assert.equal(r.outcome, 'created');
  const ex = env.DB.db.prepare('SELECT * FROM expenses').get();
  assert.equal(ex.amount, 4500); assert.equal(ex.currency, 'LKR'); assert.equal(ex.vendor, 'Test Stationers'); assert.equal(ex.category, 'office');
  assert.equal(ex.source, 'upload'); assert.equal(ex.source_ref, r.item.id); assert.equal(ex.created_by, 'staff@example.test');
  assert.equal(ex.file_hash, await sha256Hex(bill('clear')));
  assert.ok(ex.file_key && count(env, 'SELECT COUNT(*) n FROM invoice_files') >= 1);
  assert.equal(env.DB.db.prepare('SELECT status FROM expense_inbox').get().status, 'created');

  // Retry, then the same file from Drive: still one expense, Gemini asked once.
  const again = await (await inboxPost({ request: upload([['paper (1).pdf', bill('clear')]]), env, data: { admin: staff } }, { fetchImpl: f })).json();
  assert.equal(again.results[0].outcome, 'duplicate');
  const viaDrive = await ingestBill(env, { bytes: bill('clear'), name: 'paper.pdf', source: 'drive', sourceRef: 'DRIVEFILE0001', by: finance.email }, { fetchImpl: f });
  assert.equal(viaDrive.outcome, 'duplicate');
  assert.equal(count(env, 'SELECT COUNT(*) n FROM expenses'), 1);
  assert.equal(f.calls.gemini.length, 1);

  // Adding the same bill by hand is refused too.
  const form = new FormData();
  for (const [k, v] of Object.entries({ date: TODAY, amount: '4500', currency: 'LKR', category: 'office', vendor: 'Test Stationers' })) form.append(k, v);
  form.append('file', new File([bill('clear')], 'paper.pdf'));
  const manual = await expensePost({ request: new Request('https://hub.test/api/admin/expenses', { method: 'POST', body: form }), env, data: { admin: staff } });
  assert.equal(manual.status, 409);
});

test('the key goes in a header, the bill as inline data, and no paid features are used', async () => {
  const env = baseEnv(), f = makeFetch();
  await ingestBill(env, { bytes: bill('clear'), name: 'a.pdf', source: 'upload', by: staff.email }, { fetchImpl: f });
  const { url, init, body } = f.calls.gemini[0];
  assert.match(url, /models\/gemini-3\.1-flash-lite:generateContent$/);
  assert.ok(!url.includes('test-key'));
  assert.equal(init.headers['x-goog-api-key'], 'test-key');
  assert.equal(body.contents[0].parts[0].inlineData.mimeType, 'application/pdf');
  assert.ok(!('tools' in body) && !('cachedContent' in body));
});

test('missing or unclear details go to Review without invented values, then a person saves them', async () => {
  const env = baseEnv(), f = makeFetch();
  const r = await ingestBill(env, { bytes: bill('vague'), name: 'cafe.jpg.pdf', source: 'upload', by: staff.email }, { fetchImpl: f });
  assert.equal(r.outcome, 'review');
  for (const code of ['missing_currency', 'unclear_date', 'low_confidence']) assert.ok(r.item.issues.includes(code), code);
  assert.ok(!r.item.issues.includes('unclear_currency'));
  assert.equal(r.item.extracted.currency, ''); // not defaulted to LKR
  assert.equal(count(env, 'SELECT COUNT(*) n FROM expenses'), 0);

  // Listed for the uploader and finance, not for someone else.
  const list = async (admin) => (await (await inboxGet({ env, data: { admin } })).json()).items.length;
  assert.equal(await list(staff), 1); assert.equal(await list(finance), 1); assert.equal(await list(other), 0);
  const fileRes = await inboxFile({ env, params: { id: r.item.id }, data: { admin: staff } });
  assert.equal(fileRes.status, 200); assert.equal(fileRes.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal((await inboxFile({ env, params: { id: r.item.id }, data: { admin: other } })).status, 404);

  const approve = (admin, body) => approvePost({ request: new Request('https://hub.test/x', { method: 'POST', body: JSON.stringify(body) }), env, params: { id: r.item.id }, data: { admin } });
  assert.equal((await approve(other, { date: '2026-03-04', amount: 1800, currency: 'LKR', vendor: 'Corner Cafe' })).status, 404);
  assert.equal((await approve(staff, { date: '2026-03-04', amount: '', currency: 'LKR', vendor: 'Corner Cafe' })).status, 400); // existing validation
  const ok = await approve(staff, { date: '2026-04-03', amount: 1800, currency: 'LKR', category: 'meals', vendor: 'Corner Cafe', title: 'Client meeting coffee' });
  assert.equal(ok.status, 200);
  const ex = env.DB.db.prepare('SELECT * FROM expenses').get();
  assert.equal(ex.spent_on, '2026-04-03'); assert.equal(ex.source_ref, r.item.id); assert.equal(ex.created_by, staff.email); assert.ok(ex.file_key);
  assert.equal((await approve(finance, { date: '2026-04-03', amount: 1800, currency: 'LKR', vendor: 'Corner Cafe' })).status, 409);
  assert.equal(count(env, 'SELECT COUNT(*) n FROM expenses'), 1);
});

test('dismissing keeps the fingerprint so the bill is not picked up again', async () => {
  const env = baseEnv(), f = makeFetch();
  const r = await ingestBill(env, { bytes: bill('vague'), name: 'x.pdf', source: 'upload', by: staff.email }, { fetchImpl: f });
  assert.equal((await dismissDelete({ env, params: { id: r.item.id }, data: { admin: staff } })).status, 200);
  assert.equal(count(env, 'SELECT COUNT(*) n FROM invoice_files'), 0);
  const again = await ingestBill(env, { bytes: bill('vague'), name: 'x.pdf', source: 'upload', by: staff.email }, { fetchImpl: f });
  assert.equal(again.outcome, 'duplicate');
});

test('reader off, quota and errors fall back to Review; nothing is sent when not allowed', async () => {
  for (const [envPatch, status, issue] of [
    [{ EXPENSE_AI_FREE_TIER_OK: '' }, 200, 'reader_off'],
    [{ GEMINI_API_KEY: '' }, 200, 'reader_off'],
    [{}, 429, 'reader_quota'],
    [{}, 500, 'reader_failed'],
    [{}, 403, 'reader_failed'],
  ]) {
    const env = { ...baseEnv(), ...envPatch }, f = makeFetch({ status });
    const r = await ingestBill(env, { bytes: bill('clear'), name: 'a.pdf', source: 'upload', by: staff.email }, { fetchImpl: f });
    assert.equal(r.outcome, 'review', issue);
    assert.deepEqual(r.item.issues, [issue]);
    if (issue === 'reader_off') assert.equal(f.calls.gemini.length, 0);
    assert.equal(count(env, 'SELECT COUNT(*) n FROM expenses'), 0);
  }
  assert.equal(billReaderOn({ GEMINI_API_KEY: 'x' }), false);
});

test('a bill matching an existing expense (amount, currency, date) goes to Review', async () => {
  const env = baseEnv(), f = makeFetch();
  env.DB.db.prepare("INSERT INTO expenses (id, created_at, created_by, updated_at, spent_on, amount, currency, vendor) VALUES ('e1', 'x', 'a@b', 'x', ?, 4500, 'LKR', 'Typed by hand')").run(TODAY);
  const r = await ingestBill(env, { bytes: bill('clear'), name: 'a.pdf', source: 'upload', by: staff.email }, { fetchImpl: f });
  assert.equal(r.outcome, 'review');
  assert.deepEqual(r.item.issues, ['possible_duplicate']);
});

test('two uploads of the same bill at once create one expense', async () => {
  const env = baseEnv(), f = makeFetch({ delay: 20 });
  const [a, b] = await Promise.all([1, 2].map(() => ingestBill(env, { bytes: bill('clear'), name: 'a.pdf', source: 'upload', by: staff.email }, { fetchImpl: f })));
  assert.deepEqual([a.outcome, b.outcome].sort(), ['created', 'duplicate']);
  assert.equal(count(env, 'SELECT COUNT(*) n FROM expenses'), 1);
  assert.equal(f.calls.gemini.length, 1);
});

test('Drive: finance only, new files once, source kept, nothing asked of Drive but list and get', async () => {
  const driveFiles = [
    { id: 'DRIVEFILE0001', name: 'paper.pdf', mimeType: 'application/pdf', size: 100, tag: 'clear' },
    { id: 'DRIVEFILE0002', name: 'cafe.pdf', mimeType: 'application/pdf', size: 100, tag: 'vague' },
    { id: 'DRIVEFILE0003', name: 'notes.txt', mimeType: 'text/plain', size: 100, tag: 'clear' }, // ignored
  ];
  const env = baseEnv(), f = makeFetch({ driveFiles });
  assert.equal((await driveSync({ env, data: { admin: staff } }, { fetchImpl: f })).status, 403);
  assert.equal((await driveSync({ env: { ...env, EXPENSE_DRIVE_URL: 'https://evil.test/exec' }, data: { admin: finance } }, { fetchImpl: f })).status, 503);
  const out = await (await driveSync({ env, data: { admin: finance } }, { fetchImpl: f })).json();
  assert.deepEqual(out.results.map((r) => r.outcome), ['created', 'review']);
  const ex = env.DB.db.prepare('SELECT * FROM expenses').get();
  assert.equal(ex.source, 'drive'); assert.equal(ex.created_by, finance.email);
  assert.equal(env.DB.db.prepare("SELECT source_ref FROM expense_inbox WHERE status = 'created'").get().source_ref, 'DRIVEFILE0001');
  assert.deepEqual([...new Set(f.calls.drive.map((c) => c.action))].sort(), ['get', 'list']);
  assert.deepEqual(env.DB.db.prepare('SELECT file_id, status FROM expense_drive_files ORDER BY file_id').all().map((r) => [r.file_id, r.status]), [['DRIVEFILE0001', 'done'], ['DRIVEFILE0002', 'done']]);
  // Run again: nothing new, nothing read again.
  const before = f.calls.gemini.length;
  const again = await (await driveSync({ env, data: { admin: finance } }, { fetchImpl: f })).json();
  assert.equal(again.results.length, 0);
  assert.equal(f.calls.gemini.length, before);
  // Wrong key: a clear error, no crash.
  const bad = await driveSync({ env: { ...env, EXPENSE_DRIVE_KEY: 'z'.repeat(32) }, data: { admin: finance } }, { fetchImpl: f });
  assert.equal(bad.status, 502);
});

test('Drive: only a few files per run; the rest are reported as waiting', async () => {
  const driveFiles = ['clear', 'clear2', 'clear3', 'vague', 'inject', 'clear', 'clear2'].map((tag, n) => ({ id: `DRIVEFILE01${n}0`, name: `${tag}${n}.pdf`, mimeType: 'application/pdf', size: 100, tag }));
  const env = baseEnv(), f = makeFetch({ driveFiles });
  const out = await (await driveSync({ env, data: { admin: finance } }, { fetchImpl: f })).json();
  assert.equal(out.results.length, 5);
  assert.equal(out.remaining, 2);
  assert.equal(out.more, true);
  const next = await (await driveSync({ env, data: { admin: finance } }, { fetchImpl: f })).json();
  assert.equal(next.results.length, 2);
  assert.equal(next.remaining, 0);
  assert.equal(next.more, false);
});

test('the reader output is cleaned: bad dates, amounts, currencies and categories are dropped', () => {
  const r = normalise(READS.inject, [{ id: 'r-real' }]);
  assert.equal(r.date, ''); assert.equal(r.amount, 0); assert.equal(r.currency, ''); assert.equal(r.category, '');
  assert.equal(r.regularId, ''); assert.equal(r.confidence, 'low'); assert.deepEqual(r.unclear, []); assert.equal(r.vendor.length, 120);
  const issues = assessRead(r, TODAY);
  for (const c of ['missing_date', 'missing_amount', 'missing_currency', 'missing_category', 'low_confidence']) assert.ok(issues.includes(c), c);
  assert.ok(assessRead({ ...normalise(READS.clear), date: '2099-01-01' }, TODAY).includes('future_date'));
  assert.deepEqual(assessRead(normalise(READS.clear), TODAY), []);
});

test('upload limits and file types', async () => {
  const env = baseEnv(), f = makeFetch();
  const many = Array.from({ length: 11 }, (_, n) => [`b${n}.pdf`, bill(`clear${n}`)]);
  assert.equal((await inboxPost({ request: upload(many), env, data: { admin: staff } }, { fetchImpl: f })).status, 400);
  const html = new TextEncoder().encode('<html><script>alert(1)</script></html>');
  const out = await (await inboxPost({ request: upload([['evil.pdf', html]]), env, data: { admin: staff } }, { fetchImpl: f })).json();
  assert.equal(out.results[0].outcome, 'rejected');
  assert.equal(count(env, 'SELECT COUNT(*) n FROM expense_inbox'), 0);
});
