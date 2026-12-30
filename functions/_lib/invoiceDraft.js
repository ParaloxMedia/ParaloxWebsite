// Create invoice from a sentence: "For Elite, this month's invoice" or "WPP Media, Sunsilk, January:
// 10 posts at 9,000 each". Finds the client and the month, then builds the lines:
//   1. lines the team typed, with the prices they typed;
//   2. otherwise the client's previous invoice repeated for the new month (its own prices);
//   3. a line naming one fixed rate-card item may take that price, flagged to check.
// No price is ever made up. AI (Gemini free tier) only helps read the sentence and word the
// subject; without it the built-in reader below does the same job more simply.
import { cardChoice, clientCandidates, companyPhrase, detectKind, optionOf, readWorkItems } from './workText.js';
import { AI_FALLBACK_TEXT, BillingAiError, ITEM_SCHEMA, PRICE_RULES, STYLE_RULES, askGemini, block, cardLines, clientLines, oneLine, takeTyped, typedAmounts } from './billingAi.js';

export const TERMS_DAYS = { 'Due on receipt': 0, 'Net 7': 7, 'Net 15': 15, 'Net 30': 30 };
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const SHORT = MONTHS.map((m) => m.slice(0, 3));
const round2 = (n) => Math.round(n * 100) / 100;

export const todayColombo = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
export const addDays = (d, n) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const shiftMonth = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** 2027-01 → "January 2027". */
export const monthLabel = (ym) => { const [y, m] = ym.split('-').map(Number); return `${cap(MONTHS[m - 1])} ${y}`; };
const YM_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

/** The month a sentence means, as YYYY-MM, or null: this/next/last month, "January", "Jan 2027". */
export function readMonth(text, today = todayColombo()) {
  const s = String(text || '').toLowerCase();
  const now = today.slice(0, 7);
  if (/\b(this|current)\s+month\b/.test(s)) return now;
  if (/\bnext\s+month\b/.test(s)) return shiftMonth(now, 1);
  if (/\b(last|previous|past)\s+month\b/.test(s)) return shiftMonth(now, -1);
  const m = s.match(new RegExp(`\\b(${MONTHS.join('|')}|${SHORT.filter((x) => x !== 'may').join('|')})\\b\\.?(?:\\s*,?\\s*(\\d{4}))?`));
  if (!m) return null;
  const idx = MONTHS.findIndex((x) => x === m[1] || x.slice(0, 3) === m[1]);
  let year = m[2] ? Number(m[2]) : Number(today.slice(0, 4));
  // "January" typed in late December means the coming January; "December" typed in January, the one just gone.
  if (!m[2]) { const cur = Number(today.slice(5, 7)) - 1; if (idx - cur > 6) year--; else if (cur - idx > 6) year++; }
  return `${year}-${String(idx + 1).padStart(2, '0')}`;
}

const norm = (s) => ` ${String(s || '').toLowerCase().replace(/\(pvt\)|\b(pvt|private|ltd|limited|plc|inc|llc|company)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim()} `;

/** The one client the sentence names (company or contact, as whole words), or null when none or several. */
export function findClientInText(text, clients = []) {
  const t = norm(text);
  const hits = [];
  for (const c of clients) {
    for (const name of [c.company, c.name]) {
      const n = norm(name);
      if (n.trim().length >= 3 && t.includes(n)) { hits.push({ c, len: n.length }); break; }
    }
  }
  if (!hits.length) return null;
  hits.sort((a, b) => b.len - a.len);
  // "Elite" and "Elite Holdings" both match "Elite Holdings": the longer name wins; two different
  // names of the same length are ambiguous.
  if (hits[1] && hits[1].len === hits[0].len && hits[1].c.id !== hits[0].c.id) return null;
  return hits[0].c;
}

/** Month names in the previous invoice's text, moved to the new month: "December 2026" → "January 2027". */
export function moveMonth(s, fromYm, toYm) {
  if (!s || !fromYm || !toYm || fromYm === toYm) return s || '';
  const [fy, fm] = fromYm.split('-').map(Number), [ty, tm] = toYm.split('-').map(Number);
  const full = new RegExp(`\\b${MONTHS[fm - 1]}(\\s*,?\\s*)${fy}\\b`, 'gi');
  const short = new RegExp(`\\b${SHORT[fm - 1]}\\.?(\\s*,?\\s*|-)(${fy}|${String(fy).slice(2)})\\b`, 'gi');
  const keepCase = (orig, word) => (orig === orig.toUpperCase() ? word.toUpperCase() : cap(word));
  return s
    .replace(full, (m0, sep) => `${keepCase(m0.slice(0, MONTHS[fm - 1].length), MONTHS[tm - 1])}${sep}${ty}`)
    .replace(short, (m0, sep, yr) => `${keepCase(m0.slice(0, 3), SHORT[tm - 1])}${sep}${yr.length === 2 ? String(ty).slice(2) : ty}`);
}

