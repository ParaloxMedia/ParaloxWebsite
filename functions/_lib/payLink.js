// Helpers for the client's payment link endpoints (/api/pay/<token>/*).
import { bad } from './util.js';
import { TOKEN_RE } from './billing.js';

export const noStore = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow' };

/** The client the link belongs to, or a Response to send back. */
export async function clientFor(env, token) {
  if (!env.DB) return { error: bad('Payments are not set up yet.', 503) };
  if (!TOKEN_RE.test(token || '')) return { error: bad('This payment link is not valid.', 404) };
  const client = await env.DB.prepare('SELECT * FROM billing_clients WHERE token = ?').bind(token).first();
  if (!client) return { error: bad('This payment link is not valid or has been replaced. Ask Paralox for a new one.', 404) };
  return { client };
}

/** Writes must come from the payment page itself. */
export function sameOrigin(request) {
  const origin = request.headers.get('Origin');
  return !origin || origin === new URL(request.url).origin;
}
