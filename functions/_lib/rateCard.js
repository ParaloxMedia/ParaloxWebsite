// The private rate card, as the Hub uses it for quotation suggestions.
//
// The authoritative rate card is private/rate-card/card.json (git-ignored; only an encrypted
// copy is published, see scripts/private-page.mjs). The repository is public, so prices never
// go in code: someone with billing access uploads card.json in Hub → Quotations, and it is kept
// in D1 (settings 'rate_card'). Without it, quotations still work with typed prices only.
//
// card.json shape (as src/pages/RateCard.jsx renders it): pillars[].sheets[].blocks[], where a
// block is feature | cards | lists | matrix | tiers | … and a price is
// { lkr, to?, plus?, unit?, quote?, text? }.

export const RATE_CARD_KEY = 'rate_card';
export const RATE_CARD_MAX = 512 * 1024;

const str = (v, max = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const fmt = (n) => Number(n).toLocaleString('en-US');
const goodNum = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0 && n < 1e10;

/**
 * What a rate-card price allows a quotation to use.
 *   fixed: one amount (lkr)            range: lkr–to            from: lkr+ (a starting price)
 *   quote: "Request a quote"           text: words only          none: no usable price
 */
export function priceKind(p) {
  if (!p || typeof p !== 'object') return { kind: 'none' };
  if (p.quote) return { kind: 'quote' };
  if (!goodNum(p.lkr)) return p.text ? { kind: 'text', text: str(p.text, 80) } : { kind: 'none' };
  if (goodNum(p.to) && p.to > p.lkr) return { kind: 'range', lkr: p.lkr, to: p.to, plus: !!p.plus };
  if (p.plus) return { kind: 'from', lkr: p.lkr };
  return { kind: 'fixed', lkr: p.lkr };
}

/** The price as the rate card shows it, e.g. "LKR 50,000–80,000 per month". */
export function priceText(p) {
  const k = priceKind(p);
  const unit = p?.unit ? ` ${str(p.unit, 40)}` : '';
  if (k.kind === 'quote') return 'Request a quote';
  if (k.kind === 'text') return `${k.text}${unit}`;
  if (k.kind === 'none') return 'No price';
  if (k.kind === 'range') return `LKR ${fmt(k.lkr)}–${fmt(k.to)}${k.plus ? '+' : ''}${unit}`;
  if (k.kind === 'from') return `LKR ${fmt(k.lkr)}+${unit}`;
  return `LKR ${fmt(k.lkr)}${unit}`;
}

/** Every priced line of the card, flat: [{ ref, name, context, unit, price, kind, text }]. */
export function flattenCard(card) {
  const out = [];
  const add = (ref, name, context, price, note = '') => {
    if (!name || !price) return;
    out.push({ ref, name: str(name), note: str(note, 200), context: context.filter(Boolean).map((c) => str(c, 80)).join(' · '), unit: str(price.unit, 40), price, ...priceKind(price), text: priceText(price) });
  };
  (Array.isArray(card?.pillars) ? card.pillars : []).forEach((pl, pi) => {
    (Array.isArray(pl?.sheets) ? pl.sheets : []).forEach((sh, si) => {
      (Array.isArray(sh?.blocks) ? sh.blocks : []).forEach((b, bi) => {
        const ref = `${pl.key || pi}:${si}:${bi}`;
        const ctx = [pl.name, sh.title];
        if (b?.type === 'feature') add(ref, b.title, ctx, b.price, b.text);
        else if (b?.type === 'cards' || b?.type === 'tiers') (b.items || []).forEach((c, i) => add(`${ref}:${i}`, c.name, [...ctx, b.title], c.price, c.text));
        else if (b?.type === 'lists') (b.groups || []).forEach((g, gi) => (g.rows || []).forEach((r, ri) => add(`${ref}:${gi}:${ri}`, r.name, [...ctx, b.title, g.title], r.price, r.note)));
        else if (b?.type === 'matrix') (b.rows || []).forEach((r, ri) => (r.cells || []).forEach((c, ci) => add(`${ref}:${ri}:${ci}`, `${r.name} (${(b.cols || [])[ci] || `option ${ci + 1}`})`, [...ctx, b.title], c, r.note)));
      });
    });
  });
  return out;
}

/** Checks an uploaded card.json. → { card } or { error } */
export function cleanCard(text) {
  if (typeof text !== 'string' || !text.trim()) return { error: 'Choose the rate card file (card.json).' };
  if (text.length > RATE_CARD_MAX) return { error: 'That file is too large for a rate card (max 512 KB).' };
  let card;
  try { card = JSON.parse(text); } catch { return { error: 'That file isn’t valid JSON. Use private/rate-card/card.json.' }; }
  if (!card || !Array.isArray(card.pillars)) return { error: 'That doesn’t look like the rate card: no pillars found.' };
  if (!flattenCard(card).length) return { error: 'No priced items were found in that rate card.' };
  return { card };
}

/** The stored card: { card, items, edition, title, uploadedAt, uploadedBy } or null. */
export async function readCard(env) {
  try {
    const row = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(RATE_CARD_KEY).first();
    if (!row?.value) return null;
    const v = JSON.parse(row.value);
    if (!v?.card) return null;
    return { ...v, items: flattenCard(v.card) };
  } catch { return null; }
}

export const saveCard = (env, card, by) => env.DB.prepare('INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET value = ?2')
  .bind(RATE_CARD_KEY, JSON.stringify({ card, edition: str(card.edition, 40), title: str(card.title, 120), uploadedAt: new Date().toISOString(), uploadedBy: by || null })).run();

/** What the Hub shows about the card (no prices): for the status line. */
export const cardSummary = (c) => (c ? { loaded: true, edition: c.edition, title: c.title, uploadedAt: c.uploadedAt, uploadedBy: c.uploadedBy, items: c.items.length } : { loaded: false });

/* ---------- Matching typed requests to the card ---------- */

const STOP = new Set(['a', 'an', 'and', 'the', 'for', 'of', 'to', 'in', 'on', 'with', 'per', 'our', 'we', 'need', 'needs', 'want', 'new', 'one', 'some', 'plus', 'also', 'please', 'month', 'months', 'monthly', 'each', 'x', 'qty', 'set', 'full', 'up']);
const stem = (w) => (w.length > 4 && w.endsWith('ies') ? `${w.slice(0, -3)}y` : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
export const words = (s) => String(s || '').toLowerCase().replace(/&/g, ' and ').split(/[^a-z0-9]+/).filter((w) => w && !STOP.has(w) && !/^\d+$/.test(w)).map(stem);

/**
 * Best rate-card items for a typed line: [{ item, score }], best first. A match needs at least
 * half of the line's words in the item's name (context words count for less).
 */
export function matchItems(line, items, limit = 3) {
  const q = [...new Set(words(line))];
  if (!q.length) return [];
  const scored = [];
  for (const it of items) {
    const name = new Set(words(it.name));
    const ctx = new Set(words(`${it.context} ${it.note}`));
    let s = 0;
    for (const w of q) s += name.has(w) ? 1 : ctx.has(w) ? 0.4 : 0;
    const score = s / q.length;
    const named = q.some((w) => name.has(w));
    if (named && score >= 0.5) scored.push({ item: it, score: Math.round(score * 100) / 100 });
  }
  return scored.sort((a, b) => b.score - a.score || a.item.name.length - b.item.name.length).slice(0, limit);
}
