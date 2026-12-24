// GET /api/pay/<token>/pdf/<invoiceId> → the invoice PDF, for the client it belongs to.
import { clientFor, noStore } from '../../../../_lib/payLink.js';
import { safeName } from '../../../../_lib/util.js';

export async function onRequestGet({ env, params }) {
  const { client, error } = await clientFor(env, params.token);
  if (error) return error;
  const inv = await env.DB.prepare("SELECT pdf_key, pdf_name, number FROM invoices WHERE id = ? AND client_id = ? AND status != 'void'").bind(params.invoice, client.id).first();
  if (!inv?.pdf_key) return new Response('Not found', { status: 404, headers: noStore });
  const file = await env.DB.prepare('SELECT type, data FROM invoice_files WHERE key = ?').bind(inv.pdf_key).first();
  if (!file) return new Response('Not found', { status: 404, headers: noStore });
  const name = safeName(inv.pdf_name || `invoice-${inv.number}.pdf`);
  return new Response(file.data instanceof ArrayBuffer ? file.data : new Uint8Array(file.data), { headers: { ...noStore, 'Content-Type': file.type, 'Content-Disposition': `inline; filename="${name}"`, 'X-Content-Type-Options': 'nosniff' } });
}
