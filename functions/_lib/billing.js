// Shared by the public payment link (/api/pay/*), PAYable's notification (/api/payable-notify)
// and Paralox Hub (/api/admin/billing/*).
//
// PAYable credentials are Pages secrets, never in this (public) repository:
//   PAYABLE_MEDIA_KEY, PAYABLE_MEDIA_TOKEN    Paralox Media's merchant key and token
//   PAYABLE_GLOBAL_KEY, PAYABLE_GLOBAL_TOKEN  Paralox Global's, when it has an account
//   PAYABLE_MODE                              "live" to take real payments; anything else uses the sandbox
import { bad } from './util.js';

export const ENTITIES = {
  media: { name: 'Paralox Media', env: 'MEDIA' },
  global: { name: 'Paralox Global', env: 'GLOBAL' },
};
export const CURRENCIES = ['LKR', 'USD'];
export const INVOICE_STATUSES = ['due', 'checking', 'paid', 'refunded', 'void'];
export const PAID_METHODS = ['card', 'transfer', 'cash', 'other'];
export const COUNTRIES = { LKA: 'Sri Lanka', ARE: 'United Arab Emirates', AUS: 'Australia', CAN: 'Canada', GBR: 'United Kingdom', IND: 'India', MDV: 'Maldives', QAT: 'Qatar', SAU: 'Saudi Arabia', SGP: 'Singapore', USA: 'United States' };

export const DEFAULT_SETTINGS = { feePercent: 3, cardUsd: false, bank: { media: '', global: '' } };

export async function readSettings(env) {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'billing'").first();
  let s = {};
  try { s = JSON.parse(row?.value || '{}'); } catch { s = {}; }
  return { ...DEFAULT_SETTINGS, ...s, bank: { ...DEFAULT_SETTINGS.bank, ...(s.bank || {}) } };
}

export function cleanSettings(body) {
  const fee = Number(body?.feePercent);
  if (!Number.isFinite(fee) || fee < 0 || fee > 10) return { error: 'The online service charge must be between 0 and 10%.' };
  const bank = {};
  for (const k of Object.keys(ENTITIES)) bank[k] = String(body?.bank?.[k] ?? '').trim().slice(0, 1500);
  return { settings: { feePercent: Math.round(fee * 100) / 100, cardUsd: !!body?.cardUsd, bank } };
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
/** Invoice amount plus the online service charge, as numbers and as the 2-decimal string PAYable signs. */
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
});

export const shapeInvoice = (r) => ({
  id: r.id, clientId: r.client_id, createdAt: r.created_at, updatedAt: r.updated_at, updatedBy: r.updated_by,
  number: r.number, title: r.title, currency: r.currency, amount: r.amount, issueDate: r.issue_date, dueDate: r.due_date,
  status: r.status, paidAt: r.paid_at, paidMethod: r.paid_method, paidAmount: r.paid_amount, fee: r.fee,
  transferRef: r.transfer_ref, pdfName: r.pdf_key ? (r.pdf_name || 'invoice.pdf') : null, notes: r.notes,
});

/** What the client sees on their payment link: no notes, no internal fields. */
export const publicInvoice = (r, settings, cardOk) => {
  const t = cardTotal(r.amount, settings.feePercent);
  return {
    id: r.id, number: r.number, title: r.title, currency: r.currency, amount: r.amount, issueDate: r.issue_date, dueDate: r.due_date,
    status: r.status, paidAt: r.paid_at, paidMethod: r.paid_method, paidAmount: r.paid_amount, transferRef: r.transfer_ref,
    pdf: !!r.pdf_key, card: cardOk && (r.currency === 'LKR' || settings.cardUsd), cardFee: t.fee, cardTotal: t.total,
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
  if (f.number === '') return { error: bad('Invoice number is required') };
  if (!partial && (!f.number || f.amount === undefined)) return { error: bad('Invoice number and amount are required') };
  if (f.transferRef !== undefined) { f.transfer_ref = f.transferRef; delete f.transferRef; }
  return { fields: f };
}
