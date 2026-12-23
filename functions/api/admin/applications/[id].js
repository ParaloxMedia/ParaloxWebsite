// GET / PATCH { status, notes } / DELETE one application. DELETE also removes its files.
import { STATUSES, bad, json, needBindings, now, readJson } from '../../../_lib/util.js';
import { shape } from '../applications.js';

const find = (env, id) => env.DB.prepare('SELECT * FROM applications WHERE id = ?').bind(id).first();

export async function onRequestGet({ env, params }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const r = await find(env, params.id);
  return r ? json({ application: shape(r) }) : bad('Not found', 404);
}

export async function onRequestPatch({ request, env, params }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const body = await readJson(request);
  if (!body) return bad('Invalid JSON');
  const r = await find(env, params.id);
  if (!r) return bad('Not found', 404);
  const status = body.status ?? r.status;
  const notes = body.notes ?? r.notes;
  if (!STATUSES.includes(status)) return bad('Unknown status');
  if (typeof notes !== 'string' || notes.length > 20000) return bad('Notes are too long');
  await env.DB.prepare('UPDATE applications SET status = ?, notes = ?, updated_at = ? WHERE id = ?').bind(status, notes, now(), params.id).run();
  return json({ application: shape(await find(env, params.id)) });
}

export async function onRequestDelete({ env, params }) {
  const miss = needBindings(env, 'DB', 'FILES'); if (miss) return miss;
  const r = await find(env, params.id);
  if (!r) return bad('Not found', 404);
  const keys = [r.cv_key, r.sample_key].filter(Boolean);
  if (keys.length) await env.FILES.delete(keys);
  await env.DB.prepare('DELETE FROM applications WHERE id = ?').bind(params.id).run();
  return json({ ok: true });
}
