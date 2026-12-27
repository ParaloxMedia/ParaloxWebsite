// Free-form Create invoice / Create quotation: "we did three static for this client; give an invoice".
// AI path (fake Gemini, no real calls), the built-in reader used when AI is off or fails, and the
// manual forms. Synthetic rate card and clients: no real prices or client data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { flattenCard } from '../functions/_lib/rateCard.js';
import { cardChoice, clientCandidates, companyPhrase, detectKind, readWorkItems } from '../functions/_lib/workText.js';
import { draftInvoice, readInvoiceText } from '../functions/_lib/invoiceDraft.js';
import { draftQuote, rulesQuote } from '../functions/_lib/quoteAi.js';
import { onRequestPost as invoiceDraftPost } from '../functions/api/admin/billing/invoices/draft.js';
import { onRequestPost as invoiceCreate } from '../functions/api/admin/billing/invoices/index.js';
import { onRequestPost as quoteDraftPost } from '../functions/api/admin/billing/quotations/draft.js';
import { onRequestPost as quoteCreate } from '../functions/api/admin/billing/quotations/index.js';
import { onRequestPut as cardPut } from '../functions/api/admin/billing/rate-card.js';

// Synthetic card with the shorthand cases: two "static" items at different prices, reels in a matrix.
const CARD = {
  pillars: [{ key: 'media', name: 'Media', sheets: [{ title: 'Social', blocks: [
    { type: 'lists', title: 'Social', groups: [{ title: 'Posts', rows: [
      { name: 'Static Social Media Post', price: { lkr: 1111 } },
      { name: 'Static Web Banner', price: { lkr: 2222 } },
      { name: 'Logo Design', price: { lkr: 3333 } },
      { name: 'Company Website', price: { lkr: 4444, plus: true } },
    ] }] },
    { type: 'matrix', title: 'Reels', cols: ['30 seconds', '60 seconds'], rows: [{ name: 'Reel Edit', cells: [{ lkr: 5555 }, { lkr: 6666 }] }] },
  ] }] }],
};
const ITEMS = flattenCard(CARD);
const ref = (name) => ITEMS.find((i) => i.name === name).ref;
const CLIENTS = [
  { id: 'c-wpp', name: 'Nimali Silva', company: 'WPP Media', email: 'n@wpp.example', phone: '0770000001' },
  { id: 'c-eh', name: 'Kasun Perera', company: 'Elite Holdings', email: 'k@eh.example', phone: '0770000002' },
  { id: 'c-em', name: 'Ravi Fernando', company: 'Elite Motors', email: 'r@em.example', phone: '0770000003' },
];
const TODAY = '2026-12-27';
const AI_ENV = { GEMINI_API_KEY: 'test-key', BILLING_AI_FREE_TIER_OK: 'yes' };
function fakeGemini(out) {
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push(JSON.parse(init.body)); return new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(out) }] } }] })); };
  return { fetchImpl, calls };
}

/* ---------- Reading the sentence ---------- */

test('what was asked for: invoice, quotation or not said', () => {
  assert.equal(detectKind('we did three static for this client; give an invoice'), 'invoice');
  assert.equal(detectKind('quote WPP for a logo'), 'quotation');
  assert.equal(detectKind('three static for WPP'), null);
});

test('clients: a whole name picks one; a shared word lists the choices; nothing is guessed', () => {
  assert.equal(clientCandidates('three static for WPP Media', CLIENTS).exact.id, 'c-wpp');
  assert.equal(clientCandidates('for Kasun Perera', CLIENTS).exact.id, 'c-eh');
  const elite = clientCandidates('three static for Elite', CLIENTS);
  assert.equal(elite.exact, null); assert.deepEqual(elite.clients.map((c) => c.id), ['c-eh', 'c-em']);
  assert.deepEqual(clientCandidates('for this client', CLIENTS).clients, []);
  assert.deepEqual(clientCandidates('a media group', CLIENTS).clients, []); // common words alone match nobody
  assert.equal(companyPhrase('quote for Acme Holdings: logo'), 'Acme Holdings');
  assert.equal(companyPhrase('For Elite Holdings, this month'), 'Elite Holdings');
  assert.equal(companyPhrase('for this client'), '');
});

