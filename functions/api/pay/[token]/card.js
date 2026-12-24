// POST /api/pay/<token>/card { invoiceId, customer } → the signed request for PAYable's
// checkout (payablePayment()). The amount includes the digital service charge. The merchant
// token never leaves the server; only the checkValue it signs does.
import { bad, json, readJson } from '../../../_lib/util.js';
import { COUNTRIES, ENTITIES, cardTotal, gateway, readSettings, requestCheck } from '../../../_lib/billing.js';
import { clientFor, noStore, sameOrigin } from '../../../_lib/payLink.js';

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export async function onRequestPost({ request, env, params }) {
  if (!sameOrigin(request)) return bad('Bad origin', 403);
  const { client, error } = await clientFor(env, params.token);
  if (error) return error;
  const gw = gateway(env, client.entity);
  if (!gw) return bad('Card payments aren’t available yet. Please pay by bank transfer.', 503);
  const body = await readJson(request);
  if (!body) return bad('Invalid JSON');
  const inv = await env.DB.prepare('SELECT * FROM invoices WHERE id = ? AND client_id = ?').bind(String(body.invoiceId || ''), client.id).first();
  if (!inv) return bad('Invoice not found', 404);
  if (!['due', 'checking'].includes(inv.status)) return bad('This invoice is already settled.', 409);
  const settings = await readSettings(env);
  if (inv.currency !== 'LKR' && !settings.cardUsd) return bad('Card payments are only available for LKR invoices. Please pay by bank transfer.', 400);

  // Who is paying: PAYable requires these. Prefilled from the client record, editable on the page.
  const c = body.customer || {};
  const name = text(c.name, 120) || client.name;
  const [first, ...rest] = name.split(/\s+/);
  const cust = {
    customerFirstName: first || name, customerLastName: rest.join(' ') || first || name,
    customerEmail: text(c.email, 200) || client.email, customerMobilePhone: text(c.phone, 30) || client.phone,
    billingAddressStreet: text(c.address, 300) || client.address, billingAddressCity: text(c.city, 100) || client.city,
    billingAddressCountry: COUNTRIES[c.country] ? c.country : (client.country || 'LKA'),
  };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cust.customerEmail)) return bad('Please enter a valid email for the receipt.');
  if (cust.customerMobilePhone.replace(/\D/g, '').length < 7) return bad('Please enter your mobile number.');
  if (!cust.billingAddressStreet || !cust.billingAddressCity) return bad('Please enter your billing address and city.');

  // Each attempt gets its own PAYable invoice id (invoice id + attempt number), so a failed
  // card can be retried. The notification is matched back through custom1 and this list.
  const data = JSON.parse(inv.data || '{}');
  const attempts = Array.isArray(data.attempts) ? data.attempts : [];
  if (attempts.length >= 30) return bad('Too many attempts on this invoice. Please contact Paralox.', 429);
  const ref = `${inv.id}A${attempts.length + 1}`;
  const t = cardTotal(inv.amount, settings.feePercent);
  attempts.push({ ref, total: t.total, fee: t.fee, currency: inv.currency, at: new Date().toISOString() });
  data.attempts = attempts;
  await env.DB.prepare('UPDATE invoices SET data = ? WHERE id = ?').bind(JSON.stringify(data), inv.id).run();

  const origin = new URL(request.url).origin;
  const company = ENTITIES[client.entity]?.name || 'Paralox';
  const payment = {
    merchantKey: gw.key,
    invoiceId: ref,
    amount: t.totalText,
    currencyCode: inv.currency,
    checkValue: await requestCheck(gw, ref, t.totalText, inv.currency),
    paymentType: '1',
    orderDescription: `${company} invoice ${inv.number}`.slice(0, 120),
    notifyUrl: `${origin}/api/payable-notify`,
    returnUrl: `${origin}/pay/${client.token}?paid=${inv.id}`,
    logoUrl: `${origin}/brand/paralox-media-icon-512.png`,
    custom1: inv.id,
    custom2: client.entity,
    ...cust,
    ...(client.company ? { billingCompanyName: client.company.slice(0, 100) } : {}),
  };
  return json({ sdk: gw.sdk, payment, fee: t.fee, total: t.total }, 200, noStore);
}
