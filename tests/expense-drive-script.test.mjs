// google-apps-script/ExpenseBills.gs, run in a sandbox against a synthetic in-memory Drive
// (no Google APIs, no real files, no credentials), plus the Hub's Drive check over the same fake
// folder. The fake Drive throws on every write, and each test checks the folder is unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { onRequestPost as driveSync, PER_RUN, MAX_TRIES } from '../functions/api/admin/expenses/drive-sync.js';
import { ingestBill } from '../functions/_lib/expenseInbox.js';

const KEY = 'k'.repeat(32);
const SCRIPT = readFileSync(new URL('../google-apps-script/ExpenseBills.gs', import.meta.url), 'utf8');
const iter = (list) => { let i = 0; return { hasNext: () => i < list.length, next: () => list[i++] }; };
const WRITES = ['moveTo', 'createFolder', 'createFile', 'setName', 'setTrashed', 'setContent', 'makeCopy', 'addFile', 'removeFile',
  'addFolder', 'removeFolder', 'setDescription', 'setSharing', 'setOwner', 'addEditor', 'addViewer', 'setStarred', 'deleteFile'];

/** A tiny DriveApp: folders and files with parents, enough for the script. Every write throws. */
function makeDrive() {
  const folders = new Map(), files = new Map();
  let n = 0, clock = Date.parse('2026-01-01T00:00:00Z');
  const writes = [];
  const readOnly = (obj) => { for (const m of WRITES) obj[m] = () => { writes.push(m); throw new Error(`Drive write attempted: ${m}`); }; return obj; };
  const folder = (name, parent = null, extra = {}) => {
    const f = readOnly({
      id: `FOLDER${String(++n).padStart(6, '0')}`, name, parent, trashed: false, ...extra,
      getId() { return this.id; }, getName() { return this.name; }, isTrashed() { return this.trashed; },
      getFiles() { return iter([...files.values()].filter((x) => x.parent === this)); },
      getFolders() { return iter([...folders.values()].filter((x) => x.parent === this)); },
      getFoldersByName(nm) { return iter([...folders.values()].filter((x) => x.parent === this && x.name === nm)); },
    });
    folders.set(f.id, f);
    return f;
  };
  const file = (name, parent, { mimeType = 'application/pdf', size = 100, trashed = false, body = `%PDF-1.4 synthetic ${name}`, created } = {}) => {
    const f = readOnly({
      id: `FILE${String(++n).padStart(8, '0')}`, name, parent, mimeType, size, trashed, body,
      created: created ? new Date(created) : new Date((clock += 60000)),
      getId() { return this.id; }, getName() { return this.name; }, getMimeType() { return this.mimeType; }, getSize() { return this.size; }, isTrashed() { return this.trashed; },
      getDateCreated() { return new Date(this.created); },
      getParents() { return iter([this.parent]); },
      getBlob() { return { getBytes: () => [...Buffer.from(this.body)] }; },
    });
    files.set(f.id, f);
    return f;
  };
  const DriveApp = readOnly({
    getFolderById: (id) => folders.get(id),
    getFileById: (id) => { const f = files.get(id); if (!f) throw new Error('No file'); return f; },
  });
  /** Everything a write could change, to compare before and after. */
  const snapshot = () => JSON.stringify([...folders.values(), ...files.values()].map((x) => [x.id, x.name, x.parent?.id ?? null, x.trashed, x.body ?? null, x.size ?? null]));
  return { folder, file, files, folders, DriveApp, writes, snapshot };
}

/** Loads the .gs file into a sandbox with the fake services; returns call(action, extra). */
function loadScript(drive, rootId) {
  const sandbox = {
    DriveApp: drive.DriveApp,
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => ({ KEY, FOLDER_ID: rootId }[k] ?? null) }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ setMimeType: () => ({ text: s }) }) },
    Utilities: { base64Encode: (bytes) => Buffer.from(bytes).toString('base64') },
  };
  vm.createContext(sandbox);
  vm.runInContext(SCRIPT, sandbox);
  return (action, extra = {}, key = KEY) => JSON.parse(sandbox.doPost({ postData: { contents: JSON.stringify({ key, action, ...extra }) } }).text);
}

