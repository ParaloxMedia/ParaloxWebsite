// POST /api/admin/billing/statements/approve { account: { kind, tail }, currency, lines: [...] }
// → saves the approved lines: invoices marked paid or made, expenses added, transfers recorded.
// All of the request is saved, or none of it. Lines approved before are skipped.
import { bad, json, needBindings, readJson } from '../../../../_lib/util.js';
import { approveLines, cleanLines } from '../../../../_lib/statements.js';
import { notSetUp } from './index.js';

export async function onRequestPost({ request, env, data }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const body = await readJson(request);
  if (!body) return bad('Invalid JSON');
  const c = cleanLines(body);
  if (c.error) return bad(c.error);
  try {
    const r = await approveLines(env, c, String(data.admin?.email || '').toLowerCase() || null);
    return r.error ? bad(r.error, 409) : json(r, 201);
  } catch (e) {
    if (/no such table/i.test(String(e?.message))) return notSetUp();
    return bad('These lines couldn’t be saved, so nothing was changed. Reload the statement and try again.', 409);
  }
}
