// Business Check: questions reworded for one business (mocked AI only) and shuffled per visit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost, resetLimits, allow } from '../functions/api/business-check/questions.js';
import { checkAiQuestions, shuffleQuestions, visitQuestions, buildQuestionPrompt } from '../src/data/bcQuestions.js';
import { questionsFor, scoreCheck } from '../src/data/leadgen.js';

const qs = questionsFor('restaurant');
const about = 'Seafood restaurant in Negombo, busy weekends, quiet weekdays';
const req = (b, headers = {}) => new Request('https://site.test/api/business-check/questions', {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': String(Math.random()), ...headers }, body: JSON.stringify(b),
});
const env = { GEMINI_API_KEY: 'test-key' };
const reworded = qs.map((q) => ({ id: q.id, q: `Our Negombo seafood place: ${q.label.toLowerCase()} is in place` }));
const gemini = (payload) => async (url, init) => {
  gemini.last = { url, init };
  return new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(payload) }] } }] }), { status: 200 });
};

test('questions: AI rewords each statement, ids kept, contact details never sent', async () => {
  resetLimits();
  const res = await onRequestPost({ request: req({ business: 'restaurant', team: 'small', about: `${about}. Call 077 123 4567, me@x.com` }), env }, { fetchImpl: gemini({ questions: reworded }) });
  const out = await res.json();
  assert.equal(out.source, 'ai');
  assert.deepEqual(Object.keys(out.wording).sort(), qs.map((q) => q.id).sort());
  assert.ok(Object.values(out.wording).every((t) => t.endsWith('.')));
  const sent = gemini.last.init.body;
  assert.ok(sent.includes('Negombo'));
  for (const bit of ['077 123 4567', 'me@x.com']) assert.ok(!sent.includes(bit), `leaked ${bit}`);
  assert.equal(gemini.last.init.headers['x-goog-api-key'], 'test-key');
  assert.ok(!gemini.last.url.includes('test-key'));
});

test('questions: no description, no key, errors and bad output keep the built-in wording', async () => {
  const cases = [
    [{ about: '' }, env, null, 'no_description'],
    [{ about: 'ok' }, env, null, 'no_description'],
    [{ about }, {}, null, 'not_configured'],
    [{ about }, env, async () => new Response('{}', { status: 429 }), 'quota'],
    [{ about }, env, async () => { throw new Error('net'); }, 'error'],
    [{ about }, env, gemini({ questions: reworded.slice(0, 3) }), 'bad_output'], // too few usable
  ];
  for (const [extra, e, fetchImpl, reason] of cases) {
    resetLimits();
    const res = await onRequestPost({ request: req({ business: 'restaurant', ...extra }), env: e }, { fetchImpl: fetchImpl || (() => assert.fail('should not call the AI')) });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { wording: null, source: 'rules', reason });
  }
});

test('questions: bad requests rejected', async () => {
  resetLimits();
  const no = () => assert.fail('should not call the AI');
  assert.equal((await onRequestPost({ request: req({ business: 'spaceship', about }), env }, { fetchImpl: no })).status, 400);
  assert.equal((await onRequestPost({ request: req({ business: 'restaurant', about: 'x'.repeat(700) }), env }, { fetchImpl: no })).status, 400);
  assert.equal((await onRequestPost({ request: req({ business: 'restaurant', about }, { Origin: 'https://evil.test' }), env }, { fetchImpl: no })).status, 403);
  const big = new Request('https://site.test/api/business-check/questions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ business: 'restaurant', about, pad: 'x'.repeat(3000) }) });
  assert.equal((await onRequestPost({ request: big, env }, { fetchImpl: no })).status, 413);
});

test('questions: per-visitor limit', () => {
  resetLimits();
  const t = 1e9;
  for (let n = 0; n < 4; n++) assert.ok(allow('1.1.1.1', t + n));
  assert.equal(allow('1.1.1.1', t + 5), false);
  assert.ok(allow('2.2.2.2', t + 6));
});

test('checkAiQuestions drops unknown ids, duplicates, contact details, too short or long', () => {
  const raw = { questions: [
    ...reworded.slice(0, 6),
    { id: 'identity', q: 'Duplicate of an id we already have, so it is dropped.' },
    { id: 'made-up', q: 'An id that is not one of the twelve questions here.' },
    { id: qs[6].id, q: 'Message us on wa.me or www.shop.lk for our full price list.' },
    { id: qs[7].id, q: 'Too short.' },
    { id: qs[8].id, q: 'x'.repeat(200) },
    { id: qs[9].id, q: '<b>Our</b> regulars get a {reminder} every month from us' },
  ] };
  const out = checkAiQuestions(raw, qs);
  assert.equal(Object.keys(out).length, 7);
  assert.ok(!('made-up' in out) && !(qs[6].id in out) && !(qs[7].id in out) && !(qs[8].id in out));
  assert.equal(out[qs[9].id], 'bOur/b regulars get a reminder every month from us.');
  assert.equal(checkAiQuestions({ questions: reworded.slice(0, 5) }, qs), null);
  assert.equal(checkAiQuestions('nope', qs), null);
});

test('shuffle: same seed same order, all 12 kept, areas spread, scoring unchanged', () => {
  const a = shuffleQuestions(qs, 42), b = shuffleQuestions(qs, 42), c = shuffleQuestions(qs, 7);
  assert.deepEqual(a.map((q) => q.id), b.map((q) => q.id));
  assert.notDeepEqual(a.map((q) => q.id), c.map((q) => q.id));
  assert.deepEqual(a.map((q) => q.id).sort(), qs.map((q) => q.id).sort());
  for (let n = 1; n < a.length; n++) assert.notEqual(a[n].area, a[n - 1].area);
  assert.deepEqual(shuffleQuestions(qs, null), qs);
  const v = visitQuestions(qs, { wording: { [qs[0].id]: 'Our new wording for this one question here.' }, seed: 3 });
  assert.equal(v.find((q) => q.id === qs[0].id).q, 'Our new wording for this one question here.');
  const ans = Object.fromEntries(v.map((q, n) => [q.id, n % 2 ? 'yes' : 'no']));
  assert.equal(scoreCheck(ans, 'restaurant').score, scoreCheck(Object.fromEntries(Object.entries(ans)), 'restaurant').score);
});

test('prompt carries the description and every id, never contact details', () => {
  const p = buildQuestionPrompt({ type: 'restaurant', team: 'solo', about: 'Cafe in Galle, see www.x.lk or @cafe', questions: qs });
  assert.ok(p.includes('Cafe in Galle'));
  assert.ok(!p.includes('www.x.lk') && !p.includes('@cafe'));
  for (const q of qs) assert.ok(p.includes(`id: ${q.id}`));
});
