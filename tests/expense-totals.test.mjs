// Expenses: the estimated combined LKR total (src/data/expenseTotals.js), the saved rate in the
// expenses list response, and the text the Hub shows. Synthetic data, in-memory SQLite, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { combinedLkr, rateFromLeadRules, validRate } from '../src/data/expenseTotals.js';
import { onRequestGet as expensesGet } from '../functions/api/admin/expenses/index.js';
import { onRequestPut as rulesPut } from '../functions/api/admin/lead-rules.js';

const ex = (currency, amount, extra = {}) => ({ id: `e${Math.random()}`, currency, amount, date: '2026-12-01', ...extra });

/* ---------- The calculation ---------- */

test('LKR subtotal + USD subtotal × rate, rounded to cents, with the parts kept', () => {
  const list = [ex('LKR', 4500), ex('LKR', 1250.5), ex('USD', 29.99), ex('USD', 10.01)];
  const t = combinedLkr(list, 300);
  assert.equal(t.lkr, 5750.5);
  assert.equal(t.usd, 40);
  assert.equal(t.converted, 12000);
  assert.equal(t.combined, 17750.5);
  assert.equal(t.rate, 300);
  assert.equal(t.needed, true);
  assert.equal(combinedLkr([ex('USD', 0.1), ex('USD', 0.2)], 299.5).combined, 89.85); // no float drift
});

test('the expense records are not changed', () => {
  const list = [ex('LKR', 100), ex('USD', 3)];
  const before = structuredClone(list);
  combinedLkr(list, 300);
  assert.deepEqual(list, before);
});

test('only LKR: no combined figure is needed (the LKR subtotal already is the total)', () => {
  const t = combinedLkr([ex('LKR', 100), ex('LKR', 50)], 300);
  assert.equal(t.needed, false);
  assert.equal(t.combined, null);
  assert.equal(combinedLkr([], 300).needed, false);
});

test('only USD converts in full', () => {
  assert.equal(combinedLkr([ex('USD', 12.5)], 320).combined, 4000);
});

test('no or invalid rate: no combined total, and the reason says so', () => {
  const list = [ex('LKR', 100), ex('USD', 3)];
  for (const rate of [null, undefined, '', 0, -5, NaN, Infinity, 'abc', 10001, true, false, {}, []]) {
    const t = combinedLkr(list, rate);
    assert.equal(t.combined, null, String(rate));
    assert.equal(t.converted, null);
    assert.equal(t.reason, 'no_rate');
    assert.equal(t.lkr, 100); assert.equal(t.usd, 3); // subtotals still there
  }
  assert.equal(validRate('320'), 320);
  assert.equal(validRate(10000), 10000);
});

test('a currency other than LKR or USD: no combined total rather than a wrong one', () => {
  const t = combinedLkr([ex('LKR', 100), ex('EUR', 5)], 300);
  assert.equal(t.combined, null);
  assert.equal(t.reason, 'other_currency');
});

test('amounts that aren’t numbers are skipped, not turned into a total', () => {
  assert.equal(combinedLkr([ex('LKR', 'x'), ex('USD', 2)], 300).combined, 600);
});

test('the rate comes only from a value saved in lead_rules, never the Leads fallback', () => {
  assert.equal(rateFromLeadRules(JSON.stringify({ usdToLkr: 305.25, services: {} })), 305.25);
  assert.equal(rateFromLeadRules(JSON.stringify({ services: {} })), null); // Leads would fall back to 300
  assert.equal(rateFromLeadRules(JSON.stringify({ usdToLkr: 0 })), null);
  assert.equal(rateFromLeadRules('{not json'), null);
  assert.equal(rateFromLeadRules(null), null);
  assert.equal(rateFromLeadRules(''), null);
});

/* ---------- The expenses list response ---------- */

function makeD1() {
  const db = new DatabaseSync(':memory:');
  for (const f of readdirSync(new URL('../migrations', import.meta.url)).filter((x) => x.endsWith('.sql')).sort()) db.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
    runSync: () => db.prepare(sql).run(...args),
  });
  return { db, prepare: (sql) => stmt(sql), batch: async (l) => { for (const s of l) s.runSync(); } };
}
const finance = { email: 'finance@example.test', billing: true };
const staff = { email: 'staff@example.test' };
const get = async (env, admin = finance) => (await expensesGet({ env, data: { admin } })).json();

