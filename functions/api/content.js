// GET /api/content → all CMS edits, read by scripts/fetch-cms.mjs when the site builds.
// Public on purpose: it holds only what the website itself shows.
import { COLLECTIONS, json, needBindings } from '../_lib/util.js';

export async function onRequestGet({ env }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const { results } = await env.DB.prepare('SELECT collection, id, data, hidden, updated_at FROM content').all();
  const out = Object.fromEntries(COLLECTIONS.map((c) => [c, []]));
  for (const r of results) {
    if (!out[r.collection]) continue;
    out[r.collection].push({ id: r.id, data: JSON.parse(r.data || '{}'), hidden: !!r.hidden, updatedAt: r.updated_at });
  }
  return json({ ...out, generatedAt: new Date().toISOString() });
}
