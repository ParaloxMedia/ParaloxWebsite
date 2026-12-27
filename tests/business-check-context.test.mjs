// Business Check: what the business offers, who its main customers are and the owner's main goal.
// Not scored; carried through the input check, the AI prompt, the rules report, the saved check, Hub
// and the Sheet row. Synthetic data only: fake D1 (node:sqlite), fake Gemini, no real calls.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { onRequestPost, resetLimits, cleanInput } from '../functions/api/business-check/report.js';
import { onRequestGet as listGet } from '../functions/api/admin/business-checks/index.js';
import { onRequestGet as oneGet } from '../functions/api/admin/business-checks/[id].js';
import { shapeCheck, sheetRow } from '../functions/_lib/businessChecks.js';
import { buildPrompt, cleanBusinessContext, contextStep, fallbackReport, SYSTEM_PROMPT } from '../src/data/bcReport.js';
import { questionsFor, scoreCheck } from '../src/data/leadgen.js';

const MIGRATIONS = readdirSync(new URL('../migrations', import.meta.url)).filter((x) => x.endsWith('.sql')).sort();
/** Fake D1 with every migration, or only those up to `upTo` (to act like production before 0012). */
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

const TYPE = 'retail';
const qs = questionsFor(TYPE);
const answers = Object.fromEntries(qs.map((q, n) => [q.id, ['yes', 'no', 'unsure'][n % 3]]));
const result = scoreCheck(answers, TYPE);
const ID = 'CtxCheck000111222333aa';
const visit = (extra = {}) => JSON.stringify({
  checkId: ID, business: TYPE, team: 'small', answers, about: '', businessName: 'Synthetic Shop', location: 'Testville', ...extra,
});
const req = (b, ip = '5.6.7.8') => new Request('https://site.test/api/business-check/report', { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip }, body: b });
const aiJson = {
  headline: 'Synthetic headline', summary: 'Synthetic summary.',
  solutions: [{ title: 'One', detail: 'Do one.', service: 'content' }, { title: 'Two', detail: 'Do two.', service: 'seo' }],
  services: [{ key: 'content', why: 'Because.' }],
};
const gemini = () => { const f = async (url, init) => { f.sent = JSON.parse(init.body); return new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(aiJson) }] } }] })); }; return f; };
const promptOf = (g) => g.sent.contents.map((c) => c.parts.map((p) => p.text).join('')).join('\n');
const fixTitles = new Set(result.fixes.map((q) => q.task || q.label));

test('input: known keys kept, unknown or inherited keys dropped (never refused), notes cleaned', () => {
  assert.deepEqual(cleanBusinessContext({ offer: 'both', audience: 'consumers', audienceDetail: '  Tourists in Galle, call 077 123 4567 ', goal: 'time' }),
    { offer: 'both', offerDetail: '', audience: 'consumers', audienceDetail: 'Tourists in Galle, call', goal: 'time' });
  assert.deepEqual(cleanBusinessContext({ offer: 'toString', audience: '__proto__', goal: 'constructor', offerDetail: 'x', audienceDetail: 'y' }),
    { offer: null, offerDetail: '', audience: null, audienceDetail: '', goal: null });
  assert.deepEqual(cleanBusinessContext(undefined), { offer: null, offerDetail: '', audience: null, audienceDetail: '', goal: null });
  // The offer note is only for "Something else or not sure"; links, emails and markup are removed.
  assert.equal(cleanBusinessContext({ offer: 'product', offerDetail: 'ignored' }).offerDetail, '');
  assert.equal(cleanBusinessContext({ offer: 'other', offerDetail: '- Boat tours, see www.example.lk or a@b.co' }).offerDetail, 'Boat tours, see or');
  assert.equal(cleanBusinessContext({ offer: 'other', offerDetail: 'x'.repeat(500) }).offerDetail.length, 120);
  // Through the endpoint's check: an older page (no fields) and junk values are both accepted.
  assert.deepEqual(cleanInput(JSON.parse(visit())).input.context, { offer: null, offerDetail: '', audience: null, audienceDetail: '', goal: null });
  assert.equal(cleanInput(JSON.parse(visit({ offer: 42, audience: ['x'], goal: {} }))).input.context.offer, null);
});

