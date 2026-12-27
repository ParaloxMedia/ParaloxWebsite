// Completed AI Business Checks: saved in the Hub (D1, table business_checks) for Hub → Business
// Checks, and copied to a Google Sheet when that is set up (one row per check on "All checks", and
// a tab per business so the team can open one business's history before a consultation).
//
// Google Sheet (optional), Cloudflare Pages secrets:
//   BC_SHEET_URL     the web app URL of google-apps-script/BusinessChecksSheet.gs (…/exec)
//   BC_SHEET_SECRET  the same long random text as SECRET in that script
// The script is bound to that one Sheet and can only edit it (spreadsheets.currentonly).
//
// Google Drive folder per check (optional), like career Applications, Cloudflare Pages secrets:
//   BC_DRIVE_URL     the web app URL of google-apps-script/BusinessChecksDrive.gs (…/exec)
//   BC_DRIVE_SECRET  the same long random text as SECRET in that script
// The folder (its report as text, and the check as JSON) is made inside the Business Checks Drive
// folder; Hub shows its name, an Open Drive folder link, and any failure with a Try again button.
//
// The business name, location and contact details are never sent to the AI.
import { AUDIENCES, BUSINESS_TYPES, CHECK_AREAS, CHECK_CHOICES, GOALS, OFFER_TYPES, TEAM_SIZES } from '../../src/data/leadgen.js';

export const ANSWER_TEXT = { yes: 'True', unsure: 'Not sure', no: 'Not true', ...CHECK_CHOICES };
export const CHECK_ID_RE = /^[A-Za-z0-9]{16,40}$/;
export const NAME_MAX = 120;
export const PLACE_MAX = 120;
const Q_TEXT_MAX = 200;

const oneLine = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f<>{}]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
// A business name or town has no emails, links or long numbers: those are dropped, not stored.
const CONTACT = /@|https?:|www\.|\d{7,}|(?:\+?\d[\d\s-]{8,}\d)/i;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,24}$/i;

/** Business name, location and the optional contact details, cleaned. Bad values become empty. */
export function cleanIdentity(b) {
  const name = oneLine(b?.businessName, NAME_MAX);
  const location = oneLine(b?.location, PLACE_MAX);
  const contactName = oneLine(b?.contactName, 80);
  const phoneRaw = oneLine(b?.phone, 30);
  const digits = phoneRaw.replace(/\D/g, '');
  const email = oneLine(b?.email, 200).toLowerCase();
  return {
    businessName: CONTACT.test(name) ? '' : name,
    location: CONTACT.test(location) ? '' : location,
    contactName: CONTACT.test(contactName) ? '' : contactName,
    phone: /^[+\d\s()-]+$/.test(phoneRaw) && digits.length >= 7 && digits.length <= 15 ? phoneRaw : '',
    email: EMAIL_RE.test(email) ? email : '',
  };
}

/** The question wording the visitor saw, for known ids only; the standard wording otherwise. */
export function shownQuestions(questions, wording) {
  const out = {};
  for (const q of questions) {
    const w = wording && typeof wording === 'object' ? oneLine(wording[q.id], Q_TEXT_MAX) : '';
    out[q.id] = w && !CONTACT.test(w) ? w : q.q;
  }
  return out;
}

const BASE_COLS = ['id', 'created_at', 'updated_at', 'business_name', 'location', 'contact_name', 'phone', 'email', 'business_type', 'team', 'about', 'score', 'answers', 'questions', 'areas', 'report', 'source', 'country'];
const CONTEXT_COLS = ['offer', 'offer_detail', 'audience', 'audience_detail', 'goal']; // migration 0012
const upsertSql = (cols) => `INSERT INTO business_checks (${cols.join(', ')}, runs) VALUES (${cols.map(() => '?').join(', ')}, 1)
     ON CONFLICT(id) DO UPDATE SET ${cols.filter((k) => k !== 'id' && k !== 'created_at').map((k) => `${k} = excluded.${k}`).join(', ')}, runs = business_checks.runs + 1`;
const missingColumn = (e) => /no such column|has no column named/i.test(String(e?.message || e));

/**
 * Insert the check, or update it when the same check's report is made again (reload, retry).
 * Before migration 0012 is applied, the check is still saved, without offer, audience and goal.
 */
