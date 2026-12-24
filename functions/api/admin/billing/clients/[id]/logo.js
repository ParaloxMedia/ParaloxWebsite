// POST multipart { file } → sets (or replaces) the client's logo. GET → the logo. DELETE → removes it.
// PNG, JPEG or WebP, up to 1 MB. Shown in Hub, on the client's payment page and on their invoices.
import { bad, json, needBindings } from '../../../../../_lib/util.js';
import { LOGO_MAX, logoKey, logoResponse, logoType } from '../../../../../_lib/billing.js';

export async function onRequestPost({ request, env, params, data }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const c = await env.DB.prepare('SELECT id FROM billing_clients WHERE id = ?').bind(params.id).first();
  if (!c) return bad('Client not found', 404);
  let form;
  try { form = await request.formData(); } catch { return bad('Expected a file upload'); }
  const file = form.get('file');
  if (!file || typeof file === 'string') return bad('No file');
  if (file.size > LOGO_MAX) return bad('That image is too large (max 1 MB).');
  const bytes = await file.arrayBuffer();
  const type = logoType(bytes);
  if (!type) return bad('Upload a PNG, JPG or WebP image.');
  const at = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM invoice_files WHERE key = ?').bind(logoKey(c.id)),
    env.DB.prepare('INSERT INTO invoice_files (key, type, size, data, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?)').bind(logoKey(c.id), type, bytes.byteLength, bytes, at, data.admin?.email || null),
  ]);
  return json({ logoAt: at });
}

export async function onRequestGet({ env, params }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  return logoResponse(env, params.id, 'no-store');
}

export async function onRequestDelete({ env, params }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  await env.DB.prepare('DELETE FROM invoice_files WHERE key = ?').bind(logoKey(params.id)).run();
  return json({ logoAt: null });
}
