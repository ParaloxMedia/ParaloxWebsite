// GET /api/admin/business-checks → every saved AI Business Check, newest first (without the full
// report and answers, which come with one check), and whether the Google Sheet copy is set up.
import { json, needBindings } from '../../../_lib/util.js';
import { shapeCheck, sheetOn } from '../../../_lib/businessChecks.js';

const COLS = 'id, created_at, updated_at, business_name, location, contact_name, phone, email, business_type, team, about, score, areas, source, country, runs, sheet_url';

export async function onRequestGet({ env }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  try {
    const { results } = await env.DB.prepare(`SELECT ${COLS} FROM business_checks ORDER BY created_at DESC LIMIT 5000`).all();
    return json({ checks: results.map((r) => { const c = shapeCheck(r); delete c.answers; delete c.questions; delete c.report; return c; }), sheet: sheetOn(env) });
  } catch (e) {
    if (/no such table/i.test(String(e?.message))) return json({ checks: [], sheet: sheetOn(env), setup: 'Apply migrations/0011_business_checks.sql to start saving Business Checks.' });
    throw e;
  }
}
