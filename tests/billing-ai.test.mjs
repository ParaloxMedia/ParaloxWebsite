// Create quotation / Create invoice with AI (Gemini free tier, faked here: no real calls).
// The point of these tests: the AI may word things, but every price is typed, from one fixed
// rate-card amount, or from the client's own previous invoice; nothing else gets through.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { flattenCard } from '../functions/_lib/rateCard.js';
import { billingAiOn, typedAmounts, takeTyped } from '../functions/_lib/billingAi.js';
import { draftQuote, shapeAiQuote } from '../functions/_lib/quoteAi.js';
import { buildInvoiceDraft, draftInvoice, findClientInText, moveMonth, readInvoiceText, readMonth } from '../functions/_lib/invoiceDraft.js';
import { onRequestPost as invoiceDraftPost } from '../functions/api/admin/billing/invoices/draft.js';
import { onRequestPost as quoteDraftPost } from '../functions/api/admin/billing/quotations/draft.js';
import { onRequestPut as cardPut } from '../functions/api/admin/billing/rate-card.js';

const CARD_TEXT = readFileSync(new URL('./fixtures/rate-card.fixture.json', import.meta.url), 'utf8');
const ITEMS = flattenCard(JSON.parse(CARD_TEXT));
const ref = (name) => ITEMS.find((i) => i.name === name).ref;
const TODAY = '2026-12-27';
const AI_ENV = { GEMINI_API_KEY: 'test-key', BILLING_AI_FREE_TIER_OK: 'yes' };

/** A fake Gemini that answers with `out` and records what it was sent. */
function fakeGemini(out, { status = 200 } = {}) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    if (status !== 200) return new Response('{}', { status });
    return new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(out) }] } }] }), { status: 200 });
  };
  return { fetchImpl, calls };
}

test('AI is off unless the key AND the written free-tier OK are both set', () => {
  assert.equal(billingAiOn({}), false);
  assert.equal(billingAiOn({ GEMINI_API_KEY: 'k' }), false);
  assert.equal(billingAiOn({ GEMINI_API_KEY: 'k', EXPENSE_AI_FREE_TIER_OK: 'yes' }), false); // the expenses OK doesn't cover billing
  assert.equal(billingAiOn(AI_ENV), true);
});

test('typed amounts: prices count; lengths, counts, dates and years do not', () => {
  const pool = typedAmounts('WPP Media: 60s video LKR 350,000, 3 reels for 90k, 1.5 lakh shoot, $1,200, valid until 2026-12-31, year 2027, 10:30');
  assert.deepEqual([...pool.keys()].sort((a, b) => a - b), [1200, 90000, 150000, 350000]);
  assert.equal(takeTyped(pool, 350000), true);
  assert.equal(takeTyped(pool, 350000), false); // typed once, used once
  assert.equal(takeTyped(pool, 60), false);
  assert.equal(takeTyped(pool, 2026), false);
});

/* ---------- Quotations ---------- */

const CLIENTS = [
  { id: 'c-wpp', name: 'Nimali Silva', company: 'WPP Media (Pvt) Ltd', email: 'nimali@wpp.example', phone: '0770000001' },
  { id: 'c-elite', name: 'Kasun Perera', company: 'Elite Holdings', email: 'kasun@elite.example', phone: '0770000002' },
];

