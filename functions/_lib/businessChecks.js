// Completed AI Business Checks: saved in the Hub (D1, table business_checks) for Hub → Business
// Checks, and copied to a Google Sheet when that is set up (one row per check on "All checks", and
// a tab per business so the team can open one business's history before a consultation).
//
// Google Sheet (optional), Cloudflare Pages secrets:
//   BC_SHEET_URL     the web app URL of google-apps-script/BusinessChecksSheet.gs (…/exec)
//   BC_SHEET_SECRET  the same long random text as SECRET in that script
// The script is bound to that one Sheet and can only edit it (spreadsheets.currentonly).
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
});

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
