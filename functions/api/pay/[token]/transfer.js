// POST /api/pay/<token>/transfer { invoiceId, reference } → the client says they paid by bank
// transfer. The invoice shows "Checking" until someone confirms it in Paralox Hub.
import { bad, json, now, readJson } from '../../../_lib/util.js';
import { clientFor, noStore, sameOrigin } from '../../../_lib/payLink.js';

export async function onRequestPost({ request, env, params }) {
  if (!sameOrigin(request)) return bad('Bad origin', 403);
  const { client, error } = await clientFor(env, params.token);
  if (error) return error;
  const body = await readJson(request);
  if (!body) return bad('Invalid JSON');
  const inv = await env.DB.prepare('SELECT * FROM invoices WHERE id = ? AND client_id = ?').bind(String(body.invoiceId || ''), client.id).first();
  if (!inv) return bad('Invoice not found', 404);
  if (inv.status !== 'due' && inv.status !== 'checking') return bad('This invoice is already settled.', 409);
  const reference = typeof body.reference === 'string' ? body.reference.trim().slice(0, 200) : '';
  if (!reference) return bad('Please add the transfer reference or the date you paid.');
  const data = JSON.parse(inv.data || '{}');
  data.transferReportedAt = now();
  await env.DB.prepare("UPDATE invoices SET status = 'checking', transfer_ref = ?, data = ?, updated_at = ? WHERE id = ?")
    .bind(reference, JSON.stringify(data), now(), inv.id).run();
  return json({ ok: true }, 200, noStore);
}
