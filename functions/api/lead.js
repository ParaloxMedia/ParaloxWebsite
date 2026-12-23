// POST /api/lead (JSON) ← the website's lead forms. Saves the enquiry in D1 for the
// portal's Leads page.
//  - contact, founder: the Contact and Founder forms (also emailed through Formspree).
//  - enquiry, check: /start-project and /business-check. Their answers are scored
//    against the rate card (functions/_lib/leadgen.js) to set the lead's potential.
import { bad, json, newId, now } from '../_lib/util.js';
import { cleanAnswers, describeAnswers, readRules, scoreLead } from '../_lib/leadgen.js';
import { SERVICES } from '../../src/data/leadgen.js';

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
  const name = s(b.name, 200), email = s(b.email, 200).toLowerCase(), phone = s(b.phone, 60);
  const source = ['founder', 'enquiry', 'check'].includes(b.source) ? b.source : 'contact';
  const funnel = source === 'enquiry' || source === 'check';
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  // The funnel asks for WhatsApp or email; the older forms always need an email.
  if (!name || (funnel ? !(emailOk || /\d{7,}/.test(phone.replace(/\D/g, ''))) || (email && !emailOk) : !emailOk)) {
    return bad(funnel ? 'Add your name and a WhatsApp number or email.' : 'Add a name and a valid email.');
  }
  const data = {};
  for (const k of EXTRA) if (b[k]) data[k] = s(b[k], 500);

  let interest = s(b.interest, 500), message = s(b.message, 10000), potential = null, value = null;
  if (funnel) {
    const answers = cleanAnswers(b.answers);
    const score = scoreLead(answers, await readRules(env));
    potential = score.potential; value = score.value;
    data.answers = answers; data.reasons = score.reasons;
    interest = answers.services.map((x) => SERVICES[x.key].label).join(', ');
    message = [describeAnswers(answers), message && `Note: ${message}`].filter(Boolean).join('\n\n');
  }

  // The same person sending the same thing twice (double click, retry): keep one row.
  const dupe = await env.DB.prepare('SELECT id FROM leads WHERE (email = ? AND email != \'\' OR phone = ? AND phone != \'\') AND message = ? AND created_at > ?')
    .bind(email, phone, message, new Date(Date.now() - 10 * 60 * 1000).toISOString()).first();
  if (dupe) return json({ ok: true, id: dupe.id });

  const id = newId(), at = now();
  await env.DB.prepare(
    `INSERT INTO leads (id, created_at, updated_at, name, email, phone, company, source, interest, message, stage, value, potential, notes, data)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?, '', ?)`,
  ).bind(id, at, at, name, email, phone, s(b.company, 200), source, interest, message, value, potential, JSON.stringify(data)).run();
  return json({ ok: true, id });
}
