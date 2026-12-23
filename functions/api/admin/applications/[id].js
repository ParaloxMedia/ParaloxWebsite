// GET / PATCH { status, notes } / DELETE one application. DELETE also removes its files.
import { STATUSES, bad, json, needBindings, now, readJson } from '../../../_lib/util.js';
import { shape } from '../applications.js';
import { drive, driveOn } from '../../../_lib/drive.js';

const find = (env, id) => env.DB.prepare('SELECT * FROM applications WHERE id = ?').bind(id).first();

export async function onRequestGet({ env, params }) {
  if (driveOn(env)) {
    try {
      const { applications } = await drive(env, { action: 'list' });
      const a = applications.find((x) => x.id === params.id);
      return a ? json({ application: a }) : bad('Not found', 404);
    } catch (e) { return bad(e.message, 502); }
  }
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const r = await find(env, params.id);
  return r ? json({ application: shape(r) }) : bad('Not found', 404);
}

export async function onRequestPatch({ request, env, params }) {
  const body = await readJson(request);
  if (!body) return bad('Invalid JSON');
  if (driveOn(env)) {
    if (!/^[\w-]{10,100}$/.test(params.id)) return bad('Not found', 404);
    try {
      const { application } = await drive(env, { action: 'update', id: params.id, status: body.status, notes: body.notes });
      return json({ application });
    } catch (e) { return bad(e.message, 502); }
  }
  const miss = needBindings(env, 'DB'); if (miss) return miss;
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
  if (driveOn(env)) { if (!/^[\w-]{10,100}$/.test(params.id)) return bad('Not found', 404); try { await drive(env, { action: 'delete', id: params.id }); return json({ ok: true }); } catch (e) { return bad(e.message, 502); } }
  const miss = needBindings(env, 'DB', 'FILES'); if (miss) return miss;
  const r = await find(env, params.id);
  if (!r) return bad('Not found', 404);
  const keys = [r.cv_key, r.sample_key].filter(Boolean);
  if (keys.length) await env.FILES.delete(keys);
  await env.DB.prepare('DELETE FROM applications WHERE id = ?').bind(params.id).run();
  return json({ ok: true });
}
