// google-apps-script/ExpenseBills.gs, run in a sandbox against a synthetic in-memory Drive
// (no Google APIs, no real files), plus the Hub's Drive check over the same fake folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const KEY = 'k'.repeat(32);
const iter = (list) => { let i = 0; return { hasNext: () => i < list.length, next: () => list[i++] }; };

/** A tiny DriveApp: folders and files with parents, enough for the script. */
function makeDrive() {
  const folders = new Map(), files = new Map();
  let n = 0;
  const folder = (name, parent = null, extra = {}) => {
    const f = {
      id: `FOLDER${String(++n).padStart(6, '0')}`, name, parent, trashed: false, ...extra,
      getId() { return this.id; }, getName() { return this.name; }, isTrashed() { return this.trashed; },
      getFiles() { return iter([...files.values()].filter((x) => x.parent === this)); },
      getFolders() { return iter([...folders.values()].filter((x) => x.parent === this)); },
      getFoldersByName(nm) { return iter([...folders.values()].filter((x) => x.parent === this && x.name === nm)); },
      createFolder(nm) { return folder(nm, this); },
    };
    folders.set(f.id, f);
    return f;
  };
  const file = (name, parent, { mimeType = 'application/pdf', size = 100, trashed = false, body = `%PDF-1.4 synthetic ${name}` } = {}) => {
    const f = {
      id: `FILE${String(++n).padStart(8, '0')}`, name, parent, mimeType, size, trashed, body,
      getId() { return this.id; }, getName() { return this.name; }, getMimeType() { return this.mimeType; }, getSize() { return this.size; }, isTrashed() { return this.trashed; },
      getParents() { return iter([this.parent]); },
      getBlob() { return { getBytes: () => [...Buffer.from(this.body)] }; },
      moveTo(to) { this.parent = to; },
    };
    files.set(f.id, f);
    return f;
  };
  const DriveApp = {
    getFolderById: (id) => folders.get(id),
    getFileById: (id) => { const f = files.get(id); if (!f) throw new Error('No file'); return f; },
  };
  return { folder, file, files, folders, DriveApp };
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
  vm.runInContext(readFileSync(new URL('../google-apps-script/ExpenseBills.gs', import.meta.url), 'utf8'), sandbox);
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

test('lists the top folder and one level of month folders, skipping Processed, deeper folders and non-bills', () => {
  const { d, root, f } = bills();
  const call = loadScript(d, root.id);
  const out = call('list');
  assert.equal(out.ok, true);
  const byName = Object.fromEntries(out.files.map((x) => [x.name, x.folder]));
  assert.deepEqual(Object.keys(byName).sort(), ['loose-bill.pdf', 'rent-nov.pdf', 'scan.pdf', 'slip-dec.jpg']);
  assert.equal(byName['loose-bill.pdf'], '');
  assert.equal(byName['slip-dec.jpg'], '2026-12 December');
  assert.equal(byName['rent-nov.pdf'], '2026-11 November');
  assert.equal(out.files.find((x) => x.name === 'scan.pdf').size, 11 * 1024 * 1024); // listed; the Hub refuses it by size
  assert.ok(!out.files.some((x) => x.id === f.old.id || x.id === f.deep1.id || x.id === f.oct.id));
});

test('done moves a bill into Processed inside the month it came from', () => {
  const { d, root, dec, nov, decDone, rootDone, f } = bills();
  const call = loadScript(d, root.id);
  assert.equal(call('done', { id: f.dec1.id }).ok, true);
  assert.equal(f.dec1.parent, decDone); // existing month Processed reused
  assert.equal(call('done', { id: f.nov1.id }).ok, true);
  assert.equal(f.nov1.parent.name, 'Processed'); // created inside November
  assert.equal(f.nov1.parent.parent, nov);
  assert.equal(call('done', { id: f.top.id }).ok, true);
  assert.equal(f.top.parent, rootDone);
  // Processed files are no longer listed, and can't be fetched or moved again.
  const names = call('list').files.map((x) => x.name);
  assert.ok(!names.includes('slip-dec.jpg') && !names.includes('rent-nov.pdf') && !names.includes('loose-bill.pdf'));
  assert.equal(call('get', { id: f.dec1.id }).ok, false);
  assert.equal(call('done', { id: f.dec1.id }).ok, false);
  assert.equal(dec.getFoldersByName('Processed').hasNext(), true);
});

test('get works for month files; refuses Processed, deeper, outside, oversized and bad ids', () => {
  const { d, root, f } = bills();
  const call = loadScript(d, root.id);
  const got = call('get', { id: f.dec1.id });
  assert.equal(got.ok, true);
  assert.match(Buffer.from(got.data, 'base64').toString(), /synthetic slip-dec\.jpg/);
  for (const x of [f.old, f.deep1, f.outside, f.oct]) assert.equal(call('get', { id: x.id }).error, 'Not found', x.name);
  assert.equal(call('get', { id: f.big.id }).error, 'Too large');
  assert.equal(call('get', { id: '../etc' }).error, 'Not found');
  assert.equal(call('get', { id: 'FILE99999999' }).error, 'Not found');
});

test('wrong or short key is refused', () => {
  const { d, root } = bills();
  const call = loadScript(d, root.id);
  assert.equal(call('list', {}, 'wrong-key-wrong-key-wrong-key').error, 'Not allowed');
  assert.equal(call('list', {}, '').error, 'Not allowed');
});

test('the list stops at 100 files across months', () => {
  const d = makeDrive();
  const root = d.folder('Bills');
  for (let m = 1; m <= 3; m++) {
    const month = d.folder(`2026-0${m}`, root);
    for (let i = 0; i < 40; i++) d.file(`b${m}-${i}.pdf`, month);
  }
  assert.equal(loadScript(d, root.id)('list').files.length, 100);
});

/* ---------- The Hub over the same fake folder ---------- */
import { DatabaseSync } from 'node:sqlite';
import { readdirSync } from 'node:fs';
import { onRequestPost as driveSync, PER_RUN } from '../functions/api/admin/expenses/drive-sync.js';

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
  return { db, prepare: (sql) => stmt(sql), batch: async (list) => { db.exec('BEGIN'); try { for (const s of list) s.runSync(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } } };
}

test('Hub: reads month subfolders, keeps the month in the name, moves into month Processed, never twice', async () => {
  const { d, root, dec, nov, f } = bills();
  // Same bytes in two months: the second is caught by its fingerprint.
  const copy = d.file('slip-dec-copy.jpg', nov, { mimeType: 'image/jpeg', body: f.dec1.body });
  const call = loadScript(d, root.id);
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    if (String(url).startsWith('https://script.google.com/')) { const { key, action, ...rest } = body; return Response.json(call(action, rest, key)); }
    throw new Error('No AI in this test'); // reader off below: never reached
  };
  const env = { DB: makeD1(), EXPENSE_DRIVE_URL: 'https://script.google.com/macros/s/TESTDEPLOYMENT123/exec', EXPENSE_DRIVE_KEY: KEY };
  const admin = { email: 'finance@example.test', billing: true };
  const run = async () => (await driveSync({ env, data: { admin } }, { fetchImpl })).json();

  const first = await run();
  assert.equal(first.checked, 5); // loose, Dec slip, Nov rent, big scan, copy
  assert.equal(first.results.length, 5); // 4 read (within PER_RUN) + the oversized one reported
  assert.ok(PER_RUN >= 4);
  assert.equal(first.remaining, 0);
  const byName = Object.fromEntries(first.results.map((r) => [r.name, r.outcome]));
  assert.equal(byName['2026-12 December / slip-dec.jpg'], 'review'); // reader off → review, nothing invented
  assert.equal(byName['2026-11 November / slip-dec-copy.jpg'], 'duplicate');
  assert.equal(byName['2026-11 November / scan.pdf'], 'rejected');
  assert.equal(byName['loose-bill.pdf'], 'review');
  // Month organisation kept in Drive.
  assert.equal(f.dec1.parent.name, 'Processed'); assert.equal(f.dec1.parent.parent, dec);
  assert.equal(copy.parent.name, 'Processed'); assert.equal(copy.parent.parent, nov);
  assert.equal(f.big.parent, nov); // too large: left where it was
  // The inbox keeps the month in the source name.
  const names = env.DB.db.prepare('SELECT source_name FROM expense_inbox ORDER BY source_name').all().map((r) => r.source_name);
  assert.ok(names.includes('2026-12 December / slip-dec.jpg'));
  // Second run: nothing new except the oversized file, which stays rejected.
  const second = await run();
  assert.deepEqual(second.results.map((r) => r.outcome), ['rejected']);
  assert.equal(env.DB.db.prepare('SELECT COUNT(*) n FROM expense_inbox').get().n, 3);
});

test('Hub: oversized files do not use up the per-check slots', async () => {
  const d = makeDrive();
  const root = d.folder('Bills'), month = d.folder('2026-12', root);
  for (let i = 0; i < 6; i++) d.file(`huge-${i}.pdf`, month, { size: 20 * 1024 * 1024 });
  for (let i = 0; i < 7; i++) d.file(`ok-${i}.pdf`, month);
  const call = loadScript(d, root.id);
  const fetchImpl = async (url, init) => { const { key, action, ...rest } = JSON.parse(init.body); return Response.json(call(action, rest, key)); };
  const env = { DB: makeD1(), EXPENSE_DRIVE_URL: 'https://script.google.com/macros/s/TESTDEPLOYMENT123/exec', EXPENSE_DRIVE_KEY: KEY };
  const out = await (await driveSync({ env, data: { admin: { email: 'f@example.test', billing: true } } }, { fetchImpl })).json();
  assert.equal(out.results.filter((r) => r.outcome === 'rejected').length, 6);
  assert.equal(out.results.filter((r) => r.outcome === 'review').length, PER_RUN);
  assert.equal(out.remaining, 7 - PER_RUN);
});
