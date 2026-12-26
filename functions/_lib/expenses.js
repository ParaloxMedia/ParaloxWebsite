// Expenses (Paralox Hub → Expenses). Anyone signed in to the Hub can add a bill and sees
// their own; main admins and people with billing access see everyone's and the profit & loss.
import { rateFromLeadRules } from '../../src/data/expenseTotals.js';
import { logoType } from './billing.js';

export const EXPENSE_CATEGORIES = {
  software: 'Software & subscriptions',
  ads: 'Ad spend',
  production: 'Production & equipment',
  freelancers: 'Freelancers & contractors',
  salaries: 'Salaries',
  rent: 'Rent & utilities',
  internet: 'Internet & phone',
  travel: 'Travel & transport',
  meals: 'Food & meetings',
  marketing: 'Marketing & events',
  office: 'Office supplies',
  fees: 'Bank & payment fees',
  tax: 'Taxes & government',
  other: 'Other',
};
export const EXPENSE_CURRENCIES = ['LKR', 'USD'];
export const PAID_WITH = ['company', 'personal'];
export const BILL_MAX = 10 * 1024 * 1024;

/** May this person see and change everyone's expenses? */
export const seesAll = (admin) => !!(admin?.owner || admin?.billing);
/** May this person change or delete this expense? Their own, or anyone's with billing access. */
export const mayEdit = (admin, row) => seesAll(admin) || (row && row.created_by === String(admin?.email || '').toLowerCase());

export const shapeExpense = (r) => ({
  id: r.id, createdAt: r.created_at, createdBy: r.created_by, updatedAt: r.updated_at, updatedBy: r.updated_by,
  date: r.spent_on, vendor: r.vendor, category: r.category, title: r.title, currency: r.currency, amount: r.amount,
  paidWith: r.paid_with, reimbursedAt: r.reimbursed_at || null, notes: r.notes,
  file: r.file_key ? { name: r.file_name, type: r.file_type } : null,
  regularId: r.regular_id || null, forMonth: r.for_month || null, reference: r.reference || '',
  source: r.source || 'manual',
});

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const str = (v, max) => String(v ?? '').trim().slice(0, max);

/** Validated columns from a request body (FormData values or JSON). */
export function cleanExpense(body, { partial = false } = {}) {
  const f = {};
  const has = (k) => body[k] !== undefined && body[k] !== null;
  if (!partial || has('date')) {
    const d = str(body.date, 10);
    if (!DATE_RE.test(d) || Number.isNaN(Date.parse(d))) return { error: 'Add the date on the bill.' };
    f.spent_on = d;
  }
  if (!partial || has('amount')) {
    const a = Number(String(body.amount ?? '').replace(/,/g, ''));
    if (!Number.isFinite(a) || a <= 0 || a > 1e10) return { error: 'Add the amount on the bill.' };
    f.amount = Math.round(a * 100) / 100;
  }
  if (!partial || has('currency')) {
    const c = str(body.currency || 'LKR', 3).toUpperCase();
    if (!EXPENSE_CURRENCIES.includes(c)) return { error: 'Currency must be LKR or USD.' };
    f.currency = c;
  }
  if (!partial || has('category')) {
    const c = str(body.category || 'other', 30);
    if (!EXPENSE_CATEGORIES[c]) return { error: 'Choose a category.' };
    f.category = c;
  }
  if (!partial || has('paidWith')) {
    const p = str(body.paidWith || 'company', 20);
    if (!PAID_WITH.includes(p)) return { error: 'Choose how it was paid.' };
    f.paid_with = p;
  }
  if (!partial || has('vendor')) f.vendor = str(body.vendor, 120);
  if (!partial || has('title')) f.title = str(body.title, 200);
  if (!partial || has('notes')) f.notes = str(body.notes, 1000);
  if (!partial || has('reference')) f.reference = str(body.reference, 80);
  if (!partial || has('regularId')) f.regular_id = str(body.regularId, 40) || null;
  if (!partial || has('forMonth')) {
    const m = str(body.forMonth, 7);
    if (m && !/^\d{4}-\d{2}$/.test(m)) return { error: 'Choose the month this payment is for.' };
    f.for_month = m || null;
  }
  if (f.regular_id && !f.for_month && f.spent_on) f.for_month = f.spent_on.slice(0, 7);
  if (!partial && !f.vendor && !f.title) return { error: 'Say who was paid or what it was for.' };
  return { fields: f };
}

