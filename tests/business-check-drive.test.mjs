// Business Check → one Google Drive folder per check (like career Applications), and how Hub shows it.
// Runs google-apps-script/BusinessChecksDrive.gs on a synthetic in-memory Drive (every delete, trash,
// move, rename or share throws), wired to the real report endpoint, the Hub endpoints and the Hub
// components. Synthetic data only: no real Drive, folders, credentials or business data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { onRequestPost as report, resetLimits } from '../functions/api/business-check/report.js';
import { onRequestPost as retry } from '../functions/api/admin/business-checks/[id]/drive.js';
import { onRequestGet as listGet } from '../functions/api/admin/business-checks/index.js';
import { onRequestGet as oneGet } from '../functions/api/admin/business-checks/[id].js';
import { makeDriveFolder, reportFileText, shapeCheck } from '../functions/_lib/businessChecks.js';
import { questionsFor } from '../src/data/leadgen.js';

const SCRIPT = readFileSync(new URL('../google-apps-script/BusinessChecksDrive.gs', import.meta.url), 'utf8');
const SECRET = 'd'.repeat(32);
const PARENT = 'PARENTFOLDER0001';
const DRIVE_ENV = { BC_DRIVE_URL: 'https://script.google.com/macros/s/AKfyDRIVE_test-1/exec', BC_DRIVE_SECRET: SECRET };
const iter = (list) => { let i = 0; return { hasNext: () => i < list.length, next: () => list[i++] }; };
const nope = () => { throw new Error('write not allowed in this test Drive'); };

/** A small in-memory Drive. hooks.failMarkOnce: the next new folder's first marker write throws. */
function makeDrive() {
  const folders = new Map(), files = new Map();
  let n = 0;
  const hooks = { failMarkOnce: false };
  const folder = (id, name, parentId) => {
    const f = {
      id, name, parentId, description: '', trashed: false, fresh: true,
      getId() { return this.id; }, getName() { return this.name; }, isTrashed() { return this.trashed; },
      getDescription() { return this.description; },
      setDescription(d) { if (this.fresh && hooks.failMarkOnce) { hooks.failMarkOnce = false; this.fresh = false; throw new Error('Service error: Drive'); } this.fresh = false; this.description = d; return this; },
      getParents() { return iter(this.parentId ? [folders.get(this.parentId)] : []); },
      getFolders() { return iter([...folders.values()].filter((x) => x.parentId === this.id)); },
      getFiles() { return iter([...files.values()].filter((x) => x.parentId === this.id)); },
      getFilesByName(nm) { return iter([...files.values()].filter((x) => x.parentId === this.id && x.name === nm && !x.trashed)); },
      createFolder(nm) { const c = folder(`FOLDER${String(++n).padStart(8, '0')}`, nm, this.id); folders.set(c.id, c); return c; },
      createFile(nm, content, type) { const c = file(`FILE${String(++n).padStart(10, '0')}`, nm, content, type, this.id); files.set(c.id, c); return c; },
      setTrashed: nope, moveTo: nope, setName: nope, removeFile: nope, addEditor: nope, setSharing: nope, addFile: nope,
    };
    return f;
  };
  const file = (id, name, content, type, parentId) => ({
    id, name, content, type, parentId, trashed: false, updated: Date.now(),
    getId() { return this.id; }, getName() { return this.name; }, isTrashed() { return this.trashed; },
    getParents() { return iter([folders.get(this.parentId)]); }, getLastUpdated() { return new Date(this.updated); },
    setContent(c) { this.content = c; this.updated = Date.now(); return this; },
    getBlob() { return { getDataAsString: () => this.content }; },
    setTrashed: nope, moveTo: nope, setName: nope, setSharing: nope, addEditor: nope,
  });
  folders.set(PARENT, folder(PARENT, 'Business Checks', null));
  const DriveApp = {
    getFolderById: (id) => { const f = folders.get(id); if (!f) throw new Error('No item with the given ID could be found'); return f; },
    getFileById: (id) => { const f = files.get(id); if (!f) throw new Error('No item with the given ID could be found'); return f; },
  };
  const kids = () => [...folders.values()].filter((f) => f.parentId === PARENT);
  const filesIn = (fid) => [...files.values()].filter((f) => f.parentId === fid);
  return { DriveApp, folders, files, hooks, kids, filesIn, parent: folders.get(PARENT) };
}

