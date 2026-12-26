// Scores enquiries from /start-project and /business-check against the rate card.
// The starting prices live only in D1 (settings 'lead_rules', edited in the portal),
// never in the public site.
import { BUDGETS, BUDGET_UNSURE, BUSINESS_TYPES, CHALLENGES, CHECK_QUESTIONS, CHECK_ANSWERS, SERVICES, TEAM_SIZES, TIMELINES, scoreCheck } from '../../src/data/leadgen.js';

export const POTENTIALS = ['high', 'potential', 'low', 'unrated'];
const RANK = { high: 3, potential: 2, unrated: 1, low: 0 };

export const DEFAULT_RULES = { usdToLkr: 300, services: {} };

export async function readRules(env) {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'lead_rules'").first();
  try { return { ...DEFAULT_RULES, ...JSON.parse(row?.value || '{}') }; } catch { return DEFAULT_RULES; }
}

/** Checks rules sent from the portal. Returns { rules } or { error }. */
export function cleanRules(body) {
  const rate = Number(body?.usdToLkr);
  if (!Number.isFinite(rate) || rate <= 0 || rate > 10000) return { error: 'Enter the LKR value of 1 USD' };
  const services = {};
  for (const key of Object.keys(SERVICES)) {
    const r = body.services?.[key] || {};
    const num = (v) => (v === '' || v === null || v === undefined ? null : Number(v));
    const start = num(r.start), high = num(r.high);
    if ([start, high].some((v) => v !== null && (!Number.isFinite(v) || v < 0 || v > 1e10))) return { error: `${SERVICES[key].label}: prices must be positive numbers` };
    if (start !== null && high !== null && high < start) return { error: `${SERVICES[key].label}: the high-potential budget must be at least the starting price` };
    services[key] = { start, high };
  }
  return { rules: { usdToLkr: rate, services } };
}

const pick = (v, list) => (list.includes(v) ? v : null);
const s = (v, max) => String(v ?? '').trim().slice(0, max);

/** Tidies the answers the form sent; anything unknown is dropped. */
export function cleanAnswers(raw) {
  const a = raw && typeof raw === 'object' ? raw : {};
  const currency = a.currency === 'USD' ? 'USD' : 'LKR';
  const bands = [...BUDGETS[currency], BUDGET_UNSURE];
  const services = [];
  for (const item of Array.isArray(a.services) ? a.services.slice(0, 4) : []) {
    const def = SERVICES[item?.key];
    if (!def || services.some((x) => x.key === item.key)) continue;
    const budget = bands.find((b) => b.id === item.budget) || BUDGET_UNSURE;
    services.push({
      key: item.key,
      purpose: (Array.isArray(item.purpose) ? item.purpose : []).filter((p) => def.purpose.includes(p)).slice(0, 6),
      type: pick(item.type, def.type),
      budget: budget.id,
    });
  }
  const check = {};
  if (a.check && typeof a.check === 'object') for (const q of CHECK_QUESTIONS) if (a.check[q.id] in CHECK_ANSWERS) check[q.id] = a.check[q.id];
  return {
    currency,
    country: s(a.country, 80),
    services,
    timeline: pick(a.timeline, TIMELINES.map((t) => t.id)),
    challenges: (Array.isArray(a.challenges) ? a.challenges : []).filter((c) => CHALLENGES.includes(c)).slice(0, 6),
    check: Object.keys(check).length ? check : null,
    business: pick(a.business, Object.keys(BUSINESS_TYPES)),
    team: pick(a.team, Object.keys(TEAM_SIZES)),
    about: s(a.about, 300).replace(/[\u0000-\u001f\u007f]/g, ' '),
  };
}

const band = (currency, id) => [...BUDGETS[currency], BUDGET_UNSURE].find((b) => b.id === id) || BUDGET_UNSURE;
const lkr = (n) => `LKR ${Math.round(n).toLocaleString('en-US')}`;

/** { potential, value (LKR, lowest end of their budgets), reasons: [text] } */
export function scoreLead(answers, rules) {
  const rate = answers.currency === 'USD' ? rules.usdToLkr || DEFAULT_RULES.usdToLkr : 1;
  let best = null, value = 0;
  const reasons = [];
  for (const item of answers.services) {
    const def = SERVICES[item.key], b = band(answers.currency, item.budget);
    const per = def.monthly ? ' a month' : '';
    const rule = rules.services?.[item.key] || {};
    let p;
    if (b.min === null) { p = 'unrated'; reasons.push(`${def.label}: budget not decided yet.`); }
    else {
      const min = b.min * rate, max = b.max === null ? Infinity : b.max * rate;
      value += min;
      if (!rule.start) { p = 'unrated'; reasons.push(`${def.label}: no starting price set in Potential rules.`); }
      else if (max < rule.start) { p = 'low'; reasons.push(`${def.label}: budget ${b.label}${per} is below the starting price of ${lkr(rule.start)}${per}.`); }
      else if (min >= (rule.high || rule.start * 2)) { p = 'high'; reasons.push(`${def.label}: budget ${b.label}${per} is at or above the high-potential level of ${lkr(rule.high || rule.start * 2)}${per}.`); }
      else { p = 'potential'; reasons.push(`${def.label}: budget ${b.label}${per} covers the starting price of ${lkr(rule.start)}${per}.`); }
    }
    if (best === null || RANK[p] > RANK[best]) best = p;
  }
  let potential = best || 'unrated';
  if (potential === 'high' && answers.timeline === 'exploring') { potential = 'potential'; reasons.push('Lowered from high: they are only exploring for now.'); }
  if (!answers.services.length) reasons.push('No service chosen yet.');
  return { potential, value: value ? Math.round(value) : null, reasons };
}

/** Plain-text summary for the lead's message field, readable in the portal and exports. */
export function describeAnswers(answers) {
  const lines = [];
  if (answers.business || answers.team) lines.push(`Business: ${[BUSINESS_TYPES[answers.business]?.label, TEAM_SIZES[answers.team]].filter(Boolean).join(', ')}`);
  if (answers.about) lines.push(`About the business: ${answers.about}`);
  for (const item of answers.services) {
    const def = SERVICES[item.key];
    lines.push(`${def.label}${item.type ? ` (${item.type})` : ''}`);
    if (item.purpose.length) lines.push(`  Why: ${item.purpose.join(', ')}`);
    lines.push(`  Budget: ${band(answers.currency, item.budget).label}${def.monthly ? ' a month' : ''}`);
  }
  const t = TIMELINES.find((x) => x.id === answers.timeline);
  if (t) lines.push(`Timeline: ${t.label}`);
  if (answers.challenges.length) lines.push(`Biggest challenges: ${answers.challenges.join(', ')}`);
  if (answers.check) {
    const r = scoreCheck(answers.check, answers.business);
    lines.push(`Business Check: ${r.score}/100 (${r.status.label}). ${r.areas.map((x) => `${x.label} ${x.score}`).join(', ')}`);
    if (r.fixes.length) lines.push(`To fix first: ${r.fixes.slice(0, 3).map((q) => q.task || q.label).join(", ")}`);
  }
  return lines.join('\n');
}
