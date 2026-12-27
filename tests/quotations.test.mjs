// Quotations: reading typed instructions, rate-card suggestions (synthetic fixture card, not real
// prices), saving and editing in the Hub, billing-only access, and the client's link. In-memory
// SQLite with the real migrations; no network, no AI, nothing sent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { cleanCard, flattenCard, matchItems, priceKind, priceText } from '../functions/_lib/rateCard.js';
import { buildDraft, matchClient, nextQuoteNumber, parseInstruction, readItem, readPrice } from '../functions/_lib/quotations.js';
import { onRequest as billingGate } from '../functions/api/admin/billing/_middleware.js';
import { onRequestGet as listGet, onRequestPost as createPost } from '../functions/api/admin/billing/quotations/index.js';
import { onRequestGet as oneGet, onRequestPatch as onePatch, onRequestDelete as oneDelete } from '../functions/api/admin/billing/quotations/[id].js';
import { onRequestPost as draftPost } from '../functions/api/admin/billing/quotations/draft.js';
import { onRequestGet as cardGet, onRequestPut as cardPut, onRequestDelete as cardDelete } from '../functions/api/admin/billing/rate-card.js';
import { onRequestGet as publicGet } from '../functions/api/quote/[token].js';
import { previewFor } from '../functions/quote/[[path]].js';

const CARD_TEXT = readFileSync(new URL('./fixtures/rate-card.fixture.json', import.meta.url), 'utf8');
const CARD = JSON.parse(CARD_TEXT);
const ITEMS = flattenCard(CARD);
const item = (name) => ITEMS.find((i) => i.name === name);

/* ---------- Rate card ---------- */

test('the rate card flattens every block type, with what each price allows', () => {
  const names = ITEMS.map((i) => i.name);
  for (const n of ['Company website', 'Landing page', 'Online store', 'Custom web app', 'Logo design', 'Brand guidelines', 'Social media post design', 'Reel edit (Basic)', 'Reel edit (Pro)', 'Social media management', 'Photography day']) assert.ok(names.includes(n), n);
  assert.equal(item('Logo design').kind, 'fixed');
  assert.equal(item('Company website').kind, 'range');
  assert.equal(item('Online store').kind, 'from');
  assert.equal(item('Custom web app').kind, 'quote');
  assert.equal(item('Photography day').kind, 'text');
  assert.equal(item('Social media post design').unit, 'per post');
  assert.equal(priceText({ lkr: 55500, to: 66600 }), 'LKR 55,500–66,600');
  assert.equal(priceText({ lkr: 250000, plus: true }), 'LKR 250,000+');
  assert.equal(priceText({ lkr: 7700, unit: 'per post' }), 'LKR 7,700 per post');
  assert.equal(priceKind({ lkr: -5 }).kind, 'none');
  assert.equal(priceKind({ lkr: 'abc' }).kind, 'none');
  assert.equal(new Set(ITEMS.map((i) => i.ref)).size, ITEMS.length);
});

test('a bad rate card upload is refused with a clear reason', () => {
  assert.match(cleanCard('').error, /Choose/);
  assert.match(cleanCard('{oops').error, /valid JSON/);
  assert.match(cleanCard('{"title":"x"}').error, /no pillars/);
  assert.match(cleanCard(JSON.stringify({ pillars: [] })).error, /No priced items/);
  assert.match(cleanCard('x'.repeat(600 * 1024)).error, /too large/);
  assert.ok(cleanCard(CARD_TEXT).card);
});

test('matching needs real words in common', () => {
  assert.equal(matchItems('Logo design', ITEMS)[0].item.name, 'Logo design');
  assert.equal(matchItems('social media posts', ITEMS)[0].item.name.startsWith('Social media'), true);
  assert.deepEqual(matchItems('catering for 40 people', ITEMS), []);
  assert.deepEqual(matchItems('the and for', ITEMS), []);
});

/* ---------- Reading what was typed ---------- */

