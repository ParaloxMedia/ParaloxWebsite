// POST { date, amount, currency, category, vendor, title, paidWith, reference, regularId, forMonth, notes }
//   → saves a reviewed bill as an expense (same checks as adding one by hand).
// DELETE → not an expense: dismiss it.
import { bad, json, needBindings, readJson } from '../../../../../_lib/util.js';
import { approveInbox, dismissInbox } from '../../../../../_lib/expenseInbox.js';
import { shapeExpense } from '../../../../../_lib/expenses.js';

export async function onRequestPost({ request, env, params, data }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const body = await readJson(request);
  if (!body || typeof body !== 'object') return bad('Expected JSON');
  const r = await approveInbox(env, data.admin, params.id, body);
  if (r.error) return bad(r.error, r.status);
  const row = await env.DB.prepare('SELECT * FROM expenses WHERE id = ?').bind(r.expenseId).first();
  return json({ expense: shapeExpense(row) });
}

export async function onRequestDelete({ env, params, data }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const r = await dismissInbox(env, data.admin, params.id);
  return r.error ? bad(r.error, r.status) : json({ ok: true });
}
