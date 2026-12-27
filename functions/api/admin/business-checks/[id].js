// GET /api/admin/business-checks/<id> → one check with its questions, answers and report.
// DELETE → removes it from the Hub (its Google Sheet row and Drive folder, if any, stay until removed there).
import { bad, json, needBindings } from '../../../_lib/util.js';
import { CHECK_ID_RE, shapeCheck } from '../../../_lib/businessChecks.js';

export async function onRequestGet({ env, params }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  if (!CHECK_ID_RE.test(params.id || '')) return bad('Not found', 404);
  const row = await env.DB.prepare('SELECT * FROM business_checks WHERE id = ?').bind(params.id).first();
  return row ? json({ check: shapeCheck(row) }) : bad('Not found', 404);
}

export async function onRequestDelete({ env, params }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  if (!CHECK_ID_RE.test(params.id || '')) return bad('Not found', 404);
  const r = await env.DB.prepare('DELETE FROM business_checks WHERE id = ?').bind(params.id).run();
  return r.meta?.changes ? json({ ok: true }) : bad('Not found', 404);
}