// Lines before a discount or an advance (a proforma read from its PDF, or the final invoice after
// one) are not the price to bill again, so they aren't repeated.
const linesMatch = (doc, amount) => !doc.discount && !doc.advance && (!doc.fromPdf || Math.abs(doc.items.reduce((t, it) => t + it.qty * it.rate, 0) - Number(amount)) < 0.01);
const docOf = (r) => { try { const d = JSON.parse(r.data || '{}'); return { doc: d.doc && Array.isArray(d.doc.items) && d.doc.items.length && linesMatch(d.doc, r.amount) ? d.doc : null, brand: d.brand || '', po: d.po || '' }; } catch { return { doc: null, brand: '', po: '' }; } };

/** The period a previous invoice was for, as YYYY-MM. */
function periodOf(inv, doc) {
  const fromText = readMonth(doc?.period || '', inv.issue_date || todayColombo());
  if (doc?.period && fromText) return fromText;
  return (inv.issue_date || '').slice(0, 7) || null;
}

/**
 * The reviewable invoice draft.
 *   intent: { clientId, period (YYYY-MM|''), brand, po, subject, currency, note, items: [{ title, details, qty, price, priceCurrency, cardRef }] }
 *   invoices: that client's invoices (rows), newest first
 */
export function buildInvoiceDraft({ text, intent, clients = [], invoices = [], cardItems = null, cardTerms = [], defaultNote = '', today = todayColombo(), via = 'rules' }) {
  const client = clients.find((c) => c.id === intent.clientId) || null;
  const period = YM_RE.test(intent.period || '') ? intent.period : (readMonth(text, today) || today.slice(0, 7));
  const label = monthLabel(period);
  const brand = oneLine(intent.brand, 120);
  const warnings = [];
  const mine = client ? invoices.filter((r) => r.client_id === client.id && r.status !== 'void') : [];
  const withDoc = mine.map((r) => ({ r, ...docOf(r) }));
  const sameBrand = brand ? withDoc.filter((x) => x.brand.toLowerCase() === brand.toLowerCase()) : withDoc;
  // With a brand named, only that brand's invoices are repeated, never another brand's.
  const prev = sameBrand.find((x) => x.doc) || sameBrand[0] || null;
  const card = Array.isArray(cardItems) && cardItems.length ? cardItems : null;
  const pool = typedAmounts(text);
  let currency = intent.currency === 'USD' || intent.currency === 'LKR' ? intent.currency : null;
  let dropped = 0;

  // 1. Lines the team typed.
  let items = (Array.isArray(intent.items) ? intent.items : []).slice(0, 30).map((it) => {
    const title = oneLine(it?.title, 200);
    if (!title) return null;
    const q = Number(it?.qty);
    const qty = Number.isFinite(q) && q > 0 && q <= 1e6 ? round2(q) : 1;
    const line = { title, details: block(it?.details, 1500), qty, rate: '', source: null, note: '', options: [] };
    if (Number(it?.price) > 0) {
      if (takeTyped(pool, it.price)) {
        const cur = ['LKR', 'USD'].includes(it.priceCurrency) ? it.priceCurrency : null;
        if (cur && currency && cur !== currency) { line.note = `Typed as ${cur} ${Number(it.price).toLocaleString('en-US')}, but this invoice is in ${currency}: nothing is converted.`; return line; }
        if (cur) currency ||= cur;
        line.rate = round2(Number(it.price)); line.source = 'typed'; line.note = 'Price as typed.';
        if (qty > 1) line.note += ` × ${qty}: check it is per item.`;
        return line;
      }
      dropped++;
    }
    const ref = card && it?.cardRef ? card.find((c) => c.ref === oneLine(it.cardRef, 80)) : null;
    if (ref && ref.kind === 'fixed' && (currency || 'LKR') === 'LKR') {
      line.rate = ref.lkr; line.source = 'rate_card'; line.note = `From the rate card: ${ref.name}, ${ref.text}. Check it fits.`;
      return line;
    }
    if (ref) { line.note = `Rate card: ${ref.name}, ${ref.text}. Enter the price.`; return line; }
    // Not clearly one item: offer the items that fit, priced only when the team picks one.
    const choice = cardChoice(title, card);
    const opts = choice.options || (choice.item ? [choice.item] : []);
    line.options = opts.slice(0, 5).map(optionOf);
    line.note = opts.length > 1 ? 'Several rate-card items fit: choose one, or enter the price.'
      : opts.length === 1 ? `Rate card suggestion: ${opts[0].name}, ${opts[0].text}. Use it if it fits.`
      : 'No price typed, and nothing on the rate card fits: enter the price.';
    return line;
  }).filter(Boolean);

  // 2. Nothing typed: repeat the previous invoice for the new month.
  let basedOn = null, title = oneLine(intent.subject, 300), terms = '', note = '', po = oneLine(intent.po, 80);
  if (!items.length && prev) {
    const from = periodOf(prev.r, prev.doc);
    basedOn = { id: prev.r.id, number: prev.r.number, period: from ? monthLabel(from) : '' };
    currency ||= prev.r.currency;
    if (prev.doc) {
      items = prev.doc.items.map((it) => ({ title: moveMonth(it.title, from, period), details: moveMonth(it.details || '', from, period), qty: it.qty, rate: it.rate, source: 'previous', note: '' }));
      terms = prev.doc.terms || '';
      note = prev.doc.note || '';
    } else {
      items = [{ title: moveMonth(prev.r.title, from, period) || 'Services', details: '', qty: 1, rate: prev.r.amount, source: 'previous', note: '' }];
    }
    if (!title) title = moveMonth(prev.r.title, from, period);
    if (from === period) warnings.push(`The previous invoice (${prev.r.number}) is already for ${label}: check the month.`);
  }
  if (!items.length && !prev && brand && withDoc.length) warnings.push(`No previous invoice for ${brand} to repeat.`);
  if (!items.length) {
    items = [{ title: '', details: '', qty: 1, rate: '', source: null, note: '' }];
    warnings.push(client ? `No previous invoice for ${client.company || client.name} to repeat, and no lines typed: add the lines.` : 'Add the lines.');
  }
  currency ||= 'LKR';
  if (!title) title = `${items.length === 1 && items[0].title ? items[0].title.replace(new RegExp(`\\s*[-–]\\s*${label}$`, 'i'), '') : 'Services'} - ${label}`;
  if (!terms) terms = 'Net 7';
  const due = terms in TERMS_DAYS ? addDays(today, TERMS_DAYS[terms]) : addDays(today, 7);

  const options = (intent.clientOptions || []).map((id) => clients.find((c) => c.id === id)).filter(Boolean);
  if (!client) warnings.unshift(options.length > 1 ? `Which client? ${options.map((c) => c.company || c.name).join(' or ')}: choose one.` : 'Choose the client: none was clearly named.');
  const already = mine.find((r) => { const { doc } = docOf(r); return doc?.period?.toLowerCase() === label.toLowerCase() && (!brand || docOf(r).brand.toLowerCase() === brand.toLowerCase()); });
  if (already) warnings.push(`${client.company || client.name} already has an invoice for ${label} (${already.number}). Check this isn’t a duplicate.`);
  if (dropped) warnings.push(`The AI suggested ${dropped === 1 ? 'a price' : `${dropped} prices`} you didn’t type, so ${dropped === 1 ? 'it was' : 'they were'} left out.`);
  const unpriced = items.filter((it) => it.title && it.rate === '').length;
  if (unpriced) warnings.push(`${unpriced} line${unpriced === 1 ? '' : 's'} still need${unpriced === 1 ? 's' : ''} a price.`);

  return {
    clientId: client?.id || null,
    title: title.slice(0, 300), brand: brand || (basedOn && prev ? prev.brand : ''), po,
    currency, issueDate: today, dueDate: due,
    doc: { period: label, terms, conditions: basedOn && prev?.doc?.conditions != null ? prev.doc.conditions : (Array.isArray(cardTerms) ? cardTerms.filter(t => typeof t === 'string' && t.trim()).join('\n') : ''), note: note || defaultNote || '', items: items.map((it) => ({ title: it.title, details: it.details, qty: it.qty, rate: it.rate })) },
    lines: items.map((it) => ({ title: it.title, source: it.source, note: it.note, options: it.options || [] })),
    clientOptions: client ? [] : options.map((c) => ({ id: c.id, name: c.company || c.name })),
    suggestKind: detectKind(text) === 'quotation' ? 'quotation' : null,
    basedOn, warnings, via,
  };
}

