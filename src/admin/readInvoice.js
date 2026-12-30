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
    // A wide gap is a new column; a normal gap a space; touching pieces (a split "fi" ligature) no space.
    if (end !== null) out += q.x - end > 14 ? '\t' : q.x - end > 0.8 ? ' ' : '';
    out += q.s;
    end = q.x + q.w;
  }
  return out.replace(/ {2,}/g, ' ').trim();
}

const LABELS = /^(invoice date|billing period|terms|due date|bill to|ship to|balance due|advance due|amount due|sub ?total|total|notes|bank details|#|item|qty|rate|amount|payment|po number|proforma no|invoice no|quotation ref)/i;
const NUM = /^\(?-?\)?\s*(?:[A-Z]{3}|Rs\.?|\$)?\s*-?[\d,]+(?:\.\d+)?\b/;
const COUNTRY = { 'sri lanka': 'LKA', 'united arab emirates': 'ARE', australia: 'AUS', canada: 'CAN', 'united kingdom': 'GBR', india: 'IND', maldives: 'MDV', qatar: 'QAT', 'saudi arabia': 'SAU', singapore: 'SGP', 'united states': 'USA' };
const isLabel = (s) => /:\s*$/.test(s) || LABELS.test(s);
const cur = (s = '') => (/usd|\$/i.test(s) ? 'USD' : /lkr|rs/i.test(s) ? 'LKR' : '');

/** An invoice number in a file name, e.g. "Invoice INV-000158 _ Paralox Media.pdf" → INV-000158. */
export function numberFromName(name = '') {
  const m = String(name).replace(/\.pdf$/i, '').match(/\b([A-Z]{2,5}[-_]\d{3,})\b/);
  return m ? m[1].replace('_', '-') : '';
}

/**
 * Picks invoice details out of the text lines, for both of Paralox's layouts:
 * the invoice ("# INV-000158", Balance Due) and the proforma invoice ("Proforma No. :", Advance Due,
 * Quotation Ref., a discount line). fileName is a fallback for the number when the page has none.
 */
export function parseInvoice(lines, fileName = '') {
  const text = lines.join('\n');
  const out = {
    kind: 'invoice', number: '', numberFrom: '', title: '', client: '', contact: '', address: '', country: '', brand: '', po: '', quoteRef: '',
    currency: '', amount: null, dueLabel: '', subtotal: null, discount: null, total: null,
    issueDate: '', dueDate: '', period: '', terms: '', items: [], note: '', conditions: '',
  };
  const after = (re) => { const m = text.match(re); return m ? m[1].trim() : ''; };
  if (/proforma\s+invoice/i.test(text)) out.kind = 'proforma';

  // Number: "# INV-000158", "Proforma No. : PM/PI/2026/AIC-01", "Invoice No: …", else the file name.
  out.number = after(/^#\s*([A-Z]{1,6}[-/]?\d[\w\-/]*)/m) || after(/(?:proforma|invoice)\s*(?:no\.?|number|#)\s*:?\s*([A-Z0-9][\w\-/]*)/i);
  if (out.number) out.numberFrom = 'pdf';
  else if ((out.number = numberFromName(fileName))) out.numberFrom = 'file';
  // The line under "# number" is the subtitle (e.g. "Monthly Retainer - December 2026").
  const ni = lines.findIndex((l) => out.numberFrom === 'pdf' && /^#\s*\S/.test(l) && l.includes(out.number));
  if (ni >= 0) {
    const first = (lines[ni + 1] || '').split('\t')[0].trim();
    if (first && !isLabel(first) && !/paralox|\((pvt|private)\)|balance|advance|\d{1,3}(,\d{3})*\.\d{2}/i.test(first)) out.title = first;
  }

  out.issueDate = toIsoDate(after(/invoice\s*date\s*:?\s*([^\n\t]+)/i));
  out.dueDate = toIsoDate(after(/due\s*date\s*:?\s*([^\n\t]+)/i));
  out.period = after(/billing\s*period\s*:?\s*([^\n\t]+)/i);
  out.terms = after(/\bterms\s*:\s*([^\n\t]+)/i);
  out.po = after(/\bPO\s*(?:number|no\.?|#)?\s*:\s*([^\n\t]+)/i);
  out.quoteRef = after(/quotation\s*ref(?:erence)?\.?\s*:?\s*([^\n\t]+)/i);
  out.brand = after(/^client\s*:\s*([^\n\t]+)/im);

  // Money. What the client pays now: Balance Due / Advance Due (50%) / Amount Due, else Total.
  const amt = (re) => { const m = text.match(re); return m ? { label: (m[1] || '').trim(), cur: cur(m[2]), v: money(m[3]) } : null; };
  const due = amt(/^((?:balance|advance|amount)\s*due[^\t\n]*?)\s*:?\s*\t\s*([A-Z]{3}|Rs\.?|\$)?\s*([\d,]+\.\d{2})/im);
  const total = amt(/^(total)\s*:?\s*\t\s*([A-Z]{3}|Rs\.?|\$)?\s*([\d,]+\.\d{2})/im);
  const sub = amt(/^(sub\s*total)\s*:?\s*\t\s*([A-Z]{3}|Rs\.?|\$)?\s*([\d,]+\.\d{2})/im);
  const disc = text.match(/^([^\t\n]*discount[^\t\n]*)\t\s*\(?-?\)?\s*([A-Z]{3}|Rs\.?|\$)?\s*([\d,]+\.\d{2})/im);
  if (sub) out.subtotal = sub.v;
  if (total) out.total = total.v;
  if (disc) out.discount = { label: disc[1].replace(/\s*\(-\)\s*$/, '').trim(), amount: money(disc[3]) };
  const pay = due && due.v > 0 ? due : total;
  if (pay) { out.amount = pay.v; out.currency = pay.cur || total?.cur || ''; out.dueLabel = pay === due ? due.label : 'Total'; }
  if (!pay) {
    const old = text.match(/balance\s*due[\s:]*([A-Z]{3}|Rs\.?|\$)?\s*([\d,]+\.\d{2})/i) || text.match(/\btotal[\s:]*([A-Z]{3}|Rs\.?|\$)\s*([\d,]+\.\d{2})/i);
    if (old) { out.amount = money(old[2]); out.currency = cur(old[1]); }
  }
  if (!out.currency) out.currency = /\bUSD\b|\$/.test(text) ? 'USD' : 'LKR';

  // Bill To: the client is the first line under it that isn't one of the date/number rows
  // beside it (they sit on the same lines, or between). Then the contact person, address, country.
  const bi = lines.findIndex((l) => /^bill\s*to\b/i.test(l));
  const hi = lines.findIndex((l) => /item\s*&?\s*description/i.test(l));
  if (bi >= 0) {
    const block = [];
    const same = lines[bi].split('\t')[0].replace(/^bill\s*to\s*:?/i, '').trim();
    if (same) block.push(same);
    for (let i = bi + 1; i < (hi > bi ? hi : lines.length) && block.length < 6; i++) {
      const first = lines[i].split('\t')[0].trim();
      if (!first || isLabel(first) || /^client\s*:/i.test(first)) continue;
      block.push(first);
    }
    out.client = block[0] || '';
    const rest = block.slice(1);
    const ci = rest.findIndex((l) => COUNTRY[l.toLowerCase()]);
    if (ci >= 0) { out.country = COUNTRY[rest[ci].toLowerCase()]; rest.splice(ci, 1); }
    if (rest[0] && /^[A-Za-z][A-Za-z .'-]{1,39}$/.test(rest[0]) && rest[0].split(' ').length <= 4) out.contact = rest.shift();
    out.address = rest.join(', ');
  }

  // Line items: "1 <tab> Title <tab> Qty <tab> Rate <tab> Amount", with any lines under a row as its
  // description. Ends at the totals; a header repeated on the next page is skipped.
  if (hi >= 0) {
    for (let i = hi + 1; i < lines.length; i++) {
      const l = lines[i];
      if (/^(sub\s*total|total|balance\s*due|advance\s*due|amount\s*due|notes|bank details|terms and conditions)\b/i.test(l) || /discount/i.test(l.split('\t')[0]) && NUM.test(l.split('\t').pop())) break;
      if (/item\s*&?\s*description/i.test(l) || /^page\s+\d+/i.test(l)) continue;
      const parts = l.split('\t').map((x) => x.trim()).filter(Boolean);
      const nums = parts.slice(-3);
      if (parts.length >= 5 && /^\d{1,3}$/.test(parts[0]) && nums.every((x) => NUM.test(x))) {
        const n = (x) => money(x.match(/-?[\d,]+(?:\.\d+)?/)[0]);
        out.items.push({ title: parts.slice(1, -3).join(' '), details: '', qty: n(nums[0]), rate: n(nums[1]), amount: n(nums[2]) });
      } else if (out.items.length) {
        const it = out.items[out.items.length - 1];
        it.details = it.details ? `${it.details}\n${l.replace(/\t/g, ' ')}` : l.replace(/\t/g, ' ');
      }
    }
  }

  // Notes and terms and conditions: the lines under their headings, up to the next heading.
  const section = (head) => {
    const i = lines.findIndex((l) => head.test(l.trim()));
    if (i < 0) return '';
    const body = [];
    for (let j = i + 1; j < lines.length && !/^(notes|bank details|terms and conditions|terms & conditions)$/i.test(lines[j].trim()); j++) body.push(lines[j].replace(/\t/g, ' '));
    return body.join('\n').trim();
  };
  out.note = section(/^notes$/i);
  out.conditions = section(/^terms (and|&) conditions$/i);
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

/** What an upload row saves: the fields as checked, plus the lines, totals and notes read from the PDF. */
export function uploadBody(x, clientId) {
  const f = x.detected || {};
  const items = (f.items || []).filter((it) => it.title && it.qty > 0 && it.rate >= 0).map((it) => ({ title: it.title, details: it.details || '', qty: it.qty, rate: it.rate }));
  return {
    clientId, number: x.number.trim(), title: x.title, currency: x.currency, amount: Number(x.amount), issueDate: x.issueDate || null, dueDate: x.dueDate || null,
    po: x.po || '', brand: x.brand || '',
    ...(items.length ? {
      fromPdf: true, items, period: x.period || '', terms: x.terms || '', note: f.note || '', conditions: f.conditions || '',
      kind: f.kind, quoteRef: f.quoteRef || '', dueLabel: f.dueLabel || '', subtotal: f.subtotal, total: f.total, discount: f.discount,
    } : {}),
  };
}
