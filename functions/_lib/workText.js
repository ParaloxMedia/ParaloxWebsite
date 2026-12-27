// Reading a free-form work sentence without AI, for Create invoice and Create quotation:
//   "we did three static for WPP Media; give an invoice"
//   "Elite: 2 reels and a logo, quotation"
// → which client (or the possible clients when it isn't clear), what kind of document was asked
// for, and the pieces of work with their quantities and any typed price. Prices are never added
// here: a line is priced later only from a typed price or one fixed rate-card amount.
import { matchItems } from './rateCard.js';
import { readPrice } from './quotations.js';

const NUM_WORDS = { a: 1, an: 1, one: 1, single: 1, two: 2, couple: 2, pair: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30 };
// Quantities in front of these words describe the work, not how many: "5 page website", "30 second reel".
const UNIT = /^(?:pages?|sections?|days?|hours?|minutes?|mins?|seconds?|secs?|s|weeks?|months?|sizes?|screens?|concepts?|platforms?|languages?|versions?|%)\b/i;
const FILLER = /\b(?:we|i|they|our team|have|has|had|did|do|done|made|make|created|create|delivered|deliver|completed|finished|worked on|work|prepare|prepared|generate|give|send|raise|issue|need|needs|want|wants|please|can you|could you|kindly|the|it|them|this|that|these|those|for|to|of|so|just|also|then|now|total|altogether|in)\b/gi;
const DOC = /\b(?:invoices?|bills?|quotations?|quotes?|estimates?|proposals?)\b/gi;
const TIME = /\b(?:this|next|last|previous|current|past)\s+(?:month|week)(?:['’]s)?|\b(?:january|february|march|april|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\b\.?(?:\s*\d{4})?|\b\d{4}\b/gi;

/** 'invoice' | 'quotation' | null: what the sentence asks for. */
export function detectKind(text) {
  const s = String(text || '').toLowerCase();
  const q = /\b(quotations?|quotes?|estimates?|proposals?|quote them|price (?:it|up))\b/.test(s);
  const i = /\b(invoices?|bill (?:them|the client|it)|charge (?:them|the client))\b/.test(s);
  return q && !i ? 'quotation' : i && !q ? 'invoice' : null;
}

const norm = (s) => ` ${String(s || '').toLowerCase().replace(/\(pvt\)|\b(pvt|private|ltd|limited|plc|inc|llc|company)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim()} `;

/**
 * Clients the sentence may mean, best first: { clients, exact }.
 *   exact: one client whose whole company or contact name is in the sentence ("Elite Holdings").
 *   Otherwise every client sharing a distinctive word with it ("Elite" → Elite Holdings, Elite Motors),
 *   so the team can choose; none are picked for them.
 */
export function clientCandidates(text, clients = []) {
  const t = norm(text);
  const whole = [];
  for (const c of clients) for (const n of [c.company, c.name].map(norm)) if (n.trim().length >= 3 && t.includes(n)) { whole.push({ c, len: n.length }); break; }
  whole.sort((a, b) => b.len - a.len);
  if (whole.length && !(whole[1] && whole[1].len === whole[0].len && whole[1].c.id !== whole[0].c.id)) return { exact: whole[0].c, clients: [whole[0].c] };
  if (whole.length) return { exact: null, clients: [...new Map(whole.map((w) => [w.c.id, w.c])).values()] };
  const said = new Set(t.trim().split(' ').filter((w) => w.length >= 3 && !/^\d+$/.test(w)));
  const COMMON = new Set(['media', 'group', 'holdings', 'the', 'and', 'lanka', 'sri', 'international', 'global', 'services', 'solutions', 'company', 'studio', 'digital', 'marketing', 'agency', 'this', 'client', 'for', 'invoice', 'quotation']);
  const partial = clients.filter((c) => norm(c.company || c.name).trim().split(' ').some((w) => w.length >= 3 && !COMMON.has(w) && said.has(w)));
  return { exact: null, clients: partial.slice(0, 6) };
}

/** "for Acme Holdings" / "Acme Holdings:" at the start → the company as written, or ''. */
export function companyPhrase(text) {
  const s = String(text || '');
  const m = s.match(/\b[Ff]or\s+((?:[A-Z0-9][\w&.'’-]*)(?:\s+(?:[A-Z0-9&][\w&.'’-]*|of|and|de)){0,5})/) || s.match(/^\s*([A-Z][\w&.'’-]*(?:\s+[A-Z][\w&.'’-]*){0,4})\s*[:,–-]/);
  if (!m) return '';
  const c = m[1].replace(/\s+(?:This|Next|Last)$/, '').trim();
  return /^(?:this|that|the|our|a|an|next|last|me|us|them|it)$/i.test(c) || TIME.test(c) ? (TIME.lastIndex = 0, '') : (TIME.lastIndex = 0, c);
}

