// POST → checks the connected Google Drive folder (and its month subfolders) for new bills (finance only).
// Drive is only READ: bills and folders stay exactly as they are. Each new file is copied into the
// Hub once, read with Gemini and saved or sent to Review.
//
// A few files per call (PER_RUN), to stay inside the free AI limits. Because nothing moves in
// Drive, the Hub keeps its own record:
//   expense_drive_files  every Drive file it has handled, by Drive id (and failed ones to retry);
//   settings 'expense_drive_cursor'  where the last check stopped in the script's fixed order
//     (date created, then id), so the next check carries on there and wraps round at the end.
// Every file is reached however many there are; a failed file is retried (up to MAX_TRIES checks)
// without holding up the rest, and a check cut off half way is simply repeated.
import { bad, json, needBindings, now } from '../../../_lib/util.js';
import { BILL_MAX, readRegulars, seesAll } from '../../../_lib/expenses.js';
import { ingestBill } from '../../../_lib/expenseInbox.js';
import { CURSOR_RE, expenseDriveOn, getDriveBill, listDriveBills } from '../../../_lib/expenseDrive.js';

export const PER_RUN = 5;      // new or retried files read per check
export const MAX_PAGES = 10;   // pages of up to 100 files looked at per check
export const MAX_TRIES = 3;    // a file that fails this many checks is reported and left for adding by hand
const CURSOR_KEY = 'expense_drive_cursor';
const SETTLED_INBOX = ['review', 'created', 'dismissed'];
const GAVE_UP = `Couldn’t read this file from Drive after ${MAX_TRIES} tries: add it by hand.`;

export async function onRequestPost({ env, data }, deps = {}) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  if (!seesAll(data.admin)) return bad('Only finance can check the Drive folder.', 403);
  if (!expenseDriveOn(env)) return bad('The Google Drive folder isn’t connected yet (see EXPENSES_AI_SETUP.md).', 503);
  try {
    return json(await check(env, data.admin, deps));
  } catch (e) {
    if (e?.drive) return bad(e.message, 502);
    if (/no such table: expense_drive_files/i.test(String(e?.message))) return bad('The Drive check needs database migration 0009_expense_drive.sql (see EXPENSES_AI_SETUP.md).', 503);
    throw e;
  }
}

const label = (f) => (f.folder ? `${f.folder} / ${f.name}` : f.name); // e.g. "2026-12 December / slip.jpg"

async function check(env, admin, deps) {
  const list = async (after) => { try { return await listDriveBills(env, after, deps); } catch (e) { e.drive = true; throw e; } };
  const by = String(admin?.email || '').toLowerCase();
  const paidWith = env.EXPENSE_DRIVE_PAID_WITH === 'personal' ? 'personal' : 'company';
  const results = [];
  const todo = [];

  // 1. Files that failed on an earlier check go first (they are no longer in the scan's way).
  const { results: retry } = await env.DB.prepare("SELECT * FROM expense_drive_files WHERE status = 'error' AND attempts < ? ORDER BY updated_at LIMIT ?").bind(MAX_TRIES, PER_RUN).all();
  for (const r of retry) todo.push({ id: r.file_id, label: r.name, mimeType: r.mime_type, size: r.size, retry: true });

  // 2. Carry on through the folder from where the last check stopped, wrapping round once.
  const saved = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(CURSOR_KEY).first();
  const start = CURSOR_RE.test(saved?.value || '') ? saved.value : '';
  let after = start, cursor = start, lap2 = false, pages = 0, checked = 0, remaining = 0, covered = false, full = false;
  scan: while (pages < MAX_PAGES) {
    const page = await list(after); pages++;
    const known = await knownFiles(env, page.files.map((f) => f.id));
    for (const f of page.files) {
      if (lap2 && f.key > start) { covered = true; break scan; } // back where this check began
      if (full) { if (!known.has(f.id) && f.size <= BILL_MAX) remaining++; continue; }
      checked++;
      if (known.has(f.id)) {
        if (known.get(f.id) === 'failed') results.push({ name: label(f), outcome: 'error', error: GAVE_UP });
        cursor = f.key; continue;
      }
      // Too large for the Hub: reported each time the scan passes it, without using a place.
      if (f.size > BILL_MAX) { results.push({ name: label(f), outcome: 'rejected', error: 'Too large (max 10 MB): add it by hand.' }); cursor = f.key; continue; }
      if (todo.length >= PER_RUN) { full = true; remaining++; continue; } // waits for the next check; cursor stays before it
      todo.push({ id: f.id, label: label(f), mimeType: f.mimeType, size: f.size });
      cursor = f.key;
    }
    if (full) break;
    if (page.files.length) after = page.files[page.files.length - 1].key;
    if (!page.more) {
      if (lap2 || !start) { covered = true; cursor = ''; break; } // the whole folder was looked at
      lap2 = true; after = ''; cursor = '';
    }
  }

  // 3. Copy and read the chosen files. Each outcome is recorded before the cursor moves on.
  const regulars = todo.length ? (await readRegulars(env)).filter((r) => r.active !== false) : [];
  for (const f of todo) {
    const name = f.label;
    let r;
    try {
      const bytes = await getDriveBill(env, f.id, deps);
      r = await ingestBill(env, { bytes, name, source: 'drive', sourceRef: f.id, by, paidWith, regulars }, deps);
    } catch (e) {
      console.warn('drive bill', e?.message || e);
      r = null;
    }
    // Another check is reading the same bill right now: not finished, so try again later.
    const inFlight = r?.outcome === 'duplicate' && r.item && !SETTLED_INBOX.includes(r.item.status) && !r.expenseId;
    if (r && !inFlight) {
      const status = r.outcome === 'created' || r.outcome === 'review' ? 'done' : r.outcome; // duplicate | rejected
      await record(env, f, status, r.item?.id || null);
      results.push({ name, ...r });
      continue;
    }
    // In flight: ingestBill frees a cut-off try after a few minutes and hands it to Review after
    // its own tries, so waiting on it doesn't use up one of this file's tries here.
    const state = await recordFailure(env, f, inFlight ? 0 : 1);
    if (state === 'error') results.push({ name, outcome: 'error', error: inFlight ? 'Still being read by another check. It will be tried again next time.' : 'Couldn’t fetch this file from Drive. It will be tried again next time.' });
    else if (state === 'failed') results.push({ name, outcome: 'error', error: GAVE_UP });
    else results.push({ name, outcome: 'duplicate' }); // a check running at the same time finished it
  }

  await env.DB.prepare('INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET value = ?2').bind(CURSOR_KEY, cursor).run();
  const retrying = (await env.DB.prepare("SELECT COUNT(*) n FROM expense_drive_files WHERE status = 'error' AND attempts < ?").bind(MAX_TRIES).first())?.n || 0;
  return { checked, results, remaining: remaining + retrying, more: !covered };
}

