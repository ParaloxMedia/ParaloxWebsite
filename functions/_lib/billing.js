// Shared by the public payment link (/api/pay/*), PAYable's notification (/api/payable-notify)
// and Paralox Hub (/api/admin/billing/*).
//
// PAYable credentials are Pages secrets, never in this (public) repository:
//   PAYABLE_MEDIA_KEY, PAYABLE_MEDIA_TOKEN    Paralox Media's merchant key and token
//   PAYABLE_MODE                              "live" to take real payments; anything else uses the sandbox
import { bad } from './util.js';

// Invoices are for Paralox Media only. (The entity column stays in the table, always 'media'.)
export const ENTITIES = {
  media: { name: 'Paralox Media', env: 'MEDIA' },
};
export const CURRENCIES = ['LKR', 'USD'];
export const INVOICE_STATUSES = ['draft', 'due', 'checking', 'paid', 'refunded', 'void']; // draft: made by the Hub, not sent: the client can't see it
export const PAID_METHODS = ['card', 'transfer', 'cash', 'other'];
export const COUNTRIES = { LKA: 'Sri Lanka', ARE: 'United Arab Emirates', AUS: 'Australia', CAN: 'Canada', GBR: 'United Kingdom', IND: 'India', MDV: 'Maldives', QAT: 'Qatar', SAU: 'Saudi Arabia', SGP: 'Singapore', USA: 'United States' };

const COMPANY_FIELDS = { legal: 200, address: 300, email: 200, phone: 60, web: 120 };
export const DEFAULT_SETTINGS = {
  feePercent: 3.3, cardUsd: false, bank: { media: '' },
  // The "from" block on invoices.
  company: {
    media: { legal: 'Paralox Media (Pvt) Ltd', address: '14 Sir Baron Jayathilake Mawatha, Colombo 00100', email: 'info@paraloxmedia.com', phone: '+94 75 032 8833', web: 'paraloxmedia.com' },
  },
  note: 'Thank you for your business.',
};

export async function readSettings(env) {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'billing'").first();
  let s = {};
  try { s = JSON.parse(row?.value || '{}'); } catch { s = {}; }
  const company = Object.fromEntries(Object.keys(ENTITIES).map((k) => [k, { ...DEFAULT_SETTINGS.company[k], ...(s.company?.[k] || {}) }]));
  return { ...DEFAULT_SETTINGS, ...s, bank: { ...DEFAULT_SETTINGS.bank, ...(s.bank || {}) }, company };
}

export function cleanSettings(body) {
  const fee = Number(body?.feePercent);
  if (!Number.isFinite(fee) || fee < 0 || fee > 10) return { error: 'The digital service charge must be between 0 and 10%.' };
  const bank = {};
  const company = {};
  for (const k of Object.keys(ENTITIES)) {
    bank[k] = String(body?.bank?.[k] ?? '').trim().slice(0, 1500);
    company[k] = Object.fromEntries(Object.entries(COMPANY_FIELDS).map(([f, max]) => [f, String(body?.company?.[k]?.[f] ?? '').trim().slice(0, max)]));
  }
  const note = String(body?.note ?? '').trim().slice(0, 1000);
  return { settings: { feePercent: Math.round(fee * 100) / 100, cardUsd: !!body?.cardUsd, bank, company, note } };
}

/** The gateway for a company, or null when its PAYable credentials aren't set yet. */
export function gateway(env, entity) {
  const e = ENTITIES[entity]; if (!e) return null;
  const key = env[`PAYABLE_${e.env}_KEY`], token = env[`PAYABLE_${e.env}_TOKEN`];
  if (!key || !token) return null;
  const live = env.PAYABLE_MODE === 'live';
  return { key, token, live, sdk: live ? 'https://ipgsdk.payable.lk/sdk/v4/payable-checkout.js' : 'https://sandboxipgsdk.payable.lk/sdk/v4/payable-checkout.js' };
}

const round2 = (n) => Math.round(n * 100) / 100;
/** Invoice amount plus the digital service charge, as numbers and as the 2-decimal string PAYable signs. */
export function cardTotal(amount, feePercent) {
  const fee = round2((amount * feePercent) / 100);
  const total = round2(amount + fee);
  return { fee, total, totalText: total.toFixed(2) };
}

