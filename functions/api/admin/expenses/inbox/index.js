// GET → bills waiting for review (yours, or everyone's with billing access).
// POST multipart { files[] (up to 10), paidWith } → each bill is stored once, read with Gemini
// (when switched on) and either saved as an expense or left in Review. Answers per file.
import { bad, json, needBindings } from '../../../../_lib/util.js';
import { readRegulars, seesAll } from '../../../../_lib/expenses.js';
import { ingestBill, shapeInbox } from '../../../../_lib/expenseInbox.js';

const MAX_FILES = 10;
const me = (data) => String(data.admin?.email || '').toLowerCase();

export async function onRequestGet({ env, data }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const all = seesAll(data.admin);
  const sql = `SELECT * FROM expense_inbox WHERE status IN ('review', 'processing', 'pending')${all ? '' : ' AND created_by = ?'} ORDER BY created_at DESC LIMIT 200`;
  try {
    const { results } = await (all ? env.DB.prepare(sql) : env.DB.prepare(sql).bind(me(data))).all();
    return json({ items: results.map(shapeInbox) });
  } catch (e) {
    if (/no such table/i.test(String(e?.message))) return json({ items: [], setup: true });
    throw e;
  }
}

export async function onRequestPost({ request, env, data }, deps = {}) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  let form;
  try { form = await request.formData(); } catch { return bad('Expected a file upload'); }
  const files = form.getAll('files').filter((f) => f && typeof f !== 'string');
  if (!files.length) return bad('No files');
  if (files.length > MAX_FILES) return bad(`Upload at most ${MAX_FILES} bills at a time.`);
  const paidWith = form.get('paidWith') === 'personal' ? 'personal' : 'company';
  // Salary names and amounts only go to the reader for people who may see them.
  const regulars = seesAll(data.admin) ? (await readRegulars(env)).filter((r) => r.active !== false) : [];
  const results = [];
  for (const file of files) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const r = await ingestBill(env, { bytes, name: file.name || 'bill', source: 'upload', by: me(data), paidWith, regulars }, deps);
    results.push({ name: file.name || 'bill', ...r });
  }
  return json({ results });
}
