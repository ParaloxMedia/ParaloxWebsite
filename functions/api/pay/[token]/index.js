// GET /api/pay/<token> → the client's open and paid invoices, the bank details of the company
// that bills them, and whether card payment is available.
import { json } from '../../../_lib/util.js';
import { ENTITIES, gateway, publicInvoice, readSettings } from '../../../_lib/billing.js';
import { clientFor, noStore } from '../../../_lib/payLink.js';

export async function onRequestGet({ env, params }) {
  const { client, error } = await clientFor(env, params.token);
  if (error) return error;
  const settings = await readSettings(env);
  const gw = gateway(env, client.entity);
  const { results } = await env.DB.prepare("SELECT * FROM invoices WHERE client_id = ? AND status != 'void' ORDER BY COALESCE(issue_date, created_at) DESC LIMIT 200").bind(client.id).all();
  return json({
    client: {
      name: client.name, company: client.company, email: client.email, phone: client.phone,
      address: client.address, city: client.city, country: client.country,
      entity: client.entity, entityName: ENTITIES[client.entity]?.name || 'Paralox',
    },
    invoices: results.map((r) => publicInvoice(r, settings, !!gw)),
    feePercent: settings.feePercent,
    bank: settings.bank[client.entity] || '',
    company: settings.company[client.entity] || null,
    note: settings.note || '',
    card: gw ? { sdk: gw.sdk, live: gw.live } : null,
  }, 200, noStore);
}