function bills() {
  const d = makeDrive();
  const root = d.folder('Bills');
  const dec = d.folder('2026-12 December', root);
  const nov = d.folder('2026-11 November', root);
  const decDone = d.folder('Processed', dec);
  const rootDone = d.folder('Processed', root);
  const deep = d.folder('Receipts', dec);
  const trashedMonth = d.folder('2026-10 October', root, { trashed: true });
  const f = {
    top: d.file('loose-bill.pdf', root),
    dec1: d.file('slip-dec.jpg', dec, { mimeType: 'image/jpeg' }),
    nov1: d.file('rent-nov.pdf', nov),
    old: d.file('already.pdf', decDone),
    oldTop: d.file('already-top.pdf', rootDone),
    deep1: d.file('too-deep.pdf', deep),
    txt: d.file('notes.txt', dec, { mimeType: 'text/plain' }),
    bin: d.file('trashed.pdf', nov, { trashed: true }),
    big: d.file('scan.pdf', nov, { size: 11 * 1024 * 1024 }),
    oct: d.file('in-trashed-month.pdf', trashedMonth),
  };
  const outside = d.folder('Private');
  f.outside = d.file('private.pdf', outside);
  return { d, root, dec, nov, decDone, rootDone, deep, f };
}

/* ---------- The script on its own ---------- */

test('the manifest asks only for read-only Drive access', () => {
  const manifest = JSON.parse(readFileSync(new URL('../google-apps-script/ExpenseBills.appsscript.json', import.meta.url), 'utf8'));
  assert.deepEqual(manifest.oauthScopes, ['https://www.googleapis.com/auth/drive.readonly']);
  assert.equal(manifest.webapp.executeAs, 'USER_DEPLOYING');
});

test('the script contains no Drive write calls and no other Google services', () => {
  const code = SCRIPT.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  for (const m of WRITES) assert.ok(!new RegExp(`\\.${m}\\s*\\(`).test(code), m);
  for (const svc of ['UrlFetchApp', 'Drive.Files', 'GmailApp', 'SpreadsheetApp', 'DocumentApp', 'MailApp']) assert.ok(!code.includes(svc), svc);
});

test('lists the top folder and one level of month folders in a fixed order, skipping Processed, deeper folders and non-bills', () => {
  const { d, root, f } = bills();
  const call = loadScript(d, root.id);
  const before = d.snapshot();
  const out = call('list');
  assert.equal(out.ok, true);
  assert.equal(out.more, false);
  const byName = Object.fromEntries(out.files.map((x) => [x.name, x.folder]));
  assert.deepEqual(Object.keys(byName).sort(), ['loose-bill.pdf', 'rent-nov.pdf', 'scan.pdf', 'slip-dec.jpg']);
  assert.equal(byName['loose-bill.pdf'], '');
  assert.equal(byName['slip-dec.jpg'], '2026-12 December');
  assert.equal(byName['rent-nov.pdf'], '2026-11 November');
  assert.equal(out.files.find((x) => x.name === 'scan.pdf').size, 11 * 1024 * 1024); // listed; the Hub refuses it by size
  assert.ok(!out.files.some((x) => x.id === f.old.id || x.id === f.deep1.id || x.id === f.oct.id));
  const keys = out.files.map((x) => x.key);
  assert.deepEqual(keys, [...keys].sort());
  assert.ok(out.files.every((x) => x.key === `${x.created}|${x.id}`));
  assert.equal(d.snapshot(), before);
});

test('get works for month files; refuses Processed, deeper, outside, trashed, oversized and bad ids', () => {
  const { d, root, f } = bills();
  const call = loadScript(d, root.id);
  const got = call('get', { id: f.dec1.id });
  assert.equal(got.ok, true);
  assert.match(Buffer.from(got.data, 'base64').toString(), /synthetic slip-dec\.jpg/);
  for (const x of [f.old, f.deep1, f.outside, f.oct, f.bin]) assert.equal(call('get', { id: x.id }).error, 'Not found', x.name);
  assert.equal(call('get', { id: f.big.id }).error, 'Too large');
  assert.equal(call('get', { id: '../etc' }).error, 'Not found');
  assert.equal(call('get', { id: 'FILE99999999' }).error, 'Not found');
});

