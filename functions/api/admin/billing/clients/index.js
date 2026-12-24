// POST /api/admin/billing/clients { name, company, entity, ... } → adds a client and makes their payment link.
import { bad, json, needBindings, newId, now, readJson } from '../../../../_lib/util.js';
import { cleanClient, newToken, shapeClient } from '../../../../_lib/billing.js';

export async function onRequestPost({ request, env, data }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const body = await readJson(request);
  if (!body) return bad('Invalid JSON');
  const { fields: f, error } = cleanClient(body);
  if (error) return error;
  const id = newId(), at = now();
  await env.DB.prepare(
    `INSERT INTO billing_clients (id, token, created_at, updated_at, updated_by, entity, name, company, email, phone, address, city, country, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(id, newToken(), at, at, data.admin?.email || null, f.entity || 'media', f.name, f.company || '', f.email || '', f.phone || '',
    f.address || '', f.city || '', f.country || 'LKA', f.notes || '').run();
  const row = await env.DB.prepare('SELECT * FROM billing_clients WHERE id = ?').bind(id).first();
  return json({ client: shapeClient(row) }, 201);
}
