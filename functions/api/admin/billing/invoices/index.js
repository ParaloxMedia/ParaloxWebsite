// POST /api/admin/billing/invoices { clientId, number, title, currency, amount, issueDate, dueDate, notes, brand?, po?, items? }
import { bad, json, needBindings, now, readJson } from '../../../../_lib/util.js';
import { cleanInvoice, newInvoiceId, shapeInvoice } from '../../../../_lib/billing.js';

export async function onRequestPost({ request, env, data }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const body = await readJson(request);
  if (!body) return bad('Invalid JSON');
  const client = await env.DB.prepare('SELECT id FROM billing_clients WHERE id = ?').bind(String(body.clientId || '')).first();
  if (!client) return bad('Pick a client first');
  const { fields: f, error } = cleanInvoice({ ...body, status: undefined, paidMethod: undefined, paidAmount: undefined, paidAt: undefined });
  if (error) return error;
  const dup = await env.DB.prepare('SELECT id FROM invoices WHERE number = ? AND client_id = ?').bind(f.number, client.id).first();
  if (dup) return bad(`Invoice ${f.number} already exists for this client.`, 409);
  const id = newInvoiceId(), at = now();
  await env.DB.prepare(
    `INSERT INTO invoices (id, client_id, created_at, updated_at, updated_by, number, title, currency, amount, issue_date, due_date, status, notes, data)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'due', ?, ?)`,
  ).bind(id, client.id, at, at, data.admin?.email || null, f.number, f.title || '', f.currency || 'LKR', f.amount, f.issue_date ?? at.slice(0, 10), f.due_date ?? null, f.notes || '',
    JSON.stringify({ ...(f.doc ? { doc: f.doc } : {}), ...(f.tags?.brand ? { brand: f.tags.brand } : {}), ...(f.tags?.po ? { po: f.tags.po } : {}) })).run();
  const row = await env.DB.prepare('SELECT * FROM invoices WHERE id = ?').bind(id).first();
  return json({ invoice: shapeInvoice(row) }, 201);
}
