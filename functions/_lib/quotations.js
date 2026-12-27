// Quotations (Paralox Hub → Quotations, billing access only).
//
// A typed instruction such as
//   Quotation for Acme Holdings (Ravi Perera), ravi@acme.example
//   - Company website
//   - 3 x social media post design @ LKR 8,000
//   - Logo design LKR 40,000
//   valid 14 days
// becomes a draft: company, contact, lines with quantities and any prices that were typed.
// Lines without a typed price are checked against the private rate card (rateCard.js). A price
// is filled in only when it was typed, or when the card gives one fixed LKR amount for that item.
// Ranges, "from" prices, "request a quote" and anything unmatched stay empty with a note, for a
// person to decide. Nothing here invents a price, and nothing is sent: the draft is reviewed and
// saved in the Hub, then printed or shared by the team themselves.
import { bad } from './util.js';
import { matchItems } from './rateCard.js';

export const QUOTE_STATUSES = ['draft', 'sent', 'accepted', 'declined', 'expired'];
export const QUOTE_CURRENCIES = ['LKR', 'USD'];
export const QUOTE_ID_RE = /^QUO[A-Z0-9]{6,20}$/;
export const DEFAULT_VALID_DAYS = 14;
const MAX_ITEMS = 50;

const rand = (n, abc) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => abc[b % abc.length]).join('');
export const newQuoteId = () => `QUO${rand(11, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789')}`;

const round2 = (n) => Math.round(n * 100) / 100;
const str = (v, max) => String(v ?? '').trim().slice(0, max);
const oneLine = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const isDate = (d) => DATE_RE.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
export const addDays = (d, n) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

/* ---------- Reading the typed instruction ---------- */

const MULT = { k: 1e3, thousand: 1e3, lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, m: 1e6, mn: 1e6, million: 1e6 };
const CUR = (s) => (/^(usd|us\$|\$)$/i.test(s) ? 'USD' : /^(lkr|rs\.?|rs|රු)$/i.test(s) ? 'LKR' : null);
const NUM = '(\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?)';
const MUL = '(?:\\s*(k|thousand|lakhs?|lacs?|mn|million|m)\\b)?';
// "LKR 40,000", "Rs. 40k", "$500", "USD 1.2k", "40,000 LKR", "@ 8000", "at 8000 each", "price: 25000"
const PRICE_RES = [
  new RegExp(`(?:^|[\\s(@:,-])(lkr|rs\\.?|usd|us\\$|\\$|රු)\\s*${NUM}${MUL}`, 'i'),
  new RegExp(`${NUM}${MUL}\\s*(lkr|usd|rupees)\\b`, 'i'),
  new RegExp(`(?:@|\\bat\\b|\\bprice\\s*:?|\\brate\\s*:?|\\bcost\\s*:?|\\bbudget\\s*:?)\\s*${NUM}${MUL}`, 'i'),
];
const toAmount = (n, m) => round2(Number(String(n).replace(/,/g, '')) * (m ? MULT[m.toLowerCase()] || 1 : 1));

/** A typed price in one line: { amount, currency|null, each, text } or null. */
export function readPrice(line) {
  for (let i = 0; i < PRICE_RES.length; i++) {
    const m = line.match(PRICE_RES[i]);
    if (!m) continue;
    let amount, currency = null;
    if (i === 0) { currency = CUR(m[1]); amount = toAmount(m[2], m[3]); }
    else if (i === 1) { currency = /usd/i.test(m[3]) ? 'USD' : 'LKR'; amount = toAmount(m[1], m[2]); }
    else amount = toAmount(m[1], m[2]);
    if (!(amount > 0) || amount > 1e9) continue;
    const after = line.slice(m.index + m[0].length);
    const each = /^\s*(each|per\b|\/|a piece|apiece)/i.test(after) || /(@|\bat\b)/.test(m[0]);
    return { amount, currency, each, text: m[0].trim() };
  }
  return null;
}

const BULLET = /^\s*(?:[-*•·–]|\d{1,2}[.)])\s+/;
const HEAD = /^\s*(?:(?:prepare\s+(?:a\s+)?)?quot(?:e|ation)\s+for|quotation\s*:|client\s*:|company\s*:|customer\s*:|for\s*:)\s*(.+)$/i;
const LIST_HEAD = /^\s*(?:items?|requirements?|needs?|services?|scope|they\s+need|requested|request)\s*:\s*(.*)$/i;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE_RE = /(?:\+?\d[\d\s-]{7,}\d)/;

