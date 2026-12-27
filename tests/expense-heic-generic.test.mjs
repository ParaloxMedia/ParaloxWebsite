// iPhone photos that Google Drive labels with a generic type (application/octet-stream, or none),
// end to end: google-apps-script/ExpenseBills.gs on a synthetic in-memory Drive → the Hub's Drive
// check → the bill reader (fake Gemini). Synthetic bytes only: no real photos, files or credentials.
// The file's bytes decide what it is; a generic type only lets a .heic/.heif/.hif name through.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { onRequestPost as driveSync, MAX_TRIES } from '../functions/api/admin/expenses/drive-sync.js';
import { driveListable, listDriveBills } from '../functions/_lib/expenseDrive.js';

const KEY = 'k'.repeat(32);
const SCRIPT = readFileSync(new URL('../google-apps-script/ExpenseBills.gs', import.meta.url), 'utf8');
const iter = (list) => { let i = 0; return { hasNext: () => i < list.length, next: () => list[i++] }; };

/** ISO-BMFF ftyp box with these brands, padded like a real file's start. */
const ftyp = (major, compat) => {
  const all = [major, '\0\0\0\0', ...compat];
  const size = 8 + all.length * 4;
  const b = Buffer.alloc(size + 64);
  b.writeUInt32BE(size, 0); b.write('ftyp', 4, 'latin1');
  all.forEach((x, i) => b.write(x, 8 + i * 4, 'latin1'));
  b.write('meta', size + 4, 'latin1');
  return b;
};
const HEIC = ftyp('heic', ['mif1', 'heic']);
const HEIF = ftyp('mif1', ['miaf']);
const AVIF = ftyp('avif', ['mif1', 'miaf']);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
const JUNK = Buffer.from('this is not a photo at all, just text pretending to be one');

/** A tiny read-only DriveApp: one folder, files with a type, size and bytes. Every write throws. */
function makeDrive() {
  const files = [];
  let clock = Date.parse('2026-12-01T00:00:00Z');
  const root = { getId: () => 'FOLDER000001', getName: () => 'Bills', isTrashed: () => false, getFiles: () => iter(files), getFolders: () => iter([]) };
  const add = (name, mimeType, body, size = body.length) => {
    const f = {
      id: `FILE${String(files.length + 1).padStart(8, '0')}`, name, mimeType, body, size, created: new Date((clock += 60000)),
      getId() { return this.id; }, getName() { return this.name; }, getMimeType() { return this.mimeType; }, getSize() { return this.size; },
      isTrashed: () => false, getDateCreated() { return this.created; }, getParents: () => iter([root]),
      getBlob() { return { getBytes: () => [...this.body] }; },
      moveTo() { throw new Error('write'); }, setName() { throw new Error('write'); }, setTrashed() { throw new Error('write'); },
    };
    files.push(f);
    return f;
  };
  const DriveApp = { getFolderById: (id) => (id === root.getId() ? root : null), getFileById: (id) => { const f = files.find((x) => x.id === id); if (!f) throw new Error('No file'); return f; } };
  return { add, DriveApp, root };
}

function loadScript(drive) {
  const sandbox = {
    DriveApp: drive.DriveApp,
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => ({ KEY, FOLDER_ID: drive.root.getId() }[k] ?? null) }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ setMimeType: () => ({ text: s }) }) },
    Utilities: { base64Encode: (bytes) => Buffer.from(bytes).toString('base64') },
  };
  vm.createContext(sandbox);
  vm.runInContext(SCRIPT, sandbox);
  return (action, extra = {}) => JSON.parse(sandbox.doPost({ postData: { contents: JSON.stringify({ key: KEY, action, ...extra }) } }).text);
}

function makeD1() {
  const db = new DatabaseSync(':memory:');
  for (const f of readdirSync(new URL('../migrations', import.meta.url)).filter((x) => x.endsWith('.sql')).sort()) db.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));
  // D1 stores an ArrayBuffer as a BLOB; node:sqlite wants a Uint8Array. undefined is refused by both.
  const conv = (a) => a.map((v) => (v instanceof ArrayBuffer ? new Uint8Array(v) : v));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...conv(args)) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...conv(args)) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...conv(args)).changes) } }),
  });
  return { db, prepare: (sql) => stmt(sql), batch: async (l) => { for (const s of l) await s.run(); } };
}

const today = new Date().toISOString().slice(0, 10);
const READ = { kind: 'receipt', date: today, amount: 1500, currency: 'LKR', payee: 'Synthetic Cafe', title: 'Team lunch', reference: '', category: 'other', regularId: '', confidence: 'high', unclear: [] };

