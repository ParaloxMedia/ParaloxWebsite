// POST /api/pay/<token>/transfer { invoiceIds: [...] (or invoiceId), reference } → the client says
// they paid one or more invoices by bank transfer (agencies often pay several in one transfer).
// Each shows "Checking" until someone confirms it in Paralox Hub.
import { bad, json, now, readJson } from '../../../_lib/util.js';
import { clientFor, noStore, sameOrigin } from '../../../_lib/payLink.js';

export async function onRequestPost({ request, env, params }) {
  if (!sameOrigin(request)) return bad('Bad origin', 403);
  const { client, error } = await clientFor(env, params.token);
  if (error) return error;
  const body = await readJson(request);
  if (!body) return bad('Invalid JSON');
  const ids = [...new Set((Array.isArray(body.invoiceIds) ? body.invoiceIds : [body.invoiceId]).map((x) => String(x || '')).filter(Boolean))];
  if (!ids.length || ids.length > 50) return bad('Choose between 1 and 50 invoices.');
  const reference = typeof body.reference === 'string' ? body.reference.trim().slice(0, 200) : '';
  if (!reference) return bad('Please add the transfer reference or the date you paid.');
  const { results } = await env.DB.prepare(`SELECT * FROM invoices WHERE client_id = ? AND id IN (${ids.map(() => '?').join(',')})`).bind(client.id, ...ids).all();
  if (results.length !== ids.length) return bad('Invoice not found', 404);
  const settled = results.find((i) => i.status !== 'due' && i.status !== 'checking');
  if (settled) return bad(`Invoice ${settled.number} is already settled.`, 409);
  const at = now();
  await env.DB.batch(results.map((inv) => {
    const data = JSON.parse(inv.data || '{}');
    data.transferReportedAt = at;
    if (ids.length > 1) data.transferBatch = results.map((i) => i.number); else delete data.transferBatch;
    return env.DB.prepare("UPDATE invoices SET status = 'checking', transfer_ref = ?, data = ?, updated_at = ? WHERE id = ?").bind(reference, JSON.stringify(data), at, inv.id);
  }));
  return json({ ok: true, count: results.length }, 200, noStore);
}
