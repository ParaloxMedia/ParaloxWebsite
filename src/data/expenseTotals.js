// Expenses: an estimated combined LKR total for a list that mixes LKR and USD.
// Shared by the Hub page (src/admin/Expenses.jsx) and the server (functions/_lib/expenses.js).
//
// The rate is the one saved in the Leads → Potential rules card ("1 USD in LKR",
// settings 'lead_rules'.usdToLkr). It is a fixed, hand-set planning rate: not a live market rate
// and not the rate on the day each expense was paid, so the combined figure is always an estimate.
// Only a rate someone actually saved is used; the Leads code's built-in fallback is not.

export const RATE_MAX = 10000; // same bounds as cleanRules() in functions/_lib/leadgen.js

/** A usable LKR-per-USD rate, or null. */
export function validRate(v) {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 && n <= RATE_MAX ? n : null;
}

/** The saved rate from the raw settings 'lead_rules' value (a JSON string), or null. */
export function rateFromLeadRules(raw) {
  if (typeof raw !== 'string' || !raw) return null;
  try { return validRate(JSON.parse(raw)?.usdToLkr); } catch { return null; }
}

const round2 = (n) => Math.round(n * 100) / 100;

/**
 * Subtotals per currency and, when the list has USD, an estimated combined LKR total.
 * → { lkr, usd, needed, combined, converted, rate, reason }
 *   needed:   the list has USD, so a combined figure would differ from the LKR subtotal
 *   combined: LKR subtotal + USD subtotal × rate, or null when it can't be given honestly
 *   reason:   why combined is null: 'no_rate' | 'other_currency'
 * Original amounts are never changed.
 */
export function combinedLkr(list, rate) {
  let lkr = 0, usd = 0, other = false;
  for (const x of list || []) {
    const a = Number(x?.amount);
    if (!Number.isFinite(a)) continue;
    if (x.currency === 'LKR') lkr += a;
    else if (x.currency === 'USD') usd += a;
    else other = true;
  }
  lkr = round2(lkr); usd = round2(usd);
  const r = validRate(rate);
  const out = { lkr, usd, needed: usd !== 0 || other, combined: null, converted: null, rate: r, reason: null };
  if (!out.needed) return out;
  if (other) return { ...out, reason: 'other_currency' };
  if (r === null) return { ...out, reason: 'no_rate' };
  const converted = round2(usd * r);
  return { ...out, converted, combined: round2(lkr + converted) };
}
