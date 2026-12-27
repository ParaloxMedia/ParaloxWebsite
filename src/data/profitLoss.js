import { combinedLkr } from './expenseTotals.js';

const round2 = n => Math.round(n * 100) / 100;
const dayOf = value => {
  const s = typeof value === 'string' ? value.slice(0, 10) : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? null : s;
};

// Source amounts remain separate. Conversion is an estimate at the saved fixed rate.
export function profitLossReport(invoices, expenses, year, rate, today) {
  const paid = (invoices || []).filter(i => i.status === 'paid');
  const income = paid.map(i => ({ ...i, date: dayOf(i.paidAt) }));
  const spend = (expenses || []).map(e => ({ ...e, date: dayOf(e.date) }));
  const undated = income.filter(i => !i.date).length + spend.filter(e => !e.date).length;
  const valid = [...income, ...spend].filter(x => x.date);
  const years = [...new Set([String(today).slice(0, 4), ...valid.map(x => x.date.slice(0, 4))])].sort().reverse();
  const yi = income.filter(x => x.date && x.date.slice(0, 4) === String(year));
  const ye = spend.filter(x => x.date && x.date.slice(0, 4) === String(year));
  const summary = list => {
    const result = combinedLkr(list, rate);
    const invalid = list.some(x => x.amount == null || x.amount === "" || !Number.isFinite(Number(x.amount)) || Number(x.amount) < 0);
    return { ...result, count: list.length, value: invalid ? null : result.needed ? result.combined : result.lkr, reason: invalid ? 'invalid_amount' : result.reason };
  };
  const pair = (i, e) => {
    const income = summary(i), expenses = summary(e);
    return { income, expenses, net: income.value == null || expenses.value == null ? null : round2(income.value - expenses.value) };
  };
  const totals = pair(yi, ye);
  const rows = Array.from({ length: 12 }, (_, n) => {
    const ym = `${year}-${String(n + 1).padStart(2, '0')}`;
    return { ym, ...pair(yi.filter(x => x.date.startsWith(ym)), ye.filter(x => x.date.startsWith(ym))) };
  });
  const first = rows.findIndex(r => r.income.count || r.expenses.count);
  const now = String(today).slice(0, 7);
  const shown = rows.filter((r, n) => (first < 0 ? r.ym === now : n >= first) && (r.ym <= now || r.income.count || r.expenses.count));
  const groups = Object.create(null);
  for (const e of ye) (groups[e.category || 'other'] ||= []).push(e);
  const categories = Object.entries(groups).map(([key, list]) => ({ key, ...summary(list) }));
  categories.sort((a, b) => (b.value ?? -1) - (a.value ?? -1) || a.key.localeCompare(b.key));
  return { years, rows: shown, totals, categories, undated };
}

// Rows, not a CSV string: the UI's downloader handles escaping and line endings.
export function profitLossCsvRows(report) {
  const { income, expenses, net } = report.totals;
  const n = value => value == null ? '' : Number(value).toFixed(2);
  const reasons = [...new Set([income.reason, expenses.reason].filter(Boolean))];
  const notes = ['USD converted at the saved fixed rate; subtotals rounded independently'];
  if (reasons.length) notes.push(`Combined totals unavailable: ${reasons.join(', ')}`);
  if (report.undated) notes.push(`${report.undated} undated records excluded`);
  const values = pair => [n(pair.income.lkr), n(pair.income.usd), n(pair.income.value), n(pair.expenses.lkr), n(pair.expenses.usd), n(pair.expenses.value), n(pair.net)];
  return [
    ['Fixed USD to LKR rate (estimate only)', income.rate == null ? 'Not set' : String(income.rate)],
    ['Note', notes.join('; ')],
    ['Month', 'Income LKR source', 'Income USD source', 'Income LKR estimate', 'Expenses LKR source', 'Expenses USD source', 'Expenses LKR estimate', 'Profit LKR estimate'],
    ...report.rows.map(row => [row.ym, ...values(row)]),
    ['Total', ...values(report.totals)],
  ];
}