test('prices are read only when written as prices', () => {
  assert.deepEqual(readPrice('Logo LKR 40,000'), { amount: 40000, currency: 'LKR', each: false, text: 'LKR 40,000' });
  assert.equal(readPrice('Logo Rs. 40k').amount, 40000);
  assert.equal(readPrice('Logo $500').currency, 'USD');
  assert.equal(readPrice('Shoot 1.5 lakh LKR').amount, 150000);
  assert.equal(readPrice('Shoot LKR 1.5 lakh').amount, 150000);
  assert.equal(readPrice('posts @ 8000').each, true);
  assert.equal(readPrice('posts @ 8000').currency, null);
  assert.equal(readPrice('posts LKR 8,000 each').each, true);
  assert.equal(readPrice('3 videos'), null);
  assert.equal(readPrice('website with 6 pages'), null);
  assert.equal(readPrice('year 2026 plan'), null);
});

test('quantities: "3 x" and "@ each" are per item; a plain price is the price for the whole line', () => {
  assert.deepEqual(pick(readItem('- 3 x social media post design @ LKR 8,000')), { title: 'social media post design', qty: 3, rate: 8000 });
  assert.deepEqual(pick(readItem('- 3 posts LKR 30,000')), { title: '3 posts', qty: 1, rate: 30000 });
  assert.deepEqual(pick(readItem('5 reels')), { title: 'reels', qty: 5, rate: null });
  assert.deepEqual(pick(readItem('* Logo design LKR 40,000')), { title: 'Logo design', qty: 1, rate: 40000 });
  assert.deepEqual(pick(readItem('2. Brand guidelines qty 2')), { title: 'Brand guidelines', qty: 2, rate: null });
});
const pick = (it) => ({ title: it.title, qty: it.qty, rate: it.price ? it.price.amount : null });

test('the instruction gives the company, contact, email, phone, items and validity', () => {
  const p = parseInstruction('Quotation for Acme Holdings (Ravi Perera), ravi@acme.example, 077 123 4567\n- Company website\n- 3 x social media post design @ LKR 8,000\n- Logo design LKR 40,000\nvalid 21 days\nnote: Ad spend not included');
  assert.equal(p.company, 'Acme Holdings');
  assert.equal(p.contact, 'Ravi Perera');
  assert.equal(p.email, 'ravi@acme.example');
  assert.equal(p.phone, '077 123 4567');
  assert.equal(p.validDays, 21);
  assert.equal(p.currency, 'LKR');
  assert.deepEqual(p.items.map((i) => i.title), ['Company website', 'social media post design', 'Logo design']);
  assert.deepEqual(p.notes, ['Ad spend not included']);
  // Other ways of writing it.
  assert.equal(parseInstruction('Client: Blue Leaf Pvt Ltd\nItems: logo design, landing page and 2 reels').items.length, 3);
  assert.equal(parseInstruction('Blue Leaf - logo design, landing page').company, 'Blue Leaf');
  assert.equal(parseInstruction('Company: Globex\nContact: Ann Lee\n- Website $900').currency, 'USD');
  assert.equal(parseInstruction('Company: Globex\n- Website\nvalid until 2027-02-01').validUntil, '2027-02-01');
});

/* ---------- Drafts: never an invented price ---------- */

const TODAY = '2026-12-27';
const TEXT = [
  'Quotation for Acme Holdings (Ravi Perera)',
  '- Company website',             // card: range → no price
  '- 3 x social media post design', // card: fixed per post → 7,700
  '- Logo design LKR 40,000',       // typed wins over the card's 44,400
  '- Custom web app',               // card: request a quote → no price
  '- Online store',                 // card: from 250,000+ → no price
  '- Reel edit',                    // two card options at different prices → no price
  '- Catering for 40 people',       // not on the card → no price
].join('\n');

