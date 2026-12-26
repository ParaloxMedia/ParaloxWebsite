// GET    /api/admin/billing/rate-card → the uploaded rate card's priced items (billing access only).
// PUT    /api/admin/billing/rate-card { text } → stores card.json (private/rate-card/card.json) in D1.
// DELETE /api/admin/billing/rate-card → removes it; quotations then use typed prices only.
// The rate card is private: it is never in the repository or the public site.
import { bad, json, needBindings, readJson } from '../../../_lib/util.js';
import { RATE_CARD_KEY, cardSummary, cleanCard, readCard, saveCard } from '../../../_lib/rateCard.js';

const listOf = (c) => (c ? c.items.map(({ ref, name, context, note, text, kind, lkr, to, unit }) => ({ ref, name, context, note, text, kind, lkr: lkr ?? null, to: to ?? null, unit })) : []);

export async function onRequestGet({ env }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const card = await readCard(env);
  return json({ rateCard: cardSummary(card), items: listOf(card) });
}

export async function onRequestPut({ request, env, data }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const body = await readJson(request);
  const { card, error } = cleanCard(body?.text);
  if (error) return bad(error);
  await saveCard(env, card, String(data.admin?.email || '').toLowerCase());
  const saved = await readCard(env);
  return json({ rateCard: cardSummary(saved), items: listOf(saved) });
}

export async function onRequestDelete({ env }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  await env.DB.prepare('DELETE FROM settings WHERE key = ?').bind(RATE_CARD_KEY).run();
  return json({ rateCard: cardSummary(null), items: [] });
}
