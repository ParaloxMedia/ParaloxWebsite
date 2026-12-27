// POST /api/business-check/report (JSON) ← the Business Check results page.
// Body: { checkId, businessName, location, contactName?, phone?, email?, business, team, answers,
// wording?, about, offer?, offerDetail?, audience?, audienceDetail?, goal? }. The last five are optional
// (older pages don't send them); unknown values are dropped, not refused. Contact details are optional; no IP address is kept. AI is used whenever it is available; the page tells visitors their answers
// are processed by an AI service, and that the check is saved for the Paralox team.
// Each completed check is saved in the Hub (Business Checks) with the report the visitor saw, and
// copied to the Google Sheet when BC_SHEET_URL / BC_SHEET_SECRET are set, and given its own Google
// Drive folder with the report when BC_DRIVE_URL / BC_DRIVE_SECRET are set. The business name,
// location and contact details are never sent to the AI.
// Always answers 200 with { report, source: 'ai' | 'rules', reason? }: if Gemini is not set
// up, over its free quota or fails, the report is the non-AI one, so the page never breaks.
import { bad, json } from '../../_lib/util.js';
import { askGemini } from '../../_lib/geminiReport.js';
import { BUSINESS_TYPES, CHECK_ANSWERS, TEAM_SIZES, questionsFor, scoreCheck } from '../../../src/data/leadgen.js';
import { ABOUT_MAX, buildPrompt, cleanAbout, cleanBusinessContext, fallbackReport } from '../../../src/data/bcReport.js';
import { CHECK_ID_RE, cleanIdentity, driveOn, makeDriveFolder, saveCheck, saveSheetLink, sendToSheet, shapeCheck, sheetRow, shownQuestions } from '../../_lib/businessChecks.js';

const MAX_BODY = 8192;
// Best effort, per worker instance: keeps one visitor (or a bot) from using up the free quota.
const PER_IP = { max: 5, windowMs: 10 * 60 * 1000 };
const GLOBAL = { max: 30, windowMs: 60 * 1000 };
const hits = new Map();
let global = [];

export function allow(ip, at = Date.now()) {
  global = global.filter((t) => at - t < GLOBAL.windowMs);
  const mine = (hits.get(ip) || []).filter((t) => at - t < PER_IP.windowMs);
  if (mine.length >= PER_IP.max || global.length >= GLOBAL.max) { hits.set(ip, mine); return false; }
  mine.push(at); global.push(at); hits.set(ip, mine);
  if (hits.size > 5000) hits.clear();
  return true;
}
// Saving: at most this many checks per visitor address per window, so a bot can't fill the table.
const SAVES = { max: 20, windowMs: 10 * 60 * 1000 };
const saves = new Map();
export function allowSave(ip, at = Date.now()) {
  const mine = (saves.get(ip) || []).filter((t) => at - t < SAVES.windowMs);
  if (mine.length >= SAVES.max) { saves.set(ip, mine); return false; }
  mine.push(at); saves.set(ip, mine);
  if (saves.size > 5000) saves.clear();
  return true;
}
export const resetLimits = () => { hits.clear(); global = []; saves.clear(); };

/** Checks the body. Returns { input } or { error }. */
export function cleanInput(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return { error: 'Expected an object' };
  if (!(b.business in BUSINESS_TYPES)) return { error: 'Unknown business type' };
  const team = b.team in TEAM_SIZES ? b.team : null;
  if (typeof b.about !== 'undefined' && typeof b.about !== 'string') return { error: 'about must be text' };
  if (typeof b.about === 'string' && b.about.length > ABOUT_MAX * 2) return { error: `Keep the description under ${ABOUT_MAX} characters` };
  const questions = questionsFor(b.business);
  const answers = {};
  const raw = b.answers && typeof b.answers === 'object' ? b.answers : {};
  for (const q of questions) if (raw[q.id] in CHECK_ANSWERS) answers[q.id] = raw[q.id];
  if (Object.keys(answers).length < Math.ceil(questions.length / 2)) return { error: 'Answer the questions first' };
  const checkId = typeof b.checkId === 'string' && CHECK_ID_RE.test(b.checkId) ? b.checkId : null;
  return { input: { business: b.business, team, answers, questions, about: cleanAbout(b.about), checkId, shown: shownQuestions(questions, b.wording), context: cleanBusinessContext(b), ...cleanIdentity(b) } };
}

export async function onRequestPost({ request, env, waitUntil }, deps = {}) {
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) return bad('Bad origin', 403);
  if (!/^application\/json\b/i.test(request.headers.get('Content-Type') || '')) return bad('Expected JSON', 415);
  const text = await request.text();
  if (text.length > MAX_BODY) return bad('Too large', 413);
  let b;
  try { b = JSON.parse(text); } catch { return bad('Expected JSON'); }
  const { input, error } = cleanInput(b);
  if (error) return bad(error);

  const result = scoreCheck(input.answers, input.business);
  const ctx = { result, type: input.business, team: input.team, about: input.about, questions: input.questions, answers: input.answers, ...input.context };
  const ip = request.headers.get('CF-Connecting-IP') || 'local';

  let report, source, why;
  if (!allow(ip)) { report = fallbackReport(ctx); source = 'rules'; why = 'rate_limited'; }
  else {
    const ai = await askGemini(env, buildPrompt(ctx), deps);
    if (ai.report) { report = ai.report; source = 'ai'; }
    else {
      // Log the reason only: never the description or the answers.
      if (ai.reason !== 'not_configured') console.warn('business-check ai fallback', ai.reason, ai.status || '');
      report = fallbackReport(ctx); source = 'rules'; why = ai.reason;
    }
  }
  await record({ env, waitUntil, deps, ip, input, result, report, source, country: request.headers.get('CF-IPCountry') || '' });
  return json(source === 'ai' ? { report, source } : { report, source, reason: why });
}

/** Save the check for Hub, and copy it to the Sheet. Never stops the visitor getting their report. */
async function record({ env, waitUntil, deps, ip, input, result, report, source, country }) {
  if (!input.checkId || !env.DB || !allowSave(ip)) return;
  const at = new Date().toISOString();
  const c = { id: input.checkId, businessName: input.businessName, location: input.location, contactName: input.contactName, phone: input.phone, email: input.email,
    business: input.business, team: input.team, about: input.about, ...input.context, score: result.score, answers: input.answers, questions: input.shown, areas: result.areas, report, source,
    country: /^[A-Z]{2}$/.test(country) ? country : '' };
  try { await saveCheck(env, c, at); } catch (e) { console.warn('business-check save failed', String(e?.message || e).slice(0, 120)); return; }
  const send = sendToSheet(env, sheetRow(c, at), { fetchImpl: deps.sheetFetch || fetch })
    .then((url) => { if (!url) { if (env.BC_SHEET_URL) console.warn('business-check sheet copy failed'); return; } return saveSheetLink(env, c.id, url); })
    .catch(() => {});
  // Its own Drive folder with the report, from the row as saved (a reload finds the same folder).
  // A failure is saved on the check, so Hub shows it with a Try again button.
  const folder = driveOn(env)
    ? env.DB.prepare('SELECT * FROM business_checks WHERE id = ?').bind(c.id).first()
      .then((row) => row && makeDriveFolder(env, shapeCheck(row), { fetchImpl: deps.driveFetch || fetch }))
      .catch((e) => console.warn('business-check drive folder failed', String(e?.message || e).slice(0, 120)))
    : null;
  const work = Promise.all([send, folder]);
  if (typeof waitUntil === 'function') waitUntil(work); else await work;
}
