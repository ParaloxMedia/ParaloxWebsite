// POST /api/business-check/questions (JSON) ← the Business Check, after the "about" step.
// Body: { business, team, about }. No contact details are accepted.
// When the owner described their business and the AI is available, PAX rewords the 12
// statements for that business. Always answers 200 with { wording, source: 'ai' | 'rules',
// reason? }; wording is { [questionId]: text } or null (the page then keeps its own wording).
import { bad, json } from '../../_lib/util.js';
import { callGemini } from '../../_lib/geminiReport.js';
import { BUSINESS_TYPES, TEAM_SIZES, questionsFor } from '../../../src/data/leadgen.js';
import { ABOUT_MAX, cleanAbout } from '../../../src/data/bcReport.js';
import { ABOUT_MIN, QUESTIONS_PROMPT, QUESTIONS_SCHEMA, buildQuestionPrompt, checkAiQuestions } from '../../../src/data/bcQuestions.js';

const MAX_BODY = 2048;
// Best effort, per worker instance, separate from the report's limit.
const PER_IP = { max: 4, windowMs: 10 * 60 * 1000 };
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

export async function onRequestPost({ request, env }, deps = {}) {
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) return bad('Bad origin', 403);
  if (!/^application\/json\b/i.test(request.headers.get('Content-Type') || '')) return bad('Expected JSON', 415);
  const text = await request.text();
  if (text.length > MAX_BODY) return bad('Too large', 413);
  let b;
  try { b = JSON.parse(text); } catch { return bad('Expected JSON'); }
  if (!b || typeof b !== 'object' || Array.isArray(b)) return bad('Expected an object');
  if (!(b.business in BUSINESS_TYPES)) return bad('Unknown business type');
  if (typeof b.about !== 'string' || b.about.length > ABOUT_MAX * 2) return bad('about must be text');
  const about = cleanAbout(b.about);
  const team = b.team in TEAM_SIZES ? b.team : null;
  const none = (reason) => json({ wording: null, source: 'rules', reason });
  if (about.replace(/[^\p{L}\p{N}]/gu, '').length < ABOUT_MIN) return none('no_description');

  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  if (!allow(ip)) return none('rate_limited');

  const questions = questionsFor(b.business);
  const { data, reason, status } = await callGemini(env, {
    system: QUESTIONS_PROMPT,
    prompt: buildQuestionPrompt({ type: b.business, team, about, questions }),
    schema: QUESTIONS_SCHEMA,
    check: (raw) => checkAiQuestions(raw, questions),
    temperature: 0.7,
    maxOutputTokens: 1500,
  }, { timeoutMs: 8000, ...deps });
  if (!data) {
    // Log the reason only: never the description.
    if (reason !== 'not_configured') console.warn('business-check questions fallback', reason, status || '');
    return none(reason);
  }
  return json({ wording: data, source: 'ai' });
}
