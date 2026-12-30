// PATCH /api/admin/billing/invoices/<id> → edits an invoice or records a payment by hand
// (status paid + paidMethod transfer/cash/other). DELETE → removes it and its PDF.
import { bad, json, needBindings, now, readJson } from '../../../../../_lib/util.js';
import { cleanInvoice, pdfDeleteOp, shapeInvoice, draftFinalInvoice } from '../../../../../_lib/billing.js';

const COLS = ['number', 'title', 'currency', 'amount', 'issue_date', 'due_date', 'status', 'paid_method', 'paid_amount', 'paid_at', 'transfer_ref', 'notes'];

export async function onRequestPatch({ request, env, params, data }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const inv = await env.DB.prepare('SELECT * FROM invoices WHERE id = ?').bind(params.id).first();
  if (!inv) return bad('Invoice not found', 404);
  const body = await readJson(request);
  if (!body) return bad('Invalid JSON');
  const { fields: f, error } = cleanInvoice(body, { partial: true });
  if (error) return error;
  if (inv.paid_method === 'card' && inv.status === 'paid') {
    // Wording, dates and notes can change; the amount the client paid can't.
    if (f.amount !== undefined && f.amount === inv.amount) delete f.amount;
    if (f.currency !== undefined && f.currency === inv.currency) delete f.currency;
    if (f.amount !== undefined || f.currency !== undefined) return bad(`This invoice was paid by card, so its total must stay ${inv.currency} ${Number(inv.amount).toFixed(2)}.`, 409);
  }
  // Marking paid by hand: fill in when and how much, unless given.
  if (f.status === 'paid' && inv.status !== 'paid') {
    f.paid_at ??= now();
    f.paid_method ??= inv.status === 'checking' ? 'transfer' : 'other';
    f.paid_amount ??= f.amount ?? inv.amount;
  }
  // Back to due: forget the payment.
  if (f.status === 'due') { f.paid_at = null; f.paid_method = null; f.paid_amount = null; }
  if (f.number && f.number !== inv.number) {
    const dup = await env.DB.prepare('SELECT id FROM invoices WHERE number = ? AND client_id = ? AND id != ?').bind(f.number, inv.client_id, inv.id).first();
    if (dup) return bad(`Invoice ${f.number} already exists for this client.`, 409);
  }
  const sets = [], vals = [];
  for (const c of COLS) if (f[c] !== undefined) { sets.push(`${c} = ?`); vals.push(f[c]); }
  if (f.status === 'due') { sets.push('fee = ?'); vals.push(null); }
  if (f.doc || f.tags) {
    const d = JSON.parse(inv.data || '{}');
    if (f.doc) { if (body.conditions === undefined && d.doc?.conditions !== undefined) f.doc.conditions = d.doc.conditions; d.doc = f.doc; }
    for (const [k, v] of Object.entries(f.tags || {})) { if (v) d[k] = v; else delete d[k]; }
    sets.push('data = ?'); vals.push(JSON.stringify(d));
  }
  if (!sets.length) return bad('Nothing to change');
  sets.push('updated_at = ?', 'updated_by = ?'); vals.push(now(), data.admin?.email || null);
  await env.DB.prepare(`UPDATE invoices SET ${sets.join(', ')} WHERE id = ?`).bind(...vals, inv.id).run();
  const row = await env.DB.prepare('SELECT * FROM invoices WHERE id = ?').bind(inv.id).first();
  // A proforma just marked paid: its final invoice for the balance is drafted (not sent).
  const drafted = f.status === 'paid' && inv.status !== 'paid' ? await draftFinalInvoice(env, row, data.admin?.email || null).catch(() => null) : null;
  return json({ invoice: shapeInvoice(row), ...(drafted ? { drafted: shapeInvoice(drafted) } : {}) });
}

export async function onRequestDelete({ env, params }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const inv = await env.DB.prepare('SELECT pdf_key, status, paid_method FROM invoices WHERE id = ?').bind(params.id).first();
  if (!inv) return json({ ok: true });
  if (inv.status === 'paid' && inv.paid_method === 'card') return bad('This invoice was paid by card. Mark it void instead of deleting it, so the record stays.', 409);
  const ops = [env.DB.prepare('DELETE FROM invoices WHERE id = ?').bind(params.id)];
  if (inv.pdf_key) ops.push(pdfDeleteOp(env, inv.pdf_key));
  await env.DB.batch(ops);
  return json({ ok: true });
}
