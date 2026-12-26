// POST /api/admin/billing/quotations/draft { text } → a draft to review: company, subject, lines,
// typed prices and rate-card suggestions. Saves nothing and sends nothing.
// With BILLING_AI_FREE_TIER_OK=yes and GEMINI_API_KEY set, Gemini (free tier) reads the request and
// writes the wording; prices are still checked here (typed, or one fixed rate-card amount).
// Otherwise, or if the AI fails, the built-in reader is used. Rate-card prices never leave the server.
import { bad, json, needBindings, readJson } from '../../../../_lib/util.js';
import { readCard } from '../../../../_lib/rateCard.js';
import { draftQuote } from '../../../../_lib/quoteAi.js';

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
  const draft = await draftQuote(env, text, { items: card?.items || null, terms: Array.isArray(card?.card?.terms) ? card.card.terms : [], clients });
  return json({ draft });
}
