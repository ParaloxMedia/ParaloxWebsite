import test from 'node:test';
import assert from 'node:assert/strict';
import { profitLossReport, profitLossCsvRows } from '../src/data/profitLoss.js';

const invoices = [
  { status: 'paid', paidAt: '2026-01-10T00:00:00Z', currency: 'LKR', amount: 1000 },
  { status: 'paid', paidAt: '2026-01-11T00:00:00Z', currency: 'USD', amount: 10 },
  { status: 'due', paidAt: '2026-01-11T00:00:00Z', currency: 'USD', amount: 100 },
  { status: 'paid', paidAt: '2025-12-31T00:00:00Z', currency: 'LKR', amount: 20 },
];
const expenses = [
  { date: '2026-01-02', currency: 'LKR', amount: 200, category: 'rent' },
  { date: '2026-02-03', currency: 'USD', amount: 2, category: 'software' },
];
const report = (rate, inv = invoices, exp = expenses) => profitLossReport(inv, exp, '2026', rate, '2026-03-10');

test('combines both currencies at the saved rate while retaining sources', () => {
  const r = report(300);
  assert.equal(r.totals.income.lkr, 1000); assert.equal(r.totals.income.usd, 10);
  assert.equal(r.totals.income.value, 4000); assert.equal(r.totals.expenses.value, 800); assert.equal(r.totals.net, 3200);
  assert.equal(r.rows[0].income.value, 4000); assert.equal(r.rows[0].expenses.value, 200);
  assert.equal(r.rows[1].expenses.usd, 2); assert.equal(r.rows[1].expenses.value, 600);
  assert.deepEqual(r.years, ['2026', '2025']);
  assert.equal(r.categories.find(x => x.key === 'software').value, 600);
  assert.equal(invoices[1].amount, 10); assert.equal(expenses[1].currency, 'USD');
});

test('missing or invalid rate suppresses mixed totals and net, never adds currencies directly', () => {
  for (const rate of [null, 0, -1, 10001, 'bad']) {
    const r = report(rate);
    assert.equal(r.totals.income.value, null); assert.equal(r.totals.expenses.value, null); assert.equal(r.totals.net, null);
    assert.equal(r.totals.income.reason, 'no_rate'); assert.equal(r.totals.income.lkr, 1000); assert.equal(r.totals.income.usd, 10);
    assert.equal(r.rows[0].expenses.value, 200);
  }
  const onlyLkr = report(null, [invoices[0]], [expenses[0]]);
  assert.equal(onlyLkr.totals.net, 800);
});

test('unsupported currencies, invalid amounts and undated records are not silently treated as zero', () => {
  const r = report(300, [...invoices, { status: 'paid', paidAt: null, amount: 3, currency: 'LKR' }], [...expenses, { date: '2026-03-02', amount: 3, currency: 'EUR' }]);
  assert.equal(r.undated, 1); assert.equal(r.totals.expenses.value, null); assert.equal(r.totals.expenses.reason, 'other_currency'); assert.equal(r.totals.net, null);
  const bad = report(300, [invoices[0]], [{ date: '2026-01-01', currency: 'LKR', amount: null }]);
  assert.equal(bad.totals.expenses.reason, 'invalid_amount'); assert.equal(bad.totals.net, null);
});

test('P&L renders combined estimate with explicit source subtotals and a missing-rate warning', async () => {
  const { build } = await import('esbuild');
  const fs = await import('node:fs'); const path = await import('node:path'); const os = await import('node:os');
  const { createRequire } = await import('node:module');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-render-'));
  try {
    const outfile = path.join(dir, 'render.cjs');
    await build({ stdin: { contents: "import React from 'react'; import { renderToStaticMarkup } from 'react-dom/server'; import { ProfitLoss } from './src/admin/Expenses.jsx'; export const render = props => renderToStaticMarkup(React.createElement(ProfitLoss, props));", resolveDir: process.cwd(), loader: 'js' }, bundle: true, outfile, format: 'cjs', platform: 'node', jsx: 'automatic', loader: { '.js': 'jsx', '.css': 'empty' }, logLevel: 'silent' });
    const { render } = createRequire(import.meta.url)(outfile);
    const y = new Date().toISOString().slice(0, 4);
    const props = { billing: { d: { invoices: [{ status: 'paid', paidAt: `${y}-01-10T00:00:00Z`, currency: 'USD', amount: 10 }] } }, expenses: { d: { setup: false, usdToLkr: 300, expenses: [{ date: `${y}-01-01`, currency: 'LKR', amount: 200, category: 'rent' }] } } };
    const html = render(props);
    assert.match(html, /Estimated LKR at 1 USD = LKR 300/);
    assert.match(html, /USD 10\.00/); assert.match(html, /LKR 200\.00/); assert.match(html, /LKR 3,000\.00/);
    assert.doesNotMatch(html, /name="plcur"/);
    assert.doesNotMatch(html, /Expenses aren.*?t switched on/);
    props.expenses.d.setup = true;
    assert.match(render(props), /Expenses aren.*?t switched on/);
    props.expenses.d.setup = false;
    props.expenses.d.usdToLkr = null;
    const missing = render(props);
    assert.match(missing, /No combined LKR estimate/); assert.match(missing, /USD 10\.00/); assert.doesNotMatch(missing, /LKR 3,000\.00/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('CSV rows keep source amounts, rate disclosure and blank unavailable estimates', () => {
  const rows = profitLossCsvRows(report(300));
  assert.equal(rows[0][1], '300');
  assert.deepEqual(rows[3], ['2026-01', '1000.00', '10.00', '4000.00', '200.00', '0.00', '200.00', '3800.00']);
  assert.deepEqual(rows.at(-1), ['Total', '1000.00', '10.00', '4000.00', '200.00', '2.00', '800.00', '3200.00']);
  const missing = profitLossCsvRows(report(null));
  assert.equal(missing[0][1], 'Not set'); assert.match(missing[1][1], /no_rate/);
  assert.equal(missing.at(-1)[3], ''); assert.equal(missing.at(-1)[6], ''); assert.equal(missing.at(-1)[7], '');
  assert.equal(missing.at(-1)[1], '1000.00'); assert.equal(missing.at(-1)[2], '10.00');
});