/** The bill's type from its first bytes: PDF, PNG, JPEG or WebP (no SVG or HTML). */
export function billType(bytes) {
  if (new TextDecoder().decode(new Uint8Array(bytes.slice(0, 5))) === '%PDF-') return 'application/pdf';
  return logoType(bytes) || heifType(bytes);
}

/** What people may upload, for messages. */
export const BILL_TYPES_TEXT = 'PDF, JPG, PNG, WebP or HEIC (iPhone photo)';

// iPhone photos are HEIC/HEIF: an ISO-BMFF file starting with an 'ftyp' box. AVIF uses the same
// container ('avif'/'avis', or 'mif1' with an AVIF brand) and is not accepted as a bill.
const HEIC_BRANDS = ['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'hevm', 'hevs'];
const HEIF_BRANDS = ['mif1', 'msf1'];
/** 'image/heic', 'image/heif' or null, from the file's first bytes. */
export function heifType(bytes) {
  const b = new Uint8Array(bytes instanceof ArrayBuffer ? bytes : bytes.buffer ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) : bytes).subarray(0, 64);
  if (b.length < 16) return null;
  const txt = (i) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);
  if (txt(4) !== 'ftyp') return null;
  const size = Math.min(((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0, b.length);
  const brands = [txt(8)];
  for (let i = 16; i + 4 <= size; i += 4) brands.push(txt(i));
  if (brands.some((x) => x === 'avif' || x === 'avis')) return null;
  if (brands.some((x) => HEIC_BRANDS.includes(x))) return 'image/heic';
  if (brands.some((x) => HEIF_BRANDS.includes(x))) return 'image/heif';
  return null;
}
export const isHeif = (type) => type === 'image/heic' || type === 'image/heif';

export const billKey = (id) => `expense/${id}/${crypto.randomUUID()}`;

/* ---------- Monthly payments (salaries, rent, subscriptions): settings key 'expense_regulars' ---------- */

const REG_KEY = 'expense_regulars';
export async function readRegulars(env) {
  const row = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(REG_KEY).first();
  try { const v = JSON.parse(row?.value || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}

export function cleanRegulars(body) {
  const list = Array.isArray(body?.regulars) ? body.regulars : null;
  if (!list) return { error: 'Expected a list of monthly payments.' };
  if (list.length > 100) return { error: 'At most 100 monthly payments.' };
  const out = [], seen = new Set();
  for (const r of list) {
    const name = str(r?.name, 80);
    if (!name) return { error: 'Give every monthly payment a name.' };
    let id = str(r?.id, 40);
    if (!/^[a-z0-9-]{4,40}$/.test(id) || seen.has(id)) id = `r-${crypto.randomUUID().slice(0, 8)}`;
    seen.add(id);
    const amount = Number(String(r?.amount ?? '').replace(/,/g, ''));
    const day = Math.round(Number(r?.day));
    out.push({
      id, name, payee: str(r?.payee, 120),
      category: EXPENSE_CATEGORIES[r?.category] ? r.category : 'other',
      currency: r?.currency === 'USD' ? 'USD' : 'LKR',
      amount: Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) / 100 : null,
      day: day >= 1 && day <= 31 ? day : null,
      active: r?.active !== false,
    });
  }
  return { regulars: out };
}

export const saveRegulars = (env, list) => env.DB.prepare('INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET value = ?2')
  .bind(REG_KEY, JSON.stringify(list)).run();

/* ---------- Rate for the estimated combined LKR total ---------- */

/**
 * The LKR value of 1 USD saved in Leads → Potential rules (settings 'lead_rules'.usdToLkr), or null
 * when none is saved or it isn't a sensible number. A fixed, hand-set rate: never live or historical.
 */
export async function readUsdToLkr(env) {
  try {
    const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'lead_rules'").first();
    return rateFromLeadRules(row?.value);
  } catch { return null; }
}