/** The Hub's Drive check wired to the script, with Gemini faked (reader on) and every call recorded. */
// Each reading is a distinct synthetic receipt (own amount) unless sameReceipt is set, so the
// existing possible-duplicate check (same amount, currency and date) is exercised on purpose only.
function hub(drive, { failGet = () => false, sameReceipt = false } = {}) {
  const call = loadScript(drive);
  const gemini = [];
  const fetchImpl = async (url, init) => {
    if (String(url).startsWith('https://script.google.com/')) {
      const { action, key, ...rest } = JSON.parse(init.body);
      if (action === 'get' && failGet(rest.id)) return new Response('upstream error', { status: 500 });
      return Response.json(call(action, rest));
    }
    const body = JSON.parse(init.body);
    gemini.push(body.contents[0].parts[0].inlineData.mimeType);
    const read = sameReceipt ? READ : { ...READ, amount: READ.amount + 100 * gemini.length, reference: `R-${gemini.length}` };
    return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(read) }] } }] });
  };
  const env = { DB: makeD1(), EXPENSE_DRIVE_URL: 'https://script.google.com/macros/s/TESTDEPLOYMENT123/exec', EXPENSE_DRIVE_KEY: KEY, GEMINI_API_KEY: 'test', EXPENSE_AI_FREE_TIER_OK: 'yes' };
  const run = async () => (await driveSync({ env, data: { admin: { email: 'finance@example.test', billing: true } } }, { fetchImpl })).json();
  return { env, run, gemini, call };
}
const outcomeOf = (out, name) => out.results.find((r) => r.name === name);

test('which Drive files are looked at: known types, or a generic type with a HEIC/HEIF name', () => {
  for (const [type, name, ok] of [
    ['image/heic', 'a.jpg', true], ['image/heif', 'a', true], ['image/heic-sequence', 'IMG_1.HEIC', true], ['image/heif-sequence', 'x', true],
    ['application/octet-stream', 'IMG_0001.HEIC', true], ['application/octet-stream', 'photo.heif', true], ['', 'IMG_0002.hif', true], ['binary/octet-stream', 'IMG.heic', true],
    ['application/octet-stream', 'IMG_0001.jpg', false], ['application/octet-stream', 'notes.txt', false], ['application/octet-stream', 'heic', false],
    ['image/gif', 'IMG.heic', false], ['application/zip', 'IMG.heic', false], ['text/plain', 'IMG.heic', false], ['video/quicktime', 'IMG.heic', false],
  ]) assert.equal(driveListable(type, name), ok, `${type || '(none)'} ${name}`);
});

test('generic-type HEIC and HEIF photos are listed by the script and the Hub, read as image/heic / image/heif', async () => {
  const d = makeDrive();
  d.add('IMG_0001.HEIC', 'application/octet-stream', HEIC);
  d.add('scan.heif', '', HEIF);
  d.add('IMG_0003.HEIC', 'image/heic-sequence', Buffer.concat([HEIC, Buffer.from('third photo')])); // distinct bytes: identical bytes are a separate, exact-duplicate check
  const h = hub(d);
  const listed = h.call('list');
  assert.deepEqual(listed.files.map((f) => f.name), ['IMG_0001.HEIC', 'scan.heif', 'IMG_0003.HEIC']);
  const out = await h.run();
  assert.equal(out.checked, 3);
  for (const n of ['IMG_0001.HEIC', 'scan.heif', 'IMG_0003.HEIC']) assert.equal(outcomeOf(out, n).outcome, 'created', n);
  assert.deepEqual(h.gemini, ['image/heic', 'image/heif', 'image/heic']); // the bytes decide, not Drive's label
  const files = h.env.DB.db.prepare('SELECT f.name, f.status, i.file_type FROM expense_drive_files f JOIN expense_inbox i ON i.id = f.inbox_id ORDER BY f.name').all();
  assert.deepEqual(files.map((r) => [r.name, r.status]), [['IMG_0001.HEIC', 'done'], ['IMG_0003.HEIC', 'done'], ['scan.heif', 'done']]);
});

