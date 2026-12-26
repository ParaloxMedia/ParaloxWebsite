// Bills that arrive to be read automatically: uploaded in the Hub or picked up from Google Drive.
// ingestBill() stores the bill once (by its SHA-256), reads it with Gemini, and either creates
// the expense (every required detail clear) or leaves it in Review for a person to finish.
// Never invents values: anything missing or unclear becomes a review issue.
import { BILL_MAX, BILL_TYPES_TEXT, billType, cleanExpense, seesAll } from './expenses.js';
import { pdfDeleteOp, pdfPutOps } from './billing.js';
import { BillReadError, assessRead, billReaderOn, readBill } from './geminiBill.js';
import { newId, now, safeName } from './util.js';

const STALE_MS = 5 * 60 * 1000;  // a 'processing' row older than this was interrupted: may be retried
const MAX_ATTEMPTS = 3;

export async function sha256Hex(bytes) {
  const d = await crypto.subtle.digest('SHA-256', bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const parse = (s, fallback) => { try { return JSON.parse(s); } catch { return fallback; } };

export const shapeInbox = (r) => ({
  id: r.id, createdAt: r.created_at, createdBy: r.created_by, updatedAt: r.updated_at,
  source: r.source, sourceName: r.source_name, status: r.status, paidWith: r.paid_with,
  extracted: parse(r.extracted, {}), issues: parse(r.issues, []), expenseId: r.expense_id || null,
  file: r.file_key ? { type: r.file_type } : null,
});

/** May this person see and finish this inbox item? Their own, or anyone's with billing access. */
export const mayReview = (admin, row) => seesAll(admin) || (row && row.created_by === String(admin?.email || '').toLowerCase());

const READ_ISSUE = { off: 'reader_off', too_large: 'too_large', quota: 'reader_quota' };

/** The expense columns that come from the inbox row (source linkage and the bill). */
const linkCols = (row) => ({
  source: row.source, source_ref: row.id, file_hash: row.file_hash,
  file_key: row.file_key, file_name: safeName(row.source_name || 'bill'), file_type: row.file_type,
});

function insertExpense(env, id, by, fields, row) {
  const at = now();
  const cols = { id, created_at: at, created_by: row.created_by, updated_at: at, updated_by: by, ...fields, ...linkCols(row) };
  const names = Object.keys(cols);
  return env.DB.prepare(`INSERT INTO expenses (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`).bind(...names.map((k) => cols[k]));
}

/** The Hub's own copy of the bill (replacing a half-written one). */
async function storeBill(env, id, bytes, by, type) {
  const key = `expense/inbox/${id}`;
  await env.DB.batch([
    pdfDeleteOp(env, key),
    ...pdfPutOps(env, key, bytes, by, type),
    env.DB.prepare('UPDATE expense_inbox SET file_key = ? WHERE id = ?').bind(key, id),
  ]);
  return key;
}

const isUnique = (e) => /UNIQUE|constraint/i.test(String(e?.message || e));

/**
 * @returns {Promise<{ outcome: 'created'|'review'|'duplicate'|'rejected', item?, expenseId?, error? }>}
 */
export async function ingestBill(env, { bytes, name = 'bill', source, sourceRef = null, by, paidWith = 'company', regulars = [], today }, deps = {}) {
  if (!['upload', 'drive'].includes(source)) throw new Error('Unknown source');
  if (!bytes?.byteLength) return { outcome: 'rejected', error: 'The file is empty.' };
  if (bytes.byteLength > BILL_MAX) return { outcome: 'rejected', error: 'That file is too large (max 10 MB).' };
  const type = billType(bytes);
  if (!type) return { outcome: 'rejected', error: `Upload the bill as a ${BILL_TYPES_TEXT}.` };
  const hash = await sha256Hex(bytes);
  by = String(by || '').toLowerCase();

  // Already an expense with this exact file (added by hand, or earlier from any source).
  const had = await env.DB.prepare('SELECT id FROM expenses WHERE file_hash = ?').bind(hash).first();
  if (had) return { outcome: 'duplicate', expenseId: had.id };

  const at = now();
  await env.DB.prepare(`INSERT OR IGNORE INTO expense_inbox (id, created_at, created_by, updated_at, source, source_ref, source_name, file_hash, file_type, paid_with, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`)
    .bind(newId(), at, by, at, source, sourceRef, String(name).slice(0, 200), hash, type, paidWith === 'personal' ? 'personal' : 'company').run();
  let row = await env.DB.prepare('SELECT * FROM expense_inbox WHERE file_hash = ?').bind(hash).first();
  if (!row && sourceRef) {
    // Same Drive file id with different bytes (edited after it was picked up): keep the first.
    row = await env.DB.prepare('SELECT * FROM expense_inbox WHERE source = ? AND source_ref = ?').bind(source, sourceRef).first();
    return { outcome: 'duplicate', item: row && shapeInbox(row) };
  }

  // Claim it, so two retries at once never both create an expense.
  const claim = await env.DB.prepare(`UPDATE expense_inbox SET status = 'processing', attempts = attempts + 1, updated_at = ?
    WHERE id = ? AND attempts < ? AND (status = 'pending' OR (status = 'processing' AND updated_at < ?))`)
    .bind(now(), row.id, MAX_ATTEMPTS, new Date(Date.now() - STALE_MS).toISOString()).run();
  if (!claim.meta?.changes) {
    // Every try was cut off half way: keep the bill and hand it to a person, never leave it stuck.
    const stale = new Date(Date.now() - STALE_MS).toISOString();
    if (row.attempts >= MAX_ATTEMPTS && (row.status === 'pending' || (row.status === 'processing' && row.updated_at < stale))) {
      const give = await env.DB.prepare(`UPDATE expense_inbox SET status = 'processing', updated_at = ? WHERE id = ? AND attempts >= ?
        AND (status = 'pending' OR (status = 'processing' AND updated_at < ?))`).bind(now(), row.id, MAX_ATTEMPTS, stale).run();
      if (give.meta?.changes) {
        await storeBill(env, row.id, bytes, by, type);
        const issues = JSON.stringify(['reader_failed']);
        await env.DB.prepare("UPDATE expense_inbox SET status = 'review', issues = ?, updated_at = ? WHERE id = ?").bind(issues, now(), row.id).run();
        return { outcome: 'review', item: shapeInbox({ ...row, file_key: `expense/inbox/${row.id}`, status: 'review', issues }) };
      }
    }
    return { outcome: 'duplicate', item: shapeInbox(row), expenseId: row.expense_id || undefined };
  }

  // Store the bill (again, if an earlier attempt was cut off half way).
  const key = await storeBill(env, row.id, bytes, by, type);
  row = { ...row, file_key: key };

  // Read it.
  let read = null, issues = [];
  if (!billReaderOn(env)) issues = ['reader_off'];
  else {
    try { read = await readBill(env, bytes, type, regulars, deps); } catch (e) {
      const reason = e instanceof BillReadError ? e.reason : 'error';
      issues = [READ_ISSUE[reason] || 'reader_failed'];
      if (!READ_ISSUE[reason]) console.warn('expense bill read failed', reason);
    }
  }
  let fields = null;
  if (read) {
    issues = assessRead(read, today);
    if (read.amount && read.date && read.currency) {
      const same = await env.DB.prepare('SELECT id FROM expenses WHERE amount = ? AND currency = ? AND spent_on = ? LIMIT 1').bind(read.amount, read.currency, read.date).first();
      if (same) issues.push('possible_duplicate');
    }
    if (!issues.length) {
      const c = cleanExpense({
        date: read.date, amount: read.amount, currency: read.currency, category: read.category, paidWith: row.paid_with,
        vendor: read.vendor, title: read.title, reference: read.reference, regularId: read.regularId, forMonth: '',
        notes: `Read automatically from ${source === 'drive' ? 'Google Drive' : 'an upload'}: ${row.source_name}`,
      });
      if (c.error) issues.push('invalid'); else fields = c.fields;
    }
  }
  const extracted = JSON.stringify(read || {});

  if (fields) {
    try {
      await env.DB.batch([
        insertExpense(env, row.id, by, fields, row),
        env.DB.prepare("UPDATE expense_inbox SET status = 'created', expense_id = ?, extracted = ?, issues = '[]', updated_at = ? WHERE id = ?").bind(row.id, extracted, now(), row.id),
      ]);
      return { outcome: 'created', expenseId: row.id, item: shapeInbox({ ...row, status: 'created', expense_id: row.id, extracted, issues: '[]' }) };
    } catch (e) {
      if (!isUnique(e)) throw e;
      issues = ['possible_duplicate'];
    }
  }
  await env.DB.prepare("UPDATE expense_inbox SET status = 'review', extracted = ?, issues = ?, updated_at = ? WHERE id = ?")
    .bind(extracted, JSON.stringify(issues), now(), row.id).run();
  return { outcome: 'review', item: shapeInbox({ ...row, status: 'review', extracted, issues: JSON.stringify(issues) }) };
}

/** A person finished a bill in Review: validate like any expense and create it, linked to the bill. */
export async function approveInbox(env, admin, id, body) {
  const row = await env.DB.prepare('SELECT * FROM expense_inbox WHERE id = ?').bind(id).first();
  if (!row || !mayReview(admin, row)) return { status: 404, error: 'Bill not found' };
  if (row.status === 'created') return { status: 409, error: 'This bill is already saved as an expense.', expenseId: row.expense_id };
  if (row.status !== 'review') return { status: 409, error: 'This bill isn’t waiting for review.' };
  const { fields, error } = cleanExpense(body || {});
  if (error) return { status: 400, error };
  const by = String(admin?.email || '').toLowerCase();
  try {
    await env.DB.batch([
      insertExpense(env, row.id, by, fields, row),
      env.DB.prepare("UPDATE expense_inbox SET status = 'created', expense_id = ?, updated_at = ? WHERE id = ? AND status = 'review'").bind(row.id, now(), row.id),
    ]);
  } catch (e) {
    if (isUnique(e)) return { status: 409, error: 'This bill is already saved as an expense.' };
    throw e;
  }
  return { status: 200, expenseId: row.id };
}

/** Not an expense: drop the stored file but keep the fingerprint, so it isn't picked up again. */
export async function dismissInbox(env, admin, id) {
  const row = await env.DB.prepare('SELECT * FROM expense_inbox WHERE id = ?').bind(id).first();
  if (!row || !mayReview(admin, row)) return { status: 404, error: 'Bill not found' };
  if (row.status === 'created') return { status: 409, error: 'This bill is already an expense: delete the expense instead.' };
  await env.DB.batch([
    ...(row.file_key ? [pdfDeleteOp(env, row.file_key)] : []),
    env.DB.prepare("UPDATE expense_inbox SET status = 'dismissed', file_key = NULL, updated_at = ? WHERE id = ?").bind(now(), row.id),
  ]);
  return { status: 200 };
}