/**
 * The pieces of work in a sentence: [{ title, qty, price: { amount, currency } | null }].
 * Client names, the document asked for, months and filler words are taken out first.
 */
export function readWorkItems(text, { clientNames = [] } = {}) {
  let s = ` ${String(text || '').replace(/\r/g, '')} `;
  for (const n of clientNames.filter((x) => x && x.trim().length >= 3).sort((a, b) => b.length - a.length)) s = s.replace(new RegExp(`\\b${n.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')}\\b`, 'gi'), ' ');
  s = s.replace(/\bfor\s+(?:this|that|the|our)\s+client\b/gi, ' ').replace(/\b(?:this|that|the|our)\s+client\b/gi, ' ');
  const out = [];
  // Commas split pieces of work, but not the thousands in "200,000".
  for (const raw of s.split(/\n|;|,(?!\d{3}\b)|\.\s|\s+and\s+|\s+plus\s+|\s+&\s+|\s+with\s+|\s+also\s+/i)) {
    let seg = raw.replace(/^\s*(?:[-*•·–]|\d{1,2}[.)])\s+/, '').trim();
    if (!seg) continue;
    const price = readPrice(seg);
    if (price) seg = seg.replace(price.text, ' ').replace(/\b(each|per (?:item|piece|unit|one))\b/i, ' ');
    seg = seg.replace(DOC, ' ').replace(TIME, ' ').replace(/[:()]/g, ' ').replace(FILLER, ' ').replace(/\s+/g, ' ').trim();
    // Quantity: the first number or number word before the work, not before a unit ("5 page website").
    let qty = 1;
    const tok = /(?:^|\s)(\d{1,4}|[a-z]+)\s*(?:x|×)?\s+(?=[a-z])/gi;
    let m;
    while ((m = tok.exec(seg))) {
      const q = /^\d+$/.test(m[1]) ? Number(m[1]) : NUM_WORDS[m[1].toLowerCase()];
      if (!q) continue;
      if (!UNIT.test(seg.slice(m.index + m[0].length))) { qty = q; seg = `${seg.slice(0, m.index)} ${seg.slice(m.index + m[0].length)}`; }
      break;
    }
    const xq = seg.match(/\s(?:x|×)\s*(\d{1,4})\b/i);
    if (xq) { qty = Number(xq[1]); seg = seg.replace(xq[0], ' '); }
    if (price && !price.each && qty > 1) { seg = `${qty} ${seg}`; qty = 1; } // "3 posts LKR 30,000": the price is for all three
    const title = seg.replace(/\b(?:an?)\b/gi, ' ').replace(/\s+/g, ' ').replace(/^[\s,;:'’-]+|[\s,;:@'’-]+$/g, '').trim();
    if (!/[a-z]{2}/i.test(title)) continue;
    out.push({ title: title.charAt(0).toUpperCase() + title.slice(1), qty, price: price ? { amount: price.amount, currency: price.currency } : null });
  }
  return out.slice(0, 30);
}

/**
 * A work piece against the rate card: { ref, item } when exactly one item fits (or several fit
 * with the same price), { options } when several fit with different prices, or {} when none do.
 */
export function cardChoice(title, card) {
  if (!card?.length) return {};
  const found = matchItems(title, card, 6);
  if (!found.length) return {};
  const top = found.filter((f) => f.score === found[0].score);
  const prices = new Set(top.map((f) => f.item.text));
  if (top.length === 1 || prices.size === 1) return { ref: top[0].item.ref, item: top[0].item };
  return { options: top.map((f) => f.item) };
}

/** Rate-card options as the Hub shows them: name, price text, and the amount when it is one fixed price. */
export const optionOf = (it) => ({ ref: it.ref, name: it.name, text: it.text, kind: it.kind, lkr: it.kind === 'fixed' ? it.lkr : null, unit: it.unit || '' });
