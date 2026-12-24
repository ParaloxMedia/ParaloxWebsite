// PUT /api/admin/billing/settings { feePercent, cardUsd, bank: { media, global } }
import { bad, json, needBindings, readJson } from '../../../_lib/util.js';
import { cleanSettings } from '../../../_lib/billing.js';

export async function onRequestPut({ request, env }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const body = await readJson(request);
  if (!body) return bad('Invalid JSON');
  const { settings, error } = cleanSettings(body);
  if (error) return bad(error);
  await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('billing', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(settings)).run();
  return json({ settings });
}
