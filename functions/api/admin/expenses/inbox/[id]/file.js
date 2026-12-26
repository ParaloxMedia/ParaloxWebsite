// GET → the bill waiting for review, for the person checking it.
import { bad, needBindings, safeName } from '../../../../../_lib/util.js';
import { pdfRead } from '../../../../../_lib/billing.js';
import { mayReview } from '../../../../../_lib/expenseInbox.js';

export async function onRequestGet({ env, params, data }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const row = await env.DB.prepare('SELECT * FROM expense_inbox WHERE id = ?').bind(params.id).first();
  if (!row || !mayReview(data.admin, row) || !row.file_key) return bad('No bill', 404);
  const bytes = await pdfRead(env, row.file_key);
  if (!bytes) return bad('No bill', 404);
  return new Response(bytes, { headers: { 'Content-Type': row.file_type || 'application/octet-stream', 'Content-Disposition': `inline; filename="${safeName(row.source_name || 'bill')}"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; object-src 'self'" } });
}