test('AI quotation: wording from the AI, prices only as typed or one fixed card amount', () => {
  const text = 'For WPP Media, a professional quotation for the Sunsilk launch: corporate video LKR 350,000, a logo, a company website and 10 social posts';
  const d = shapeAiQuote({
    clientId: 'c-wpp', company: 'WPP Media', contact: '', brand: 'Sunsilk', subject: 'Launch Campaign Content Production', currency: 'LKR', validDays: 0, terms: '50% advance, balance before final delivery', note: 'Thank you for the opportunity.',
    items: [
      { title: 'Corporate Brand Video', details: 'Concept and script\nOne-day shoot', qty: 1, price: 350000, priceCurrency: 'LKR', cardRef: '' },
      { title: 'Logo Design', details: '', qty: 1, price: 44400, priceCurrency: 'LKR', cardRef: ref('Logo design') }, // price not typed: AI copied the card price
      { title: 'Company Website', details: '', qty: 1, price: 0, priceCurrency: 'NONE', cardRef: ref('Company website') }, // a range on the card
      { title: 'Social Media Post Design', details: '', qty: 10, price: 0, priceCurrency: 'NONE', cardRef: '' }, // loose match only
      { title: 'Media Buying', details: '', qty: 1, price: 999999, priceCurrency: 'LKR', cardRef: 'made:up' }, // invented
    ],
  }, text, { items: ITEMS, clients: CLIENTS, today: TODAY });
  const by = Object.fromEntries(d.items.map((l) => [l.title, l]));
  assert.equal(d.via, 'ai');
  assert.equal(d.clientId, 'c-wpp'); assert.equal(d.email, 'nimali@wpp.example');
  assert.equal(d.title, 'Launch Campaign Content Production – Sunsilk');
  assert.equal(d.validUntil, '2027-01-10');
  assert.equal(by['Corporate Brand Video'].rate, 350000); assert.equal(by['Corporate Brand Video'].source, 'typed');
  assert.equal(by['Corporate Brand Video'].details, 'Concept and script\nOne-day shoot');
  // The AI's 44,400 wasn't typed, so it is dropped, and the line takes the one fixed card price instead, flagged.
  assert.equal(by['Logo Design'].rate, 44400); assert.equal(by['Logo Design'].source, 'rate_card'); assert.match(by['Logo Design'].note, /Check it fits/);
  assert.equal(by['Company Website'].rate, null); assert.match(by['Company Website'].note, /range/);
  assert.equal(by['Social Media Post Design'].rate, null); assert.match(by['Social Media Post Design'].note, /suggestion/);
  assert.equal(by['Media Buying'].rate, null);
  assert.ok(d.warnings.some((w) => /2 prices you didn’t type/.test(w)), d.warnings.join(' | '));
});

test('AI quotation: a client id that isn’t on the list is ignored; USD is never filled from the LKR card', () => {
  const d = shapeAiQuote({ clientId: 'c-nobody', company: 'Globex', contact: '', brand: '', subject: '', currency: 'USD', validDays: 30, terms: '', note: '',
    items: [{ title: 'Logo Design', details: '', qty: 1, price: 0, priceCurrency: 'NONE', cardRef: ref('Logo design') }, { title: 'Website', details: '', qty: 1, price: 900, priceCurrency: 'USD', cardRef: '' }],
  }, 'Globex in USD: logo, website $900', { items: ITEMS, clients: CLIENTS, today: TODAY });
  assert.equal(d.clientId, null);
  assert.equal(d.items[0].rate, null); assert.match(d.items[0].note, /card is in LKR/);
  assert.equal(d.items[1].rate, 900);
  assert.equal(d.title, 'Logo Design and Website');
  assert.equal(d.validUntil, '2027-01-26');
});

test('AI quotation: card prices, emails and phones are never sent to the AI', async () => {
  const g = fakeGemini({ clientId: '', company: 'WPP Media', contact: '', brand: '', subject: 'Logo', currency: 'LKR', validDays: 0, terms: '', note: '', items: [{ title: 'Logo Design', details: '', qty: 1, price: 0, priceCurrency: 'NONE', cardRef: ref('Logo design') }] });
  const d = await draftQuote(AI_ENV, 'for WPP Media, a logo', { items: ITEMS, terms: ['50% advance.'], clients: CLIENTS, today: TODAY }, { fetchImpl: g.fetchImpl });
  assert.equal(d.via, 'ai'); assert.equal(d.items[0].rate, 44400);
  const sent = JSON.stringify(g.calls[0].body);
  for (const secret of ['44400', '44,400', '111000', '7700', '88800', 'nimali@wpp.example', '0770000001']) assert.ok(!sent.includes(secret), secret);
  assert.ok(sent.includes('Logo design')); assert.ok(!sent.includes('50% advance.')); assert.equal(d.terms, '50% advance.');
});

test('AI quotation: when the AI fails or is off, the built-in reader still makes the draft', async () => {
  const text = 'Quotation for Acme Holdings\n- Logo design\n- Website LKR 120,000';
  const quota = fakeGemini({}, { status: 429 });
  const a = await draftQuote(AI_ENV, text, { items: ITEMS, today: TODAY }, { fetchImpl: quota.fetchImpl });
  assert.equal(a.via, 'rules'); assert.match(a.aiNote, /free AI limit/); assert.equal(a.company, 'Acme Holdings');
  const off = fakeGemini({});
  const b = await draftQuote({}, text, { items: ITEMS, today: TODAY }, { fetchImpl: off.fetchImpl });
  assert.equal(b.via, 'rules'); assert.equal(off.calls.length, 0); assert.ok(!b.aiNote);
  assert.equal(b.title, 'Logo design and Website'); // a plain subject when none was typed
});
test('standard terms survive fallback drafts without truncation', async () => { const terms = ['First clause '.repeat(60), 'Second clause']; const quota = fakeGemini({}, { status: 429 }); const options = { items: ITEMS, terms, today: TODAY }; assert.equal((await draftQuote({}, 'Logo design', options)).terms, terms.join('\n')); assert.equal((await draftQuote(AI_ENV, 'Logo design', options, { fetchImpl: quota.fetchImpl })).terms, terms.join('\n')); assert.equal((await draftQuote({}, 'Logo design', { items: ITEMS, today: TODAY })).terms, ''); });

