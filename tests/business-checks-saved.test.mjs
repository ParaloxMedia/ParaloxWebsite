// Saving completed AI Business Checks for Hub → Business Checks and the Google Sheet copy.
// Fake D1 (node:sqlite with every migration), fake Gemini and fake Sheet: no real calls.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { onRequestPost, resetLimits } from '../functions/api/business-check/report.js';
import { onRequestGet as listGet } from '../functions/api/admin/business-checks/index.js';
import { onRequestGet as oneGet, onRequestDelete as oneDelete } from '../functions/api/admin/business-checks/[id].js';
import { cleanIdentity, sheetOn, sheetRow, shownQuestions } from '../functions/_lib/businessChecks.js';
import { questionsFor } from '../src/data/leadgen.js';

function makeD1() {
  const db = new DatabaseSync(':memory:');
  for (const f of readdirSync(new URL('../migrations', import.meta.url)).filter((x) => x.endsWith('.sql')).sort()) db.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
  });
  return { db, prepare: (sql) => stmt(sql) };
}

const qs = questionsFor('restaurant');
const answers = Object.fromEntries(qs.map((q, n) => [q.id, ['yes', 'no', 'unsure'][n % 3]]));
const wording = { [qs[0].id]: 'Our Negombo seafood menu looks the same on every post.' };
const ID = 'CheckAbc123DEF456ghj789';
const visit = (extra = {}) => JSON.stringify({
  checkId: ID, business: 'restaurant', team: 'small', answers, wording, about: 'Seafood restaurant, busy weekends',
  businessName: 'Ocean Spice (Pvt) Ltd', location: 'Negombo', contactName: 'Nimal', phone: '077 123 4567', email: 'Nimal@Ocean.example', ...extra,
});
const req = (b, ip = '1.2.3.4') => new Request('https://site.test/api/business-check/report', { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip, 'CF-IPCountry': 'LK' }, body: b });
const aiJson = {
  headline: 'Fill your quiet weekdays', summary: 'Weekends are full, weekdays are not.',
  solutions: [{ title: 'Weekday platter', detail: 'Offer a platter.', service: 'marketing' }, { title: 'Google profile', detail: 'Add photos.', service: 'seo' }],
  services: [{ key: 'marketing', why: 'Ads.' }],
};
const gemini = () => { const f = async (url, init) => { f.sent = init.body; return new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(aiJson) }] } }] })); }; return f; };
const SHEET = { BC_SHEET_URL: 'https://script.google.com/macros/s/AKfyTEST_id-1/exec', BC_SHEET_SECRET: 's'.repeat(32) };

test('identity: name and town kept, contact details only when valid, never inside the name', () => {
  assert.deepEqual(cleanIdentity({ businessName: '  Ocean  Spice ', location: 'Negombo', contactName: 'Nimal', phone: '+94 77 123 4567', email: 'A@B.example' }),
    { businessName: 'Ocean Spice', location: 'Negombo', contactName: 'Nimal', phone: '+94 77 123 4567', email: 'a@b.example' });
  const bad = cleanIdentity({ businessName: 'Call 0771234567', location: 'www.x.lk', phone: 'call me', email: 'nope' });
  assert.deepEqual(bad, { businessName: '', location: '', contactName: '', phone: '', email: '' });
  assert.equal(cleanIdentity({ businessName: '<b>Shop</b>' }).businessName, 'b Shop /b');
});

test('the questions are kept as the visitor saw them; unknown ids and contact details are not', () => {
  const shown = shownQuestions(qs, { ...wording, bogus: 'x', [qs[1].id]: 'Email me at a@b.c' });
  assert.equal(shown[qs[0].id], wording[qs[0].id]);
  assert.equal(shown[qs[1].id], qs[1].q);
  assert.ok(!('bogus' in shown));
  assert.equal(Object.keys(shown).length, qs.length);
});