test('a HEIC name on the wrong bytes: real JPEG is read as JPEG; junk and AVIF are refused once, not retried', async () => {
  const d = makeDrive();
  d.add('IMG_0010.HEIC', 'application/octet-stream', JPEG);
  d.add('IMG_0011.HEIC', 'application/octet-stream', JUNK);
  d.add('IMG_0012.heic', 'application/octet-stream', AVIF);
  const h = hub(d);
  const out = await h.run();
  assert.equal(outcomeOf(out, 'IMG_0010.HEIC').outcome, 'created');
  assert.deepEqual(h.gemini, ['image/jpeg']);
  for (const n of ['IMG_0011.HEIC', 'IMG_0012.heic']) {
    const r = outcomeOf(out, n);
    assert.equal(r.outcome, 'rejected', n); assert.match(r.error, /HEIC/);
  }
  const statuses = h.env.DB.db.prepare('SELECT name, status, attempts FROM expense_drive_files ORDER BY name').all().map((r) => [r.name, r.status, r.attempts]);
  assert.deepEqual(statuses, [['IMG_0010.HEIC', 'done', 0], ['IMG_0011.HEIC', 'rejected', 0], ['IMG_0012.heic', 'rejected', 0]]);
  const again = await h.run();
  assert.ok(!again.results.some((r) => r.name === 'IMG_0011.HEIC')); // settled: not read again
  assert.equal(h.gemini.length, 1);
});

test('other types are still left alone, whatever the name says', async () => {
  const d = makeDrive();
  d.add('notes.txt', 'application/octet-stream', JUNK);
  d.add('IMG_0020.heic', 'image/gif', HEIC);
  d.add('IMG_0021.heic', 'video/quicktime', HEIC);
  d.add('archive.heic.zip', 'application/zip', JUNK);
  const h = hub(d);
  assert.deepEqual(h.call('list').files, []);
  const out = await h.run();
  assert.equal(out.checked, 0); assert.deepEqual(out.results, []); assert.deepEqual(h.gemini, []);
});

test('the Hub filters too, even if an older script version lists more', async () => {
  const env = { EXPENSE_DRIVE_URL: 'https://script.google.com/macros/s/TESTDEPLOYMENT123/exec', EXPENSE_DRIVE_KEY: KEY };
  const f = (id, name, mimeType) => ({ id: `FILE${id}`.padEnd(12, '0'), name, mimeType, size: 10, folder: '', created: `2026-12-0${id}T00:00:00.000Z` });
  const listed = { ok: true, files: [f(1, 'IMG.HEIC', 'application/octet-stream'), f(2, 'IMG.heic', 'image/gif'), f(3, 'a.txt', 'application/octet-stream'), f(4, 'b.pdf', 'application/pdf')], more: false };
  const out = await listDriveBills(env, '', { fetchImpl: async () => Response.json(listed) });
  assert.deepEqual(out.files.map((x) => x.name), ['IMG.HEIC', 'b.pdf']);
});

test('size and retry checks still apply to generic-type photos', async () => {
  const d = makeDrive();
  const big = d.add('IMG_0030.HEIC', 'application/octet-stream', HEIC, 11 * 1024 * 1024);
  const flaky = d.add('IMG_0031.HEIC', 'application/octet-stream', HEIC);
  let fail = true;
  const h = hub(d, { failGet: (id) => id === flaky.id && fail });
  const first = await h.run();
  assert.match(outcomeOf(first, 'IMG_0030.HEIC').error, /Too large/);
  assert.equal(outcomeOf(first, 'IMG_0031.HEIC').outcome, 'error');
  assert.equal(h.env.DB.db.prepare('SELECT attempts FROM expense_drive_files WHERE file_id = ?').get(flaky.id).attempts, 1);
  assert.equal(h.env.DB.db.prepare('SELECT COUNT(*) n FROM expense_drive_files WHERE file_id = ?').get(big.id).n, 0); // never fetched
  fail = false;
  const second = await h.run();
  assert.equal(outcomeOf(second, 'IMG_0031.HEIC').outcome, 'created');
  assert.ok(MAX_TRIES >= 2);
});

test('the possible-duplicate check still holds: two photos of the same receipt → one expense, one review', async () => {
  const d = makeDrive();
  d.add('IMG_0020.HEIC', 'application/octet-stream', HEIC);
  d.add('IMG_0021.HEIC', 'application/octet-stream', Buffer.concat([HEIC, Buffer.from('another shot')]));
  const h = hub(d, { sameReceipt: true });
  const out = await h.run();
  assert.equal(outcomeOf(out, 'IMG_0020.HEIC').outcome, 'created');
  assert.equal(outcomeOf(out, 'IMG_0021.HEIC').outcome, 'review');
  const row = h.env.DB.db.prepare("SELECT i.issues FROM expense_drive_files f JOIN expense_inbox i ON i.id = f.inbox_id WHERE f.name = 'IMG_0021.HEIC'").get();
  assert.deepEqual(JSON.parse(row.issues), ['possible_duplicate']);
  assert.equal(h.env.DB.db.prepare('SELECT COUNT(*) n FROM expenses').get().n, 1);
});