function loadScript(drive, props = { SECRET, PARENT_ID: PARENT }) {
  const sandbox = {
    DriveApp: drive.DriveApp,
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: { formatDate: (d, tz, fmt) => { assert.equal(fmt, 'yyyy-MM-dd HH-mm-ss'); const i = d.toISOString(); return `${i.slice(0, 10)} ${i.slice(11, 19).replace(/:/g, '-')}`; } },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ setMimeType: () => ({ text: s }) }) },
  };
  vm.createContext(sandbox);
  vm.runInContext(SCRIPT, sandbox);
  const call = (body) => JSON.parse(sandbox.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }).text);
  /** fetch for the Hub: sends to the script; hold() delays the next answer until released. */
  const fetchImpl = async (url, init) => Response.json(call(init.body));
  return { call, fetchImpl };
}

const MIGRATIONS = readdirSync(new URL('../migrations', import.meta.url)).filter((x) => x.endsWith('.sql')).sort();
function makeD1(upTo = '9999') {
  const db = new DatabaseSync(':memory:');
  for (const f of MIGRATIONS.filter((x) => x.slice(0, 4) <= upTo)) db.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
  });
  return { db, prepare: (sql) => stmt(sql) };
}

const TYPE = 'services';
const qs = questionsFor(TYPE);
const answers = Object.fromEntries(qs.slice(0, 10).map((q, i) => [q.id, ['yes', 'no', 'unsure'][i % 3]])); // two left unanswered
const ID = 'DriveCheckAAAA1111bbbb';
const visit = (extra = {}) => JSON.stringify({ checkId: ID, business: TYPE, team: 'solo', answers, about: 'Synthetic test agency', businessName: 'Synthetic Studio', location: 'Testtown', ...extra });
const req = (b, ip = '7.7.7.7') => new Request('https://site.test/api/business-check/report', { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip }, body: b });
const quiet = async (fn) => { const w = console.warn; console.warn = () => {}; try { return await fn(); } finally { console.warn = w; } };
const reportOf = (drive) => { const [f] = drive.kids(); return drive.filesIn(f.id).filter((x) => x.name.startsWith('Business Check report')); };

test('the folder: made once in the parent, with the report; a reload updates the same folder and files', async () => {
  resetLimits();
  const drive = makeDrive(); const s = loadScript(drive);
  const env = { DB: makeD1(), ...DRIVE_ENV };
  const res = await report({ request: req(visit({ contactName: 'Synthetic Person', phone: '077 000 0000' })), env }, { driveFetch: s.fetchImpl });
  assert.equal(res.status, 200);
  assert.equal(drive.kids().length, 1);
  const [f] = drive.kids();
  assert.match(f.name, /^Synthetic Studio - Testtown \[\d{4}-\d{2}-\d{2}\]/); assert.ok(f.name.endsWith(' (BC-' + ID + ')'));
  assert.deepEqual(JSON.parse(f.description).checkId, ID);
  const names = drive.filesIn(f.id).map((x) => x.name).sort();
  assert.deepEqual(names, ['Business Check report.txt', 'check.json']);
  const text = reportOf(drive)[0].content;
  assert.match(text, /^Company: Synthetic Studio$/m); assert.match(text, /^Person: Synthetic Person$/m); assert.match(text, /^Phone: 077 000 0000$/m);
  assert.doesNotMatch(text, /^Email:/m); // not given, so not there
  assert.match(text, new RegExp(`${qs[0].q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} → True`));
  assert.match(text, /QUESTIONS AND ANSWERS/); assert.match(text, /\nREPORT\n/);
  const row = env.DB.db.prepare('SELECT * FROM business_checks').get();
  assert.deepEqual([row.drive_status, row.drive_folder_id, row.drive_folder_name, row.drive_error], ['done', f.id, f.name, '']);
  // The same check reported again (reload): same folder, same two files, report updated.
  await report({ request: req(visit({ about: 'Synthetic agency, updated', contactName: 'Synthetic Person' })), env }, { driveFetch: s.fetchImpl });
  assert.equal(drive.kids().length, 1);
  assert.equal(drive.filesIn(f.id).length, 4);
  assert.match(reportOf(drive).at(-1).content, /About the business: Synthetic agency, updated/);
  assert.equal(env.DB.db.prepare('SELECT runs FROM business_checks').get().runs, 2);
});

