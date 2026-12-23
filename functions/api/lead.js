// POST /api/lead (JSON) ← the Contact and Founder forms. Saves the enquiry in D1 for
// /admin → Leads. The forms still email it through Formspree; this is the CRM copy.
import { bad, json, newId, now } from '../_lib/util.js';

const EXTRA = ['topic', 'duration', 'preferredTime', 'page'];

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ ok: false, saved: false }, 503);
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) return bad('Bad origin', 403);
  let b;
  try { b = await request.json(); } catch { return bad('Expected JSON'); }
  if (!b || typeof b !== 'object') return bad('Expected JSON');
  if (b.company_website) return json({ ok: true }); // honeypot: bots fill every field

  const s = (v, max) => String(v ?? '').trim().slice(0, max);
  const name = s(b.name, 200), email = s(b.email, 200).toLowerCase();
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return bad('Add a name and a valid email.');
  const source = b.source === 'founder' ? 'founder' : 'contact';
  const data = {};
  for (const k of EXTRA) if (b[k]) data[k] = s(b[k], 500);

  // The same person sending the same message twice (double click, retry): keep one row.
  const message = s(b.message, 10000);
  const dupe = await env.DB.prepare('SELECT id FROM leads WHERE email = ? AND message = ? AND created_at > ?')
    .bind(email, message, new Date(Date.now() - 10 * 60 * 1000).toISOString()).first();
  if (dupe) return json({ ok: true, id: dupe.id });

  const id = newId(), at = now();
  await env.DB.prepare(
    `INSERT INTO leads (id, created_at, updated_at, name, email, phone, company, source, interest, message, stage, notes, data)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', '', ?)`,
  ).bind(id, at, at, name, email, s(b.phone, 60), s(b.company, 200), source, s(b.interest, 500), message, JSON.stringify(data)).run();
  return json({ ok: true, id });
}
