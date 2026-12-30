// POST /api/payable-notify ← PAYable's server callback after a card payment. The invoice is
// marked paid only when the checkValue verifies with the merchant token of the company that
// billed it, the PAYable invoice id is one this site issued, and the amount and currency match.
import { newId, now } from '../_lib/util.js';
import { INVOICE_ID_RE, draftFinalInvoice, gateway, notifyCheck, sameText } from '../_lib/billing.js';

const ack = () => Response.json({ Status: 200 }, { headers: { 'Cache-Control': 'no-store' } });
const s = (v, max = 200) => (v === undefined || v === null ? '' : String(v).slice(0, max));

async function readNotice(request) {
  const type = (request.headers.get('Content-Type') || '').toLowerCase();
  const raw = await request.text();
  if (raw.length > 20000) return null;
  try {
    if (type.includes('json') || raw.trim().startsWith('{')) return JSON.parse(raw);
    return Object.fromEntries(new URLSearchParams(raw));
  } catch { return null; }
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return new Response('Not configured', { status: 503 });
  const n = await readNotice(request);
  if (!n || typeof n !== 'object') return new Response('Bad request', { status: 400 });

  const invoiceId = s(n.custom1, 40);
  const ref = s(n.invoiceNo, 60);
  const code = Number(n.statusCode);
  const amount = Number(n.payableAmount);
  // Keep a copy of every notice; card details are already masked by PAYable.
  const log = async (verified, inv) => env.DB.prepare(
    'INSERT INTO payments (id, created_at, invoice_id, status_code, amount, currency, order_id, txn_id, scheme, card, verified, raw) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(newId(), now(), inv || (INVOICE_ID_RE.test(invoiceId) ? invoiceId : null), Number.isFinite(code) ? code : null, Number.isFinite(amount) ? amount : null,
    s(n.payableCurrency, 8), s(n.payableOrderId, 100), s(n.payableTransactionId, 100), s(n.paymentScheme, 30), s(n.cardNumber, 30), verified ? 1 : 0,
    JSON.stringify(n).slice(0, 8000)).run();

  const inv = INVOICE_ID_RE.test(invoiceId) ? await env.DB.prepare('SELECT * FROM invoices WHERE id = ?').bind(invoiceId).first() : null;
  const client = inv ? await env.DB.prepare('SELECT entity FROM billing_clients WHERE id = ?').bind(inv.client_id).first() : null;
  const gw = client ? gateway(env, client.entity) : null;
  const data = inv ? JSON.parse(inv.data || '{}') : {};
  const attempt = (data.attempts || []).find((a) => a.ref === ref);
  const verified = !!(gw && attempt && sameText(await notifyCheck(gw, n), s(n.checkValue, 200)));
  await log(verified, inv?.id);
  if (!verified) return new Response('Not verified', { status: 400 });
  // PAYable may send the same notice more than once: handle each transaction once.
  const txn = s(n.payableTransactionId, 100);
  data.notices = Array.isArray(data.notices) ? data.notices : [];
  if (txn && data.notices.some((x) => x.txn === txn && x.code === code)) return ack();
  data.notices.push({ txn, code, at: now(), ref });

  const matches = Math.abs(amount - attempt.total) < 0.005 && s(n.payableCurrency, 8) === attempt.currency;
  if (code === 1 && matches && inv.status !== 'paid') {
    data.card = { scheme: s(n.paymentScheme, 30), card: s(n.cardNumber, 30), orderId: s(n.payableOrderId, 100), txn };
    await env.DB.prepare("UPDATE invoices SET status = 'paid', paid_at = ?, paid_method = 'card', paid_amount = ?, fee = ?, data = ?, updated_at = ?, updated_by = 'PAYable' WHERE id = ?")
      .bind(now(), attempt.total, attempt.fee, JSON.stringify(data), now(), inv.id).run();
    // A proforma's advance paid by card: draft its final invoice for the balance (the team sends it).
    try { await draftFinalInvoice(env, await env.DB.prepare('SELECT * FROM invoices WHERE id = ?').bind(inv.id).first(), 'PAYable'); } catch { /* the payment is recorded either way */ }
  } else if (code === 1 && !matches) {
    data.mismatch = { amount, currency: s(n.payableCurrency, 8), expected: attempt.total, at: now() };
    await env.DB.prepare('UPDATE invoices SET data = ?, updated_at = ? WHERE id = ?').bind(JSON.stringify(data), now(), inv.id).run();
  } else if (code === 7 && inv.status === 'paid' && inv.paid_method === 'card') {
    await env.DB.prepare("UPDATE invoices SET status = 'refunded', data = ?, updated_at = ?, updated_by = 'PAYable' WHERE id = ?").bind(JSON.stringify(data), now(), inv.id).run();
  } else {
    await env.DB.prepare('UPDATE invoices SET data = ? WHERE id = ?').bind(JSON.stringify(data), inv.id).run();
  }
  return ack();
}
