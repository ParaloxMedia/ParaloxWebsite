// POST multipart { file } → attaches (or replaces) the invoice PDF. GET → downloads it. DELETE → removes it.
import { bad, json, needBindings, now, safeName } from '../../../../../_lib/util.js';
import { shapeInvoice } from '../../../../../_lib/billing.js';

const MAX = 1.5 * 1024 * 1024; // D1 rows max out at 2 MB

export async function onRequestPost({ request, env, params, data }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const inv = await env.DB.prepare('SELECT * FROM invoices WHERE id = ?').bind(params.id).first();
  if (!inv) return bad('Invoice not found', 404);
  let form;
  try { form = await request.formData(); } catch { return bad('Expected a file upload'); }
  const file = form.get('file');
  if (!file || typeof file === 'string') return bad('No file');
  if (file.type !== 'application/pdf') return bad('Upload a PDF.');
  if (file.size > MAX) return bad('That PDF is too large (max 1.5 MB). Export it smaller and try again.');
  const bytes = await file.arrayBuffer();
  if (new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') return bad('That file isn’t a PDF.');
  const key = `invoice/${inv.id}/${crypto.randomUUID()}`;
  const ops = [
    env.DB.prepare('INSERT INTO invoice_files (key, type, size, data, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?)').bind(key, 'application/pdf', file.size, bytes, now(), data.admin?.email || null),
    env.DB.prepare('UPDATE invoices SET pdf_key = ?, pdf_name = ?, updated_at = ?, updated_by = ? WHERE id = ?').bind(key, safeName(file.name || 'invoice.pdf'), now(), data.admin?.email || null, inv.id),
  ];
  if (inv.pdf_key) ops.push(env.DB.prepare('DELETE FROM invoice_files WHERE key = ?').bind(inv.pdf_key));
  await env.DB.batch(ops);
  const row = await env.DB.prepare('SELECT * FROM invoices WHERE id = ?').bind(inv.id).first();
  return json({ invoice: shapeInvoice(row) });
}

export async function onRequestGet({ env, params }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const inv = await env.DB.prepare('SELECT pdf_key, pdf_name FROM invoices WHERE id = ?').bind(params.id).first();
  const file = inv?.pdf_key ? await env.DB.prepare('SELECT type, data FROM invoice_files WHERE key = ?').bind(inv.pdf_key).first() : null;
  if (!file) return bad('No PDF', 404);
  return new Response(file.data instanceof ArrayBuffer ? file.data : new Uint8Array(file.data), { headers: { 'Content-Type': file.type, 'Content-Disposition': `inline; filename="${safeName(inv.pdf_name || 'invoice.pdf')}"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}

export async function onRequestDelete({ env, params, data }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const inv = await env.DB.prepare('SELECT * FROM invoices WHERE id = ?').bind(params.id).first();
  if (!inv) return bad('Invoice not found', 404);
  if (inv.pdf_key) {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM invoice_files WHERE key = ?').bind(inv.pdf_key),
      env.DB.prepare('UPDATE invoices SET pdf_key = NULL, pdf_name = NULL, updated_at = ?, updated_by = ? WHERE id = ?').bind(now(), data.admin?.email || null, inv.id),
    ]);
  }
  const row = await env.DB.prepare('SELECT * FROM invoices WHERE id = ?').bind(inv.id).first();
  return json({ invoice: shapeInvoice(row) });
}
