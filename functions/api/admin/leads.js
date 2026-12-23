// GET /api/admin/leads → every lead, newest first. POST { name, ... } → adds one by hand.
import { json, needBindings, newId, now, readJson, bad } from '../../_lib/util.js';
import { cleanLead, shapeLead } from '../../_lib/leads.js';

export async function onRequestGet({ env }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const { results } = await env.DB.prepare('SELECT * FROM leads ORDER BY created_at DESC LIMIT 5000').all();
  return json({ leads: results.map(shapeLead) });
}

export async function onRequestPost({ request, env, data }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const body = await readJson(request);
  if (!body) return bad('Invalid JSON');
  const { fields: f, error } = cleanLead(body);
  if (error) return error;
  const id = newId(), at = now();
  await env.DB.prepare(
    `INSERT INTO leads (id, created_at, updated_at, updated_by, name, email, phone, company, source, interest, message, stage, value, follow_up, notes, data)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?, ?, ?, ?, ?, ?, '{}')`,
  ).bind(id, at, at, data.admin?.email || null, f.name, f.email || '', f.phone || '', f.company || '', f.interest || '', f.message || '',
    f.stage || 'new', f.value ?? null, f.follow_up ?? null, f.notes || '').run();
  const row = await env.DB.prepare('SELECT * FROM leads WHERE id = ?').bind(id).first();
  return json({ lead: shapeLead(row) }, 201);
}
