// PATCH { stage, notes, value, followUp, name, ... } / DELETE one lead.
import { bad, json, needBindings, now, readJson } from '../../../_lib/util.js';
import { cleanLead, shapeLead } from '../../../_lib/leads.js';

const find = (env, id) => env.DB.prepare('SELECT * FROM leads WHERE id = ?').bind(id).first();

export async function onRequestPatch({ request, env, params, data }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const body = await readJson(request);
  if (!body) return bad('Invalid JSON');
  const row = await find(env, params.id);
  if (!row) return bad('Not found', 404);
  const { fields, error } = cleanLead(body, { partial: true });
  if (error) return error;
  // A potential chosen by hand stays when the Potential rules change.
  if (fields.potential !== undefined) fields.data = JSON.stringify({ ...JSON.parse(row.data || '{}'), potentialSetByHand: true });
  const cols = Object.keys(fields);
  if (!cols.length) return bad('Nothing to change');
  // Column names come from cleanLead's fixed list, never from the request.
  await env.DB.prepare(`UPDATE leads SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = ?, updated_by = ? WHERE id = ?`)
    .bind(...cols.map((c) => fields[c]), now(), data.admin?.email || null, params.id).run();
  return json({ lead: shapeLead(await find(env, params.id)) });
}

export async function onRequestDelete({ env, params }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const r = await env.DB.prepare('DELETE FROM leads WHERE id = ?').bind(params.id).run();
  return r.meta?.changes ? json({ ok: true }) : bad('Not found', 404);
}