async function sha512Upper(text) {
  const buf = await crypto.subtle.digest('SHA-512', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

/** checkValue for a payment request: UPPER(SHA512(key|invoiceId|amount|currency|UPPER(SHA512(token)))). */
export async function requestCheck(gw, invoiceId, amountText, currency) {
  return sha512Upper(`${gw.key}|${invoiceId}|${amountText}|${currency}|${await sha512Upper(gw.token)}`);
}

/** checkValue PAYable puts on its notification: key|orderId|txnId|amount|currency|invoiceNo|statusCode|UPPER(SHA512(token)). */
export async function notifyCheck(gw, n) {
  return sha512Upper(`${gw.key}|${n.payableOrderId}|${n.payableTransactionId}|${n.payableAmount}|${n.payableCurrency}|${n.invoiceNo}|${n.statusCode}|${await sha512Upper(gw.token)}`);
}

/** Constant-time comparison of two strings. */
export function sameText(a, b) {
  a = String(a || ''); b = String(b || '');
  if (!a || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

const rand = (n, abc) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => abc[b % abc.length]).join('');
/** The secret part of a client's payment link: 32 URL-safe characters. */
export const newToken = () => rand(32, 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789');
/** Invoice ids are letters and digits only, because PAYable receives them. */
export const newInvoiceId = () => `INV${rand(11, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789')}`;
export const TOKEN_RE = /^[A-Za-z0-9]{20,64}$/;
export const INVOICE_ID_RE = /^INV[A-Z0-9]{6,20}$/;

/* ---------- Shapes sent to the browser ---------- */

export const shapeClient = (r) => ({
  id: r.id, token: r.token, createdAt: r.created_at, updatedAt: r.updated_at, updatedBy: r.updated_by,
  entity: r.entity, name: r.name, company: r.company, email: r.email, phone: r.phone,
  address: r.address, city: r.city, country: r.country, notes: r.notes,
  ...(r.logo_at !== undefined ? { logoAt: r.logo_at || null } : {}), // only the full list knows it
});

export const shapeInvoice = (r) => ({
  id: r.id, clientId: r.client_id, createdAt: r.created_at, updatedAt: r.updated_at, updatedBy: r.updated_by,
  number: r.number, title: r.title, currency: r.currency, amount: r.amount, issueDate: r.issue_date, dueDate: r.due_date,
  status: r.status, paidAt: r.paid_at, paidMethod: r.paid_method, paidAmount: r.paid_amount, fee: r.fee,
  transferRef: r.transfer_ref, pdfName: r.pdf_key ? (r.pdf_name || 'invoice.pdf') : null, notes: r.notes, doc: docOf(r), ...tagsOf(r),
});

/** The brand (an agency's end client) and the client's PO number, kept in the invoice's data. */
export function tagsOf(r) {
  try { const d = JSON.parse(r.data || '{}'); return { brand: d.brand || '', po: d.po || '', transferBatch: Array.isArray(d.transferBatch) ? d.transferBatch : null }; } catch { return { brand: '', po: '', transferBatch: null }; }
}

/** The invoice's printable content (line items, period, terms, note to client), or null for amount-only invoices. */
/** What a client's link shows: an uploaded invoice is shown as its PDF, never re-drawn from what was read. */
const clientDoc = (r) => { const d = docOf(r); return d?.fromPdf ? null : d; };

export function docOf(r) {
  try { const d = JSON.parse(r.data || '{}').doc; return d && Array.isArray(d.items) && d.items.length ? d : null; } catch { return null; }
}

/** What the client sees on their payment link: no notes, no internal fields. */
export const publicInvoice = (r, settings, cardOk) => {
  const t = cardTotal(r.amount, settings.feePercent);
  return {
    id: r.id, number: r.number, title: r.title, currency: r.currency, amount: r.amount, issueDate: r.issue_date, dueDate: r.due_date,
    status: r.status, paidAt: r.paid_at, paidMethod: r.paid_method, paidAmount: r.paid_amount, transferRef: r.transfer_ref,
    pdf: !!r.pdf_key, doc: clientDoc(r), ...tagsOf(r), card: cardOk && (r.currency === 'LKR' || settings.cardUsd), cardFee: t.fee, cardTotal: t.total,
  };
};

/* ---------- Validation ---------- */

const CLIENT_TEXT = { name: 200, company: 200, email: 200, phone: 60, address: 300, city: 100, notes: 5000 };
export function cleanClient(body, { partial = false } = {}) {
  const f = {};
  for (const [k, max] of Object.entries(CLIENT_TEXT)) {
    if (body[k] === undefined) continue;
    if (body[k] !== null && typeof body[k] !== 'string') return { error: bad(`${k} must be text`) };
    f[k] = String(body[k] ?? '').trim().slice(0, max);
  }
  if (body.entity !== undefined) {
    if (!ENTITIES[body.entity]) return { error: bad('Unknown company') };
    f.entity = body.entity;
  }
  if (body.country !== undefined) {
    if (!/^[A-Z]{3}$/.test(body.country || '')) return { error: bad('Country must be a 3-letter code such as LKA') };
    f.country = body.country;
  }
  if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) return { error: bad('That email doesn’t look right') };
  if (!partial && !f.name) return { error: bad('Name is required') };
  if (partial && f.name === '') return { error: bad('Name is required') };
  return { fields: f };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export function cleanInvoice(body, { partial = false } = {}) {
  const f = {};
  for (const [k, max] of Object.entries({ number: 60, title: 300, notes: 5000, transferRef: 200 })) {
    if (body[k] === undefined) continue;
    if (body[k] !== null && typeof body[k] !== 'string') return { error: bad(`${k} must be text`) };
    f[k] = String(body[k] ?? '').trim().slice(0, max);
  }
  if (body.currency !== undefined) {
    if (!CURRENCIES.includes(body.currency)) return { error: bad('Currency must be LKR or USD') };
    f.currency = body.currency;
  }
  if (body.amount !== undefined) {
    const v = Number(body.amount);
    if (!Number.isFinite(v) || v <= 0 || v > 1e9) return { error: bad('Amount must be more than 0') };
    f.amount = round2(v);
  }
  for (const [k, col] of [['issueDate', 'issue_date'], ['dueDate', 'due_date']]) {
    if (body[k] === undefined) continue;
    const d = body[k] || null;
    if (d !== null && !DATE_RE.test(d)) return { error: bad('Dates must be YYYY-MM-DD') };
    f[col] = d;
  }
  if (body.status !== undefined) {
    if (!INVOICE_STATUSES.includes(body.status)) return { error: bad('Unknown status') };
    f.status = body.status;
  }
  if (body.paidMethod !== undefined) {
    if (body.paidMethod !== null && !PAID_METHODS.includes(body.paidMethod)) return { error: bad('Unknown payment method') };
    f.paid_method = body.paidMethod;
  }
  if (body.paidAmount !== undefined) {
    const v = body.paidAmount === null || body.paidAmount === '' ? null : Number(body.paidAmount);
    if (v !== null && (!Number.isFinite(v) || v < 0 || v > 1e9)) return { error: bad('Amount received must be a positive number') };
    f.paid_amount = v === null ? null : round2(v);
  }
  if (body.paidAt !== undefined) {
    const d = body.paidAt || null;
    if (d !== null && Number.isNaN(Date.parse(d))) return { error: bad('Paid date must be a date') };
    f.paid_at = d ? new Date(d).toISOString() : null;
  }
  if (body.items !== undefined) {
    if (!Array.isArray(body.items) || body.items.length > 30) return { error: bad('Add between 1 and 30 line items') };
    const items = [];
    for (const it of body.items) {
      const title = String(it?.title ?? '').trim().slice(0, 200);
      const details = String(it?.details ?? '').trim().slice(0, 1500);
      const qty = Number(it?.qty), rate = Number(it?.rate);
      if (!title && !details) continue;
      if (!title) return { error: bad('Every line item needs a name') };
      if (!Number.isFinite(qty) || qty <= 0 || qty > 1e6) return { error: bad(`Quantity for “${title}” must be more than 0`) };
      if (!Number.isFinite(rate) || rate < 0 || rate > 1e9) return { error: bad(`Rate for “${title}” must be 0 or more`) };
      items.push({ title, details, qty: round2(qty), rate: round2(rate) });
    }
    if (!items.length) return { error: bad('Add at least one line item') };
    const total = round2(items.reduce((t, it) => t + round2(it.qty * it.rate), 0));
    const conditions = String(body.conditions ?? '').trim(); if (conditions.length > 20000) return { error: bad('Conditions must be at most 20000 characters') };
    f.doc = { items, conditions, period: String(body.period ?? '').trim().slice(0, 60), terms: String(body.terms ?? '').trim().slice(0, 40), note: String(body.note ?? '').trim().slice(0, 2000) };
    if (body.fromPdf === true) {
      // Read from an uploaded PDF: the PDF stays what the client sees, and the amount is what it
      // asks for now (Balance Due, or a proforma's Advance Due), which a discount or an advance
      // can make different from the items' total. The totals as printed are kept with the lines.
      if (f.amount === undefined && !partial) return { error: bad('Invoice number and amount are required') };
      const money = (v) => (v === null || v === undefined || v === '' ? null : Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= 1e9 ? round2(Number(v)) : NaN);
      const subtotal = money(body.subtotal), printedTotal = money(body.total);
      const discount = body.discount && typeof body.discount === 'object' ? { label: String(body.discount.label ?? '').trim().slice(0, 80) || 'Discount', amount: money(body.discount.amount) } : null;
      if ([subtotal, printedTotal, discount?.amount].some(Number.isNaN)) return { error: bad('Totals read from the PDF must be numbers') };
      Object.assign(f.doc, {
        fromPdf: true, kind: body.kind === 'proforma' ? 'proforma' : 'invoice',
        quoteRef: String(body.quoteRef ?? '').trim().slice(0, 80), dueLabel: String(body.dueLabel ?? '').trim().slice(0, 60),
        subtotal, total: printedTotal, discount: discount && discount.amount !== null ? discount : null,
      });
    } else {
      // Optional discount, and an advance already received (a final invoice after a proforma):
      // the amount to pay is the lines, less the discount, less the advance.
      const num = (v) => Number(v);
      let discount = null, advance = null;
      if (body.discount && num(body.discount.amount) > 0) {
        const v = num(body.discount.amount);
        if (!Number.isFinite(v) || v > total) return { error: bad('The discount can’t be more than the lines add up to') };
        discount = { label: String(body.discount.label ?? '').trim().slice(0, 80) || 'Discount', amount: round2(v) };
      }
      const afterDiscount = round2(total - (discount?.amount || 0));
      if (body.advance && num(body.advance.amount) > 0) {
        const v = num(body.advance.amount);
        if (!Number.isFinite(v) || v >= afterDiscount) return { error: bad('The advance received must be less than the invoice total') };
        const paidAt = String(body.advance.paidAt ?? '').slice(0, 10);
        advance = { amount: round2(v), ref: String(body.advance.ref ?? '').trim().slice(0, 80), paidAt: DATE_RE.test(paidAt) ? paidAt : '' };
      }
      f.amount = round2(afterDiscount - (advance?.amount || 0));
      if (!(f.amount > 0)) return { error: bad('The invoice total must be more than 0') };
      if (discount) f.doc.discount = discount;
      if (advance) f.doc.advance = advance;
      const quoteRef = String(body.quoteRef ?? '').trim().slice(0, 80);
      if (quoteRef) f.doc.quoteRef = quoteRef;
    }
  }
  for (const [k, max] of [['brand', 120], ['po', 80]]) {
    if (body[k] === undefined) continue;
    if (body[k] !== null && typeof body[k] !== 'string') return { error: bad(`${k} must be text`) };
    (f.tags ||= {})[k] = String(body[k] ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
  }
  if (f.number === '') return { error: bad('Invoice number is required') };
  if (!partial && (!f.number || f.amount === undefined)) return { error: bad('Invoice number and amount are required') };
  if (f.transferRef !== undefined) { f.transfer_ref = f.transferRef; delete f.transferRef; }
  return { fields: f };
}

/* ---------- Invoice PDFs, stored in D1 in parts (a D1 row holds at most 2 MB) ---------- */

export const PDF_MAX = 10 * 1024 * 1024;

export { isPdfBytes } from '../../src/data/pdfBytes.js';
import { nextNumber } from '../../src/data/invoiceNumbers.js';

/**
 * When a proforma is paid (card or marked by hand), its final invoice for the balance is drafted at
 * once: the proforma's lines and discount, less the advance it billed, with the next invoice number.
 * It stays a draft (the client can't see or pay it) until the team sends it on delivery.
 * Nothing is made when the proforma isn't one, when its final invoice already exists, or when the
 * advance covered everything. Returns the new row, or null.
 */
export async function draftFinalInvoice(env, inv, by = null) {
  const parse = (t) => { try { return JSON.parse(t || '{}'); } catch { return {}; } };
  const d = parse(inv.data), doc = d.doc;
  if (!doc || doc.kind !== 'proforma' || !Array.isArray(doc.items) || !doc.items.length) return null;
  const { results } = await env.DB.prepare('SELECT client_id, number, data FROM invoices').all();
  const rows = results.map((r) => ({ ...r, doc: parse(r.data).doc }));
  if (rows.some((r) => r.client_id === inv.client_id && r.doc?.advance?.ref === inv.number)) return null;
  const number = nextNumber(rows.filter((r) => r.doc?.kind !== 'proforma'));
  const { fields: f, error } = cleanInvoice({
    number, title: inv.title || '', currency: inv.currency, items: doc.items, discount: doc.discount, quoteRef: doc.quoteRef,
    advance: { amount: inv.amount, ref: inv.number, paidAt: String(inv.paid_at || '').slice(0, 10) }, terms: 'Net 7', period: '', note: '', conditions: '',
  });
  if (error) return null; // e.g. the advance was the whole amount: nothing left to bill
  const id = newInvoiceId(), at = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO invoices (id, client_id, created_at, updated_at, updated_by, number, title, currency, amount, issue_date, due_date, status, notes, data)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'draft', ?, ?)`,
  ).bind(id, inv.client_id, at, at, by, f.number, f.title || '', f.currency || 'LKR', f.amount, at.slice(0, 10), '',
    JSON.stringify({ doc: f.doc, autoFrom: inv.id, ...(d.brand ? { brand: d.brand } : {}), ...(d.po ? { po: d.po } : {}) })).run();
  return env.DB.prepare('SELECT * FROM invoices WHERE id = ?').bind(id).first();
}
const PART = 1536 * 1024;
const partKey = (key, i) => (i === 0 ? key : `${key}~${String(i).padStart(2, '0')}`);

/** Statements that store the PDF bytes under key (first part) and key~01, key~02… */
export function pdfPutOps(env, key, bytes, by, type = 'application/pdf') {
  const buf = new Uint8Array(bytes), ops = [];
  for (let i = 0, off = 0; off < buf.length || i === 0; i++, off += PART) {
    const part = buf.slice(off, off + PART);
    ops.push(env.DB.prepare('INSERT INTO invoice_files (key, type, size, data, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(partKey(key, i), type, i === 0 ? buf.length : part.length, part.buffer, new Date().toISOString(), by || null));
    if (off + PART >= buf.length) break;
  }
  return ops;
}

// Parts are the key itself plus key~01, key~02…: matched by exact prefix (D1 rejects long LIKE patterns).
const PARTS_SQL = 'key = ?1 OR substr(key, 1, ?2) = ?3';
const partsArgs = (key) => [key, key.length + 1, `${key}~`];
export const pdfDeleteOp = (env, key) => env.DB.prepare(`DELETE FROM invoice_files WHERE ${PARTS_SQL}`).bind(...partsArgs(key));

/** The whole PDF, or null. */
export async function pdfRead(env, key) {
  const { results } = await env.DB.prepare(`SELECT key, data FROM invoice_files WHERE ${PARTS_SQL} ORDER BY key`).bind(...partsArgs(key)).all();
  if (!results.length) return null;
  const parts = results.map((r) => (r.data instanceof ArrayBuffer ? new Uint8Array(r.data) : new Uint8Array(r.data)));
  const out = new Uint8Array(parts.reduce((t, p) => t + p.length, 0));
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
}

/* ---------- Client logos, kept in invoice_files under clogo/<client id> (no extra column needed) ---------- */

export const LOGO_MAX = 1024 * 1024;
export const logoKey = (clientId) => `clogo/${clientId}`;

/** The image type from the file's first bytes: PNG, JPEG or WebP only (no SVG, which can carry scripts). */
export function logoType(bytes) {
  const b = new Uint8Array(bytes.slice(0, 12));
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP') return 'image/webp';
  return null;
}

/** client id → when its logo was uploaded, for every client that has one. */
export async function logoTimes(env) {
  const { results } = await env.DB.prepare("SELECT key, created_at FROM invoice_files WHERE substr(key, 1, 6) = 'clogo/'").all();
  return Object.fromEntries(results.map((r) => [r.key.slice(6), r.created_at]));
}

export async function logoResponse(env, clientId, cache) {
  const row = await env.DB.prepare('SELECT type, data FROM invoice_files WHERE key = ?').bind(logoKey(clientId)).first();
  if (!row?.data) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(row.data), { headers: { 'Content-Type': row.type, 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" } });
}
