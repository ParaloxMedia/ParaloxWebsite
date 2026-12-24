// Billing (invoices, clients, payment settings) is for main admins and the people they allow.
import { json } from '../../../_lib/util.js';

export async function onRequest({ data, next }) {
  if (!data.admin?.billing) return json({ error: 'You don’t have access to billing. Ask a main admin to add you in Team access.' }, 403);
  return next();
}
