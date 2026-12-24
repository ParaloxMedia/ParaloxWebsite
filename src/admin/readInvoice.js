// Reads an invoice PDF in the browser (PDF.js) and picks out what Paralox Hub needs:
// invoice number, client (Bill To), amount, currency, dates, billing period and terms.
// Works with Paralox's invoice layout; anything it can't find is left for you to fill in.

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

/** "21 Dec 2026", "21/12/2026", "2026-12-21", "December 21, 2026" → "2026-12-21". */
export function toIsoDate(text = '') {
  const t = text.trim();
  let m = t.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = t.match(/(\d{1,2})[\s-]+([A-Za-z]{3,9})[\s,-]+(\d{4})/);
  if (m && MONTHS[m[2].slice(0, 3).toLowerCase()] !== undefined) return iso(+m[3], MONTHS[m[2].slice(0, 3).toLowerCase()], +m[1]);
  m = t.match(/([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})/);
  if (m && MONTHS[m[1].slice(0, 3).toLowerCase()] !== undefined) return iso(+m[3], MONTHS[m[1].slice(0, 3).toLowerCase()], +m[2]);
  m = t.match(/(\d{1,2})[/.](\d{1,2})[/.](\d{4})/);
  if (m) return iso(+m[3], +m[2] - 1, +m[1]); // day first, as in Sri Lanka
  return '';
}
const iso = (y, mo, d) => (mo >= 0 && mo < 12 && d >= 1 && d <= 31 ? `${y}-${String(mo + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}` : '');
const money = (s) => Number(String(s).replace(/,/g, ''));

/** Text of every page as lines, top to bottom, with the pieces on a line joined left to right. */
export async function pdfLines(file) {
  const pdfjs = await import('pdfjs-dist');
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const lines = [];
  for (let p = 1; p <= Math.min(pdf.numPages, 5); p++) {
    const page = await pdf.getPage(p);
    const { items } = await page.getTextContent();
    const rows = [];
    for (const it of items) {
      if (!it.str || !it.str.trim()) continue;
      const y = it.transform[5], x = it.transform[4];
      let row = rows.find((r) => Math.abs(r.y - y) < 3);
      if (!row) { row = { y, parts: [] }; rows.push(row); }
      row.parts.push({ x, w: it.width || 0, s: it.str.trim() });
    }
    rows.sort((a, b) => b.y - a.y);
    for (const r of rows) lines.push(joinRow(r.parts));
  }
  return lines;
}

/** Pieces close together are words (joined by a space); a wide gap starts a new column (a tab). */
export function joinRow(parts) {
  parts.sort((a, b) => a.x - b.x);
  let out = '', end = null;
  for (const q of parts) {
    if (end !== null) out += q.x - end > 14 ? '\t' : ' ';
    out += q.s;
    end = q.x + q.w;
  }
  return out.replace(/ {2,}/g, ' ').trim();
}

const LABELS = /^(invoice date|billing period|terms|due date|bill to|ship to|balance due|sub ?total|total|notes|bank details|#|item|qty|rate|amount|payment)/i;

/** Picks invoice details out of the text lines. */
export function parseInvoice(lines) {
  const text = lines.join('\n');
  const out = { number: '', title: '', client: '', currency: '', amount: null, issueDate: '', dueDate: '', period: '', terms: '' };
  const after = (re) => { const m = text.match(re); return m ? m[1].trim() : ''; };

  out.number = after(/#\s*([A-Z]{1,6}[-/]?\d[\w-/]*)/) || after(/invoice\s*(?:no\.?|number|#)\s*:?\s*([\w-/]+)/i);
  // The line under the number is the subtitle (e.g. "Monthly Retainer - December 2026").
  const ni = lines.findIndex((l) => out.number && l.includes(out.number));
  if (ni >= 0) {
    const next = lines[ni + 1] || '';
    const first = next.split('\t')[0].trim();
    if (first && !LABELS.test(first) && !/balance|\d{1,3}(,\d{3})*\.\d{2}/i.test(first)) out.title = first;
  }

  const due = text.match(/balance\s*due[\s:]*([A-Z]{3}|Rs\.?|\$)?\s*([\d,]+\.\d{2})/i) || text.match(/\btotal[\s:]*([A-Z]{3}|Rs\.?|\$)\s*([\d,]+\.\d{2})/i);
  if (due) { out.amount = money(due[2]); out.currency = /usd|\$/i.test(due[1] || '') ? 'USD' : 'LKR'; }
  if (!out.currency) out.currency = /\bUSD\b|\$/.test(text) ? 'USD' : 'LKR';

  out.issueDate = toIsoDate(after(/invoice\s*date\s*:?\s*([^\n\t]+)/i));
  out.dueDate = toIsoDate(after(/due\s*date\s*:?\s*([^\n\t]+)/i));
  out.period = after(/billing\s*period\s*:?\s*([^\n\t]+)/i);
  out.terms = after(/\bterms\s*:?\s*([^\n\t]+)/i);

  // Bill To: the next line that isn't a label; it may share a line with "Invoice Date : …".
  const bi = lines.findIndex((l) => /^bill\s*to\b/i.test(l));
  if (bi >= 0) {
    const same = lines[bi].split('\t')[0].replace(/^bill\s*to\s*:?/i, '').trim();
    out.client = (same || (lines[bi + 1] || '').split('\t')[0]).trim();
  }
  return out;
}

/** The client whose company or name matches the Bill To text best, or null. */
export function matchClient(clients, name) {
  const norm = (s = '') => s.toLowerCase().replace(/\b(pvt|private|ltd|limited|\(pvt\)|\(private\)|llc|inc|co)\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const n = norm(name);
  if (!n) return null;
  return clients.find((c) => norm(c.company) === n || norm(c.name) === n)
    || clients.find((c) => (norm(c.company) && (norm(c.company).includes(n) || n.includes(norm(c.company)))) || (norm(c.name) && (norm(c.name).includes(n) || n.includes(norm(c.name)))))
    || null;
}