test('draft: typed prices kept, one fixed card price used, everything else left for a person', () => {
  const d = buildDraft(TEXT, { items: ITEMS, today: TODAY });
  const by = Object.fromEntries(d.items.map((l) => [l.title, l]));
  assert.equal(by['Logo design'].rate, 40000); assert.equal(by['Logo design'].source, 'typed');
  assert.match(by['Logo design'].note, /44,400/); // the card price is shown, not used
  assert.equal(by['social media post design'].rate, 7700); assert.equal(by['social media post design'].source, 'rate_card');
  assert.equal(by['social media post design'].qty, 3); assert.equal(by['social media post design'].unit, 'per post');
  for (const t of ['Company website', 'Custom web app', 'Online store', 'Reel edit', 'Catering for 40 people']) {
    assert.equal(by[t].rate, null, t); assert.equal(by[t].source, null, t); assert.ok(by[t].note, t);
  }
  assert.match(by['Company website'].note, /Choose a price in the range/);
  assert.match(by['Reel edit'].note, /Several rate-card options/);
  assert.match(by['Catering for 40 people'].note, /nothing on the rate card matches/);
  assert.equal(d.issueDate, TODAY); assert.equal(d.validUntil, '2027-01-10'); // 14 days by default
  assert.ok(d.warnings.some((w) => /5 lines still need a price/.test(w)));
});

test('draft: every price comes from what was typed or one fixed card amount, never anything else', () => {
  const typed = new Set([40000]);
  const fixed = new Set(ITEMS.filter((i) => i.kind === 'fixed').map((i) => i.lkr));
  for (const text of [TEXT, 'For: Zed\n- logo\n- brand guidelines\n- photography day\n- landing page', 'Company: Q\nItems: website, reels, posts, management']) {
    for (const l of buildDraft(text, { items: ITEMS, today: TODAY }).items) {
      if (l.rate === null) continue;
      assert.ok((l.source === 'typed' && typed.has(l.rate)) || (l.source === 'rate_card' && fixed.has(l.rate)), `${l.title}: ${l.rate}`);
    }
  }
});

test('draft without a rate card: typed prices only', () => {
  const d = buildDraft(TEXT, { items: null, today: TODAY });
  assert.deepEqual(d.items.filter((l) => l.rate !== null).map((l) => l.rate), [40000]);
  assert.ok(d.items.find((l) => l.title === 'Company website').note.includes('no rate card is loaded'));
  assert.equal(d.rateCard, false);
});

test('draft in USD: the LKR card is never converted, and LKR prices typed into a USD quotation are refused', () => {
  const d = buildDraft('Company: Globex\nin USD\n- Logo design\n- Landing page LKR 30,000\n- Website $900', { items: ITEMS, today: TODAY });
  const by = Object.fromEntries(d.items.map((l) => [l.title, l]));
  assert.equal(d.currency, 'USD');
  assert.equal(by['Logo design'].rate, null); assert.match(by['Logo design'].note, /card is in LKR/);
  assert.equal(by['Landing page'].rate, null); assert.match(by['Landing page'].note, /nothing is converted/);
  assert.equal(by.Website.rate, 900);
});

test('draft: a known billing client is recognised and fills in missing details', () => {
  const clients = [{ id: 'c1', name: 'Ravi Perera', company: 'Acme Holdings (Pvt) Ltd', email: 'ravi@acme.example', phone: '0771234567' }];
  assert.equal(matchClient('Acme Holdings', clients).id, 'c1');
  assert.equal(matchClient('Acme', clients), null); // too loose to guess
  const d = buildDraft('Quotation for Acme Holdings\n- Logo design', { items: ITEMS, clients, today: TODAY });
  assert.equal(d.clientId, 'c1'); assert.equal(d.email, 'ravi@acme.example'); assert.equal(d.contact, 'Ravi Perera');
});