test('GET expenses: usdToLkr is null until a rate is saved, then the saved rate; records are untouched', async () => {
  const env = { DB: makeD1() };
  const ins = env.DB.db.prepare("INSERT INTO expenses (id, created_at, created_by, updated_at, spent_on, amount, currency, vendor) VALUES (?, 'x', ?, 'x', '2026-12-01', ?, ?, 'Test vendor')");
  ins.run('e1', 'finance@example.test', 4500, 'LKR');
  ins.run('e2', 'staff@example.test', 29.99, 'USD');
  const rows = () => env.DB.db.prepare('SELECT id, amount, currency FROM expenses ORDER BY id').all().map((r) => ({ ...r }));
  const before = rows();

  const first = await get(env);
  assert.equal(first.usdToLkr, null);
  assert.equal(first.expenses.length, 2);
  assert.ok('regulars' in first && 'categories' in first && 'all' in first); // everything else still sent

  // Saved through the real Leads → Potential rules handler.
  const put = await rulesPut({ request: new Request('https://hub.test/api/admin/lead-rules', { method: 'PUT', body: JSON.stringify({ usdToLkr: 302.5, services: {} }) }), env });
  assert.equal(put.status, 200);
  const second = await get(env);
  assert.equal(second.usdToLkr, 302.5);
  assert.equal(combinedLkr(second.expenses, second.usdToLkr).combined, 13571.98); // 4500 + 29.99 × 302.5 (9071.975 → 9071.98)
  assert.equal((await get(env, staff)).usdToLkr, 302.5); // own expenses can mix currencies too
  assert.deepEqual(rows(), before);
});

test('GET expenses: a broken lead_rules setting gives no rate and doesn’t break the list', async () => {
  const env = { DB: makeD1() };
  env.DB.db.prepare("INSERT INTO settings (key, value) VALUES ('lead_rules', '{oops')").run();
  const out = await get(env);
  assert.equal(out.usdToLkr, null);
  assert.deepEqual(out.expenses, []);
  env.DB.db.prepare("UPDATE settings SET value = ? WHERE key = 'lead_rules'").run(JSON.stringify({ usdToLkr: -1 }));
  assert.equal((await get(env)).usdToLkr, null);
});

/* ---------- What the Hub shows ---------- */

async function loadCombinedTotal() {
  const { build } = await import('esbuild'); // ships with Vite
  const dir = mkdtempSync(join(tmpdir(), 'exp-total-'));
  try {
    const outfile = join(dir, 'c.cjs');
    await build({
      // React is bundled in with the component, so one copy renders it.
      stdin: { contents: "export { CombinedTotal } from './src/admin/Expenses.jsx'; export { renderToStaticMarkup } from 'react-dom/server'; export { createElement } from 'react';", resolveDir: new URL('..', import.meta.url).pathname, loader: 'js' },
      bundle: true, format: 'cjs', platform: 'node', outfile, jsx: 'automatic', loader: { '.js': 'jsx', '.css': 'empty', '.svg': 'empty', '.png': 'empty' },
      define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'silent',
    });
    const { createRequire } = await import('node:module');
    const mod = createRequire(import.meta.url)(outfile);
    return (props) => mod.renderToStaticMarkup(mod.createElement(mod.CombinedTotal, props));
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test('Hub text: shows the estimate, the rate, where it comes from, and that it is not live', async () => {
  const render = await loadCombinedTotal();
  const html = render({ list: [ex('LKR', 4500), ex('USD', 30)], rate: 300 });
  assert.match(html, /Estimated total in LKR/);
  assert.match(html, /≈ LKR 13,500\.00/);
  assert.match(html, /LKR 4,500\.00 \+ USD 30\.00 × 300 = LKR 13,500\.00/);
  assert.match(html, /1 USD = LKR 300/);
  assert.match(html, /Leads → Potential rules/);
  assert.match(html, /not a live rate or the rate on each payment date/);
  // No USD: nothing extra. No rate: an explanation, never a number.
  assert.equal(render({ list: [ex('LKR', 4500)], rate: 300 }), '');
  const none = render({ list: [ex('LKR', 4500), ex('USD', 30)], rate: null });
  assert.match(none, /No combined LKR total/);
  assert.doesNotMatch(none, /≈|13,500/);
});