test('work pieces: number words, units, thousands, months and filler words', () => {
  const t = (s) => readWorkItems(s, { clientNames: ['WPP Media'] }).map((i) => [i.title, i.qty, i.price?.amount ?? null]);
  assert.deepEqual(t('we did three static for WPP Media; give an invoice'), [['Static', 3, null]]);
  assert.deepEqual(t('10 static social media posts, a logo design and a 5 page website LKR 200,000'), [['Static social media posts', 10, null], ['Logo design', 1, null], ['5 page website', 1, 200000]]);
  assert.deepEqual(t('2 reels LKR 60,000 for WPP Media'), [['2 reels', 1, 60000]]); // a price without "each" is for all of them
  assert.deepEqual(t('3 reels at 30k each'), [['Reels', 3, 30000]]);
  assert.deepEqual(t("For WPP Media, this month's invoice"), []);
});

test('the rate card: one fitting item, several with different prices, or none', () => {
  assert.equal(cardChoice('Static social media posts', ITEMS).item.name, 'Static Social Media Post');
  assert.deepEqual(cardChoice('Static', ITEMS).options.map((o) => o.name).sort(), ['Static Social Media Post', 'Static Web Banner']);
  assert.deepEqual(cardChoice('Catering', ITEMS), {});
});

/* ---------- Invoice ---------- */

test('invoice, built-in reader: "three static social media posts for this client" from the client page', async () => {
  const d = await draftInvoice({}, 'we did three static social media posts for this client', { clients: CLIENTS, cardItems: ITEMS, today: TODAY, clientHint: 'c-wpp' });
  assert.equal(d.via, 'rules'); assert.equal(d.clientId, 'c-wpp');
  assert.deepEqual(d.doc.items.map((i) => [i.title, i.qty, i.rate]), [['Static Social Media Post', 3, 1111]]);
  assert.equal(d.lines[0].source, 'rate_card');
  assert.equal(d.title, 'Static Social Media Post - December 2026');
  assert.deepEqual(d.warnings, []);
});

test('invoice, built-in reader: unclear work and an unclear client are asked about, never priced or picked', async () => {
  const d = await draftInvoice({}, 'three static for Elite, give an invoice', { clients: CLIENTS, cardItems: ITEMS, today: TODAY });
  assert.equal(d.clientId, null);
  assert.deepEqual(d.clientOptions.map((c) => c.name), ['Elite Holdings', 'Elite Motors']);
  assert.match(d.warnings[0], /Which client\? Elite Holdings or Elite Motors/);
  assert.equal(d.doc.items[0].rate, '');
  assert.deepEqual(d.lines[0].options.map((o) => [o.name, o.lkr]).sort(), [['Static Social Media Post', 1111], ['Static Web Banner', 2222]]);
  assert.ok(d.warnings.some((w) => /1 line still needs a price/.test(w)));
  // No client named and no client page: none is picked.
  const none = await draftInvoice({}, 'we did three static social media posts, invoice', { clients: CLIENTS, cardItems: ITEMS, today: TODAY });
  assert.equal(none.clientId, null); assert.deepEqual(none.clientOptions, []); assert.match(none.warnings[0], /Choose the client/);
  const unknownHint = await draftInvoice({}, 'logo for this client', { clients: CLIENTS, cardItems: ITEMS, today: TODAY, clientHint: 'c-gone' });
  assert.equal(unknownHint.clientId, null);
  // A starting price ("+") is never used as the amount.
  const w = await draftInvoice({}, 'company website for WPP Media', { clients: CLIENTS, cardItems: ITEMS, today: TODAY });
  assert.equal(w.doc.items[0].rate, ''); assert.match(w.lines[0].note, /Enter the price/);
  assert.equal((await draftInvoice({}, 'logo for WPP Media, quote it', { clients: CLIENTS, cardItems: ITEMS, today: TODAY })).suggestKind, 'quotation');
});

test('invoice, built-in reader: "this month’s invoice" still repeats the last invoice', () => {
  const intent = readInvoiceText("For Elite Holdings, this month's invoice", CLIENTS, TODAY, { cardItems: ITEMS });
  assert.equal(intent.clientId, 'c-eh'); assert.deepEqual(intent.items, []);
});

