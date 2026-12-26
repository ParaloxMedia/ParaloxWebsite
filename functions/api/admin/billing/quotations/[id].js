// GET    /api/admin/billing/quotations/<id> → one quotation (for the Hub's print view).
// PATCH  /api/admin/billing/quotations/<id> → edits details, lines, dates or status; { newLink: true } replaces its link.
// DELETE /api/admin/billing/quotations/<id> → removes a draft.
// Marking a quotation "sent" only records that the team sent it themselves; the Hub sends nothing.
import { bad, json, needBindings, now, readJson } from '../../../../_lib/util.js';
import { newToken } from '../../../../_lib/billing.js';
import { QUOTE_ID_RE, checkWhole, cleanQuote, dataOf, shapeQuote } from '../../../../_lib/quotations.js';

const find = (env, id) => (QUOTE_ID_RE.test(id || '') ? env.DB.prepare('SELECT * FROM quotations WHERE id = ?').bind(id).first() : null);

export async function onRequestGet({ env, params }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const q = await find(env, params.id);
  return q ? json({ quotation: shapeQuote(q) }) : bad('Quotation not found', 404);
}

export async function onRequestPatch({ request, env, params, data }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const q = await find(env, params.id);
  if (!q) return bad('Quotation not found', 404);
  const body = await readJson(request);
  if (!body) return bad('Invalid JSON');
  const { fields: f, error } = cleanQuote(body, { partial: true });
  if (error) return error;
  if (f.client_id && f.client_id !== q.client_id && !(await env.DB.prepare('SELECT id FROM billing_clients WHERE id = ?').bind(f.client_id).first())) return bad('That client no longer exists', 400);

  const d = dataOf(q);
  const merged = { ...q };
  for (const k of ['number', 'client_id', 'company', 'contact', 'email', 'phone', 'title', 'currency', 'issue_date', 'valid_until', 'status', 'notes', 'instruction']) if (f[k] !== undefined) merged[k] = f[k];
  if (f.items) merged.amount = f.amount;
  merged.data = JSON.stringify({ items: f.items || d.items, note: f.note ?? d.note, terms: f.terms ?? d.terms });
  if (!merged.company && !merged.client_id) return bad('Add who the quotation is for');
  if (merged.status === 'sent' && q.status !== 'sent' && !q.sent_at) merged.sent_at = now();
  if (body.newLink === true) merged.token = newToken();
  const problem = checkWhole(merged);
  if (problem) return bad(problem);

  merged.updated_at = now(); merged.updated_by = String(data.admin?.email || '').toLowerCase() || null;
  const cols = ['number', 'client_id', 'company', 'contact', 'email', 'phone', 'title', 'currency', 'amount', 'issue_date', 'valid_until', 'status', 'sent_at', 'data', 'notes', 'instruction', 'token', 'updated_at', 'updated_by'];
  try {
    await env.DB.prepare(`UPDATE quotations SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).bind(...cols.map((c) => merged[c] ?? null), q.id).run();
  } catch (e) {
    if (/UNIQUE/i.test(String(e?.message))) return bad(`Quotation ${merged.number} already exists: use another number.`, 409);
    throw e;
  }
  return json({ quotation: shapeQuote(merged) });
}

export async function onRequestDelete({ env, params }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const q = await find(env, params.id);
  if (!q) return bad('Quotation not found', 404);
  if (q.status !== 'draft') return bad('Only drafts can be deleted. Mark it declined or expired instead, so the record stays.', 409);
  await env.DB.prepare('DELETE FROM quotations WHERE id = ?').bind(q.id).run();
  return json({ ok: true });
}
