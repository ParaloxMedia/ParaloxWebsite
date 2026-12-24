// GET /api/pay/<token>/logo → the client's logo, shown on their payment page and invoices.
import { logoResponse } from '../../../_lib/billing.js';
import { clientFor } from '../../../_lib/payLink.js';

export async function onRequestGet({ env, params }) {
  const { client, error } = await clientFor(env, params.token);
  if (error) return error;
  return logoResponse(env, client.id, 'private, max-age=86400');
}