test('a completed check is saved once, updated on reload, and its name and contact never reach the AI', async () => {
  resetLimits();
  const env = { DB: makeD1(), GEMINI_API_KEY: 'k' };
  const g = gemini();
  const res = await onRequestPost({ request: req(visit()), env }, { fetchImpl: g });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).source, 'ai');
  for (const secret of ['Ocean Spice', 'Negombo', 'Nimal', '077 123 4567', 'ocean.example']) assert.ok(!g.sent.includes(secret), `sent ${secret}`);
  const row = env.DB.db.prepare('SELECT * FROM business_checks').get();
  assert.equal(row.business_name, 'Ocean Spice (Pvt) Ltd'); assert.equal(row.location, 'Negombo');
  assert.equal(row.contact_name, 'Nimal'); assert.equal(row.phone, '077 123 4567'); assert.equal(row.email, 'nimal@ocean.example');
  assert.equal(row.country, 'LK'); assert.equal(row.source, 'ai'); assert.equal(row.runs, 1);
  assert.equal(JSON.parse(row.questions)[qs[0].id], wording[qs[0].id]);
  assert.deepEqual(JSON.parse(row.answers), answers);
  assert.equal(JSON.parse(row.report).headline, 'Fill your quiet weekdays');
  // A reload makes the report again for the same check: one row, counted twice.
  await onRequestPost({ request: req(visit({ location: 'Negombo town' })), env }, { fetchImpl: gemini() });
  const rows = env.DB.db.prepare('SELECT location, runs FROM business_checks').all();
  assert.equal(rows.length, 1); assert.equal(rows[0].runs, 2); assert.equal(rows[0].location, 'Negombo town');
  // No check id (an old page still open): the report still works, nothing is saved.
  await onRequestPost({ request: req(visit({ checkId: undefined })), env }, { fetchImpl: gemini() });
  assert.equal(env.DB.db.prepare('SELECT COUNT(*) n FROM business_checks').get().n, 1);
});

test('saving never breaks the report: no table, no DB, too many saves', async () => {
  resetLimits();
  const broken = { prepare: () => ({ bind: () => ({ run: async () => { throw new Error('no such table: business_checks'); } }) }) };
  const r1 = await onRequestPost({ request: req(visit()), env: { DB: broken } }, {});
  assert.equal(r1.status, 200); assert.equal((await r1.json()).source, 'rules');
  const r2 = await onRequestPost({ request: req(visit()), env: {} }, {});
  assert.equal(r2.status, 200);
  const env = { DB: makeD1() };
  for (let n = 0; n < 25; n++) await onRequestPost({ request: req(visit({ checkId: `Check${String(n).padStart(12, '0')}xyz` }), '9.9.9.9'), env }, {});
  assert.equal(env.DB.db.prepare('SELECT COUNT(*) n FROM business_checks').get().n, 20); // per-address cap
});

test('Google Sheet copy: one row with the questions as shown and the answers; the business tab link is kept', async () => {
  resetLimits();
  assert.equal(sheetOn({}), false);
  assert.equal(sheetOn({ ...SHEET, BC_SHEET_URL: 'https://evil.example/exec' }), false);
  assert.equal(sheetOn(SHEET), true);
  const env = { DB: makeD1(), ...SHEET };
  let posted;
  const sheetFetch = async (url, init) => { posted = { url, body: JSON.parse(init.body) }; return new Response(JSON.stringify({ ok: true, url: 'https://docs.google.com/spreadsheets/d/SHEET_id-9/edit#gid=12345' })); };
  const waits = [];
  await onRequestPost({ request: req(visit()), env, waitUntil: (p) => waits.push(p) }, { sheetFetch });
  await Promise.all(waits);
  assert.equal(posted.url, SHEET.BC_SHEET_URL);
  assert.equal(posted.body.secret, SHEET.BC_SHEET_SECRET);
  const row = posted.body.row;
  assert.equal(row.id, ID); assert.equal(row.businessName, 'Ocean Spice (Pvt) Ltd'); assert.equal(row.phone, '077 123 4567');
  assert.match(row.answers, new RegExp(`${wording[qs[0].id].replace('.', '\\.')} → True`));
  assert.match(row.report, /^First focus|Keep your/); // built-in report (no AI key here)
  assert.equal(env.DB.db.prepare('SELECT sheet_url FROM business_checks').get().sheet_url, 'https://docs.google.com/spreadsheets/d/SHEET_id-9/edit#gid=12345');
  // The Sheet failing changes nothing for the visitor or the Hub.
  resetLimits();
  const env2 = { DB: makeD1(), ...SHEET };
  const res = await onRequestPost({ request: req(visit()), env: env2 }, { sheetFetch: async () => { throw new Error('down'); } });
  assert.equal(res.status, 200);
  assert.equal(env2.DB.db.prepare('SELECT sheet_url FROM business_checks').get().sheet_url, '');
  // A link that isn't a Google Sheet is never stored.
  resetLimits();
  const env3 = { DB: makeD1(), ...SHEET };
  await onRequestPost({ request: req(visit()), env: env3 }, { sheetFetch: async () => new Response(JSON.stringify({ ok: true, url: 'https://evil.example/x' })) });
  assert.equal(env3.DB.db.prepare('SELECT sheet_url FROM business_checks').get().sheet_url, '');
});

