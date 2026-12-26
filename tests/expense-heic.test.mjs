// Expenses: iPhone HEIC/HEIF photos as bills: recognised, stored as they are, read by the
// Gemini reader, listed from the Drive folder, and prepared in the browser. Synthetic files only
// (a HEIC header with filler, no real photos); mocked Gemini; no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { billType, heifType, isHeif } from '../functions/_lib/expenses.js';
import { ingestBill } from '../functions/_lib/expenseInbox.js';
import { listDriveBills } from '../functions/_lib/expenseDrive.js';
import { onRequestPost as expensePost } from '../functions/api/admin/expenses/index.js';
import { onRequestGet as billGet } from '../functions/api/admin/expenses/[id]/file.js';
import { onRequestPost as readPost } from '../functions/api/admin/expenses/read.js';
import { BILL_ACCEPT, canShow, isBillFile, isHeic, shrinkPhoto } from '../src/admin/billFiles.js';

/** A synthetic ISO-BMFF file: an 'ftyp' box with the given brands, then filler. */
function bmff(major, compat = [], tag = 'x') {
  const brands = [major, '\0\0\0\0', ...compat].join('');
  const size = 8 + brands.length;
  const head = Buffer.alloc(size);
  head.writeUInt32BE(size, 0); head.write('ftyp', 4, 'latin1'); head.write(brands, 8, 'latin1');
  return new Uint8Array(Buffer.concat([head, Buffer.from(`\0\0\0\x10meta synthetic HEIC ${tag} ${'.'.repeat(200)}`)]));
}
const heic = (tag) => bmff('heic', ['mif1', 'heic'], tag);

test('HEIC and HEIF are recognised from their bytes; AVIF and look-alikes are not', () => {
  assert.equal(heifType(heic('a')), 'image/heic');
  assert.equal(heifType(bmff('mif1', ['heic'])), 'image/heic'); // iPhone: major mif1, HEIC brand inside
  assert.equal(heifType(bmff('heix')), 'image/heic');
  assert.equal(heifType(bmff('mif1', ['miaf'])), 'image/heif');
  assert.equal(heifType(bmff('avif', ['mif1', 'miaf'])), null);
  assert.equal(heifType(bmff('mif1', ['avif'])), null);
  assert.equal(heifType(bmff('isom', ['mp41'])), null); // an MP4 video
  assert.equal(heifType(new Uint8Array([1, 2, 3])), null);
  assert.equal(heifType(new TextEncoder().encode('ftypheic but not at the start')), null);
  assert.equal(billType(heic('b')), 'image/heic');
  assert.equal(billType(heic('b').buffer), 'image/heic'); // ArrayBuffer too
  assert.equal(billType(new TextEncoder().encode('%PDF-1.4 x')), 'application/pdf'); // others unchanged
  assert.equal(billType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])), 'image/jpeg');
  assert.ok(isHeif('image/heic') && isHeif('image/heif') && !isHeif('image/jpeg'));
});

/* ---------- Server ---------- */

function makeD1() {
  const db = new DatabaseSync(':memory:');
  for (const f of readdirSync(new URL('../migrations', import.meta.url)).filter((x) => x.endsWith('.sql')).sort()) db.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));
  const conv = (a) => a.map((v) => (v === undefined ? null : v instanceof ArrayBuffer ? new Uint8Array(v) : v));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...conv(args)) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...conv(args)) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...conv(args)).changes) } }),
    runSync: () => db.prepare(sql).run(...conv(args)),
  });
  return { db, prepare: (sql) => stmt(sql), batch: async (l) => { db.exec('BEGIN'); try { for (const s of l) s.runSync(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } } };
}
const TODAY = new Date().toISOString().slice(0, 10);
const CLEAR = { kind: 'receipt', date: TODAY, amount: 2350, currency: 'LKR', payee: 'Test Cafe', title: 'Team lunch', reference: 'R-9', category: 'meals', regularId: '', confidence: 'high', unclear: [] };
function gemini() {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push(body.contents[0].parts[0].inlineData.mimeType);
    return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(CLEAR) }] } }] });
  };
  return { calls, fetchImpl };
}
const staff = { email: 'staff@example.test' };

