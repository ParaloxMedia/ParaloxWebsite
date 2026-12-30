// GET /api/pay/<token>/pdf/<invoiceId> → the invoice PDF, for the client it belongs to.
import { clientFor, noStore } from '../../../../_lib/payLink.js';
import { safeName } from '../../../../_lib/util.js';
import { pdfRead } from '../../../../_lib/billing.js';

export async function onRequestGet({ env, params }) {
  const { client, error } = await clientFor(env, params.token);
  if (error) return error;
  const inv = await env.DB.prepare("SELECT pdf_key, pdf_name, number FROM invoices WHERE id = ? AND client_id = ? AND status NOT IN ('void', 'draft')").bind(params.invoice, client.id).first();
  const bytes = inv?.pdf_key ? await pdfRead(env, inv.pdf_key) : null;
  if (!bytes) return new Response('Not found', { status: 404, headers: noStore });
  const name = safeName(inv.pdf_name || `invoice-${inv.number}.pdf`);
  return new Response(bytes, { headers: { ...noStore, 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${name}"`, 'X-Content-Type-Options': 'nosniff' } });
}