test('sheetRow: every column the script expects', () => {
  const row = sheetRow({ id: ID, business: 'restaurant', team: 'small', score: 50, answers: { a1: 'yes' }, questions: { a1: 'We post.' }, areas: [{ key: 'content', score: 40 }], report: { headline: 'H', summary: 'S' }, source: 'ai' }, '2026-12-27T00:00:00Z');
  const script = readFileSync(new URL('../google-apps-script/BusinessChecksSheet.gs', import.meta.url), 'utf8');
  const fields = JSON.parse(script.match(/var FIELDS = (\[[^\]]+\])/)[1].replace(/'/g, '"'));
  assert.deepEqual(Object.keys(row).sort(), [...fields].sort());
  assert.equal(row.answers, 'We post. → True'); assert.equal(row.report, 'H\nS'); assert.equal(row.source, 'AI');
});

test('Sheet script: safe tab names, no formulas, edits only its own Sheet', () => {
  const src = readFileSync(new URL('../google-apps-script/BusinessChecksSheet.gs', import.meta.url), 'utf8');
  const ctx = {}; vm.createContext(ctx); vm.runInContext(src, ctx);
  assert.equal(ctx.tabName('Ocean [Spice]: Negombo/West'), 'Ocean Spice Negombo West');
  assert.equal(ctx.tabName(''), 'Unnamed business');
  assert.equal(ctx.tabName('all checks'), 'all checks (business)');
  assert.equal(ctx.cell('=HYPERLINK("x")'), '\'=HYPERLINK("x")');
  assert.equal(ctx.cell(42), 42);
  const manifest = JSON.parse(readFileSync(new URL('../google-apps-script/BusinessChecksSheet.appsscript.json', import.meta.url), 'utf8'));
  assert.deepEqual(manifest.oauthScopes, ['https://www.googleapis.com/auth/spreadsheets.currentonly']);
  assert.ok(!/DriveApp|UrlFetchApp|MailApp|GmailApp/.test(src));
});

test('Hub: list (no reports in the list), one check in full, delete', async () => {
  resetLimits();
  const env = { DB: makeD1() };
  await onRequestPost({ request: req(visit()), env }, {});
  const list = await (await listGet({ env })).json();
  assert.equal(list.checks.length, 1); assert.equal(list.sheet, false);
  assert.equal(list.checks[0].businessName, 'Ocean Spice (Pvt) Ltd'); assert.equal(list.checks[0].phone, '077 123 4567');
  assert.ok(!('report' in list.checks[0]) && !('answers' in list.checks[0]));
  const one = await (await oneGet({ env, params: { id: ID } })).json();
  assert.equal(one.check.questions[qs[0].id], wording[qs[0].id]); assert.ok(one.check.report.headline);
  assert.equal((await oneGet({ env, params: { id: '../x' } })).status, 404);
  assert.equal((await oneDelete({ env, params: { id: ID } })).status, 200);
  assert.equal((await oneDelete({ env, params: { id: ID } })).status, 404);
  // Before the migration: a clear setup message, not an error.
  const noTable = { DB: { prepare: () => ({ all: async () => { throw new Error('D1_ERROR: no such table: business_checks'); } }) } };
  const empty = await (await listGet({ env: noTable })).json();
  assert.deepEqual(empty.checks, []); assert.match(empty.setup, /0011/);
});