/** Company, contact and the rest from a header like "Acme Holdings (Ravi Perera), ravi@x.com". */
function readWho(s) {
  let rest = s.replace(EMAIL_RE, '').replace(PHONE_RE, '');
  let contact = '';
  const paren = rest.match(/\(([^)]{2,80})\)/);
  if (paren) { contact = paren[1].trim(); rest = rest.replace(paren[0], ''); }
  const attn = rest.match(/\b(?:attn|attention|contact)\s*[:-]?\s*([^,;]+)/i);
  if (attn) { contact ||= attn[1].trim(); rest = rest.replace(attn[0], ''); }
  const company = rest.split(/[,;:]| - /)[0].replace(/\s+/g, ' ').trim().replace(/[.:]$/, '');
  return { company, contact };
}

/** One requested line: { title, qty, price } with the quantity and price taken out of the title. */
export function readItem(raw) {
  let s = raw.replace(BULLET, '').trim();
  const price = readPrice(s);
  if (price) s = s.replace(price.text, ' ').replace(/\b(each|per (?:item|piece|unit))\b/i, ' ');
  let qty = 1, explicit = false;
  const x = s.match(/^(\d{1,4})\s*(?:x|×)\s+/i) || s.match(/\s(?:x|×)\s*(\d{1,4})\b/i) || s.match(/\bqty\s*:?\s*(\d{1,4})\b/i);
  if (x) { qty = Number(x[1]); s = s.replace(x[0], ' '); explicit = true; }
  else {
    const lead = s.match(/^(\d{1,4})\s+(?=[a-z])/i);
    // "3 posts LKR 30,000": a price without "each" is the price for the whole line, so the
    // number stays in the wording and the line is 1 × the typed price.
    if (lead && !(price && !price.each)) { qty = Number(lead[1]); s = s.slice(lead[0].length); explicit = true; }
  }
  if (price && !price.each && explicit && !x) qty = 1;
  const title = s.replace(/\s+([,.;:])/g, '$1').replace(/[\s,;:@-]+$/g, '').replace(/^[\s,;:-]+/, '').replace(/\s+/g, ' ').trim();
  return { title: title.slice(0, 200), qty: qty > 0 ? qty : 1, price };
}

/**
 * The typed instruction → { company, contact, email, phone, title, currency, validDays, validUntil, items, notes }.
 * Pure: no rate card, no database.
 */
export function parseInstruction(text) {
  const src = String(text || '').slice(0, 5000).replace(/\r/g, '');
  const lines = src.split('\n').map((l) => l.trim()).filter(Boolean);
  const out = { company: '', contact: '', email: '', phone: '', title: '', currency: null, validDays: null, validUntil: null, items: [], notes: [] };
  const email = src.match(EMAIL_RE); if (email) out.email = email[0];
  const phone = src.match(PHONE_RE); if (phone) out.phone = phone[0].replace(/\s+/g, ' ').trim();
  const itemLines = [];
  let inList = false;
  for (const l of lines) {
    const valid = l.match(/\bvalid(?:ity)?\b(?:\s+for)?\s*:?\s*(\d{1,3})\s*days?\b/i);
    const until = l.match(/\bvalid\s+(?:until|till|to)\s*:?\s*(\d{4}-\d{2}-\d{2})/i);
    if (valid || until) {
      if (valid) out.validDays = Number(valid[1]);
      if (until && isDate(until[1])) out.validUntil = until[1];
      if (!BULLET.test(l)) continue;
    }
    const cur = l.match(/^\s*(?:currency\s*:?\s*|in\s+)(lkr|usd)\b\s*$/i);
    if (cur) { out.currency = cur[1].toUpperCase(); continue; }
    const title = l.match(/^\s*(?:title|subject|project)\s*:\s*(.+)$/i);
    if (title) { out.title = oneLine(title[1], 200); continue; }
    if (/^\s*(?:contact|attn|attention)\s*[:-]/i.test(l) && !BULLET.test(l)) { out.contact ||= l.replace(/^\s*(?:contact|attn|attention)\s*[:-]\s*/i, '').replace(EMAIL_RE, '').replace(PHONE_RE, '').replace(/[,;]\s*$/, '').trim(); continue; }
    if (/^\s*(?:email|phone|mobile|tel)\s*[:-]/i.test(l)) continue;
    const head = !out.company && !BULLET.test(l) && l.match(HEAD);
    if (head) {
      const who = readWho(head[1]);
      out.company = who.company; out.contact ||= who.contact;
      continue;
    }
    const list = l.match(LIST_HEAD);
    if (list) {
      inList = true;
      if (list[1]) itemLines.push(...list[1].split(/\s*[;,]\s*|\s+and\s+/i).filter(Boolean));
      continue;
    }
    if (BULLET.test(l) || inList) { itemLines.push(l); continue; }
    if (/^\s*(?:note|notes)\s*:/i.test(l)) { out.notes.push(l.replace(/^\s*notes?\s*:\s*/i, '')); continue; }
    if (!out.company && out.items.length === 0 && itemLines.length === 0 && lines.indexOf(l) === 0) {
      // A first line with no keyword: "Acme Holdings – website and logo" is the company.
      const who = readWho(l);
      out.company = who.company; out.contact ||= who.contact;
      const tail = l.split(/ [-–] |:/).slice(1).join(' ');
      if (tail) itemLines.push(...tail.split(/\s*[;,]\s*|\s+and\s+/i).filter(Boolean));
      continue;
    }
    itemLines.push(l);
  }
  out.items = itemLines.map(readItem).filter((it) => it.title).slice(0, MAX_ITEMS);
  const typed = [...new Set(out.items.map((it) => it.price?.currency).filter(Boolean))];
  out.currency ||= typed.length === 1 ? typed[0] : 'LKR';
  out.company = oneLine(out.company, 200); out.contact = oneLine(out.contact, 200);
  return out;
}

