// PATCH → change an expense (yours, or anyone's with billing access). DELETE → remove it and its bill.
import { bad, json, needBindings, now, readJson } from '../../../../_lib/util.js';
import { pdfDeleteOp } from '../../../../_lib/billing.js';
import { cleanExpense, mayEdit, seesAll, shapeExpense } from '../../../../_lib/expenses.js';

const load = (env, id) => env.DB.prepare('SELECT * FROM expenses WHERE id = ?').bind(id).first();

export async function onRequestPatch({ request, env, params, data }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const row = await load(env, params.id);
  if (!row || !mayEdit(data.admin, row)) return bad('Expense not found', 404);
  const body = await readJson(request);
  if (!body) return bad('Expected JSON');
  const { fields, error } = cleanExpense(body, { partial: true });
  if (error) return bad(error);
  // Only finance marks a personal payment as paid back.
  if (body.reimbursed !== undefined && seesAll(data.admin)) fields.reimbursed_at = body.reimbursed ? now() : null;
  const names = Object.keys(fields);
  if (names.length) {
    await env.DB.prepare(`UPDATE expenses SET ${names.map((k) => `${k} = ?`).join(', ')}, updated_at = ?, updated_by = ? WHERE id = ?`)
      .bind(...names.map((k) => fields[k]), now(), String(data.admin?.email || '').toLowerCase(), row.id).run();
  }
  return json({ expense: shapeExpense(await load(env, row.id)) });
}

export async function onRequestDelete({ env, params, data }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const row = await load(env, params.id);
  if (!row || !mayEdit(data.admin, row)) return bad('Expense not found', 404);
  await env.DB.batch([
    ...(row.file_key ? [pdfDeleteOp(env, row.file_key)] : []),
    env.DB.prepare('DELETE FROM expenses WHERE id = ?').bind(row.id),
  ]);
  return json({ ok: true });
}
