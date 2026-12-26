// POST /api/admin/billing/quotations/draft { text } → a draft to review: company, lines, typed prices
// and rate-card suggestions. Saves nothing and sends nothing. Runs here, so the rate card stays on
// the server; no outside AI is used.
import { bad, json, needBindings, readJson } from '../../../../_lib/util.js';
import { readCard } from '../../../../_lib/rateCard.js';
import { buildDraft } from '../../../../_lib/quotations.js';

export async function onRequestPost({ request, env }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const body = await readJson(request);
  const text = String(body?.text || '');
  if (!text.trim()) return bad('Type what the client asked for.');
  if (text.length > 5000) return bad('That is too long: keep it under 5,000 characters.');
  const [card, { results: clients }] = await Promise.all([
    readCard(env),
    env.DB.prepare('SELECT id, name, company, email, phone FROM billing_clients LIMIT 2000').all(),
  ]);
  return json({ draft: buildDraft(text, { items: card?.items || null, clients }) });
}