/** Who the sentence means: { clientId, clientOptions } (the page's client when none is named). */
export function pickClient(text, clients, hint = '') {
  const cc = clientCandidates(text, clients);
  if (cc.exact) return { clientId: cc.exact.id, clientOptions: [] };
  if (cc.clients.length === 1) return { clientId: cc.clients[0].id, clientOptions: [] };
  if (cc.clients.length > 1) return { clientId: '', clientOptions: cc.clients.map((c) => c.id) };
  return { clientId: clients.some((c) => c.id === hint) ? hint : '', clientOptions: [] };
}

/** The built-in reader: client, month and the work described ("three static", "logo LKR 40,000"). */
export function readInvoiceText(text, clients = [], today = todayColombo(), { cardItems = null, clientHint = '' } = {}) {
  const who = pickClient(text, clients, clientHint);
  const names = clients.filter((c) => c.id === who.clientId || who.clientOptions.includes(c.id)).flatMap((c) => [c.company, c.name]);
  const items = readWorkItems(text, { clientNames: [...names, companyPhrase(text)] }).map((it) => {
    const ch = cardChoice(it.title, cardItems);
    return { title: ch.item && !it.price ? ch.item.name : it.title, details: '', qty: it.qty, price: it.price?.amount || 0, priceCurrency: it.price?.currency || 'NONE', cardRef: ch.item && !it.price ? ch.item.ref : '' };
  });
  const cur = /\b(usd|us\$)|\$\s?\d/i.test(text) ? 'USD' : '';
  return { ...who, period: readMonth(text, today) || '', brand: '', po: '', subject: '', currency: cur, note: '', items };
}

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    clientId: { type: 'STRING', description: 'The id of the client from the list, or empty if not clearly named' },
    period: { type: 'STRING', description: 'The month billed as YYYY-MM, worked out from today’s date; empty if not said' },
    brand: { type: 'STRING', description: 'For agencies: the end brand, only if named' },
    po: { type: 'STRING', description: 'PO number, only if typed' },
    subject: { type: 'STRING', description: 'Professional invoice subtitle, e.g. "Monthly Retainer - January 2027". Empty when repeating the previous invoice and nothing new is described' },
    currency: { type: 'STRING', enum: ['LKR', 'USD', 'NONE'] },
    items: { type: 'ARRAY', items: ITEM_SCHEMA, description: 'Only lines the person described. Empty when they just want the usual monthly invoice' },
  },
  required: ['clientId', 'period', 'brand', 'po', 'subject', 'currency', 'items'],
};