test('there is no way to move, rename or delete: other actions are refused and Drive is untouched', () => {
  const { d, root, f } = bills();
  const call = loadScript(d, root.id);
  const before = d.snapshot();
  for (const action of ['done', 'move', 'rename', 'delete', 'trash', 'create', 'upload']) assert.equal(call(action, { id: f.dec1.id, name: 'x' }).error, 'Unknown action', action);
  call('list'); call('get', { id: f.dec1.id }); call('get', { id: f.big.id });
  assert.deepEqual(d.writes, []);
  assert.equal(d.snapshot(), before);
});

test('wrong or short key is refused', () => {
  const { d, root } = bills();
  const call = loadScript(d, root.id);
  assert.equal(call('list', {}, 'wrong-key-wrong-key-wrong-key').error, 'Not allowed');
  assert.equal(call('list', {}, '').error, 'Not allowed');
});

test('pages of 100 with a cursor reach every file across months exactly once', () => {
  const d = makeDrive();
  const root = d.folder('Bills');
  for (let m = 1; m <= 3; m++) {
    const month = d.folder(`2026-0${m}`, root);
    for (let i = 0; i < 85; i++) d.file(`b${m}-${i}.pdf`, month);
  }
  const call = loadScript(d, root.id);
  const seen = [];
  let after = '', pages = 0, out;
  do { out = call('list', { after }); pages++; assert.ok(out.files.length <= 100); seen.push(...out.files.map((x) => x.id)); after = out.files.at(-1)?.key || after; } while (out.more);
  assert.equal(pages, 3);
  assert.equal(seen.length, 255);
  assert.equal(new Set(seen).size, 255);
  assert.equal(out.total, 255);
  assert.equal(call('list', { after: 'not a cursor' }).error, 'Bad cursor');
});

test('a folder past the scan limit says so instead of silently skipping files', () => {
  const d = makeDrive();
  const root = d.folder('Bills');
  for (let i = 0; i < 5001; i++) d.file(`b${i}.pdf`, root);
  assert.equal(loadScript(d, root.id)('list').error, 'Too many files');
});

/* ---------- The Hub over the same fake folder ---------- */