/* ---------- Draft: the instruction + rate card + known clients ---------- */

const norm = (s) => String(s || '').toLowerCase().replace(/\b(pvt|private|ltd|limited|plc|inc|llc|co|company|\(pvt\))\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** The billing client this company most likely is, or null. */
export function matchClient(company, clients = []) {
  const n = norm(company);
  if (n.length < 3) return null;
  return clients.find((c) => norm(c.company) === n || norm(c.name) === n)
    // Partly the same name: only when the shorter one has at least two words ("Acme Holdings"
    // matches "Acme Holdings Group"; "Acme" alone matches nothing), to avoid the wrong client.
    || clients.find((c) => { const k = norm(c.company); const short = k.length < n.length ? k : n; return short.split(' ').length >= 2 && (k.includes(n) || n.includes(k)); })
    || null;
}

const suggestionOf = (it) => ({ ref: it.ref, name: it.name, context: it.context, text: it.text, kind: it.kind, lkr: it.lkr ?? null, to: it.to ?? null, unit: it.unit || '' });

/**
 * One draft line, priced only from what was typed or from one fixed rate-card amount.
 *   it:    { title, qty, price: { amount, currency|null } | null, details? }
 *   found: rate-card matches, best first ({ item, score })
 */
export function priceLine(it, found, card, currency) {
  const line = { title: it.title, details: it.details || '', qty: it.qty, rate: null, unit: '', source: null, ref: null, note: '', suggestions: found.map((f) => suggestionOf(f.item)) };
  if (it.price) {
    if (it.price.currency && it.price.currency !== currency) {
      line.note = `Typed as ${it.price.currency} ${it.price.amount.toLocaleString('en-US')}, but this quotation is in ${currency}. Enter the ${currency} price: nothing is converted.`;
    } else {
      line.rate = it.price.amount; line.source = 'typed';
      if (found[0]) line.note = `Rate card: ${found[0].item.name}, ${found[0].item.text}.`;
    }
    return line;
  }
  const best = found[0]?.item;
  if (!card) { line.note = 'No price typed, and no rate card is loaded. Enter a price.'; return line; }
  if (!best) { line.note = 'No price typed, and nothing on the rate card matches. Enter a price.'; return line; }
  line.ref = best.ref;
  if (currency !== 'LKR') { line.note = `Rate card: ${best.name}, ${best.text}. The card is in LKR and this is in ${currency}: enter the price.`; return line; }
  const tie = found[1] && found[1].score === found[0].score && found[1].item.text !== best.text;
  if (tie) { line.ref = null; line.note = `Several rate-card options match (${found.filter((x) => x.score === found[0].score).map((x) => `${x.item.name}, ${x.item.text}`).join('; ')}). Choose one or enter a price.`; return line; }
  if (best.kind === 'fixed') {
    line.rate = best.lkr; line.source = 'rate_card'; line.unit = best.unit || '';
    line.note = `From the rate card: ${best.name}, ${best.text}. Check it fits.`;
  } else if (best.kind === 'range') line.note = `Rate card: ${best.name}, ${best.text}. Choose a price in the range.`;
  else if (best.kind === 'from') line.note = `Rate card: ${best.name}, from ${best.text}. Choose the price.`;
  else if (best.kind === 'quote') line.note = `Rate card: ${best.name}, priced on request. Enter a price.`;
  else line.note = `Rate card: ${best.name}, ${best.text}. Enter a price.`;
  return line;
}

/** A plain subject when none was typed: "Logo Design" or "Logo Design and Related Services". */
export function suggestSubject(items) {
  const t = items.map((it) => it.title).filter(Boolean);
  if (!t.length) return '';
  const bare = t[0].replace(/^\d+\s*(?:x|×)?\s*/i, '').slice(0, 120);
  const first = bare.charAt(0).toUpperCase() + bare.slice(1);
  return t.length === 1 ? first : t.length === 2 ? `${first} and ${t[1].slice(0, 80)}` : `${first} and Related Services`;
}

/**
 * A reviewable draft. Each line: { title, details, qty, rate, unit, source, ref, note, suggestions }.
 *   source: 'typed' (price as typed) | 'rate_card' (one fixed card price) | null (no price yet)
 *   note:   why the price is empty or what to check
 */
export function buildDraft(text, { items: cardItems = null, clients = [], today = new Date().toISOString().slice(0, 10) } = {}) {
  const p = parseInstruction(text);
  const client = matchClient(p.company, clients);
  const card = Array.isArray(cardItems) && cardItems.length ? cardItems : null;
  const lines = p.items.map((it) => priceLine(it, card ? matchItems(it.title, card) : [], card, p.currency));
  const issueDate = today;
  let validUntil = p.validUntil && p.validUntil >= issueDate ? p.validUntil : addDays(issueDate, p.validDays && p.validDays <= 365 ? p.validDays : DEFAULT_VALID_DAYS);
  if (!isDate(validUntil)) validUntil = addDays(issueDate, DEFAULT_VALID_DAYS);
  const warnings = [];
  if (!p.company && !client) warnings.push('No company found: add who this quotation is for.');
  if (!lines.length) warnings.push('No requested items found: add the lines.');
  const missing = lines.filter((l) => l.rate === null).length;
  if (missing) warnings.push(`${missing} line${missing === 1 ? '' : 's'} still need${missing === 1 ? 's' : ''} a price.`);
  return {
    clientId: client?.id || null,
    company: p.company || client?.company || client?.name || '',
    contact: p.contact || (client && client.company ? client.name : ''),
    email: p.email || client?.email || '', phone: p.phone || client?.phone || '',
    title: p.title || suggestSubject(lines), currency: p.currency, issueDate, validUntil,
    items: lines, note: p.notes.join('\n').slice(0, 2000), terms: '',
    rateCard: !!card, warnings,
  };
}

/* ---------- Saving ---------- */

/** Checks a quotation from the Hub. → { fields } or { error: Response } */
export function cleanQuote(body, { partial = false } = {}) {
  const f = {};
  const text = { number: 40, company: 200, contact: 200, email: 200, phone: 60, title: 300 };
  for (const [k, max] of Object.entries(text)) if (body[k] !== undefined) f[k] = oneLine(body[k], max);
  for (const [k, col, max] of [['notes', 'notes', 5000], ['instruction', 'instruction', 5000]]) if (body[k] !== undefined) f[col] = str(body[k], max);
  if (body.clientId !== undefined) f.client_id = body.clientId ? oneLine(body.clientId, 80) : null;
  if (body.currency !== undefined) { if (!QUOTE_CURRENCIES.includes(body.currency)) return { error: bad('Currency must be LKR or USD') }; f.currency = body.currency; }
  for (const [k, col] of [['issueDate', 'issue_date'], ['validUntil', 'valid_until']]) {
    if (body[k] === undefined) continue;
    if (body[k] && !isDate(String(body[k]))) return { error: bad('Dates must be real dates (YYYY-MM-DD)') };
    f[col] = body[k] || null;
  }
  if (body.status !== undefined) { if (!QUOTE_STATUSES.includes(body.status)) return { error: bad('Unknown status') }; f.status = body.status; }
  if (body.items !== undefined) {
    if (!Array.isArray(body.items) || !body.items.length) return { error: bad('Add at least one line') };
    if (body.items.length > MAX_ITEMS) return { error: bad(`At most ${MAX_ITEMS} lines`) };
    const items = [];
    for (const it of body.items) {
      const title = oneLine(it?.title, 200);
      if (!title) return { error: bad('Every line needs a description') };
      const qty = Number(it?.qty);
      if (!Number.isFinite(qty) || qty <= 0 || qty > 1e6) return { error: bad(`Quantity for “${title}” must be more than 0`) };
      const blank = it?.rate === null || it?.rate === undefined || it?.rate === '';
      const rate = blank ? null : Number(it.rate);
      if (rate !== null && (!Number.isFinite(rate) || rate < 0 || rate > 1e9)) return { error: bad(`Price for “${title}” must be 0 or more`) };
      items.push({
        title, details: str(it?.details, 1000), qty: round2(qty), rate: rate === null ? null : round2(rate), unit: oneLine(it?.unit, 40),
        source: ['typed', 'rate_card', 'manual'].includes(it?.source) ? it.source : 'manual', ref: it?.ref ? oneLine(it.ref, 80) : null,
      });
    }
    f.items = items;
    f.amount = round2(items.reduce((t, it) => t + (it.rate === null ? 0 : round2(it.qty * it.rate)), 0));
  }
  if (body.note !== undefined) f.note = str(body.note, 2000);
  if (body.terms !== undefined) { const terms = String(body.terms ?? '').trim(); if (terms.length > 20000) return { error: bad('Terms must be at most 20000 characters') }; f.terms = terms; }
  if (f.number === '') return { error: bad('Quotation number is required') };
  if (f.company === '' && !f.client_id) return { error: bad('Add who the quotation is for') };
  if (!partial) {
    if (!f.number) return { error: bad('Quotation number is required') };
    if (!f.company && !f.client_id) return { error: bad('Add who the quotation is for') };
    if (!f.items) return { error: bad('Add at least one line') };
  }
  return { fields: f };
}

/** Rules that need the whole quotation (after merging an edit into the saved one). */
export function checkWhole(q) {
  if (q.issue_date && q.valid_until && q.valid_until < q.issue_date) return '“Valid until” can’t be before the quotation date.';
  if (q.status !== 'draft') {
    const items = dataOf(q).items;
    const open = items.filter((it) => it.rate === null);
    if (open.length) return `Give every line a price before marking it ${q.status}: ${open.map((it) => `“${it.title}”`).join(', ')}.`;
    if (!items.length) return 'Add at least one line.';
  }
  return null;
}

export function dataOf(r) {
  try { const d = JSON.parse(r.data || '{}'); return { items: Array.isArray(d.items) ? d.items : [], note: d.note || '', terms: d.terms || '' }; } catch { return { items: [], note: '', terms: '' }; }
}

/** Expired = past "valid until" and never accepted or declined (shown, not stored). */
export const isExpired = (r, today = new Date().toISOString().slice(0, 10)) => r.status === 'expired' || ((r.status === 'sent' || r.status === 'draft') && !!r.valid_until && r.valid_until < today);

/** For the Hub (billing access): everything, including the instruction and private note. */
export const shapeQuote = (r) => ({
  id: r.id, token: r.token, createdAt: r.created_at, createdBy: r.created_by, updatedAt: r.updated_at, updatedBy: r.updated_by,
  number: r.number, clientId: r.client_id, company: r.company, contact: r.contact, email: r.email, phone: r.phone, title: r.title,
  currency: r.currency, amount: r.amount, issueDate: r.issue_date, validUntil: r.valid_until, status: r.status, sentAt: r.sent_at,
  expired: isExpired(r), ...dataOf(r), instruction: r.instruction, notes: r.notes,
});

/** For the client's link: no instruction, no private note, no rate-card references, no email or phone. */
export const publicQuote = (r) => {
  const d = dataOf(r);
  return {
    number: r.number, company: r.company, contact: r.contact, title: r.title, currency: r.currency, amount: r.amount,
    issueDate: r.issue_date, validUntil: r.valid_until, status: isExpired(r) && r.status !== 'accepted' && r.status !== 'declined' ? 'expired' : r.status,
    items: d.items.map((it) => ({ title: it.title, details: it.details, qty: it.qty, rate: it.rate, unit: it.unit })), note: d.note, terms: d.terms,
  };
};

/** The next number in the Q-YYYY-NNN series for this year. */
export function nextQuoteNumber(numbers, year = new Date().getUTCFullYear()) {
  const prefix = `Q-${year}-`;
  let max = 0;
  for (const n of numbers) if (String(n).startsWith(prefix)) { const k = Number(String(n).slice(prefix.length)); if (Number.isInteger(k) && k > max) max = k; }
  return `${prefix}${String(max + 1).padStart(3, '0')}`;
}