test('the report file only holds what was given: no person, phone or email lines without them', () => {
  const text = reportFileText({ id: ID, createdAt: '2026-12-27T10:00:00Z', businessName: 'Synthetic Studio', business: TYPE, score: 40, answers: {}, questions: {}, report: {} });
  assert.match(text, /^Company: Synthetic Studio$/m);
  for (const k of ['Person', 'Phone', 'Email', 'Location', 'Offers', 'Main goal']) assert.doesNotMatch(text, new RegExp(`^${k}:`, 'm'), k);
  assert.match(text, /\(none saved\)/); assert.match(text, /\(no report saved\)/);
  assert.doesNotMatch(text, /\n\n\n/);
});

test('a retry after the folder was made but its marker write failed adopts that folder, never a second one', async () => {
  resetLimits();
  const drive = makeDrive(); const s = loadScript(drive);
  const env = { DB: makeD1(), ...DRIVE_ENV };
  drive.hooks.failMarkOnce = true;
  await quiet(() => report({ request: req(visit()), env }, { driveFetch: s.fetchImpl }));
  assert.equal(drive.kids().length, 1, 'the first try made the folder');
  assert.equal(drive.kids()[0].description, '', 'but no marker');
  let row = env.DB.db.prepare('SELECT * FROM business_checks').get();
  assert.equal(row.drive_status, 'failed'); assert.match(row.drive_error, /Drive script failed/);
  assert.equal(row.drive_folder_id, '');
  // Hub: Try again. The tagged, unmarked folder is found and adopted.
  const out = await retry({ env, params: { id: ID } }, { fetchImpl: s.fetchImpl });
  assert.equal(out.status, 200);
  assert.equal(drive.kids().length, 1);
  const [f] = drive.kids();
  assert.equal(JSON.parse(f.description).checkId, ID);
  row = env.DB.db.prepare('SELECT * FROM business_checks').get();
  assert.deepEqual([row.drive_status, row.drive_folder_id], ['done', f.id]);
  // A folder carrying another check's marker, or an untagged one, is never adopted.
  const other = drive.parent.createFolder(`Look-alike (${'ZZZZ1111bbbb'.slice(-8)})`);
  other.setDescription(JSON.stringify({ app: 'paralox-business-check', checkId: 'SomeOtherCheck0000ZZ' }));
  s.call({ secret: SECRET, action: 'folder', check: { id: 'NewCheck00001111bbbb', businessName: 'Second' }, report: 'r', data: {} });
  assert.equal(JSON.parse(other.description).checkId, 'SomeOtherCheck0000ZZ');
  assert.equal(drive.kids().length, 3);
  const ambId = 'AmbiguousCheck00112233'; const a = drive.parent.createFolder('A (BC-' + ambId + ')'); const b = drive.parent.createFolder('B (BC-' + ambId + ')'); const ambiguous = s.call({ secret: SECRET, action: 'folder', check: { id: ambId, businessName: 'A', report: 'r', data: {} } }); assert.equal(ambiguous.ok, false); assert.equal(a.description, ''); assert.equal(b.description, ''); assert.equal(drive.filesIn(a.id).length + drive.filesIn(b.id).length, 0);
  const occupiedId = 'OccupiedCheck00112233'; const occupied = drive.parent.createFolder('O (BC-' + occupiedId + ')');
  occupied.createFile('notes.txt', 'keep', 'text/plain');
  const denied = s.call({ secret: SECRET, action: 'folder', check: { id: occupiedId, businessName: 'O', report: 'r', data: {} } });
  assert.equal(denied.ok, false); assert.equal(occupied.description, ''); assert.equal(drive.filesIn(occupied.id)[0].content, 'keep');
});