function makeD1() {
  const db = new DatabaseSync(':memory:');
  for (const f of readdirSync(new URL('../migrations', import.meta.url)).filter((x) => x.endsWith('.sql')).sort()) db.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));
  const conv = (a) => a.map((v) => (v === undefined ? null : v instanceof ArrayBuffer ? new Uint8Array(v) : v));
  const d1 = { db, failBatch: 0, failSql: null };
  const guard = (sql) => { if (d1.failSql && d1.failSql.test(sql)) { d1.failSql = null; throw new Error('simulated outage'); } };
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => { guard(sql); return db.prepare(sql).get(...conv(args)) ?? null; },
    all: async () => { guard(sql); return { results: db.prepare(sql).all(...conv(args)) }; },
    run: async () => { guard(sql); return { meta: { changes: Number(db.prepare(sql).run(...conv(args)).changes) } }; },
    runSync: () => db.prepare(sql).run(...conv(args)),
  });
  d1.prepare = (sql) => stmt(sql);
  d1.batch = async (list) => {
    if (d1.failBatch > 0) { d1.failBatch--; throw new Error('simulated outage'); }
    db.exec('BEGIN'); try { for (const s of list) s.runSync(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
  };
  return d1;
}

/** The Hub's fetch, wired to the sandboxed script. `failGet(id)` can make a download fail. */
function hub(d, root, { failGet = () => false } = {}) {
  const call = loadScript(d, root.id);
  const calls = [];
  const fetchImpl = async (url, init) => {
    if (!String(url).startsWith('https://script.google.com/')) throw new Error('No AI in this test'); // reader off: never reached
    const { key, action, ...rest } = JSON.parse(init.body);
    calls.push(action);
    if (action === 'get' && failGet(rest.id)) return new Response('upstream error', { status: 500 });
    return Response.json(call(action, rest, key));
  };
  const env = { DB: makeD1(), EXPENSE_DRIVE_URL: 'https://script.google.com/macros/s/TESTDEPLOYMENT123/exec', EXPENSE_DRIVE_KEY: KEY };
  const admin = { email: 'finance@example.test', billing: true };
  const run = async () => (await driveSync({ env, data: { admin } }, { fetchImpl })).json();
  return { env, run, calls, fetchImpl, admin };
}
const n = (env, sql) => env.DB.db.prepare(sql).get().n;

test('Hub: reads month subfolders, keeps the month in the name, copies bills in, leaves Drive untouched, never twice', async () => {
  const { d, root, nov, f } = bills();
  // Same bytes in two months: the second is caught by its fingerprint.
  const copy = d.file('slip-dec-copy.jpg', nov, { mimeType: 'image/jpeg', body: f.dec1.body });
  const before = d.snapshot();
  const { env, run, calls } = hub(d, root);

  const first = await run();
  assert.equal(first.checked, 5); // loose, Dec slip, Nov rent, big scan, copy
  assert.equal(first.results.length, 5); // 4 read (within PER_RUN) + the oversized one reported
  assert.ok(PER_RUN >= 4);
  assert.equal(first.remaining, 0);
  assert.equal(first.more, false);
  const byName = Object.fromEntries(first.results.map((r) => [r.name, r.outcome]));
  assert.equal(byName['2026-12 December / slip-dec.jpg'], 'review'); // reader off → review, nothing invented
  assert.equal(byName['2026-11 November / slip-dec-copy.jpg'], 'duplicate');
  assert.equal(byName['2026-11 November / scan.pdf'], 'rejected');
  assert.equal(byName['loose-bill.pdf'], 'review');
  // Drive is exactly as it was; the Hub only listed and downloaded.
  assert.equal(d.snapshot(), before);
  assert.deepEqual(d.writes, []);
  assert.deepEqual([...new Set(calls)].sort(), ['get', 'list']);
  assert.equal(copy.parent, nov);
  // The bill's bytes now live in the Hub.
  assert.ok(n(env, 'SELECT COUNT(*) n FROM invoice_files') >= 3);
  assert.equal(n(env, "SELECT COUNT(*) n FROM expense_inbox WHERE file_key IS NOT NULL"), 3);
  const names = env.DB.db.prepare('SELECT source_name FROM expense_inbox ORDER BY source_name').all().map((r) => r.source_name);
  assert.ok(names.includes('2026-12 December / slip-dec.jpg'));
  // Second run: the copy isn't downloaded again; only the oversized file is reported again.
  const gets = calls.filter((c) => c === 'get').length;
  const second = await run();
  assert.deepEqual(second.results.map((r) => r.outcome), ['rejected']);
  assert.equal(calls.filter((c) => c === 'get').length, gets);
  assert.equal(n(env, 'SELECT COUNT(*) n FROM expense_inbox'), 3);
  assert.equal(d.snapshot(), before);
});

test('Hub: oversized files do not use up the per-check slots', async () => {
  const d = makeDrive();
  const root = d.folder('Bills'), month = d.folder('2026-12', root);
  for (let i = 0; i < 6; i++) d.file(`huge-${i}.pdf`, month, { size: 20 * 1024 * 1024 });
  for (let i = 0; i < 7; i++) d.file(`ok-${i}.pdf`, month);
  const { run } = hub(d, root);
  const out = await run();
  assert.equal(out.results.filter((r) => r.outcome === 'rejected').length, 6);
  assert.equal(out.results.filter((r) => r.outcome === 'review').length, PER_RUN);
  assert.equal(out.remaining, 7 - PER_RUN);
});

test('Hub: repeated checks work through 230 files (more than one page) five at a time, each exactly once', async () => {
  const d = makeDrive();
  const root = d.folder('Bills');
  for (let m = 1; m <= 4; m++) { const month = d.folder(`2026-0${m}`, root); for (let i = 0; i < 55; i++) d.file(`m${m}-${i}.pdf`, month); }
  for (let i = 0; i < 10; i++) d.file(`loose-${i}.pdf`, root);
  const before = d.snapshot();
  const { env, run } = hub(d, root);
  const per = [];
  for (let c = 0; c < 46; c++) per.push((await run()).results.filter((r) => r.outcome === 'review').length);
  assert.ok(per.every((x) => x === PER_RUN), per.join(','));
  assert.equal(n(env, 'SELECT COUNT(*) n FROM expense_inbox'), 230);
  assert.equal(n(env, "SELECT COUNT(DISTINCT source_ref) n FROM expense_inbox WHERE source = 'drive'"), 230);
  const last = await run();
  assert.equal(last.results.length, 0);
  assert.equal(last.more, false);
  assert.equal(d.snapshot(), before);
});

test('Hub: past 1,000 handled files (more than one check can look through) new bills are still reached', async () => {
  const d = makeDrive();
  const root = d.folder('Bills');
  const all = [];
  for (let m = 1; m <= 12; m++) { const month = d.folder(`2025-${String(m).padStart(2, '0')}`, root); for (let i = 0; i < 100; i++) all.push(d.file(`m${m}-${i}.pdf`, month)); }
  const { env, run } = hub(d, root);
  // The first 1,150 (in date order) were handled long ago.
  const ins = env.DB.db.prepare("INSERT INTO expense_drive_files (file_id, status, name, first_seen, updated_at) VALUES (?, 'done', 'x', 'x', 'x')");
  for (const f of all.slice(0, 1150)) ins.run(f.id);
  const first = await run();
  assert.equal(first.results.length, 0);
  assert.equal(first.more, true); // looked at 10 pages, not done yet
  const second = await run();
  assert.equal(second.results.filter((r) => r.outcome === 'review').length, PER_RUN);
  for (let c = 0; c < 12; c++) await run();
  assert.equal(n(env, 'SELECT COUNT(*) n FROM expense_inbox'), 50);
});

test('Hub: new bills are found wherever they land in the order, including old files added later', async () => {
  const d = makeDrive();
  const root = d.folder('Bills'), month = d.folder('2026-12', root);
  for (let i = 0; i < 120; i++) d.file(`a-${i}.pdf`, month);
  const { env, run } = hub(d, root);
  for (let c = 0; c < 6; c++) await run(); // 30 read; the scan sits part way through
  d.file('dropped-in-late-but-old.pdf', month, { created: '2020-05-01T00:00:00Z' }); // sorts before the cursor
  d.file('brand-new.pdf', month, { created: '2027-01-01T00:00:00Z' });
  for (let c = 0; c < 30 && n(env, 'SELECT COUNT(*) n FROM expense_inbox') < 122; c++) await run();
  const names = env.DB.db.prepare('SELECT source_name FROM expense_inbox').all().map((r) => r.source_name);
  assert.equal(names.length, 122);
  assert.ok(names.includes('2026-12 / dropped-in-late-but-old.pdf') && names.includes('2026-12 / brand-new.pdf'));
});

test('Hub: a file that fails is retried later without holding up the others, and counted once', async () => {
  const d = makeDrive();
  const root = d.folder('Bills'), month = d.folder('2026-12', root);
  const flaky = d.file('flaky.pdf', month);
  const broken = d.file('broken.pdf', month);
  for (let i = 0; i < 12; i++) d.file(`ok-${i}.pdf`, month);
  let flakyFails = 2;
  const { env, run } = hub(d, root, { failGet: (id) => id === broken.id || (id === flaky.id && flakyFails-- > 0) });

  const one = await run();
  assert.equal(one.results.filter((r) => r.outcome === 'error').length, 2);
  assert.equal(one.results.filter((r) => r.outcome === 'review').length, 3);
  const two = await run(); // flaky and broken retried first, then new files fill the rest
  assert.equal(two.results.filter((r) => r.outcome === 'review').length, 3);
  const three = await run(); // flaky gets through; broken has used its tries
  assert.ok(three.results.some((r) => r.name === '2026-12 / flaky.pdf' && r.outcome === 'review'));
  assert.ok(three.results.some((r) => r.name === '2026-12 / broken.pdf' && /after 3 tries/.test(r.error)));
  for (let c = 0; c < 5; c++) await run();
  assert.equal(n(env, 'SELECT COUNT(*) n FROM expense_inbox'), 13); // all but broken, each once
  assert.equal(env.DB.db.prepare('SELECT status, attempts FROM expense_drive_files WHERE file_id = ?').get(broken.id).status, 'failed');
  assert.equal(MAX_TRIES, 3);
  // broken is still reported (not silently dropped) whenever the scan passes it, without a download.
  assert.ok((await run()).results.some((r) => r.name === '2026-12 / broken.pdf' && r.outcome === 'error'));
});

test('Hub: a check cut off part way (store fails, or the cursor save fails) loses nothing and duplicates nothing', async () => {
  const d = makeDrive();
  const root = d.folder('Bills'), month = d.folder('2026-12', root);
  for (let i = 0; i < 8; i++) d.file(`ok-${i}.pdf`, month);
  const { env, run } = hub(d, root);

  // Saving the first bill's copy fails after its inbox row was claimed.
  env.DB.failBatch = 1;
  const one = await run();
  assert.equal(one.results.filter((r) => r.outcome === 'error').length, 1);
  const stuck = env.DB.db.prepare("SELECT * FROM expense_inbox WHERE status = 'processing'").get();
  assert.ok(stuck);
  // Next check straight away: still in flight inside ingestion; it doesn't burn a try.
  await run();
  assert.equal(env.DB.db.prepare('SELECT attempts FROM expense_drive_files WHERE file_id = ?').get(stuck.source_ref).attempts, 1);
  // A few minutes later the cut-off try is freed and the bill is finished.
  env.DB.db.prepare("UPDATE expense_inbox SET updated_at = '2000-01-01T00:00:00.000Z' WHERE id = ?").run(stuck.id);
  await run();
  assert.equal(env.DB.db.prepare('SELECT status FROM expense_inbox WHERE id = ?').get(stuck.id).status, 'review');

  // The cursor save fails at the very end: the request errors, the next check carries on correctly.
  d.file('late.pdf', month);
  env.DB.failSql = /INSERT INTO settings/;
  await assert.rejects(run());
  for (let c = 0; c < 3; c++) await run();
  assert.equal(n(env, 'SELECT COUNT(*) n FROM expense_inbox'), 9);
  assert.equal(n(env, "SELECT COUNT(DISTINCT source_ref) n FROM expense_inbox"), 9);
  assert.equal(n(env, "SELECT COUNT(*) n FROM expense_inbox WHERE status NOT IN ('review', 'created')"), 0);
});

test('Hub: two checks at once read each bill once', async () => {
  const d = makeDrive();
  const root = d.folder('Bills'), month = d.folder('2026-12', root);
  for (let i = 0; i < 6; i++) d.file(`ok-${i}.pdf`, month);
  const { env, run } = hub(d, root);
  await Promise.all([run(), run()]);
  for (let c = 0; c < 3; c++) await run();
  assert.equal(n(env, 'SELECT COUNT(*) n FROM expense_inbox'), 6);
  assert.equal(n(env, "SELECT COUNT(*) n FROM expense_inbox WHERE status <> 'review'"), 0);
});

test('Hub: bills from before this change (moved to Processed by the old script) are not read again', async () => {
  const { d, root, f } = bills();
  const { env, run } = hub(d, root);
  // An inbox row the old version made for the December slip.
  env.DB.db.prepare("INSERT INTO expense_inbox (id, created_at, created_by, updated_at, source, source_ref, source_name, file_hash, status) VALUES ('old1', 'x', 'a@b', 'x', 'drive', ?, 'slip', 'hash-old', 'review')").run(f.dec1.id);
  const out = await run();
  assert.ok(!out.results.some((r) => r.name.includes('slip-dec.jpg')));
});

test('ingestion: a bill whose tries were all cut off goes to Review with its copy, never stays stuck', async () => {
  const env = { DB: makeD1() };
  const bytes = new TextEncoder().encode('%PDF-1.4 synthetic stuck bill');
  env.DB.failBatch = 1;
  await assert.rejects(ingestBill(env, { bytes, name: 'stuck.pdf', source: 'drive', sourceRef: 'FILE00000042', by: 'f@example.test' }));
  env.DB.db.prepare("UPDATE expense_inbox SET attempts = 3, updated_at = '2000-01-01T00:00:00.000Z'").run();
  const r = await ingestBill(env, { bytes, name: 'stuck.pdf', source: 'drive', sourceRef: 'FILE00000042', by: 'f@example.test' });
  assert.equal(r.outcome, 'review');
  assert.deepEqual(r.item.issues, ['reader_failed']);
  const row = env.DB.db.prepare('SELECT status, file_key FROM expense_inbox').get();
  assert.equal(row.status, 'review');
  assert.ok(row.file_key);
  assert.equal(n(env, 'SELECT COUNT(*) n FROM expenses'), 0);
});
