// POST → checks the connected Google Drive folder (and its month subfolders) for new bills (finance only). Each new file is
// stored once, read with Gemini and saved or sent to Review, then moved to "Processed" in Drive.
// A few files per call, to stay inside the free AI limits; the answer says if more are waiting.
import { bad, json, needBindings } from '../../../_lib/util.js';
import { BILL_MAX, readRegulars, seesAll } from '../../../_lib/expenses.js';
import { ingestBill } from '../../../_lib/expenseInbox.js';
import { expenseDriveOn, getDriveBill, listDriveBills, markDriveBill } from '../../../_lib/expenseDrive.js';

export const PER_RUN = 5;

export async function onRequestPost({ env, data }, deps = {}) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  if (!seesAll(data.admin)) return bad('Only finance can check the Drive folder.', 403);
  if (!expenseDriveOn(env)) return bad('The Google Drive folder isn’t connected yet (see EXPENSES_AI_SETUP.md).', 503);
  let files;
  try { files = await listDriveBills(env, deps); } catch (e) { return bad(e.message, 502); }
  // Skip files already picked up (by Drive id); the file fingerprint catches copies too.
  const seen = new Set();
  for (let i = 0; i < files.length; i += 50) {
    const ids = files.slice(i, i + 50).map((f) => f.id);
    const { results } = await env.DB.prepare(`SELECT source_ref FROM expense_inbox WHERE source = 'drive' AND source_ref IN (${ids.map(() => '?').join(', ')})`).bind(...ids).all();
    for (const r of results) seen.add(r.source_ref);
  }
  const fresh = files.filter((f) => !seen.has(f.id));
  const regulars = (await readRegulars(env)).filter((r) => r.active !== false);
  const by = String(data.admin?.email || '').toLowerCase();
  const paidWith = env.EXPENSE_DRIVE_PAID_WITH === 'personal' ? 'personal' : 'company';
  // Keep the month folder in the name, e.g. "2026-12 December / slip.jpg".
  const label = (f) => (f.folder ? `${f.folder} / ${f.name}` : f.name);
  // Too-large files stay in Drive and are reported each time, without using up a slot.
  const results = fresh.filter((f) => f.size > BILL_MAX).map((f) => ({ name: label(f), outcome: 'rejected', error: 'Too large (max 10 MB): add it by hand.' }));
  const todo = fresh.filter((f) => f.size <= BILL_MAX);
  for (const f of todo.slice(0, PER_RUN)) {
    const name = label(f);
    try {
      const bytes = await getDriveBill(env, f.id, deps);
      const r = await ingestBill(env, { bytes, name, source: 'drive', sourceRef: f.id, by, paidWith, regulars }, deps);
      if (r.outcome !== 'rejected') await markDriveBill(env, f.id, deps);
      results.push({ name, ...r });
    } catch (e) {
      results.push({ name, outcome: 'error', error: 'Couldn’t fetch this file from Drive. It will be tried again next time.' });
      console.warn('drive bill', e?.message || e);
    }
  }
  return json({ checked: files.length, results, remaining: Math.max(0, todo.length - PER_RUN) });
}
