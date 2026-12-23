// CMS edits to site content.
//   GET    /api/admin/content?collection=works   rows for one collection (all, if omitted)
//   PUT    /api/admin/content                    { collection, id, data, hidden } upsert
//   DELETE /api/admin/content?collection=&id=    remove the edit (original items revert to the code version)
import { COLLECTIONS, ID_RE, bad, json, needBindings, now, readJson } from '../../_lib/util.js';

const row = (r) => ({ collection: r.collection, id: r.id, data: JSON.parse(r.data || '{}'), hidden: !!r.hidden, updatedAt: r.updated_at, updatedBy: r.updated_by });

export async function onRequestGet({ request, env }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const c = new URL(request.url).searchParams.get('collection');
  if (c && !COLLECTIONS.includes(c)) return bad('Unknown collection');
  const q = c
    ? env.DB.prepare('SELECT * FROM content WHERE collection = ? ORDER BY updated_at DESC').bind(c)
    : env.DB.prepare('SELECT * FROM content ORDER BY updated_at DESC');
  const { results } = await q.all();
  return json({ rows: results.map(row) });
}

export async function onRequestPut({ request, env, data: ctx }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const body = await readJson(request);
  if (!body) return bad('Invalid JSON');
  const { collection, id, data = {}, hidden = false } = body;
  if (!COLLECTIONS.includes(collection)) return bad('Unknown collection');
  if (typeof id !== 'string' || !ID_RE.test(id)) return bad('The id (web address) may use letters, numbers, - and _ only.');
  if (typeof data !== 'object' || Array.isArray(data) || data === null) return bad('data must be an object');
  const text = JSON.stringify(data);
  if (text.length > 900_000) return bad('This entry is too large to save.');
  const at = now();
  await env.DB.prepare(
    `INSERT INTO content (collection, id, data, hidden, updated_at, updated_by) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
     ON CONFLICT (collection, id) DO UPDATE SET data = ?3, hidden = ?4, updated_at = ?5, updated_by = ?6`,
  ).bind(collection, id, text, hidden ? 1 : 0, at, ctx.admin.email).run();
  return json({ ok: true, row: { collection, id, data, hidden: !!hidden, updatedAt: at, updatedBy: ctx.admin.email } });
}

export async function onRequestDelete({ request, env }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const p = new URL(request.url).searchParams;
  const collection = p.get('collection'), id = p.get('id');
  if (!COLLECTIONS.includes(collection) || !ID_RE.test(id || '')) return bad('Unknown entry');
  await env.DB.prepare('DELETE FROM content WHERE collection = ? AND id = ?').bind(collection, id).run();
  // Record the removal so "unpublished changes" still counts it.
  await env.DB.prepare(`INSERT INTO settings (key, value) VALUES ('last_change', ?1) ON CONFLICT (key) DO UPDATE SET value = ?1`).bind(now()).run();
  return json({ ok: true });
}