test('files someone else added or edited with the same name are never overwritten', async () => {
  const drive = makeDrive(); const s = loadScript(drive);
  const body = (report, version) => ({ secret: SECRET, action: 'folder', check: { id: ID, businessName: 'Synthetic Studio', createdAt: '2026-12-27T10:00:00Z', version }, report, data: { v: version } });
  const first = s.call(body('REPORT ONE', '2026-12-27T10:00:00.000Z'));
  assert.equal(first.ok, true);
  const fid = first.id;
  // A person drops their own notes file with the same name into the folder.
  const theirs = drive.folders.get(fid).createFile('Business Check report.txt', 'MY OWN NOTES', 'text/plain');
  // And edits the script's own data file in Drive after the script wrote it.
  const ours = drive.filesIn(fid).find((x) => x.name === 'check.json');
  ours.content = 'EDITED BY A PERSON'; // Immediate edit, even with unchanged modification time.
  s.call(body('REPORT TWO', '2026-12-27T11:00:00.000Z'));
  assert.equal(theirs.content, 'MY OWN NOTES');
  assert.equal(ours.content, 'EDITED BY A PERSON');
  const reports = reportOf(drive).filter((x) => x.id !== theirs.id);
  assert.equal(reports.length, 2); assert.equal(reports[0].content, 'REPORT ONE'); assert.equal(reports[1].content, 'REPORT TWO');
  const datas = drive.filesIn(fid).filter((x) => x.name.startsWith('check'));
  assert.equal(datas.length, 2, 'a new data file next to the edited one');
  assert.match(datas.find((x) => x.id !== ours.id).name, /^check \d{4}-\d{2}-\d{2} \d{2}-\d{2}-\d{2}\.json$/);
  assert.match(datas.find((x) => x.id !== ours.id).content, /11:00/);
  assert.equal(drive.kids().length, 1);
});

test('an older try that arrives late never replaces a newer report in Drive or a newer status in Hub', async () => {
  // In Drive: version is when the check was last saved.
  const drive = makeDrive(); const s = loadScript(drive);
  const body = (report, version) => ({ secret: SECRET, action: 'folder', check: { id: ID, businessName: 'Synthetic Studio', version }, report, data: {} });
  s.call(body('NEWER', '2026-12-27T12:00:00.000Z'));
  const late = s.call(body('OLDER', '2026-12-27T11:00:00.000Z'));
  assert.equal(late.ok, true); assert.equal(late.stale, true);
  assert.equal(reportOf(drive)[0].content, 'NEWER');
  // In Hub: a slow first try finishing after a second one can't overwrite the second one's result.
  resetLimits();
  const env = { DB: makeD1(), ...DRIVE_ENV };
  await report({ request: req(visit()), env }, { driveFetch: async () => Response.json({ ok: false, error: 'failed' }) }).then(() => {});
  const c = shapeCheck(env.DB.db.prepare('SELECT * FROM business_checks').get());
  let release;
  const slow = makeDriveFolder(env, c, { fetchImpl: () => new Promise((r) => { release = () => r(Response.json({ ok: false, error: 'failed' })); }) });
  await new Promise((r) => setTimeout(r, 5));
  const fast = await makeDriveFolder(env, c, { fetchImpl: s.fetchImpl });
  assert.equal(fast.ok, true);
  release();
  const old = await quiet(() => slow);
  assert.equal(old.superseded, true);
  const row = env.DB.db.prepare('SELECT * FROM business_checks').get();
  assert.equal(row.drive_status, 'done'); assert.equal(row.drive_error, ''); assert.ok(row.drive_folder_id);
});