/** Drive ids already handled → their status: from the Hub's Drive record, or (from before it existed) a finished inbox row. */
async function knownFiles(env, ids) {
  const known = new Map();
  for (let i = 0; i < ids.length; i += 50) {
    const part = ids.slice(i, i + 50), q = part.map(() => '?').join(', ');
    const a = await env.DB.prepare(`SELECT file_id, status FROM expense_drive_files WHERE file_id IN (${q})`).bind(...part).all();
    for (const r of a.results) known.set(r.file_id, r.status);
    const b = await env.DB.prepare(`SELECT source_ref FROM expense_inbox WHERE source = 'drive' AND status IN ('review', 'created', 'dismissed') AND source_ref IN (${q})`).bind(...part).all();
    for (const r of b.results) if (!known.has(r.source_ref)) known.set(r.source_ref, 'done');
  }
  return known;
}

/** A finished file. A finished outcome always wins over an earlier failure. */
function record(env, f, status, inboxId) {
  const at = now();
  return env.DB.prepare(`INSERT INTO expense_drive_files (file_id, status, inbox_id, name, mime_type, size, attempts, first_seen, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)
    ON CONFLICT (file_id) DO UPDATE SET status = excluded.status, inbox_id = excluded.inbox_id, updated_at = excluded.updated_at`)
    .bind(f.id, status, inboxId, f.label, f.mimeType || null, f.size || 0, at, at).run();
}

/** One more failed try; never overwrites a finished outcome. Returns the file's status now. */
async function recordFailure(env, f, add = 1) {
  const at = now();
  await env.DB.prepare(`INSERT INTO expense_drive_files (file_id, status, name, mime_type, size, attempts, first_seen, updated_at)
    VALUES (?1, 'error', ?2, ?3, ?4, ?5, ?6, ?6)
    ON CONFLICT (file_id) DO UPDATE SET attempts = expense_drive_files.attempts + ?5, updated_at = excluded.updated_at,
      status = CASE WHEN expense_drive_files.attempts + ?5 >= ?7 THEN 'failed' ELSE 'error' END
    WHERE expense_drive_files.status = 'error'`)
    .bind(f.id, f.label, f.mimeType || null, f.size || 0, add, at, MAX_TRIES).run();
  const row = await env.DB.prepare('SELECT status, attempts FROM expense_drive_files WHERE file_id = ?').bind(f.id).first();
  return row?.status || 'error';
}