/* ---------- Invoices ---------- */

test('month words: this/next/last month and month names, across the year end', () => {
  assert.equal(readMonth('for Elite, this month', TODAY), '2026-12');
  assert.equal(readMonth('next month please', TODAY), '2027-01');
  assert.equal(readMonth('January invoice', TODAY), '2027-01');
  assert.equal(readMonth('December invoice', '2027-01-04'), '2026-12');
  assert.equal(readMonth('Nov 2026', TODAY), '2026-11');
  assert.equal(readMonth('the usual', TODAY), null);
  assert.equal(moveMonth('Monthly Retainer - December 2026', '2026-12', '2027-01'), 'Monthly Retainer - January 2027');
  assert.equal(moveMonth('Social media (Dec-26)', '2026-12', '2027-01'), 'Social media (Jan-27)');
  assert.equal(moveMonth('Shoot in December', '2026-12', '2027-01'), 'Shoot in December'); // no year: left alone
});

test('the client is found by name only when it’s clear', () => {
  const clients = [...CLIENTS, { id: 'c-elite2', name: 'Elite Motors', company: '' }];
  assert.equal(findClientInText("For Elite Holdings, this month's invoice", clients).id, 'c-elite');
  assert.equal(findClientInText('for wpp media, december', clients).id, 'c-wpp');
  assert.equal(findClientInText('for Elite, this month', clients), null); // not a whole name
  assert.equal(findClientInText('for Kasun Perera', clients).id, 'c-elite');
  assert.equal(findClientInText('invoice for Initech', clients), null);
});

const row = (o) => ({ status: 'due', currency: 'LKR', title: '', amount: 0, issue_date: '2026-11-28', created_at: '2026-11-28T00:00:00Z', data: '{}', ...o });
const PREV = [
  row({ id: 'INV1', client_id: 'c-elite', number: 'INV-000140', title: 'Monthly Retainer - November 2026', amount: 265000, issue_date: '2026-11-28',
    data: JSON.stringify({ doc: { period: 'November 2026', terms: 'Net 15', note: 'Meta ad spend is billed separately.', items: [{ title: 'Social Media Retainer - November 2026', details: '14 posts\n5 reels', qty: 1, rate: 250000 }, { title: 'Extra reel', details: '', qty: 1, rate: 15000 }] } }) }),
  row({ id: 'INV0', client_id: 'c-elite', number: 'INV-000120', title: 'Monthly Retainer - October 2026', amount: 1, issue_date: '2026-10-28' }),
];

test('“For Elite, this month’s invoice”: the last invoice is repeated for December at its own prices', () => {
  const intent = readInvoiceText("For Elite Holdings, this month's invoice", CLIENTS, TODAY);
  const d = buildInvoiceDraft({ text: "For Elite Holdings, this month's invoice", intent, clients: CLIENTS, invoices: PREV, today: TODAY });
  assert.equal(d.clientId, 'c-elite');
  assert.equal(d.title, 'Monthly Retainer - December 2026');
  assert.equal(d.doc.period, 'December 2026');
  assert.deepEqual(d.doc.items.map((i) => [i.title, i.rate]), [['Social Media Retainer - December 2026', 250000], ['Extra reel', 15000]]);
  assert.equal(d.doc.items[0].details, '14 posts\n5 reels');
  assert.equal(d.doc.terms, 'Net 15'); assert.equal(d.dueDate, '2027-01-11');
  assert.equal(d.doc.note, 'Meta ad spend is billed separately.');
  assert.deepEqual(d.basedOn, { id: 'INV1', number: 'INV-000140', period: 'November 2026' });
  assert.equal(d.warnings.length, 0, d.warnings.join(' | '));
});

