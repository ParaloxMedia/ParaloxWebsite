// GET / PUT /api/admin/lead-rules: the starting price of each service (LKR) used to rate
// leads from the enquiry form. PUT also re-rates the leads that came from the form.
import { bad, json, needBindings, now, readJson } from '../../_lib/util.js';
import { cleanRules, readRules, scoreLead } from '../../_lib/leadgen.js';

export async function onRequestGet({ env }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  return json({ rules: await readRules(env) });
}

export async function onRequestPut({ request, env }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const body = await readJson(request);
  if (!body) return bad('Invalid JSON');
  const { rules, error } = cleanRules(body);
  if (error) return bad(error);
  await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('lead_rules', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(rules)).run();
  // Re-rate form leads with the new prices (manual changes to potential are kept: data.potentialSetByHand).
  const { results } = await env.DB.prepare("SELECT id, data FROM leads WHERE source IN ('enquiry', 'check')").all();
  const updates = [];
  for (const r of results) {
    const data = JSON.parse(r.data || '{}');
    if (!data.answers || data.potentialSetByHand) continue;
    const score = scoreLead(data.answers, rules);
    data.reasons = score.reasons;
    updates.push(env.DB.prepare('UPDATE leads SET potential = ?, data = ?, updated_at = ? WHERE id = ?').bind(score.potential, JSON.stringify(data), now(), r.id));
  }
  if (updates.length) await env.DB.batch(updates);
  return json({ rules, rerated: updates.length });
}