export async function saveCheck(env, c, at = new Date().toISOString()) {
  const base = [c.id, at, at, c.businessName || '', c.location || '', c.contactName || '', c.phone || '', c.email || '', c.business, c.team || null, c.about || '', c.score,
    JSON.stringify(c.answers || {}), JSON.stringify(c.questions || {}), JSON.stringify((c.areas || []).map((a) => ({ key: a.key, score: a.score }))),
    JSON.stringify(c.report || {}), c.source === 'ai' ? 'ai' : 'rules', /^[A-Z]{2}$/.test(c.country || '') ? c.country : ''];
  const context = [c.offer || '', c.offerDetail || '', c.audience || '', c.audienceDetail || '', c.goal || ''];
  try {
    await env.DB.prepare(upsertSql([...BASE_COLS, ...CONTEXT_COLS])).bind(...base, ...context).run();
  } catch (e) {
    if (!missingColumn(e)) throw e;
    console.warn('business-check saved without offer/audience/goal: apply migration 0012');
    await env.DB.prepare(upsertSql(BASE_COLS)).bind(...base).run();
  }
}

/** Offer, audience and goal for people to read ('' for anything not given, as in older checks). */
export function contextLabels(c) {
  const offer = OFFER_TYPES[c.offer]?.label || '', audience = AUDIENCES[c.audience]?.label || '';
  return {
    offerLabel: offer && c.offerDetail ? `${offer}: ${c.offerDetail}` : offer,
    audienceLabel: audience && c.audienceDetail ? `${audience}: ${c.audienceDetail}` : audience,
    goalLabel: GOALS[c.goal]?.label || '',
  };
}

