// GET /api/quote/<token> → one quotation for the person its link was shared with.
// Drafts aren't shown: a quotation is visible once someone in the Hub marks it sent (or later).
// No instruction, private note, email, phone or rate-card references are included.
import { json } from '../../_lib/util.js';
import { TOKEN_RE, readSettings } from '../../_lib/billing.js';
import { noStore } from '../../_lib/payLink.js';
import { publicQuote } from '../../_lib/quotations.js';

const gone = () => json({ error: 'This quotation link isn’t valid or has been replaced. Ask Paralox Media for a new one.' }, 404, noStore);

export async function onRequestGet({ env, params }) {
  if (!env.DB || !TOKEN_RE.test(params.token || '')) return gone();
  let q;
  try { q = await env.DB.prepare("SELECT * FROM quotations WHERE token = ? AND status != 'draft'").bind(params.token).first(); } catch { return gone(); }
  if (!q) return gone();
  const settings = await readSettings(env);
  return json({ quotation: publicQuote(q), company: settings.company?.media || {} }, 200, noStore);
}