test('a HEIC bill is stored as it is and read by Gemini as image/heic', async () => {
  const env = { DB: makeD1(), GEMINI_API_KEY: 'test-key', EXPENSE_AI_FREE_TIER_OK: 'yes' };
  const g = gemini();
  const r = await ingestBill(env, { bytes: heic('lunch'), name: 'IMG_0001.HEIC', source: 'upload', by: staff.email }, g);
  assert.equal(r.outcome, 'created');
  assert.deepEqual(g.calls, ['image/heic']);
  const ex = env.DB.db.prepare('SELECT file_type, file_name, amount FROM expenses').get();
  assert.equal(ex.file_type, 'image/heic'); assert.equal(ex.amount, 2350);
  // The same photo again is recognised.
  assert.equal((await ingestBill(env, { bytes: heic('lunch'), name: 'IMG_0001 (1).HEIC', source: 'upload', by: staff.email }, g)).outcome, 'duplicate');
});

test('reader off: a HEIC bill waits in review with the photo kept', async () => {
  const env = { DB: makeD1() };
  const r = await ingestBill(env, { bytes: heic('slip'), name: 'IMG_0002.heic', source: 'drive', sourceRef: 'FILE00000077', by: staff.email });
  assert.equal(r.outcome, 'review');
  const row = env.DB.db.prepare('SELECT file_type, file_key FROM expense_inbox').get();
  assert.equal(row.file_type, 'image/heic'); assert.ok(row.file_key);
});

test('adding an expense by hand with a HEIC photo works, and the bill is served as image/heic', async () => {
  const env = { DB: makeD1() };
  const form = new FormData();
  for (const [k, v] of Object.entries({ date: TODAY, amount: '1200', currency: 'LKR', category: 'travel', vendor: 'Test Taxi' })) form.append(k, v);
  form.append('file', new File([heic('taxi')], 'IMG_0003.HEIC', { type: '' })); // some browsers give HEIC no type
  const res = await expensePost({ request: new Request('https://hub.test/api/admin/expenses', { method: 'POST', body: form }), env, data: { admin: staff } });
  assert.equal(res.status, 200);
  const { expense } = await res.json();
  assert.equal(expense.file.type, 'image/heic');
  const bill = await billGet({ env, params: { id: expense.id }, data: { admin: staff } });
  assert.equal(bill.headers.get('Content-Type'), 'image/heic');
  assert.deepEqual(new Uint8Array(await bill.arrayBuffer()), heic('taxi')); // the original, unchanged
  // A file that isn't a bill still gets the clear message, now naming HEIC.
  const bad = new FormData();
  for (const [k, v] of Object.entries({ date: TODAY, amount: '1', currency: 'LKR', category: 'other', vendor: 'x' })) bad.append(k, v);
  bad.append('file', new File([new TextEncoder().encode('not a bill at all')], 'notes.txt'));
  const out = await expensePost({ request: new Request('https://hub.test/api/admin/expenses', { method: 'POST', body: bad }), env, data: { admin: staff } });
  assert.equal(out.status, 400);
  assert.match((await out.json()).error, /HEIC/);
});

test('"read this slip": Gemini reads HEIC; the Claude reader says plainly it can’t', async () => {
  const form = () => { const f = new FormData(); f.append('file', new File([heic('read')], 'IMG_4.HEIC')); return new Request('https://hub.test/api/admin/expenses/read', { method: 'POST', body: f }); };
  const g = gemini();
  const withGemini = await readPost({ request: form(), env: { DB: makeD1(), GEMINI_API_KEY: 'k', EXPENSE_AI_FREE_TIER_OK: 'yes' }, data: { admin: staff } }, g);
  // read.js calls readBill without deps, so it uses global fetch: swap it for the mock here.
  if (withGemini.status !== 200) {
    const real = globalThis.fetch; globalThis.fetch = g.fetchImpl;
    try {
      const again = await readPost({ request: form(), env: { DB: makeD1(), GEMINI_API_KEY: 'k', EXPENSE_AI_FREE_TIER_OK: 'yes' }, data: { admin: staff } });
      assert.equal(again.status, 200);
      assert.equal((await again.json()).read.amount, 2350);
    } finally { globalThis.fetch = real; }
  }
  assert.ok(g.calls.every((t) => t === 'image/heic') && g.calls.length >= 1);
  const claude = await readPost({ request: form(), env: { DB: makeD1(), ANTHROPIC_API_KEY: 'test' }, data: { admin: staff } });
  assert.equal(claude.status, 415);
  assert.match((await claude.json()).error, /HEIC.*Fill in the details yourself/);
});

/* ---------- Drive folder ---------- */

