// Expenses (Paralox Hub → Expenses). Anyone signed in to the Hub can add a bill and sees
// their own; main admins and people with billing access see everyone's and the profit & loss.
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
  if (!partial && !f.vendor && !f.title) return { error: 'Say who was paid or what it was for.' };
  return { fields: f };
}

/** The bill's type from its first bytes: PDF, PNG, JPEG or WebP (no SVG or HTML). */
export function billType(bytes) {
  if (new TextDecoder().decode(new Uint8Array(bytes.slice(0, 5))) === '%PDF-') return 'application/pdf';
  return logoType(bytes);
}

export const billKey = (id) => `expense/${id}/${crypto.randomUUID()}`;