test('invoice, AI: shorthand understood, its card pick priced by the Hub, its invented price dropped, no prices or contacts sent', async () => {
  const g = fakeGemini({ clientId: '', period: '2026-12', brand: '', po: '', subject: 'Social Media Content - December 2026', currency: 'LKR', items: [
    { title: 'Static Social Media Posts', details: '', qty: 3, price: 0, priceCurrency: 'NONE', cardRef: ref('Static Social Media Post') },
    { title: 'Community Management', details: '', qty: 1, price: 25000, priceCurrency: 'LKR', cardRef: '' },
  ] });
  const d = await draftInvoice(AI_ENV, 'we did three static for this client; give an invoice', { clients: CLIENTS, cardItems: ITEMS, today: TODAY, clientHint: 'c-wpp' }, { fetchImpl: g.fetchImpl });
  assert.equal(d.via, 'ai'); assert.equal(d.clientId, 'c-wpp'); // "this client": the page's client
  assert.deepEqual(d.doc.items.map((i) => [i.title, i.qty, i.rate]), [['Static Social Media Posts', 3, 1111], ['Community Management', 1, '']]);
  assert.ok(d.warnings.some((w) => /a price you didn’t type/.test(w)));
  const sent = JSON.stringify(g.calls[0]);
  assert.match(sent, /Opened from client: c-wpp \| WPP Media/);
  assert.match(sent, /static.*static social media post/i); // the shorthand rule is in the prompt
  for (const secret of ['1111', '2222', '3333', 'n@wpp.example', '0770000001']) assert.ok(!sent.includes(secret), secret);
});

test('invoice, AI: when the AI can’t tell which client, the choices are offered', async () => {
  const g = fakeGemini({ clientId: '', period: '', brand: '', po: '', subject: '', currency: 'NONE', items: [{ title: 'Logo Design', details: '', qty: 1, price: 0, priceCurrency: 'NONE', cardRef: ref('Logo Design') }] });
  const d = await draftInvoice(AI_ENV, 'logo for Elite, invoice', { clients: CLIENTS, cardItems: ITEMS, today: TODAY }, { fetchImpl: g.fetchImpl });
  assert.equal(d.clientId, null); assert.equal(d.clientOptions.length, 2); assert.equal(d.doc.items[0].rate, 3333);
});

test('invoice: the AI failing falls back to the built-in reader with the same result', async () => {
  const fail = async () => new Response('{}', { status: 429 });
  const d = await draftInvoice(AI_ENV, 'we did three static social media posts for WPP Media', { clients: CLIENTS, cardItems: ITEMS, today: TODAY }, { fetchImpl: fail });
  assert.equal(d.via, 'rules'); assert.match(d.aiNote, /free AI limit/);
  assert.equal(d.doc.items[0].rate, 1111);
});

/* ---------- Quotation ---------- */

test('quotation, built-in reader: a one-line sentence for a new prospect', () => {
  const d = rulesQuote('quote for Acme Holdings: logo design and 3 reels at 30k each', { items: ITEMS, clients: CLIENTS, today: TODAY });
  assert.equal(d.via, 'rules'); assert.equal(d.company, 'Acme Holdings'); assert.equal(d.clientId, null);
  const by = Object.fromEntries(d.items.map((l) => [l.title, l]));
  assert.equal(by['Logo Design'].rate, 3333); assert.equal(by['Logo Design'].source, 'rate_card');
  assert.equal(by.Reels.rate, 30000); assert.equal(by.Reels.qty, 3); assert.equal(by.Reels.source, 'typed');
  const s = rulesQuote('we did three static for Elite; give a quotation', { items: ITEMS, clients: CLIENTS, today: TODAY });
  assert.equal(s.clientOptions.length, 2); assert.equal(s.items[0].qty, 3); assert.equal(s.items[0].rate, null);
  assert.match(s.items[0].note, /Several rate-card options/);
  // The one-item-per-line format still goes through the line reader.
  const lines = rulesQuote('Quotation for Acme Holdings\n- Logo design', { items: ITEMS, clients: CLIENTS, today: TODAY });
  assert.equal(lines.company, 'Acme Holdings'); assert.equal(lines.items[0].rate, 3333);
});