test('the Drive script lists HEIC and HEIF photos; the Hub accepts them', async () => {
  // The read-only script, in a sandbox over a tiny fake folder.
  const files = [
    { id: 'FILE00000101', name: 'IMG_1001.HEIC', mimeType: 'image/heic' },
    { id: 'FILE00000102', name: 'IMG_1002.HEIF', mimeType: 'image/heif' },
    { id: 'FILE00000103', name: 'clip.mov', mimeType: 'video/quicktime' },
  ].map((f, i) => ({ ...f, getId: () => f.id, getName: () => f.name, getMimeType: () => f.mimeType, getSize: () => 100, isTrashed: () => false, getDateCreated: () => new Date(Date.UTC(2026, 11, 1, 0, i)) }));
  const it = (l) => { let i = 0; return { hasNext: () => i < l.length, next: () => l[i++] }; };
  const root = { getId: () => 'FOLDER000001', getName: () => 'Bills', getFiles: () => it(files), getFolders: () => it([]) };
  const KEY = 'k'.repeat(32);
  const sandbox = {
    DriveApp: { getFolderById: () => root },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => ({ KEY, FOLDER_ID: 'FOLDER000001' }[k]) }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ setMimeType: () => ({ text: s }) }) },
    Utilities: { base64Encode: () => '' },
  };
  vm.createContext(sandbox);
  vm.runInContext(readFileSync(new URL('../google-apps-script/ExpenseBills.gs', import.meta.url), 'utf8'), sandbox);
  const listed = JSON.parse(sandbox.doPost({ postData: { contents: JSON.stringify({ key: KEY, action: 'list' }) } }).text);
  assert.deepEqual(listed.files.map((f) => f.name), ['IMG_1001.HEIC', 'IMG_1002.HEIF']);
  // The Hub keeps them too.
  const env = { EXPENSE_DRIVE_URL: 'https://script.google.com/macros/s/TESTDEPLOYMENT123/exec', EXPENSE_DRIVE_KEY: KEY };
  const out = await listDriveBills(env, '', { fetchImpl: async () => Response.json(listed) });
  assert.deepEqual(out.files.map((f) => f.mimeType), ['image/heic', 'image/heif']);
});

/* ---------- Browser side ---------- */

test('picking files: HEIC counts as a bill even with no file type; it is never shown as a broken image', () => {
  assert.ok(isBillFile({ type: '', name: 'IMG_0001.HEIC' }));
  assert.ok(isBillFile({ type: 'image/heic', name: 'photo' }));
  assert.ok(isBillFile({ type: 'application/pdf', name: 'a.pdf' }));
  assert.ok(!isBillFile({ type: '', name: 'notes.txt' }));
  assert.ok(!isBillFile({ type: 'video/quicktime', name: 'clip.mov' }));
  assert.ok(isHeic({ type: '', name: 'x.heif' }) && !isHeic({ type: 'image/jpeg', name: 'x.jpg' }));
  assert.ok(canShow('image/jpeg') && canShow('image/webp'));
  assert.ok(!canShow('image/heic') && !canShow('image/heif') && !canShow('application/pdf'));
  assert.match(BILL_ACCEPT, /\.heic/); assert.match(BILL_ACCEPT, /image\/\*/); assert.match(BILL_ACCEPT, /application\/pdf/);
});

test('HEIC becomes a JPEG where the browser can decode it, and stays as it is where it can’t', async () => {
  const photo = new File([heic('p')], 'IMG_0009.HEIC', { type: 'image/heic' });
  const decode = async () => ({ width: 4000, height: 3000, close() {} });
  let size;
  const encode = async (bmp, w, h) => { size = [w, h]; return new Blob([new Uint8Array(5000).fill(1)], { type: 'image/jpeg' }); };
  const jpg = await shrinkPhoto(photo, { decode, encode });
  assert.equal(jpg.type, 'image/jpeg'); assert.equal(jpg.name, 'IMG_0009.jpg');
  assert.deepEqual(size, [2000, 1500]); // at most 2000 px
  // Even a small HEIC is converted (so it shows everywhere), unlike small JPEGs.
  const small = new File([heic('s')], 'IMG_0010.heic', { type: '' });
  assert.equal((await shrinkPhoto(small, { decode, encode })).type, 'image/jpeg');
  // Chrome can't decode HEIC: the original goes up, untouched.
  const kept = await shrinkPhoto(photo, { decode: async () => { throw new Error('unsupported'); }, encode });
  assert.equal(kept, photo);
  // A small JPEG isn't touched at all.
  let decoded = false;
  const jpeg = new File([new Uint8Array(1000)], 'a.jpg', { type: 'image/jpeg' });
  assert.equal(await shrinkPhoto(jpeg, { decode: async () => { decoded = true; return null; }, encode }), jpeg);
  assert.equal(decoded, false);
});
