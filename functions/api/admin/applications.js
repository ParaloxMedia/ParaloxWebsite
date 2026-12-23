// GET /api/admin/applications → every application (newest first), without file contents.
import { bad, json, needBindings } from '../../_lib/util.js';
import { drive, driveOn } from '../../_lib/drive.js';

export async function onRequestGet({ env }) {
  if (driveOn(env)) {
    try { return json({ applications: (await drive(env, { action: 'list' })).applications }); } catch (e) { return bad(e.message, 502); }
  }
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const { results } = await env.DB.prepare('SELECT * FROM applications ORDER BY created_at DESC LIMIT 5000').all();
  return json({ applications: results.map(shape) });
}

export const shape = (r) => ({
  id: r.id, createdAt: r.created_at, updatedAt: r.updated_at,
  fullName: r.full_name, email: r.email, phone: r.phone, position: r.position,
  status: r.status, notes: r.notes || '',
  data: JSON.parse(r.data || '{}'),
  cv: r.cv_key ? { key: r.cv_key, name: r.cv_name } : null,
  sample: r.sample_key ? { key: r.sample_key, name: r.sample_name } : null,
});