test('invoice: a duplicate month, an unknown client and invented prices are all flagged', () => {
  const dec = [row({ id: 'INV2', client_id: 'c-elite', number: 'INV-000150', data: JSON.stringify({ doc: { period: 'December 2026', items: [{ title: 'Retainer', qty: 1, rate: 1000 }] } }) }), ...PREV];
  const dup = buildInvoiceDraft({ text: 'Elite Holdings this month', intent: { clientId: 'c-elite', items: [] }, clients: CLIENTS, invoices: dec, today: TODAY });
  assert.ok(dup.warnings.some((w) => /already has an invoice for December 2026 \(INV-000150\)/.test(w)));
  const none = buildInvoiceDraft({ text: 'for Initech this month', intent: readInvoiceText('for Initech this month', CLIENTS, TODAY), clients: CLIENTS, invoices: [], today: TODAY });
  assert.equal(none.clientId, null); assert.match(none.warnings[0], /Choose the client/);
  const typed = buildInvoiceDraft({
    text: 'WPP Media, Sunsilk, January: 10 static posts at 9,000 each', clients: CLIENTS, invoices: [], cardItems: ITEMS, today: TODAY, via: 'ai',
    intent: { clientId: 'c-wpp', period: '2027-01', brand: 'Sunsilk', subject: 'Social Media Content - January 2027', currency: 'LKR', items: [
      { title: 'Static Social Media Posts', details: '', qty: 10, price: 9000, priceCurrency: 'LKR', cardRef: '' },
      { title: 'Community Management', details: '', qty: 1, price: 40000, priceCurrency: 'LKR', cardRef: '' }, // never typed
      { title: 'Logo Design', details: '', qty: 1, price: 0, priceCurrency: 'NONE', cardRef: ref('Logo design') },
    ] },
  });
  const by = Object.fromEntries(typed.doc.items.map((i) => [i.title, i]));
  assert.equal(typed.title, 'Social Media Content - January 2027'); assert.equal(typed.brand, 'Sunsilk'); assert.equal(typed.doc.period, 'January 2027');
  assert.equal(by['Static Social Media Posts'].rate, 9000); assert.equal(by['Static Social Media Posts'].qty, 10);
  assert.equal(by['Community Management'].rate, '');
  assert.equal(by['Logo Design'].rate, 44400);
  assert.ok(typed.warnings.some((w) => /a price you didn’t type/.test(w)));
  assert.ok(typed.warnings.some((w) => /1 line still needs a price/.test(w)));
});

test('invoice: with a brand named, only that brand’s last invoice is repeated', () => {
  const invs = [
    row({ id: 'A', client_id: 'c-wpp', number: 'INV-9', data: JSON.stringify({ brand: 'Lifebuoy', doc: { period: 'November 2026', items: [{ title: 'Lifebuoy retainer', qty: 1, rate: 100 }] } }) }),
    row({ id: 'B', client_id: 'c-wpp', number: 'INV-8', issue_date: '2026-11-20', data: JSON.stringify({ brand: 'Sunsilk', doc: { period: 'November 2026', items: [{ title: 'Sunsilk retainer', qty: 1, rate: 200 }] } }) }),
  ];
  const d = buildInvoiceDraft({ text: 'WPP Media Sunsilk this month', intent: { clientId: 'c-wpp', brand: 'Sunsilk', items: [] }, clients: CLIENTS, invoices: invs, today: TODAY });
  assert.equal(d.basedOn.number, 'INV-8'); assert.equal(d.doc.items[0].rate, 200);
  const other = buildInvoiceDraft({ text: 'WPP Media Dove this month', intent: { clientId: 'c-wpp', brand: 'Dove', items: [] }, clients: CLIENTS, invoices: invs, today: TODAY });
  assert.equal(other.basedOn, null); assert.ok(other.warnings.some((w) => /No previous invoice for Dove/.test(w)));
});

test('invoice AI: no invoice amounts or contact details go to the AI', async () => {
  const g = fakeGemini({ clientId: 'c-elite', period: '2026-12', brand: '', po: '', subject: '', currency: 'NONE', items: [] });
  const d = await draftInvoice(AI_ENV, "Elite this month's invoice", { clients: CLIENTS, loadInvoices: async () => PREV, today: TODAY }, { fetchImpl: g.fetchImpl });
  assert.equal(d.via, 'ai'); assert.equal(d.clientId, 'c-elite'); assert.equal(d.doc.items[0].rate, 250000);
  const sent = JSON.stringify(g.calls[0].body);
  for (const secret of ['250000', '265000', '15000', 'kasun@elite.example', '0770000002', 'INV-000140']) assert.ok(!sent.includes(secret), secret);
});

