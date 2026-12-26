// Asks Gemini (free tier, text only) for the tailored Business Check report.
// Every failure returns null with a reason; the caller then sends the non-AI report.
// Only free-tier text models are allowed. Before adding one, check that Google's pricing
// page lists its Free Tier input and output as "Free of charge".
import { REPORT_SCHEMA, SYSTEM_PROMPT, checkAiReport } from '../../src/data/bcReport.js';

export const DEFAULT_MODEL = 'gemini-3.1-flash-lite';
export const FREE_TEXT_MODELS = ['gemini-3.1-flash-lite', 'gemini-2.5-flash-lite'];
const API = 'https://generativelanguage.googleapis.com/v1beta/models';
/** Google's API, or a local mock for development (GEMINI_API_BASE, accepted only on localhost). */
export const apiBase = (env) => (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(String(env?.GEMINI_API_BASE || '')) ? `${env.GEMINI_API_BASE.replace(/\/$/, '')}/v1beta/models` : API);
const TIMEOUT_MS = 12000;

/** GEMINI_MODEL if it is an allowed free-tier text model, otherwise the default. */
export const pickModel = (env) => (FREE_TEXT_MODELS.includes(String(env?.GEMINI_MODEL || '').trim()) ? env.GEMINI_MODEL.trim() : DEFAULT_MODEL);

/**
 * Sends one prompt to Gemini and returns { data } (checked by `check`), or { data: null, reason }
 * where reason is not_configured | quota | auth | timeout | blocked | bad_output | error.
 */
export async function callGemini(env, { system, prompt, schema, check, temperature = 0.6, maxOutputTokens = 2048 }, { fetchImpl = fetch, timeoutMs = TIMEOUT_MS } = {}) {
  const key = String(env?.GEMINI_API_KEY || '').trim();
  if (!key) return { data: null, reason: 'not_configured' };
  const model = pickModel(env);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res;
  try {
    res = await fetchImpl(`${apiBase(env)}/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature, maxOutputTokens, responseMimeType: 'application/json', responseSchema: schema },
      }),
      signal: ctrl.signal,
    });
  } catch (e) {
    return { data: null, reason: e?.name === 'AbortError' ? 'timeout' : 'error' };
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 429) return { data: null, reason: 'quota' };
  if (res.status === 401 || res.status === 403) return { data: null, reason: 'auth' };
  if (!res.ok) return { data: null, reason: 'error', status: res.status };
  let body;
  try { body = await res.json(); } catch { return { data: null, reason: 'bad_output' }; }
  if (body?.promptFeedback?.blockReason) return { data: null, reason: 'blocked' };
  const cand = body?.candidates?.[0];
  if (!cand || ['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'RECITATION'].includes(cand.finishReason)) return { data: null, reason: 'blocked' };
  const text = (cand.content?.parts || []).map((p) => (p.thought ? '' : p.text || '')).join('').trim();
  let parsed;
  try { parsed = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch { return { data: null, reason: 'bad_output' }; }
  const data = check(parsed);
  return data ? { data, model } : { data: null, reason: 'bad_output' };
}

/** The tailored report: { report } on success, or { report: null, reason }. */
export async function askGemini(env, prompt, opts = {}) {
  const { data, model, reason, status } = await callGemini(env, { system: SYSTEM_PROMPT, prompt, schema: REPORT_SCHEMA, check: checkAiReport }, opts);
  return data ? { report: { ...data, model } } : { report: null, reason, ...(status ? { status } : {}) };
}