test('failures are saved and shown, then fixed by Try again; nothing breaks the visitor’s report', async () => {
  resetLimits();
  const drive = makeDrive(); const good = loadScript(drive);
  const env = { DB: makeD1(), ...DRIVE_ENV };
  for (const [fetchImpl, msg] of [
    [loadScript(drive, { SECRET: 'x'.repeat(32), PARENT_ID: PARENT }).fetchImpl, /refused Paralox Hub’s key/],
    [loadScript(drive, { SECRET, PARENT_ID: 'MISSINGFOLDER123' }).fetchImpl, /can’t open the Business Checks folder/],
    [async () => { throw new TypeError('fetch failed'); }, /Couldn’t reach Google Drive/],
    [async () => new Response('<html>Sign in</html>', { status: 200 }), /didn’t answer properly \(HTTP 200\)/],
    [async () => Response.json({ ok: true, id: '../../x' }), /without a folder id/],
  ]) {
    resetLimits();
    const res = await quiet(() => report({ request: req(visit()), env }, { driveFetch: fetchImpl }));
    assert.equal(res.status, 200); // the visitor still gets the report
    const row = env.DB.db.prepare('SELECT drive_status, drive_error FROM business_checks').get();
    assert.equal(row.drive_status, 'failed'); assert.match(row.drive_error, msg);
  }
  assert.equal(drive.kids().length, 0);
  // The Hub sees the failure, and Try again fixes it.
  const listed = (await (await listGet({ env })).json()).checks[0];
  assert.equal(listed.drive.status, 'failed'); assert.match(listed.drive.error, /folder id/);
  const failed = await quiet(() => retry({ env, params: { id: ID } }, { fetchImpl: async () => Response.json({ ok: false, error: 'failed' }) }));
  assert.equal(failed.status, 502);
  const fb = await failed.json();
  assert.match(fb.error, /Drive script failed/); assert.equal(fb.check.drive.status, 'failed');
  const ok = await (await retry({ env, params: { id: ID } }, { fetchImpl: good.fetchImpl })).json();
  assert.equal(ok.check.drive.status, 'done');
  assert.equal(ok.check.drive.url, `https://drive.google.com/drive/folders/${drive.kids()[0].id}`);
  assert.equal(ok.check.drive.folderName, drive.kids()[0].name);
  // Pressing it again only updates the same folder.
  await retry({ env, params: { id: ID } }, { fetchImpl: good.fetchImpl });
  assert.equal(drive.kids().length, 1);
});

test('older checks and databases: kept as they are, a folder made on request from saved data only', async () => {
  resetLimits();
  const drive = makeDrive(); const s = loadScript(drive);
  // Before migration 0013: the visitor's check still saves; Hub says what to apply.
  const pre = { DB: makeD1('0012'), ...DRIVE_ENV };
  assert.equal((await quiet(() => report({ request: req(visit()), env: pre }, { driveFetch: s.fetchImpl }))).status, 200);
  assert.equal(pre.DB.db.prepare('SELECT COUNT(*) n FROM business_checks').get().n, 1);
  const listedPre = (await (await listGet({ env: pre })).json()).checks[0];
  assert.equal(listedPre.drive.available, false);
  // Without the migration, no Drive request or folder is made.
  assert.equal(drive.kids().length, 0);
    const r409 = await retry({ env: pre, params: { id: ID } }, { fetchImpl: s.fetchImpl });
  assert.equal(r409.status, 409); assert.match((await r409.json()).error, /0013/);
  // Drive not set up: Hub says so; nothing is sent.
  const off = { DB: makeD1() };
  const r400 = await retry({ env: off, params: { id: ID } }, {});
  assert.equal(r400.status, 400); assert.match((await r400.json()).error, /BC_DRIVE_URL/);
  // A check saved before this change (no folder, no contact): its folder is made from what it holds.
  const env = { DB: makeD1(), ...DRIVE_ENV };
  env.DB.db.prepare(`INSERT INTO business_checks (id, created_at, updated_at, business_name, business_type, score, answers, questions, report)
    VALUES ('OldCheck000000112233', '2026-03-01T09:00:00Z', '2026-03-01T09:00:00Z', 'Old Synthetic Shop', 'retail', 55, '{"identity":"yes"}', '{"identity":"Our logo is the same everywhere."}', '{"headline":"Old headline"}')`).run();
  const before = (await (await oneGet({ env, params: { id: 'OldCheck000000112233' } })).json()).check;
  assert.deepEqual([before.drive.available, before.drive.status, before.drive.url], [true, '', '']);
  await retry({ env, params: { id: 'OldCheck000000112233' } }, { fetchImpl: s.fetchImpl });
  assert.equal(drive.kids().length, 1);
  const f = drive.kids().find((x) => x.name.startsWith('Old'));
  assert.equal(f.name, 'Old Synthetic Shop [2026-03-01] (BC-OldCheck000000112233)');
  const text = drive.filesIn(f.id).find((x) => x.name === 'Business Check report.txt').content;
  assert.match(text, /Our logo is the same everywhere\. → True/); assert.match(text, /Old headline/);
  assert.doesNotMatch(text, /^(Person|Phone|Email|Location):/m);
  const row = env.DB.db.prepare("SELECT report, answers FROM business_checks WHERE id = 'OldCheck000000112233'").get();
  assert.equal(JSON.parse(row.report).headline, 'Old headline'); // the saved report is untouched
});

