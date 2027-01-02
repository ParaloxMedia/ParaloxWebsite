// POST /api/jobs-match (JSON) ← Jobs 2027, only when a typed job title isn't found on the visitor's device.
// Body: { title }. Nothing else is accepted and nothing is logged but the failure reason.
// Answers 200 with { socs: [code, code?], source: 'ai' } or { socs: null, reason }. The page then shows
// the numbers for those occupations from its own data.
import { bad, json } from '../_lib/util.js';
import { callGemini } from '../_lib/geminiReport.js';
import exposure from '../../src/data/jobExposure.json' with { type: 'json' };
import { MATCH_PROMPT, MATCH_SCHEMA, buildMatchPrompt, checkMatch, cleanTitle } from '../../src/data/jobMatch.js';

const MAX_BODY = 512;
const CODES = new Set(exposure.jobs.map(([soc]) => soc));
// Best effort, per worker instance.
const PER_IP = { max: 12, windowMs: 10 * 60 * 1000 };
const GLOBAL = { max: 60, windowMs: 60 * 1000 };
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
  const title = cleanTitle(b?.title);
  const none = (reason) => json({ socs: null, reason });
  if (title.replace(/[^\p{L}]/gu, '').length < 2) return none('too_short');

  // The same title gets the same answer: kept in Cloudflare's cache (the title and codes only).
  const cache = deps.cache ?? globalThis.caches?.default;
  const key = new Request(`https://jobs-match.cache/${encodeURIComponent(title.toLowerCase())}`);
  const cached = cache && await cache.match(key).catch(() => null);
  if (cached) return json({ ...(await cached.json()), source: 'ai' });

  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  if (!allow(ip)) return none('rate_limited');
  const { data, reason, status } = await callGemini({ ...env, GEMINI_API_KEY: env.JOBS_GEMINI_API_KEY }, {
    system: MATCH_PROMPT,
    prompt: buildMatchPrompt(title, exposure.jobs),
    schema: MATCH_SCHEMA,
    check: (raw) => checkMatch(raw, CODES),
    temperature: 0.1,
    maxOutputTokens: 200,
  }, { timeoutMs: 8000, ...deps });
  if (!data) {
    if (reason !== 'not_configured') console.warn('jobs-match fallback', reason, status || '');
    return none(reason);
  }
  if (cache) await cache.put(key, new Response(JSON.stringify(data), { headers: { 'Cache-Control': 'max-age=2592000', 'Content-Type': 'application/json' } })).catch(() => {});
  return json({ ...data, source: 'ai' });
}
