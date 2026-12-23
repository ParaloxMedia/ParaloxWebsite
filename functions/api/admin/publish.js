// GET  /api/admin/publish → { lastPublish, pending, hook }
// POST /api/admin/publish → triggers a Cloudflare Pages rebuild (DEPLOY_HOOK_URL), which pulls the latest content.
import { bad, json, needBindings, now } from '../../_lib/util.js';

const setting = async (db, key) => (await db.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first())?.value || null;

export async function onRequestGet({ env }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const lastPublish = await setting(env.DB, 'last_publish');
  const lastChange = await setting(env.DB, 'last_change');
  const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM content WHERE ?1 IS NULL OR updated_at > ?1').bind(lastPublish).first();
  const pending = n + (lastChange && (!lastPublish || lastChange > lastPublish) ? 1 : 0);
  return json({ lastPublish, lastPublishBy: await setting(env.DB, 'last_publish_by'), pending, hook: !!env.DEPLOY_HOOK_URL });
}

export async function onRequestPost({ env, data }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  if (!env.DEPLOY_HOOK_URL) return bad('Publishing is not set up: add a Cloudflare Pages deploy hook URL as DEPLOY_HOOK_URL. See CMS_SETUP.md.', 503);
  const res = await fetch(env.DEPLOY_HOOK_URL, { method: 'POST' });
  if (!res.ok) return bad(`Cloudflare did not start the build (HTTP ${res.status}).`, 502);
  const at = now();
  const put = env.DB.prepare('INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET value = ?2');
  await env.DB.batch([put.bind('last_publish', at), put.bind('last_publish_by', data.admin.email)]);
  return json({ ok: true, lastPublish: at });
}