test('numbers run per year', () => {
  assert.equal(nextQuoteNumber([], 2026), 'Q-2026-001');
  assert.equal(nextQuoteNumber(['Q-2026-009', 'Q-2025-120', 'custom'], 2026), 'Q-2026-010');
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
const finance = { email: 'finance@example.test', billing: true };
const req = (body, method = 'POST') => new Request('https://hub.test/api/x', { method, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
const j = async (res) => ({ status: res.status, body: await res.json() });

test('billing access only: the billing gate turns everyone else away', async () => {
  let reached = false;
  const res = await billingGate({ data: { admin: { email: 'staff@example.test', billing: false } }, next: () => { reached = true; return new Response('ok'); } });
  assert.equal(res.status, 403);
  assert.equal(reached, false);
  const ok = await billingGate({ data: { admin: finance }, next: () => new Response('ok') });
  assert.equal(ok.status, 200);
});

test('Hub: upload the card, read an instruction, review, save, edit, mark sent, share', async () => {
  const env = { DB: makeD1() };
  // No card yet: typed prices only.
  assert.equal((await j(await listGet({ env }))).body.rateCard.loaded, false);
  assert.equal((await j(await cardPut({ request: req({ text: '{bad' }, 'PUT'), env, data: { admin: finance } }))).status, 400);
  const up = await j(await cardPut({ request: req({ text: CARD_TEXT }, 'PUT'), env, data: { admin: finance } }));
  assert.equal(up.body.rateCard.loaded, true); assert.equal(up.body.rateCard.items, ITEMS.length);
  assert.equal((await j(await cardGet({ env }))).body.items.length, ITEMS.length);
  const list = (await j(await listGet({ env }))).body;
  assert.equal(list.rateCard.items, ITEMS.length);
  assert.ok(!JSON.stringify(list).includes('44400')); // the list call carries no prices

  // Read → a draft; nothing is saved yet.
  const draft = (await j(await draftPost({ request: req({ text: TEXT }), env }))).body.draft;
  assert.equal(draft.company, 'Acme Holdings');
  assert.equal(env.DB.db.prepare('SELECT COUNT(*) n FROM quotations').get().n, 0);
  assert.equal((await draftPost({ request: req({ text: '  ' }), env })).status, 400);

  // Save as a draft with unpriced lines.
  const body = { ...draft, number: list.nextNumber, status: 'draft', instruction: TEXT, notes: 'Private: client is price sensitive', items: draft.items };
  const saved = await j(await createPost({ request: req(body), env, data: { admin: finance } }));
  assert.equal(saved.status, 200);
  const q = saved.body.quotation;
  const longTerms = 'Synthetic clause '.repeat(40) + '\nLast clause';
  const termEdit = await j(await onePatch({ request: req({ terms: longTerms }, 'PATCH'), env, params: { id: q.id }, data: { admin: finance } }));
  assert.equal(termEdit.status, 200); assert.equal(termEdit.body.quotation.terms, longTerms);
  assert.equal((await j(await onePatch({ request: req({ terms: 'x'.repeat(20001) }, 'PATCH'), env, params: { id: q.id }, data: { admin: finance } }))).status, 400);
  assert.equal(q.number, 'Q-2026-001'.replace('2026', String(new Date().getUTCFullYear())));
  assert.equal(q.amount, 40000 + 3 * 7700);
  assert.equal(q.status, 'draft'); assert.ok(q.token.length >= 20);
  assert.equal(q.items.find((it) => it.title === 'Company website').rate, null);
  assert.equal((await j(await createPost({ request: req(body), env, data: { admin: finance } }))).status, 409); // same number

  // Can't be marked sent while lines have no price.
  const early = await j(await onePatch({ request: req({ status: 'sent' }, 'PATCH'), env, params: { id: q.id }, data: { admin: finance } }));
  assert.equal(early.status, 400); assert.match(early.body.error, /Give every line a price/);

  // The client's link doesn't open a draft.
  assert.equal((await publicGet({ env, params: { token: q.token } })).status, 404);

  // Price the open lines, change details and dates.
  const items = q.items.map((it) => (it.rate === null ? { ...it, rate: 100000, source: 'manual' } : it));
  const edited = await j(await onePatch({ request: req({ items, title: 'Website and branding', validUntil: '2027-01-31' }, 'PATCH'), env, params: { id: q.id }, data: { admin: finance } }));
  assert.equal(edited.status, 200);
  assert.equal(edited.body.quotation.amount, 40000 + 23100 + 5 * 100000);
  assert.equal((await j(await onePatch({ request: req({ validUntil: '2020-01-01' }, 'PATCH'), env, params: { id: q.id }, data: { admin: finance } }))).status, 400);
  assert.equal((await j(await onePatch({ request: req({ items: [{ title: 'x', qty: 0, rate: 1 }] }, 'PATCH'), env, params: { id: q.id }, data: { admin: finance } }))).status, 400);
  assert.equal((await j(await onePatch({ request: req({ items: [{ title: 'x', qty: 1, rate: -1 }] }, 'PATCH'), env, params: { id: q.id }, data: { admin: finance } }))).status, 400);

  // Mark as sent: only records it; sent_at set once.
  const sent = (await j(await onePatch({ request: req({ status: 'sent' }, 'PATCH'), env, params: { id: q.id }, data: { admin: finance } }))).body.quotation;
  assert.equal(sent.status, 'sent'); assert.ok(sent.sentAt);
  assert.equal((await j(await oneDelete({ env, params: { id: q.id } }))).status, 409); // only drafts can be deleted

  // The client's link: the quotation, without private fields.
  const pub = await j(await publicGet({ env, params: { token: q.token } }));
  assert.equal(pub.status, 200);
  assert.equal(pub.body.quotation.number, q.number); assert.equal(pub.body.quotation.terms, longTerms);
  const raw = JSON.stringify(pub.body);
  for (const secret of ['price sensitive', 'Catering for 40 people\\n', 'instruction', 'notes', 'ravi@', 'source', 'ref', 'rate_card', 'typed']) assert.ok(!raw.includes(secret), secret);
  assert.deepEqual(Object.keys(pub.body.quotation.items[0]).sort(), ['details', 'qty', 'rate', 'title', 'unit']);
  // Link preview: names it, no amounts.
  const pv = await previewFor(env, q.token);
  assert.match(pv.title, /Quotation Q-\d{4}-001 · Acme Holdings/);
  assert.ok(!/\d{2},\d{3}|LKR/.test(`${pv.title} ${pv.description}`));

  // New link: the old one stops working.
  const relinked = (await j(await onePatch({ request: req({ newLink: true }, 'PATCH'), env, params: { id: q.id }, data: { admin: finance } }))).body.quotation;
  assert.notEqual(relinked.token, q.token);
  assert.equal((await publicGet({ env, params: { token: q.token } })).status, 404);
  assert.equal((await publicGet({ env, params: { token: relinked.token } })).status, 200);
  assert.equal((await j(await oneGet({ env, params: { id: q.id } }))).body.quotation.instruction, TEXT); // the team still sees it

  // Accepted, then removing the card leaves saved prices alone.
  await onePatch({ request: req({ status: 'accepted' }, 'PATCH'), env, params: { id: q.id }, data: { admin: finance } });
  await cardDelete({ env });
  const after = (await j(await oneGet({ env, params: { id: q.id } }))).body.quotation;
  assert.equal(after.status, 'accepted'); assert.equal(after.amount, 563100);
});

test('Hub: drafts can be deleted; bad ids and missing tables answer clearly', async () => {
  const env = { DB: makeD1() };
  const q = (await j(await createPost({ request: req({ number: 'Q-T-1', company: 'Zed', items: [{ title: 'Logo', qty: 1, rate: null }] }), env, data: { admin: finance } }))).body.quotation;
  assert.equal((await j(await oneDelete({ env, params: { id: q.id } }))).status, 200);
  assert.equal((await oneGet({ env, params: { id: 'nope' } })).status, 404);
  assert.equal((await j(await createPost({ request: req({ number: 'Q-T-2', items: [{ title: 'Logo', qty: 1 }] }), env, data: { admin: finance } }))).status, 400); // no company
  assert.equal((await j(await createPost({ request: req({ number: 'Q-T-3', company: 'Z', clientId: 'ghost', items: [{ title: 'Logo', qty: 1 }] }), env, data: { admin: finance } }))).status, 400);
  // Before migration 0010: a clear message, not a crash.
  const bare = { DB: makeD1() }; bare.DB.db.exec('DROP TABLE quotations');
  assert.match((await j(await listGet({ env: bare }))).body.setup, /0010_quotations/);
  assert.equal((await publicGet({ env: bare, params: { token: 'A'.repeat(32) } })).status, 404);
});

test('nothing in quotations or invoice drafts sends messages; AI only through the opt-in Gemini module', () => {
  const files = ['../functions/_lib/quotations.js', '../functions/_lib/rateCard.js', '../functions/_lib/quoteAi.js', '../functions/_lib/invoiceDraft.js', '../functions/_lib/billingAi.js',
    '../functions/api/admin/billing/quotations/index.js', '../functions/api/admin/billing/quotations/[id].js', '../functions/api/admin/billing/quotations/draft.js',
    '../functions/api/admin/billing/invoices/draft.js', '../functions/api/admin/billing/rate-card.js', '../functions/api/quote/[token].js', '../src/admin/Quotations.jsx'];
  for (const f of files) {
    const code = readFileSync(new URL(f, import.meta.url), 'utf8');
    for (const bad of ['ANTHROPIC', 'api.anthropic', 'openai', 'sendEmail', 'MailApp', 'resend', 'mailchannels']) assert.ok(!code.toLowerCase().includes(bad.toLowerCase()), `${f}: ${bad}`);
    assert.ok(!/fetch\(\s*['"`]https?:/.test(code), `${f}: outside fetch`);
    // Only billingAi.js calls out (to Gemini, and only when switched on).
    if (!f.endsWith('billingAi.js')) assert.ok(!/fetch(Impl)?\(/.test(code), `${f}: fetch`);
  }
  const ai = readFileSync(new URL('../functions/_lib/billingAi.js', import.meta.url), 'utf8');
  assert.match(ai, /BILLING_AI_FREE_TIER_OK/);
  assert.match(ai, /if \(!billingAiOn\(env\)\) throw new BillingAiError\('off'\)/);
});

/* ---------- The printed sheet ---------- */

test('the quotation sheet: unpriced lines say "To be confirmed", no bank details or payment box', async () => {
  const { build } = await import('esbuild'); // ships with Vite
  const dir = mkdtempSync(join(tmpdir(), 'quote-doc-'));
  try {
    const outfile = join(dir, 'q.cjs');
    await build({
      stdin: { contents: "export { default as QuoteDoc } from './src/components/QuoteDoc.jsx'; export { renderToStaticMarkup } from 'react-dom/server'; export { createElement } from 'react';", resolveDir: new URL('..', import.meta.url).pathname, loader: 'js' },
      bundle: true, format: 'cjs', platform: 'node', outfile, jsx: 'automatic', loader: { '.js': 'jsx', '.css': 'empty' }, define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'silent',
    });
    const m = createRequire(import.meta.url)(outfile);
    const q = { number: 'Q-2026-001', company: 'Acme Holdings', contact: 'Ravi Perera', title: 'Website', currency: 'LKR', amount: 63100, issueDate: '2026-12-27', validUntil: '2027-01-10', status: 'sent', note: 'Ad spend not included.', terms: 'Synthetic clause one\nSynthetic clause two',
      items: [{ title: 'Logo design', qty: 1, rate: 40000, unit: '' }, { title: 'Post design', qty: 3, rate: 7700, unit: 'per post' }, { title: 'Company website', qty: 1, rate: null, unit: '' }] };
    const html = m.renderToStaticMarkup(m.createElement(m.QuoteDoc, { q, company: { legal: 'Test Co' } }));
    assert.match(html, /Terms and conditions/); assert.match(html, /white-space:pre-wrap/); assert.ok(html.includes('Synthetic clause one\nSynthetic clause two'));
    assert.match(html, /QUOTATION/); assert.match(html, /Q-2026-001/); assert.match(html, /Prepared For/);
    assert.match(html, /To be confirmed/); assert.match(html, /not included in the total/);
    assert.match(html, /LKR 63,100\.00/); assert.match(html, /Valid Until/); assert.match(html, /nothing is payable/);
    assert.doesNotMatch(html, /Bank Details|Balance Due|PAID|Pay now/);
    assert.match(m.renderToStaticMarkup(m.createElement(m.QuoteDoc, { q: { ...q, status: 'draft' } })), /DRAFT/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
