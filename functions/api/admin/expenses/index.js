// GET → expenses (everyone's for main admins and billing access, otherwise your own).
// POST multipart { date, amount, currency, category, vendor, title, paidWith, notes, file? } → adds one.
import { bad, json, needBindings, newId, now, safeName } from '../../../_lib/util.js';
import { pdfPutOps } from '../../../_lib/billing.js';
import { BILL_MAX, BILL_TYPES_TEXT, EXPENSE_CATEGORIES, billKey, billType, cleanExpense, readRegulars, readUsdToLkr, seesAll, shapeExpense } from '../../../_lib/expenses.js';
import { readerOn } from '../../../_lib/readSlip.js';
import { billReaderOn } from '../../../_lib/geminiBill.js';
import { expenseDriveOn } from '../../../_lib/expenseDrive.js';
import { sha256Hex } from '../../../_lib/expenseInbox.js';

const flags = (env, all) => ({ reader: billReaderOn(env) || readerOn(env), autoRead: billReaderOn(env), drive: all && expenseDriveOn(env) });

const me = (data) => String(data.admin?.email || '').toLowerCase();

export async function onRequestGet({ env, data }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const all = seesAll(data.admin);
  const q = all
    ? env.DB.prepare('SELECT * FROM expenses ORDER BY spent_on DESC, created_at DESC LIMIT 5000')
    : env.DB.prepare('SELECT * FROM expenses WHERE created_by = ? ORDER BY spent_on DESC, created_at DESC LIMIT 2000').bind(me(data));
  try {
    const [{ results }, regulars, usdToLkr] = await Promise.all([q.all(), all ? readRegulars(env) : [], readUsdToLkr(env)]);
    // usdToLkr: the saved Leads rate for the estimated combined LKR total (null = none saved).
    return json({ expenses: results.map(shapeExpense), all, categories: EXPENSE_CATEGORIES, regulars, usdToLkr, ...flags(env, all) });
  } catch (e) {
    if (/no such table/i.test(String(e?.message))) return json({ expenses: [], all, categories: EXPENSE_CATEGORIES, regulars: [], ...flags(env, all), setup: true });
    throw e;
  }
}

export async function onRequestPost({ request, env, data }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  let form;
  try { form = await request.formData(); } catch { return bad('Expected a form'); }
  const body = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === 'string'));
  const { fields, error } = cleanExpense(body);
  if (error) return bad(error);
  const file = form.get('file');
  let bytes = null, type = null;
  if (file && typeof file !== 'string' && file.size) {
    if (file.size > BILL_MAX) return bad('That file is too large (max 10 MB).');
    bytes = await file.arrayBuffer();
    type = billType(bytes);
    if (!type) return bad(`Upload the bill as a ${BILL_TYPES_TEXT}.`);
  }
  const id = newId(), at = now(), by = me(data);
  const key = bytes ? billKey(id) : null;
  // The same bill, from any source, is only saved once.
  // (Before migration 0008 there is no file_hash column: then the bill is saved without it.)
  let hash = bytes ? await sha256Hex(bytes) : null;
  if (hash) {
    const dupe = await env.DB.prepare('SELECT id FROM expenses WHERE file_hash = ?').bind(hash).first().catch(() => { hash = null; return null; });
    if (dupe) return bad('This bill is already saved as an expense.', 409);
  }
  const cols = { id, created_at: at, created_by: by, updated_at: at, updated_by: by, ...fields, file_key: key, file_name: bytes ? safeName(file.name || 'bill') : null, file_type: type, ...(hash ? { file_hash: hash } : {}) };
  const names = Object.keys(cols);
  try {
    await env.DB.batch([
      ...(bytes ? pdfPutOps(env, key, bytes, by, type) : []),
      env.DB.prepare(`INSERT INTO expenses (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`).bind(...names.map((k) => cols[k])),
    ]);
  } catch (e) {
    if (hash && /UNIQUE/i.test(String(e?.message))) return bad('This bill is already saved as an expense.', 409);
    throw e;
  }
  const row = await env.DB.prepare('SELECT * FROM expenses WHERE id = ?').bind(id).first();
  return json({ expense: shapeExpense(row) });
}