const SYSTEM = `You prepare invoice drafts for Paralox Media, a creative and technology agency in Colombo, Sri Lanka. Many clients are agencies billed for their brands.
From the team's short instruction, work out which client, which month, and any work they described.
- clientId: only when the client clearly is one in the list; never guess between two. "This client" means the client the page was opened from, when given.
- Agency shorthand: "static" or "statics" is a static social media post; "reel" a short vertical video; "carousel" a multi-image post. Use the team's quantity ("three static" is qty 3).
- cardRef: only when exactly one rate-card item clearly fits; if several could (e.g. a reel edit or a full production), leave it empty.
- period: "this month" is today's month; "last month" the one before; a month name means the nearest such month.
- items: only the work the person described. If they just ask for the client's monthly invoice ("for Elite, this month's invoice"), return no items: the Hub repeats the client's previous invoice.
${PRICE_RULES}
${STYLE_RULES}`;

/** The invoice draft: AI reads the sentence when it's on; the built-in reader otherwise or on failure. */
export async function draftInvoice(env, text, { clients = [], loadInvoices, cardItems = null, cardTerms = [], defaultNote = '', today = todayColombo(), clientHint = '' } = {}, opts = {}) {
  let intent, via = 'rules', aiNote = '';
  const hint = clients.find((c) => c.id === clientHint);
  try {
    const prompt = [
      `Today: ${today}`,
      hint ? `Opened from client: ${hint.id} | ${oneLine(hint.company || hint.name, 120)}` : '',
      `Client list (id | company | contact):\n${clientLines(clients)}`,
      cardItems?.length ? `Rate card items (ref | name | section), without prices:\n${cardLines(cardItems)}` : '',
      `The team's instruction:\n"""\n${String(text).slice(0, 3000)}\n"""`,
    ].filter(Boolean).join('\n\n');
    const out = await askGemini(env, { system: SYSTEM, prompt, schema: SCHEMA, maxTokens: 3072 }, opts);
    const who = clients.some((c) => c.id === out.clientId) ? { clientId: out.clientId, clientOptions: [] } : pickClient(text, clients, clientHint);
    intent = { ...out, ...who };
    via = 'ai';
  } catch (e) {
    if (!(e instanceof BillingAiError)) throw e;
    aiNote = AI_FALLBACK_TEXT[e.reason] || '';
    intent = readInvoiceText(text, clients, today, { cardItems, clientHint });
  }
  const invoices = intent.clientId && loadInvoices ? await loadInvoices(intent.clientId) : [];
  return { ...buildInvoiceDraft({ text, intent, clients, invoices, cardItems, cardTerms, defaultNote, today, via }), ...(aiNote ? { aiNote } : {}) };
}
