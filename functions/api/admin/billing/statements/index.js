// GET /api/admin/billing/statements?from=YYYY-MM-DD&to=YYYY-MM-DD → statement lines already approved
// in those dates, the invoices/expenses already matched to a line, and the payee rules learned so far.
import { json, needBindings } from '../../../../_lib/util.js';
import { statementState } from '../../../../_lib/statements.js';

export const notSetUp = () => json({ error: 'Statements need one database update first: run npx wrangler d1 migrations apply paralox-cms --remote (migration 0014).', setup: true }, 503);

export async function onRequestGet({ request, env }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const u = new URL(request.url);
  try { return json(await statementState(env, u.searchParams.get('from'), u.searchParams.get('to'))); } catch (e) {
    if (/no such table/i.test(String(e?.message))) return notSetUp();
    throw e;
  }
}
