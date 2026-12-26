// GET /api/admin/billing → clients, invoices, recent PAYable notices, settings, and which
// companies have PAYable credentials set (never the credentials themselves).
import { json, needBindings } from '../../../_lib/util.js';
import { ENTITIES, gateway, logoTimes, readSettings, shapeClient, shapeInvoice } from '../../../_lib/billing.js';
import { billingAiOn } from '../../../_lib/billingAi.js';

export async function onRequestGet({ env }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const [clients, invoices, payments, settings, logos] = await Promise.all([
    env.DB.prepare('SELECT * FROM billing_clients ORDER BY created_at DESC LIMIT 2000').all(),
    env.DB.prepare('SELECT * FROM invoices ORDER BY created_at DESC LIMIT 5000').all(),
    env.DB.prepare('SELECT id, created_at, invoice_id, status_code, amount, currency, scheme, card, verified FROM payments ORDER BY created_at DESC LIMIT 300').all(),
    readSettings(env),
    logoTimes(env),
  ]);
  const gateways = Object.fromEntries(Object.keys(ENTITIES).map((k) => { const g = gateway(env, k); return [k, g ? (g.live ? 'live' : 'sandbox') : null]; }));
  return json({
    clients: clients.results.map((c) => shapeClient({ ...c, logo_at: logos[c.id] || null })),
    invoices: invoices.results.map(shapeInvoice),
    payments: payments.results.map((p) => ({ id: p.id, createdAt: p.created_at, invoiceId: p.invoice_id, statusCode: p.status_code, amount: p.amount, currency: p.currency, scheme: p.scheme, card: p.card, verified: !!p.verified })),
    settings, gateways, ai: billingAiOn(env),
  });
}
