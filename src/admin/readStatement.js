// Reads a bank statement PDF in the browser (PDF.js), so the statement never leaves the computer:
// only the lines the team approves are saved. Each piece of text is placed in its column by the
// table header's positions (descriptions wrap over two lines and sit next to the reference), and
// every line is checked against the running balance and the totals printed at the end.
//
// Supported: Nations Trust Bank "ACCOUNT eSTATEMENT" (Nations Direct Enterprise).

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const AMOUNT = /^(?:-|[\d,]+\.\d{2})$/;
const DATE = /^(\d{2})-([A-Za-z]{3})-(\d{4})/;
const NOISE = /^(please address|manager central operations|any erros|nations trust bank plc|do you really need|statement generated|account estatement|account no|branch name|period|castle street|\.$)/i;

const cents = (s) => (s === '-' || s == null ? 0 : Math.round(Number(String(s).replace(/,/g, '')) * 100));
const iso = (d) => { const m = String(d).match(DATE); return m && MONTHS[m[2].toLowerCase()] ? `${m[3]}-${String(MONTHS[m[2].toLowerCase()]).padStart(2, '0')}-${m[1]}` : ''; };
const money = (c) => (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Every page's text as rows, top to bottom, each with its pieces and their x positions. */
export async function pdfRows(file) {
  const pdfjs = await import('pdfjs-dist');
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const out = [];
  for (let p = 1; p <= Math.min(pdf.numPages, 60); p++) {
    const { items } = await (await pdf.getPage(p)).getTextContent();
    const rows = [];
    for (const it of items) {
      if (!it.str || !it.str.trim()) continue;
      const y = it.transform[5], x = it.transform[4];
      let row = rows.find((r) => Math.abs(r.y - y) < 3);
      if (!row) { row = { page: p, y, parts: [] }; rows.push(row); }
      row.parts.push({ x, w: it.width || 0, s: it.str.trim() });
    }
    rows.sort((a, b) => b.y - a.y);
    rows.forEach((r) => r.parts.sort((a, b) => a.x - b.x));
    out.push(...rows);
  }
  return out;
}

/** A wrapped description: the bank cuts at a fixed width, so "…/20" + "26-7-92" is one word. */
function joinWrapped(lines) {
  return lines.reduce((t, l) => (!t ? l : /\d$/.test(t) && /^\d/.test(l) ? t + l : `${t} ${l}`), '').replace(/\s+/g, ' ').trim();
}

/**
 * The statement from its rows: account, period, opening and closing balance, the printed totals,
 * every transaction line, and the checks (running balance, totals, counts).
 * Throws a readable error for a layout it doesn't know.
 */
export function parseStatement(rows) {
  const text = (r) => r.parts.map((p) => p.s).join(' ');
  const all = rows.map(text).join('\n');
  const head = rows.find((r) => ['Entry Date', 'Transaction Details', 'Credit', 'Debit', 'Balance'].every((h) => r.parts.some((p) => p.s === h)));
  if (!head) throw new Error('This statement layout isn’t supported yet. Nations Trust Bank eStatements (PDF) are read; for another bank, share one statement so it can be added.');
  const col = (h) => head.parts.find((p) => p.s === h);
  const X = { entry: col('Entry Date').x, details: col('Transaction Details').x, ref: col('Reference')?.x ?? null };
  const right = { credit: col('Credit').x + col('Credit').w, debit: col('Debit').x + col('Debit').w, balance: col('Balance').x + col('Balance').w };
  const firstAmountX = Math.min(...['credit', 'debit', 'balance'].map((k) => col(k[0].toUpperCase() + k.slice(1)).x)) - 60;

  const account = all.match(/Account No\s*:\s*(\d+)(?:-([A-Z]{3}))?/);
  const period = all.match(/Period\s*:\s*(\d{2}-[A-Za-z]{3}-\d{4})\s*To\s*(\d{2}-[A-Za-z]{3}-\d{4})/);
  const out = {
    bank: 'Nations Trust Bank',
    accountTail: account ? account[1].slice(-4) : '',
    currency: account?.[2] === 'USD' ? 'USD' : 'LKR',
    from: period ? iso(period[1]) : '', to: period ? iso(period[2]) : '',
    opening: null, closing: null, totals: null, lines: [], checks: [],
  };

  // Group the table's rows into transactions: each starts with a date in the Entry Date column.
  const blocks = [];
  let ended = false;
  for (const r of rows) {
    const t = text(r);
    if (/END OF STATEMENT/i.test(t)) { ended = true; continue; }
    if (ended || r.parts.some((p) => p.s === 'Entry Date') || NOISE.test(t)) continue;
    // A balance brought or carried forward without a date of its own (page breaks): not part of a line.
    if (!DATE.test(r.parts[0]?.s || '') && /\b[BC]\/F Balance\b/i.test(t)) continue;
    const first = r.parts[0];
    if (first && Math.abs(first.x - X.entry) < 12 && DATE.test(first.s)) blocks.push({ rows: [r] });
    else if (blocks.length && r.parts.every((p) => p.x >= X.entry - 12)) blocks[blocks.length - 1].rows.push(r);
  }

  let prev = null;
  for (const b of blocks) {
    const parts = b.rows.flatMap((r) => r.parts);
    const date = iso(parts[0].s);
    const time = (parts.find((p) => /^\d{2}:\d{2}:\d{2}$/.test(p.s)) || {}).s || '';
    const details = joinWrapped(b.rows.map((r) => r.parts.filter((p) => p.x >= X.details - 4 && (X.ref == null || p.x < X.ref - 4)).map((p) => p.s).join(' ')).filter(Boolean));
    const reference = X.ref == null ? '' : parts.filter((p) => p.x >= X.ref - 4 && p.x < firstAmountX && !AMOUNT.test(p.s)).map((p) => p.s).join(' ');
    const nums = { credit: null, debit: null, balance: null };
    for (const p of parts) {
      if (p.x < firstAmountX || !AMOUNT.test(p.s)) continue;
      const end = p.x + p.w;
      const k = Object.keys(right).reduce((a, c) => (Math.abs(right[c] - end) < Math.abs(right[a] - end) ? c : a));
      if (nums[k] == null) nums[k] = p.s;
    }
    const credit = cents(nums.credit), debit = cents(nums.debit), balance = nums.balance == null ? null : cents(nums.balance);
    if (/^B\/F Balance$/i.test(details)) { out.opening = balance; prev = balance; continue; }
    if (/^C\/F Balance$/i.test(details)) continue;
    const line = {
      n: out.lines.length + 1, date, time, details, reference,
      direction: credit > 0 ? 'in' : 'out', cents: credit > 0 ? credit : debit, balance,
      balanceOk: prev == null || balance == null ? null : prev + credit - debit === balance,
    };
    if (line.cents > 0) out.lines.push(line);
    if (balance != null) prev = balance;
  }

  const sum = all.match(/Opening Balance\s*:\s*([\d,]+\.\d{2})[\s\S]*?Total Debit[\s\S]*?:\s*([\d,]+\.\d{2})[\s\S]*?Total Credit[\s\S]*?:\s*([\d,]+\.\d{2})[\s\S]*?Closing Balance\s*:\s*([\d,]+\.\d{2})/);
  const counts = all.match(/Dr\. Count\s*:\s*(\d+)[\s\S]*?Cr\. Count\s*:\s*(\d+)/);
  if (sum) out.totals = { opening: cents(sum[1]), debit: cents(sum[2]), credit: cents(sum[3]), closing: cents(sum[4]), drCount: counts ? +counts[1] : null, crCount: counts ? +counts[2] : null };
  out.closing = out.lines.length ? out.lines[out.lines.length - 1].balance : out.opening;

  // Checks: nothing is missed or misread when every one passes.
  const ins = out.lines.filter((l) => l.direction === 'in'), outs = out.lines.filter((l) => l.direction === 'out');
  const sIn = ins.reduce((t, l) => t + l.cents, 0), sOut = outs.reduce((t, l) => t + l.cents, 0);
  const bad = out.lines.filter((l) => l.balanceOk === false);
  out.checks.push({ ok: out.lines.length > 0, text: `${out.lines.length} transaction${out.lines.length === 1 ? '' : 's'} read` });
  out.checks.push({ ok: !bad.length, text: bad.length ? `Running balance doesn’t add up on line${bad.length === 1 ? '' : 's'} ${bad.map((l) => l.n).join(', ')}` : 'Every line adds up to the running balance' });
  if (out.totals) {
    out.checks.push({ ok: out.totals.opening === out.opening, text: `Opening balance ${money(out.totals.opening)}` });
    out.checks.push({ ok: out.totals.credit === sIn && (out.totals.crCount == null || out.totals.crCount === ins.length), text: `Money in ${money(sIn)} (${ins.length}) matches the statement’s total` });
    out.checks.push({ ok: out.totals.debit === sOut && (out.totals.drCount == null || out.totals.drCount === outs.length), text: `Money out ${money(sOut)} (${outs.length}) matches the statement’s total` });
    out.checks.push({ ok: out.totals.closing === out.closing, text: `Closing balance ${money(out.totals.closing)}` });
  } else {
    out.checks.push({ ok: false, text: 'The statement’s totals weren’t found: check the last page is included' });
  }
  out.moneyIn = sIn; out.moneyOut = sOut;
  out.ok = out.checks.every((c) => c.ok);
  return out;
}

/** Read a statement file: the rows from the PDF, then the statement from the rows. */
export async function readStatement(file) {
  return parseStatement(await pdfRows(file));
}