test('Hub: folder name and Open Drive folder, failures and retries visible, contact never borrowed', async () => {
  const { build } = await import('esbuild'); // ships with Vite
  const dir = mkdtempSync(join(tmpdir(), 'bc-hub-'));
  try {
    const outfile = join(dir, 'bc.cjs');
    await build({
      stdin: { contents: "export * from './src/admin/BusinessChecks.jsx'; export { renderToStaticMarkup } from 'react-dom/server'; export { createElement } from 'react';", resolveDir: new URL('..', import.meta.url).pathname, loader: 'js' },
      bundle: true, format: 'cjs', platform: 'node', outfile, jsx: 'automatic', loader: { '.js': 'jsx', '.css': 'empty' }, define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'silent',
    });
    const m = createRequire(import.meta.url)(outfile);
    const html = (C, props) => m.renderToStaticMarkup(m.createElement(C, props));
    const base = { id: ID, businessName: 'Synthetic Studio', createdAt: '2026-12-27T10:00:00Z', answers: { a1: 'yes' }, questions: { a1: 'We post weekly.', a2: 'We reply fast.' } };
    const drive = (x) => ({ available: true, status: '', folderId: '', folderName: '', url: '', error: '', at: '', ...x });
    const done = html(m.DriveFolder, { check: { ...base, drive: drive({ status: 'done', folderId: 'FOLDER00000001', folderName: 'Synthetic Studio [2026-12-27] (1111bbbb)', url: 'https://drive.google.com/drive/folders/FOLDER00000001' }) }, enabled: true, onFolder() {} });
    assert.match(done, /Synthetic Studio \[2026-12-27\] \(1111bbbb\)/);
    assert.match(done, /href="https:\/\/drive\.google\.com\/drive\/folders\/FOLDER00000001"[^>]*>.*Open Drive folder/);
    assert.match(done, /Update the report in the folder/);
    const failed = html(m.DriveFolder, { check: { ...base, drive: drive({ status: 'failed', error: 'The Drive script failed.', at: '2026-12-27T10:05:00Z' }) }, enabled: true, onFolder() {} });
    assert.match(failed, /role="alert"/); assert.match(failed, /The Drive script failed\./); assert.match(failed, /Try again/); assert.doesNotMatch(failed, /Open Drive folder/);
    const stale = html(m.DriveFolder, { check: { ...base, drive: drive({ status: 'pending', at: '2026-01-01T00:00:00Z' }) }, enabled: true, onFolder() {} });
    assert.match(stale, /didn’t finish/); assert.match(stale, /Try again/);
    assert.match(html(m.DriveFolder, { check: { ...base, drive: drive({}) }, enabled: true, onFolder() {} }), /Create Drive folder/);
    assert.match(html(m.DriveFolder, { check: { ...base, drive: drive({}) }, enabled: false, onFolder() {} }), /copy is off/);
    assert.match(html(m.DriveFolder, { check: { ...base, drive: { available: false } }, enabled: true, onFolder() {} }), /0013_business_check_drive\.sql/);
    assert.equal(m.driveState(drive({ status: 'pending', at: new Date().toISOString() })), 'pending');
    // Questions: every one shown, unanswered ones say so.
    const qa = html(m.QuestionList, { check: base });
    assert.match(qa, /We post weekly\..*True/); assert.match(qa, /We reply fast\..*Not answered/);
    // Contact: this check's own only; another check's details are linked, not shown as this one's.
    const other = { ...base, id: 'OtherCheck0000aaaa1111', contactName: 'Synthetic Person', phone: '077 000 0000', createdAt: '2026-12-01T10:00:00Z' };
    const group = m.groupChecks([base, other]).find((g) => g.checks.some((c) => c.id === ID));
    assert.equal(group.contact.name, 'Synthetic Person');
    const mine = html(m.ContactCard, { check: base, group });
    assert.doesNotMatch(mine, /Synthetic Person|077 000 0000|wa\.me/);
    assert.match(mine, /No contact details were given in this check/);
    assert.match(mine, /\/admin\/business-checks\/OtherCheck0000aaaa1111/);
    const theirs = html(m.ContactCard, { check: other, group });
    assert.match(theirs, /Synthetic Person/); assert.match(theirs, /077 000 0000/);
    assert.deepEqual(m.contactFor(base, group).contact, null);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
