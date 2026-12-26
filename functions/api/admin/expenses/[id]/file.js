// GET → the bill. POST multipart { file } → attaches or replaces it. DELETE → removes it.
import { bad, json, needBindings, now, safeName } from '../../../../_lib/util.js';
import { pdfDeleteOp, pdfPutOps, pdfRead } from '../../../../_lib/billing.js';
import { BILL_MAX, BILL_TYPES_TEXT, billKey, billType, mayEdit, shapeExpense } from '../../../../_lib/expenses.js';

const load = (env, id) => env.DB.prepare('SELECT * FROM expenses WHERE id = ?').bind(id).first();

export async function onRequestGet({ env, params, data }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const row = await load(env, params.id);
  if (!row || !mayEdit(data.admin, row) || !row.file_key) return bad('No bill', 404);
  const bytes = await pdfRead(env, row.file_key);
  if (!bytes) return bad('No bill', 404);
  return new Response(bytes, { headers: { 'Content-Type': row.file_type || 'application/octet-stream', 'Content-Disposition': `inline; filename="${safeName(row.file_name || 'bill')}"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; object-src 'self'" } });
}

export async function onRequestPost({ request, env, params, data }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const row = await load(env, params.id);
  if (!row || !mayEdit(data.admin, row)) return bad('Expense not found', 404);
  let form;
  try { form = await request.formData(); } catch { return bad('Expected a file upload'); }
  const file = form.get('file');
  if (!file || typeof file === 'string') return bad('No file');
  if (file.size > BILL_MAX) return bad('That file is too large (max 10 MB).');
  const bytes = await file.arrayBuffer();
  const type = billType(bytes);
  if (!type) return bad(`Upload the bill as a ${BILL_TYPES_TEXT}.`);
  const by = String(data.admin?.email || '').toLowerCase();
  const key = billKey(row.id);
  await env.DB.batch([
    ...pdfPutOps(env, key, bytes, by, type),
    env.DB.prepare('UPDATE expenses SET file_key = ?, file_name = ?, file_type = ?, updated_at = ?, updated_by = ? WHERE id = ?').bind(key, safeName(file.name || 'bill'), type, now(), by, row.id),
    ...(row.file_key ? [pdfDeleteOp(env, row.file_key)] : []),
  ]);
  return json({ expense: shapeExpense(await load(env, row.id)) });
}

export async function onRequestDelete({ env, params, data }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const row = await load(env, params.id);
  if (!row || !mayEdit(data.admin, row)) return bad('Expense not found', 404);
  if (row.file_key) {
    await env.DB.batch([
      pdfDeleteOp(env, row.file_key),
      env.DB.prepare('UPDATE expenses SET file_key = NULL, file_name = NULL, file_type = NULL, updated_at = ?, updated_by = ? WHERE id = ?').bind(now(), String(data.admin?.email || '').toLowerCase(), row.id),
    ]);
  }
  return json({ expense: shapeExpense(await load(env, row.id)) });
}
