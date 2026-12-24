// PATCH /api/admin/billing/clients/<id> { ...fields, newLink?: true } → edits a client;
// newLink replaces their payment link (the old one stops working).
// DELETE → removes the client, but only when they have no invoices.
import { bad, json, needBindings, now, readJson } from '../../../../_lib/util.js';
import { cleanClient, newToken, shapeClient, logoKey } from '../../../../_lib/billing.js';

const COLS = { name: 'name', company: 'company', email: 'email', phone: 'phone', address: 'address', city: 'city', country: 'country', notes: 'notes', entity: 'entity' };

export async function onRequestPatch({ request, env, params, data }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const body = await readJson(request);
  if (!body) return bad('Invalid JSON');
  const { fields: f, error } = cleanClient(body, { partial: true });
  if (error) return error;
  const sets = [], vals = [];
  for (const [k, col] of Object.entries(COLS)) if (f[k] !== undefined) { sets.push(`${col} = ?`); vals.push(f[k]); }
  if (body.newLink === true) { sets.push('token = ?'); vals.push(newToken()); }
  if (!sets.length) return bad('Nothing to change');
  sets.push('updated_at = ?', 'updated_by = ?'); vals.push(now(), data.admin?.email || null);
  const res = await env.DB.prepare(`UPDATE billing_clients SET ${sets.join(', ')} WHERE id = ?`).bind(...vals, params.id).run();
  if (!res.meta.changes) return bad('Client not found', 404);
  const row = await env.DB.prepare('SELECT * FROM billing_clients WHERE id = ?').bind(params.id).first();
  return json({ client: shapeClient(row) });
}

export async function onRequestDelete({ env, params }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const has = await env.DB.prepare('SELECT COUNT(*) n FROM invoices WHERE client_id = ?').bind(params.id).first();
  if (has?.n) return bad('Delete or move this client’s invoices first.', 409);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM billing_clients WHERE id = ?').bind(params.id),
    env.DB.prepare('DELETE FROM invoice_files WHERE key = ?').bind(logoKey(params.id)),
  ]);
  return json({ ok: true });
}
