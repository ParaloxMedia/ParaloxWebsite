// POST /api/business-check/report (JSON) ← the Business Check results page.
// Body: { business, team, answers, about }. No contact details are accepted. AI is used whenever
// it is available; the page tells visitors their answers are processed by an AI service.
// Always answers 200 with { report, source: 'ai' | 'rules', reason? }: if Gemini is not set
// up, over its free quota or fails, the report is the non-AI one, so the page never breaks.
import { bad, json } from '../../_lib/util.js';
import { askGemini } from '../../_lib/geminiReport.js';
import { BUSINESS_TYPES, CHECK_ANSWERS, TEAM_SIZES, questionsFor, scoreCheck } from '../../../src/data/leadgen.js';
import { ABOUT_MAX, buildPrompt, cleanAbout, fallbackReport } from '../../../src/data/bcReport.js';

const MAX_BODY = 4096;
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
export const resetLimits = () => { hits.clear(); global = []; };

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
  return { input: { business: b.business, team, answers, questions, about: cleanAbout(b.about) } };
}

export async function onRequestPost({ request, env }, deps = {}) {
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
  const ctx = { result, type: input.business, team: input.team, about: input.about, questions: input.questions, answers: input.answers };
  const fallback = (reason) => json({ report: fallbackReport(ctx), source: 'rules', reason });

  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  if (!allow(ip)) return fallback('rate_limited');

  const { report, reason, status } = await askGemini(env, buildPrompt(ctx), deps);
  if (!report) {
    // Log the reason only: never the description or the answers.
    if (reason !== 'not_configured') console.warn('business-check ai fallback', reason, status || '');
    return fallback(reason);
  }
  return json({ report, source: 'ai' });
}