test('rules report: a known offer and audience give one grounded step, and fixes from the answers still follow', () => {
  const r = fallbackReport({ result, type: TYPE, team: 'small', about: '', offer: 'product', audience: 'consumers', audienceDetail: 'office workers' });
  assert.equal(r.solutions[0].title, 'Show what people can buy');
  assert.equal(r.solutions[0].service, 'content');
  assert.ok(r.solutions.slice(1).some((s) => fixTitles.has(s.title)), 'a fix from the answers is still there');
  assert.match(r.summary, /You offer products to individuals and families \(“office workers”\)\./);
  const b2b = fallbackReport({ result, type: TYPE, about: '', offer: 'service', audience: 'businesses' });
  assert.equal(b2b.solutions[0].title, 'Show business clients the results');
  // Every known mix has a step; a known audience alone has one that assumes nothing about the offer.
  for (const o of ['product', 'service', 'both']) for (const a of ['consumers', 'businesses', 'both']) assert.ok(contextStep({ offer: o, audience: a }), `${o}|${a}`);
  assert.equal(contextStep({ offer: 'other', audience: 'businesses' }).title, 'Make it easy for businesses to buy from you');
  assert.equal(contextStep({ offer: 'other', audience: 'unsure' }), null);
  assert.equal(contextStep({}), null);
  // Even with two description hints, at least one fix from the answers keeps its place.
  const busy = fallbackReport({ result, type: TYPE, about: 'tourists, weddings, delivery', offer: 'product', audience: 'consumers' });
  assert.equal(busy.solutions.length, 4);
  assert.ok(busy.solutions.some((s) => fixTitles.has(s.title)));
});

test('rules report: "something else or not sure" and "not sure yet" stay honest, nothing invented', () => {
  const r = fallbackReport({ result, type: TYPE, about: '', offer: 'other', offerDetail: 'maybe boat tours?', audience: 'unsure', audienceDetail: 'perhaps hotels' });
  assert.match(r.summary, /You described your offer as “maybe boat tours\?”\./);
  assert.match(r.summary, /You’re not sure yet who your main customers are \(you mentioned “perhaps hotels”\)\./);
  assert.doesNotMatch(r.summary, /You offer|Your customers/);
  assert.equal(r.solutions[0].title, 'Find out who buys most'); // a way to find out, not a guess
  assert.ok(!r.solutions.some((s) => /trade buyers|business clients|what people can buy/i.test(s.title)));
  const other = fallbackReport({ result, type: TYPE, about: '', offer: 'other' });
  assert.doesNotMatch(other.summary, /You offer|described your offer/);
});

test('scoring is unchanged; no context gives the same report as before; a goal only reorders the fixes', () => {
  const plain = fallbackReport({ result, type: TYPE, team: 'small', about: 'tourists' });
  assert.deepEqual(fallbackReport({ result, type: TYPE, team: 'small', about: 'tourists', offer: undefined, goal: 'nonsense' }), plain);
  assert.doesNotMatch(plain.summary, /offer|customers:|main goal/i);
  const goal = fallbackReport({ result, type: TYPE, about: '', goal: 'time' });
  const aiFix = result.fixes.find((q) => q.area === 'ai');
  assert.ok(aiFix, 'synthetic answers include an AI-area gap');
  assert.equal(goal.solutions[0].title, aiFix.task || aiFix.label);
  assert.match(goal.summary, /Your main goal: save time with automation\./);
  assert.match(goal.summary, new RegExp(`scored ${result.score}/100`));
  assert.doesNotMatch(fallbackReport({ result, type: TYPE, about: '', goal: 'unsure' }).summary, /main goal/);
});