/* ---------- The Hub API ---------- */

function makeD1() {
  const db = new DatabaseSync(':memory:');
  for (const f of readdirSync(new URL('../migrations', import.meta.url)).filter((x) => x.endsWith('.sql')).sort()) db.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
  });
  return { db, prepare: (sql) => stmt(sql), batch: async (l) => { for (const s of l) await s.run(); } };
}
const req = (body, method = 'POST') => new Request('https://hub.test/api/x', { method, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
const j = async (res) => ({ status: res.status, body: await res.json() });

test('Hub: Create invoice drafts from a sentence and saves nothing', async () => {
  const env = { DB: makeD1() };
  const at = '2026-11-28T00:00:00Z';
  env.DB.db.prepare("INSERT INTO billing_clients (id, token, created_at, updated_at, name, company) VALUES ('c-elite', 'tok-elite-0000000000000000000000', ?, ?, 'Kasun Perera', 'Elite Holdings')").run(at, at);
  const p = PREV[0];
  env.DB.db.prepare('INSERT INTO invoices (id, client_id, created_at, updated_at, number, title, currency, amount, issue_date, status, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(p.id, p.client_id, at, at, p.number, p.title, p.currency, p.amount, p.issue_date, p.status, p.data);
  assert.equal((await invoiceDraftPost({ request: req({ text: ' ' }), env })).status, 400);
  const r = await j(await invoiceDraftPost({ request: req({ text: "For Elite Holdings, this month's invoice" }), env }));
  assert.equal(r.status, 200);
  assert.equal(r.body.draft.clientId, 'c-elite'); assert.equal(r.body.draft.via, 'rules');
  assert.equal(r.body.draft.doc.items[0].rate, 250000);
  assert.equal(r.body.draft.doc.note, 'Meta ad spend is billed separately.');
  assert.equal(env.DB.db.prepare('SELECT COUNT(*) n FROM invoices').get().n, 1);
});

test('Hub: Create quotation falls back to the built-in reader when the AI is unreachable', async () => {
  const env = { DB: makeD1(), ...AI_ENV, GEMINI_API_BASE: 'http://127.0.0.1:9' }; // nothing listens there
  await cardPut({ request: req({ text: CARD_TEXT }, 'PUT'), env, data: { admin: { email: 'finance@example.test', billing: true } } });
  const r = await j(await quoteDraftPost({ request: req({ text: 'Quotation for Acme Holdings\n- Logo design' }), env }));
  assert.equal(r.status, 200);
  assert.equal(r.body.draft.via, 'rules'); assert.match(r.body.draft.aiNote, /built-in rules/);
  assert.equal(r.body.draft.items[0].rate, 44400);
  assert.equal(env.DB.db.prepare('SELECT COUNT(*) n FROM quotations').get().n, 0);
});

test('the real rate card is never in the repository', () => {
  assert.match(readFileSync(new URL('../.gitignore', import.meta.url), 'utf8'), /^private\/rate-card\/$/m);
});
test('invoice: card conditions survive rules and AI without being sent to AI', async () => { const cardTerms = ['Synthetic clause one', 'Synthetic clause two']; const opts = { clients: CLIENTS, cardItems: ITEMS, cardTerms, today: TODAY }; const rules = await draftInvoice({}, 'For WPP Media, logo design', opts); assert.equal(rules.doc.conditions, cardTerms.join('\n')); const g = fakeGemini({ clientId: 'c-wpp', period: '2026-12', brand: '', po: '', subject: '', currency: 'NONE', items: [] }); const ai = await draftInvoice(AI_ENV, 'For WPP Media, logo design', opts, { fetchImpl: g.fetchImpl }); assert.equal(ai.via, 'ai'); assert.equal(ai.doc.conditions, cardTerms.join('\n')); assert.ok(!JSON.stringify(g.calls[0].body).includes(cardTerms[0])); });
test('invoice: repeating preserves reviewed conditions, including a deliberate blank', () => { for (const conditions of ['Custom clause', '']) { const data = JSON.parse(PREV[0].data); data.doc.conditions = conditions; const old = [{ ...PREV[0], data: JSON.stringify(data) }]; const d = buildInvoiceDraft({ text: "For Elite Holdings, this month's invoice", intent: readInvoiceText("For Elite Holdings, this month's invoice", CLIENTS, TODAY), clients: CLIENTS, invoices: old, cardTerms: ['Default clause'], today: TODAY }); assert.equal(d.doc.conditions, conditions); } });
test('invoice: conditions save without truncation and excessive text is rejected', async () => { const { cleanInvoice } = await import('../functions/_lib/billing.js'); const body = { number: 'INV-TEST', items: [{ title: 'Service', qty: 1, rate: 1 }], conditions: 'First clause\nSecond clause' }; const saved = cleanInvoice(body); assert.equal(saved.fields.doc.conditions, body.conditions); assert.ok(cleanInvoice({ ...body, conditions: 'x'.repeat(20001) }).error); });
test('Hub invoice draft reads stored synthetic card conditions without saving an invoice', async () => { const env = { DB: makeD1() }; const card = { ...JSON.parse(CARD_TEXT), terms: ['Synthetic alpha', 'Synthetic beta'] }; assert.equal((await cardPut({ request: req({ text: JSON.stringify(card) }, 'PUT'), env, data: { admin: { email: 'finance@example.test' } } })).status, 200); const r = await j(await invoiceDraftPost({ request: req({ text: 'Logo design' }), env })); assert.equal(r.status, 200); assert.equal(r.body.draft.doc.conditions, card.terms.join('\n')); assert.equal(env.DB.db.prepare('SELECT COUNT(*) n FROM invoices').get().n, 0); });
test('Hub invoice item edits preserve omitted conditions and allow deliberate removal', async () => { const { onRequestPatch } = await import('../functions/api/admin/billing/invoices/[id]/index.js'); const env = { DB: makeD1() }; const at = '2026-11-28T00:00:00Z'; env.DB.db.prepare('INSERT INTO billing_clients (id, token, created_at, updated_at, name) VALUES (?, ?, ?, ?, ?)').run('c', 'token-000000000000000000000000000', at, at, 'Test'); const data = JSON.stringify({ doc: { items: [{ title: 'Service', qty: 1, rate: 1 }], conditions: 'Reviewed terms' } }); env.DB.db.prepare('INSERT INTO invoices (id, client_id, created_at, updated_at, number, title, currency, amount, issue_date, status, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run('i', 'c', at, at, 'INV-1', 'Service', 'LKR', 1, '2026-11-28', 'due', data); const patch = async (body) => j(await onRequestPatch({ request: req(body, 'PATCH'), env, params: { id: 'i' }, data: { admin: { email: 'finance@example.test' } } })); const items = [{ title: 'Service', qty: 1, rate: 2 }]; assert.equal((await patch({ items })).status, 200); assert.equal(JSON.parse(env.DB.db.prepare('SELECT data FROM invoices WHERE id = ?').get('i').data).doc.conditions, 'Reviewed terms'); assert.equal((await patch({ items, conditions: '' })).status, 200); assert.equal(JSON.parse(env.DB.db.prepare('SELECT data FROM invoices WHERE id = ?').get('i').data).doc.conditions, ''); });
test('invoice sheet renders multiline conditions only when present', async () => { const { build } = await import('esbuild'); const fs = await import('node:fs'); const path = await import('node:path'); const os = await import('node:os'); const { createRequire } = await import('node:module'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'invoice-doc-')); try { const outfile = path.join(dir, 'invoice.cjs'); await build({ stdin: { contents: "export { default as InvoiceDoc } from './src/components/InvoiceDoc.jsx'; export { renderToStaticMarkup } from 'react-dom/server'; export { createElement } from 'react';", resolveDir: new URL('..', import.meta.url).pathname, loader: 'js' }, bundle: true, format: 'cjs', platform: 'node', outfile, jsx: 'automatic', loader: { '.js': 'jsx', '.css': 'empty' }, logLevel: 'silent' }); const m = createRequire(import.meta.url)(outfile); const inv = { number: 'INV-TEST', currency: 'LKR', amount: 1, status: 'due', doc: { items: [{ title: 'Service', qty: 1, rate: 1 }], conditions: 'Synthetic one\nSynthetic two' } }; const render = (invoice) => m.renderToStaticMarkup(m.createElement(m.InvoiceDoc, { inv: invoice, client: { name: 'Test' }, company: {} })); const html = render(inv); assert.match(html, /Terms and conditions/); assert.ok(html.includes(inv.doc.conditions)); assert.match(readFileSync(new URL('../src/styles/invoice.css', import.meta.url), 'utf8'), /white-space:pre-line/); assert.doesNotMatch(render({ ...inv, doc: { ...inv.doc, conditions: '' } }), /Terms and conditions/); } finally { fs.rmSync(dir, { recursive: true, force: true }); } });
