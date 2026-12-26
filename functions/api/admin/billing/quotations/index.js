// GET  /api/admin/billing/quotations → quotations, the next number, the rate card's status (no prices).
// POST /api/admin/billing/quotations → saves a reviewed quotation. Nothing is sent to anyone.
// Billing access only (../_middleware.js).
import { bad, json, needBindings, now, readJson } from '../../../../_lib/util.js';
import { newToken } from '../../../../_lib/billing.js';
import { cardSummary, readCard } from '../../../../_lib/rateCard.js';
import { billingAiOn } from '../../../../_lib/billingAi.js';
import { checkWhole, cleanQuote, newQuoteId, nextQuoteNumber, shapeQuote } from '../../../../_lib/quotations.js';

const setupMsg = 'Quotations need database migration 0010_quotations.sql (see QUOTATIONS.md).';
const noTable = (e) => /no such table: quotations/i.test(String(e?.message));

export async function onRequestGet({ env }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  try {
    const [{ results }, card] = await Promise.all([env.DB.prepare('SELECT * FROM quotations ORDER BY created_at DESC LIMIT 2000').all(), readCard(env)]);
    return json({ quotations: results.map(shapeQuote), nextNumber: nextQuoteNumber(results.map((r) => r.number)), rateCard: cardSummary(card), ai: billingAiOn(env) });
  } catch (e) {
    if (noTable(e)) return json({ quotations: [], nextNumber: nextQuoteNumber([]), rateCard: cardSummary(await readCard(env)), ai: billingAiOn(env), setup: setupMsg });
    throw e;
  }
}

export async function onRequestPost({ request, env, data }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const body = await readJson(request);
  if (!body) return bad('Invalid JSON');
  const { fields: f, error } = cleanQuote(body);
  if (error) return error;
  if (f.client_id && !(await env.DB.prepare('SELECT id FROM billing_clients WHERE id = ?').bind(f.client_id).first())) return bad('That client no longer exists', 400);
  const at = now(), by = String(data.admin?.email || '').toLowerCase() || null;
  const row = {
    id: newQuoteId(), token: newToken(), created_at: at, created_by: by, updated_at: at, updated_by: by,
    number: f.number, client_id: f.client_id || null, company: f.company || '', contact: f.contact || '', email: f.email || '', phone: f.phone || '',
    title: f.title || '', currency: f.currency || 'LKR', amount: f.amount, issue_date: f.issue_date ?? at.slice(0, 10), valid_until: f.valid_until ?? null,
    status: f.status || 'draft', sent_at: f.status === 'sent' ? at : null,
    data: JSON.stringify({ items: f.items, note: f.note || '', terms: f.terms || '' }), instruction: f.instruction || '', notes: f.notes || '',
  };
  const problem = checkWhole(row);
  if (problem) return bad(problem);
  const cols = Object.keys(row);
  try {
    await env.DB.prepare(`INSERT INTO quotations (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).bind(...cols.map((k) => row[k])).run();
  } catch (e) {
    if (noTable(e)) return bad(setupMsg, 503);
    if (/UNIQUE/i.test(String(e?.message))) return bad(`Quotation ${row.number} already exists: use another number.`, 409);
    throw e;
  }
  return json({ quotation: shapeQuote(row) });
}
