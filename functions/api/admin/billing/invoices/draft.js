// POST /api/admin/billing/invoices/draft { text, clientId? } → an invoice draft to review, e.g. from
// "For Elite, this month's invoice" or "we did three static for this client" (clientId: the client
// page it was opened from, used when no client is named). Saves nothing and sends nothing.
// Lines are what was typed (typed prices), or the client's previous invoice repeated for the new
// month (its own prices), never invented. Gemini (free tier) helps read the sentence only when
// BILLING_AI_FREE_TIER_OK=yes and GEMINI_API_KEY are set; invoice amounts are never sent to it.
import { bad, json, needBindings, readJson } from '../../../../_lib/util.js';
import { readSettings } from '../../../../_lib/billing.js';
import { readCard } from '../../../../_lib/rateCard.js';
import { draftInvoice } from '../../../../_lib/invoiceDraft.js';

export async function onRequestPost({ request, env }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const body = await readJson(request);
  const text = String(body?.text || '');
  if (!text.trim()) return bad('Type who the invoice is for, e.g. “For Elite, this month’s invoice”.');
  if (text.length > 3000) return bad('That is too long: keep it under 3,000 characters.');
  const [card, settings, { results: clients }] = await Promise.all([
    readCard(env),
    readSettings(env),
    env.DB.prepare('SELECT id, name, company FROM billing_clients LIMIT 2000').all(),
  ]);
  const loadInvoices = async (clientId) => (await env.DB.prepare(
    `SELECT id, client_id, number, title, currency, amount, issue_date, status, data, created_at FROM invoices
     WHERE client_id = ? ORDER BY COALESCE(issue_date, substr(created_at, 1, 10)) DESC, created_at DESC LIMIT 60`,
  ).bind(clientId).all()).results || [];
  const clientHint = typeof body?.clientId === 'string' ? body.clientId.slice(0, 80) : '';
  const draft = await draftInvoice(env, text, { clients, loadInvoices, cardItems: card?.items || null, cardTerms: Array.isArray(card?.card?.terms) ? card.card.terms : [], defaultNote: settings.note || '', clientHint });
  return json({ draft });
}