const SHEET_LINK_RE = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/[\w-]+\/edit(#gid=\d+)?$/;
export async function saveSheetLink(env, id, url) {
  if (!SHEET_LINK_RE.test(String(url || ''))) return;
  await env.DB.prepare('UPDATE business_checks SET sheet_url = ? WHERE id = ?').bind(url, id).run();
}

const parse = (s, d) => { try { return JSON.parse(s || ''); } catch { return d; } };

/** What Hub shows for one check. */
export const shapeCheck = (r) => ({
  id: r.id, createdAt: r.created_at, updatedAt: r.updated_at, businessName: r.business_name, location: r.location,
  contactName: r.contact_name, phone: r.phone, email: r.email,
  business: r.business_type, businessLabel: BUSINESS_TYPES[r.business_type]?.label || r.business_type, team: r.team, teamLabel: TEAM_SIZES[r.team] || '',
  about: r.about, offer: r.offer || '', offerDetail: r.offer_detail || '', audience: r.audience || '', audienceDetail: r.audience_detail || '', goal: r.goal || '',
  ...contextLabels({ offer: r.offer, offerDetail: r.offer_detail, audience: r.audience, audienceDetail: r.audience_detail, goal: r.goal }),
  score: r.score, answers: parse(r.answers, {}), questions: parse(r.questions, {}), areas: parse(r.areas, []), report: parse(r.report, {}),
  source: r.source, country: r.country, runs: r.runs, sheetUrl: r.sheet_url || '',
  drive: shapeDrive(r),
});

/** The Drive folder state for Hub. `available: false` = migration 0013 not applied yet. */
export function shapeDrive(r) {
  if (!('drive_status' in r)) return { available: false, status: '', folderId: '', folderName: '', url: '', error: '', at: '' };
  const id = FOLDER_ID_RE.test(r.drive_folder_id || '') ? r.drive_folder_id : '';
  return { available: true, status: r.drive_status || '', folderId: id, folderName: r.drive_folder_name || '', url: id ? folderUrl(id) : '', error: r.drive_error || '', at: r.drive_at || '' };
}

export const sheetOn = (env) => /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(String(env?.BC_SHEET_URL || '').trim()) && String(env?.BC_SHEET_SECRET || '').trim().length >= 24;

/** The report as plain text for one Sheet cell. */
export function reportText(report) {
  const r = report || {};
  const parts = [r.headline, r.summary];
  if (r.take) parts.push(`PAX's take: ${r.take}`);
  for (const s of r.solutions || []) parts.push(`• ${s.title}: ${s.detail}`);
  for (const [n, w] of (r.weeks || []).entries()) parts.push(`Week ${n + 1}: ${w.title} - ${w.detail}`);
  if (r.services?.length) parts.push(`Services: ${r.services.map((s) => s.key).join(', ')}`);
  return parts.filter(Boolean).join('\n').slice(0, 45000);
}

/** Each question as the visitor saw it, with their answer: "We post every week. → True". */
export const answersText = (questions, answers) => Object.entries(answers || {}).map(([id, v]) => `${(questions || {})[id] || id} → ${ANSWER_TEXT[v] || v}`).join('\n');

// The Sheet's columns are fixed by the script, so offer, audience and goal join the "Business type"
// cell: "Restaurant or café · Offers: Products · For: Individuals and families · Goal: …".
const sheetType = (c) => {
  const l = contextLabels(c);
  return [BUSINESS_TYPES[c.business]?.label || c.business, l.offerLabel && `Offers: ${l.offerLabel}`, l.audienceLabel && `For: ${l.audienceLabel}`, l.goalLabel && `Goal: ${l.goalLabel}`].filter(Boolean).join(' · ');
};

/** One Sheet row, as the script expects it. */
export function sheetRow(c, at) {
  return {
    id: c.id, date: at, businessName: c.businessName || '', location: c.location || '',
    contactName: c.contactName || '', phone: c.phone || '', email: c.email || '',
    businessType: sheetType(c), team: TEAM_SIZES[c.team] || '', about: c.about || '',
    score: c.score, areas: (c.areas || []).map((a) => `${CHECK_AREAS[a.key] || a.key} ${a.score}`).join(', '),
    answers: answersText(c.questions, c.answers), report: reportText(c.report), source: c.source === 'ai' ? 'AI' : 'Rules', country: c.country || '',
  };
}

/** Copy the check to the Google Sheet. Best effort: returns the business tab's link, or '' — never throws. */
export async function sendToSheet(env, row, { fetchImpl = fetch, timeoutMs = 10000 } = {}) {
  if (!sheetOn(env)) return '';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(String(env.BC_SHEET_URL).trim(), {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow', signal: ctrl.signal,
      body: JSON.stringify({ secret: String(env.BC_SHEET_SECRET).trim(), row }),
    });
    const out = await res.json().catch(() => null);
    if (!out?.ok) return '';
    return SHEET_LINK_RE.test(String(out.url || '')) ? out.url : 'ok';
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

/* ---------- Google Drive folder per check ---------- */

export const FOLDER_ID_RE = /^[\w-]{10,100}$/;
export const folderUrl = (id) => `https://drive.google.com/drive/folders/${id}`;
export const driveOn = (env) => /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(String(env?.BC_DRIVE_URL || '').trim()) && String(env?.BC_DRIVE_SECRET || '').trim().length >= 24;

/** The report file in the folder: only what the check holds, with the person and company when given. */
export function reportFileText(c) {
  const l = contextLabels(c);
  const line = (k, v) => (v || v === 0 ? `${k}: ${v}` : '');
  const head = [
    'Paralox Media · AI Business Check',
    line('Check ID', c.id), line('Date', c.createdAt),
    '',
    line('Company', c.businessName), line('Location', c.location),
    line('Person', c.contactName), line('Phone', c.phone), line('Email', c.email),
    line('Business type', BUSINESS_TYPES[c.business]?.label || c.business), line('Team', TEAM_SIZES[c.team]),
    line('Offers', l.offerLabel), line('Main customers', l.audienceLabel), line('Main goal', l.goalLabel),
    line('About the business', c.about),
    '',
    line('Score', typeof c.score === 'number' ? `${c.score}/100` : ''),
    line('Areas', (c.areas || []).map((a) => `${CHECK_AREAS[a.key] || a.key} ${a.score}`).join(', ')),
    line('Report written by', c.source === 'ai' ? 'AI' : 'the built-in rules'),
  ];
  const qa = answersText(c.questions, c.answers);
  const body = ['', 'QUESTIONS AND ANSWERS', qa || '(none saved)', '', 'REPORT', reportText(c.report) || '(no report saved)'];
  // Fields that weren't given are left out (never filled in); runs of blank lines become one.
  return [...head, ...body].join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 200000);
}

/** The check as data for check.json: the saved fields only. */
export const driveData = (c) => ({
  id: c.id, createdAt: c.createdAt, businessName: c.businessName || '', location: c.location || '', contactName: c.contactName || '', phone: c.phone || '', email: c.email || '',
  business: c.business, team: c.team || '', about: c.about || '', offer: c.offer || '', offerDetail: c.offerDetail || '', audience: c.audience || '', audienceDetail: c.audienceDetail || '', goal: c.goal || '',
  score: c.score, areas: c.areas || [], questions: c.questions || {}, answers: c.answers || {}, report: c.report || {}, source: c.source === 'ai' ? 'ai' : 'rules',
});

const DRIVE_ERRORS = {
  'not allowed': 'The Drive script refused Paralox Hub’s key: check BC_DRIVE_SECRET matches SECRET in the script.',
  'parent folder not found': 'The Drive script can’t open the Business Checks folder: check PARENT_ID, and that the script’s owner can edit that folder.',
  'bad id': 'The Drive script refused this check’s id.',
  'unknown action': 'The Drive script is an older version: redeploy it as a new version.',
  failed: 'The Drive script failed. See Executions in the Apps Script project.',
};

/** Ask the script for this check's folder. Never throws: { ok, folderId, name } or { ok: false, error }. */
export async function sendToDrive(env, c, { fetchImpl = fetch, timeoutMs = 20000 } = {}) {
  if (!driveOn(env)) return { ok: false, error: 'The Drive folder copy isn’t set up (BC_DRIVE_URL and BC_DRIVE_SECRET).' };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(String(env.BC_DRIVE_URL).trim(), {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow', signal: ctrl.signal,
      body: JSON.stringify({
        secret: String(env.BC_DRIVE_SECRET).trim(), action: 'folder',
        check: { id: c.id, createdAt: c.createdAt || '', businessName: c.businessName || '', location: c.location || '', folderId: c.folderId || '', version: c.updatedAt || c.createdAt || '' },
        report: reportFileText(c), data: driveData(c),
      }),
    });
    const out = await res.json().catch(() => null);
    if (!out) return { ok: false, error: `Google Drive didn’t answer properly (HTTP ${res.status}). Check the BC_DRIVE_URL deployment.` };
    if (!out.ok) return { ok: false, error: DRIVE_ERRORS[out.error] || 'The Drive script refused the request.' };
    if (!FOLDER_ID_RE.test(String(out.id || ''))) return { ok: false, error: 'The Drive script answered without a folder id.' };
    return { ok: true, folderId: out.id, name: oneLine(out.name, 200) };
  } catch (e) {
    return { ok: false, error: e?.name === 'AbortError' ? 'Google Drive took too long to answer. Try again.' : 'Couldn’t reach Google Drive. Check the BC_DRIVE_URL deployment.' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Record the folder state. With `attempt`, only if that try is still the latest one, so an older try
 * that finishes late never replaces a newer status. Returns false when the columns don't exist yet
 * (migration 0013) or a newer try has taken over.
 */
async function markDrive(env, id, set, at, attempt) {
  const cols = Object.keys(set);
  try {
    const r = await env.DB.prepare(`UPDATE business_checks SET ${cols.map((k) => `${k} = ?`).join(', ')}, drive_at = ? WHERE id = ?${attempt ? ' AND drive_attempt = ?' : ''}`)
      .bind(...cols.map((k) => set[k]), at, id, ...(attempt ? [attempt] : [])).run();
    return Boolean(r?.meta?.changes);
  } catch (e) {
    if (/no such column/i.test(String(e?.message || e))) return false;
    throw e;
  }
}

/**
 * Make (or find again and update) this check's Drive folder and record the result for Hub.
 * c: a saved check as shapeCheck gives it. Never throws for Drive problems; the error is saved.
 * Returns { ok, folderId?, name?, error?, recorded }.
 */
export async function makeDriveFolder(env, c, deps = {}) {
  const now = () => new Date().toISOString();
  const attempt = `${Date.now().toString(36)}-${crypto.randomUUID()}`;
  const started = await markDrive(env, c.id, { drive_status: 'pending', drive_error: '', drive_attempt: attempt }, now());
  if (!started) return { ok: false, error: 'Drive status could not be recorded; check migration 0013 and the saved check.', recorded: false };
  const r = await sendToDrive(env, { ...c, folderId: c.drive?.folderId || '' }, deps);
  let recorded = false;
  if (started) {
    // A failure keeps the folder Hub already knows (if any), so the next try updates that one.
    recorded = await markDrive(env, c.id, r.ok
      ? { drive_status: 'done', drive_folder_id: r.folderId, drive_folder_name: r.name, drive_error: '' }
      : { drive_status: 'failed', drive_error: oneLine(r.error, 300) }, now(), attempt);
  }
  if (!r.ok) console.warn('business-check drive folder failed', String(r.error).slice(0, 120));
  return { ...r, recorded, superseded: started && !recorded };
}