test('AI prompt: the choices and notes as given, "not given" when missing, contact details removed', () => {
  const p = buildPrompt({ result, type: TYPE, team: 'small', about: '', questions: qs, answers, offer: 'other', offerDetail: 'Boat tours, ring 0771234567', audience: 'both', goal: 'launch' });
  assert.match(p, /^Offer: Something else or not sure \(owner's words: """Boat tours, ring"""\)$/m);
  assert.match(p, /^Target audience: Both$/m);
  assert.match(p, /^Owner's main goal right now: Launch something new$/m);
  assert.doesNotMatch(p, /0771234567/);
  const none = buildPrompt({ result, type: TYPE, team: 'small', about: '', questions: qs, answers });
  for (const l of ['Offer: not given', 'Target audience: not given', "Owner's main goal right now: not given"]) assert.ok(none.includes(l), l);
  assert.match(SYSTEM_PROMPT, /do not guess it/);
  assert.match(SYSTEM_PROMPT, /not as confirmed facts/);
});

test('endpoint: saved with the check, shown in Hub and the Sheet row; name and place never reach the AI', async () => {
  resetLimits();
  const env = { DB: makeD1(), GEMINI_API_KEY: 'k' };
  const g = gemini();
  const ctx = { offer: 'both', audience: 'businesses', audienceDetail: 'Hotels and cafés', goal: 'customers' };
  const res = await onRequestPost({ request: req(visit(ctx)), env }, { fetchImpl: g });
  assert.equal(res.status, 200);
  const sent = promptOf(g);
  assert.match(sent, /Offer: Both/); assert.match(sent, /Target audience: Other businesses \(owner's words: """Hotels and cafés"""\)/);
  assert.match(sent, /Owner's main goal right now: More customers or enquiries/);
  for (const secret of ['Synthetic Shop', 'Testville']) assert.ok(!sent.includes(secret), secret);
  const row = env.DB.db.prepare('SELECT * FROM business_checks').get();
  assert.deepEqual([row.offer, row.offer_detail, row.audience, row.audience_detail, row.goal], ['both', '', 'businesses', 'Hotels and cafés', 'customers']);
  assert.equal(row.score, result.score);
  const list = await (await listGet({ env })).json();
  assert.equal(list.checks[0].offerLabel, 'Both'); assert.equal(list.checks[0].audienceLabel, 'Other businesses: Hotels and cafés'); assert.equal(list.checks[0].goalLabel, 'More customers or enquiries');
  const one = await (await oneGet({ env, params: { id: ID } })).json();
  assert.equal((one.check || one).goal, 'customers');
  assert.equal(sheetRow(shapeCheck(row), row.created_at).businessType, 'Shop or showroom · Offers: Both · For: Other businesses: Hotels and cafés · Goal: More customers or enquiries');
  // Rules path (no AI set up): the grounded step is in the saved report.
  resetLimits();
  const env2 = { DB: makeD1() };
  const out = await (await onRequestPost({ request: req(visit({ offer: 'service', audience: 'consumers' })), env: env2 }, {})).json();
  assert.equal(out.source, 'rules');
  assert.equal(out.report.solutions[0].title, 'Make booking a service easy');
  assert.equal(JSON.parse(env2.DB.db.prepare('SELECT report FROM business_checks').get().report).solutions[0].title, 'Make booking a service easy');
});

test('before migration 0012 checks still save and list; old saved checks read with empty labels', async () => {
  resetLimits();
  const env = { DB: makeD1('0011') };
  assert.throws(() => env.DB.db.prepare('SELECT offer FROM business_checks').all(), /no such column/);
  const warn = console.warn; console.warn = () => {};
  try { assert.equal((await onRequestPost({ request: req(visit({ offer: 'product', audience: 'consumers', goal: 'sales' })), env }, {})).status, 200); } finally { console.warn = warn; }
  const row = env.DB.db.prepare('SELECT * FROM business_checks').get();
  assert.equal(row.id, ID); assert.equal(row.score, result.score);
  const list = await (await listGet({ env })).json();
  assert.equal(list.checks.length, 1);
  assert.deepEqual([list.checks[0].offerLabel, list.checks[0].audienceLabel, list.checks[0].goalLabel], ['', '', '']);
  // An old row in the new schema (saved before this change): defaults, no labels, Sheet cell unchanged.
  const fresh = makeD1();
  fresh.db.prepare("INSERT INTO business_checks (id, created_at, updated_at, business_type, score) VALUES ('OldCheck0000111122', '2026-01-01', '2026-01-01', 'retail', 50)").run();
  const old = shapeCheck(fresh.db.prepare('SELECT * FROM business_checks').get());
  assert.deepEqual([old.offer, old.audience, old.goal, old.offerLabel, old.goalLabel], ['', '', '', '', '']);
  assert.equal(sheetRow(old, old.createdAt).businessType, 'Shop or showroom');
});