test('quotation, AI: free-form request worded by the AI, prices checked, invoice wording noticed', async () => {
  const g = fakeGemini({ clientId: 'c-wpp', company: 'WPP Media', contact: '', brand: '', subject: 'Social Media Content Production', currency: 'LKR', validDays: 0, terms: '', note: '',
    items: [{ title: 'Static Social Media Posts', details: 'Design and copy', qty: 3, price: 0, priceCurrency: 'NONE', cardRef: ref('Static Social Media Post') }] });
  const d = await draftQuote(AI_ENV, 'we did three static for WPP Media, need an invoice', { items: ITEMS, clients: CLIENTS, today: TODAY }, { fetchImpl: g.fetchImpl });
  assert.equal(d.via, 'ai'); assert.equal(d.clientId, 'c-wpp'); assert.equal(d.items[0].rate, 1111); assert.equal(d.items[0].qty, 3);
  assert.equal(d.suggestKind, 'invoice');
});

/* ---------- Hub API, AI off and manual ---------- */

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
const admin = { admin: { email: 'finance@example.test', billing: true } };

async function hub() {
  const env = { DB: makeD1() };
  const at = '2026-12-01T00:00:00Z';
  for (const c of CLIENTS) env.DB.db.prepare('INSERT INTO billing_clients (id, token, created_at, updated_at, name, company, email, phone) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(c.id, `tok${c.id}`.padEnd(32, 'x'), at, at, c.name, c.company, c.email, c.phone);
  await cardPut({ request: req({ text: JSON.stringify(CARD) }, 'PUT'), env, data: admin });
  return env;
}

test('Hub: free-form invoice draft from a client page (AI off), then saved as edited; nothing saved before', async () => {
  const env = await hub();
  const r = await j(await invoiceDraftPost({ request: req({ text: 'we did three static social media posts for this client', clientId: 'c-wpp' }), env }));
  assert.equal(r.status, 200); assert.equal(r.body.draft.clientId, 'c-wpp'); assert.equal(r.body.draft.doc.items[0].rate, 1111);
  assert.equal(env.DB.db.prepare('SELECT COUNT(*) n FROM invoices').get().n, 0);
  const saved = await j(await invoiceCreate({ request: req({ clientId: 'c-wpp', number: 'INV-000201', title: r.body.draft.title, currency: 'LKR', issueDate: TODAY, dueDate: '2027-01-03', items: r.body.draft.doc.items.map((i) => ({ ...i, rate: 1200 })), period: r.body.draft.doc.period }), env, data: admin }));
  assert.equal(saved.status, 201); assert.equal(saved.body.invoice.amount, 3600);
});

test('Hub: the manual invoice and quotation forms work without any draft', async () => {
  const env = await hub();
  const inv = await j(await invoiceCreate({ request: req({ clientId: 'c-eh', number: 'INV-000300', title: 'Retainer', currency: 'LKR', items: [{ title: 'Retainer', qty: 1, rate: 50000 }] }), env, data: admin }));
  assert.equal(inv.status, 201); assert.equal(inv.body.invoice.amount, 50000);
  assert.equal((await invoiceCreate({ request: req({ clientId: 'nobody', number: 'X', items: [{ title: 'a', qty: 1, rate: 1 }] }), env, data: admin })).status, 400);
  const q = await j(await quoteCreate({ request: req({ number: 'Q-2026-050', company: 'Acme Holdings', currency: 'LKR', issueDate: TODAY, status: 'draft', items: [{ title: 'Logo', qty: 1, rate: null }] }), env, data: admin }));
  assert.equal(q.status, 200); assert.equal(q.body.quotation.items[0].rate, null);
});

test('Hub: free-form quotation draft (AI off) offers the Elite choices', async () => {
  const env = await hub();
  const r = await j(await quoteDraftPost({ request: req({ text: 'we did three static for Elite; give a quotation' }), env }));
  assert.equal(r.status, 200); assert.equal(r.body.draft.via, 'rules');
  assert.deepEqual(r.body.draft.clientOptions.map((c) => c.id), ['c-eh', 'c-em']);
  assert.equal(env.DB.db.prepare('SELECT COUNT(*) n FROM quotations').get().n, 0);
});
