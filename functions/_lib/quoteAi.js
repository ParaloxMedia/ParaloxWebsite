// Create quotation with AI: the AI reads the request and writes a professional subject and lines;
// prices are then checked here exactly like the built-in reader (priceLine): typed, or one fixed
// rate-card amount, never invented. Falls back to the built-in reader when the AI is off or fails.
import { matchItems } from './rateCard.js';
import { DEFAULT_VALID_DAYS, addDays, buildDraft, matchClient, priceLine, suggestSubject } from './quotations.js';
import { AI_FALLBACK_TEXT, BillingAiError, ITEM_SCHEMA, PRICE_RULES, STYLE_RULES, askGemini, block, cardLines, clientLines, oneLine, takeTyped, typedAmounts } from './billingAi.js';

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    clientId: { type: 'STRING', description: 'The id of the existing client this is for, from the list, or empty' },
    company: { type: 'STRING', description: 'The company the quotation is for, as the person wrote it or as in the client list' },
    contact: { type: 'STRING', description: 'Contact person, only if named' },
    brand: { type: 'STRING', description: 'For agencies: the end brand the work is for, only if named' },
    subject: { type: 'STRING', description: 'A professional quotation subject, under 90 characters' },
    currency: { type: 'STRING', enum: ['LKR', 'USD'] },
    validDays: { type: 'INTEGER', description: 'Validity in days if the person gave one, else 0' },
    terms: { type: 'STRING', description: 'Short payment terms for the quotation, under 120 characters, only from the person or the standard terms' },
    note: { type: 'STRING', description: 'A short, professional note to the client (2 sentences at most), or empty' },
    items: { type: 'ARRAY', items: ITEM_SCHEMA },
  },
  required: ['clientId', 'company', 'contact', 'brand', 'subject', 'currency', 'validDays', 'terms', 'note', 'items'],
};

const SYSTEM = `You prepare quotation drafts for Paralox Media, a creative and technology agency in Colombo, Sri Lanka (AI, engineering, media and growth services). Many clients are agencies buying for their own brands.
From the team's short request, write a professional quotation: who it is for, a subject, and the line items.
- clientId: only when the company clearly is one in the client list; otherwise empty. Never guess between two clients.
- subject: specific and professional, e.g. "Corporate Brand Video Production" or "Social Media Content Production – Sunsilk". No company name unless it is the end brand.
- One line per distinct service the person asked for. Do not add services they did not ask for.
- currency: USD only if the person typed USD or $; otherwise LKR.
- terms: when the person gives none, use "50% advance, balance before final delivery" if the standard terms say so, else empty.
${PRICE_RULES}
${STYLE_RULES}`;

const todayColombo = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);

/** The AI's answer → a draft in the same shape as buildDraft, with every price checked. */
export function shapeAiQuote(out, text, { items: cardItems = null, clients = [], today = todayColombo() } = {}) {
  const card = Array.isArray(cardItems) && cardItems.length ? cardItems : null;
  const pool = typedAmounts(text);
  const currency = out.currency === 'USD' ? 'USD' : 'LKR';
  const client = clients.find((c) => c.id === out.clientId) || matchClient(out.company, clients);
  let dropped = 0;
  const lines = (Array.isArray(out.items) ? out.items : []).slice(0, 50).map((it) => {
    const title = oneLine(it?.title, 200);
    if (!title) return null;
    const q = Number(it?.qty);
    const qty = Number.isFinite(q) && q > 0 && q <= 1e6 ? Math.round(q * 100) / 100 : 1;
    let price = null;
    if (Number(it?.price) > 0) {
      if (takeTyped(pool, it.price)) price = { amount: Math.round(Number(it.price) * 100) / 100, currency: ['LKR', 'USD'].includes(it.priceCurrency) ? it.priceCurrency : null };
      else dropped++;
    }
    const ref = card && it?.cardRef ? card.find((c) => c.ref === oneLine(it.cardRef, 80)) : null;
    const near = card ? matchItems(title, card) : [];
    // A rate-card price is used only when the AI named that item outright; a loose name match is
    // shown as a suggestion but never priced from.
    const line = priceLine({ title, qty, price, details: block(it?.details, 1000) }, ref ? [{ item: ref, score: 1 }] : near, card, currency);
    if (ref) line.suggestions = [ref, ...near.map((f) => f.item).filter((x) => x.ref !== ref.ref)].slice(0, 3).map((x) => ({ ref: x.ref, name: x.name, context: x.context, text: x.text, kind: x.kind, lkr: x.lkr ?? null, to: x.to ?? null, unit: x.unit || '' }));
    if (!ref && line.source === 'rate_card') { line.rate = null; line.source = null; line.note = `Rate card suggestion: ${near[0].item.name}, ${near[0].item.text}. Use it if it fits.`; }
    if (price && qty > 1) line.note = `${line.note ? `${line.note} ` : ''}Price as typed, × ${qty}: check it is per item.`.trim();
    return line;
  }).filter(Boolean);
  const issueDate = today;
  const days = Number(out.validDays);
  const validUntil = addDays(issueDate, Number.isInteger(days) && days > 0 && days <= 365 ? days : DEFAULT_VALID_DAYS);
  const warnings = [];
  const company = oneLine(out.company, 200) || client?.company || client?.name || '';
  if (!company) warnings.push('No company found: add who this quotation is for.');
  if (!lines.length) warnings.push('No requested items found: add the lines.');
  if (dropped) warnings.push(`The AI suggested ${dropped === 1 ? 'a price' : `${dropped} prices`} you didn’t type, so ${dropped === 1 ? 'it was' : 'they were'} left out.`);
  const missing = lines.filter((l) => l.rate === null).length;
  if (missing) warnings.push(`${missing} line${missing === 1 ? '' : 's'} still need${missing === 1 ? 's' : ''} a price.`);
  const brand = oneLine(out.brand, 120);
  let subject = oneLine(out.subject, 200) || suggestSubject(lines);
  if (brand && !subject.toLowerCase().includes(brand.toLowerCase()) && subject.length + brand.length < 190) subject = `${subject} – ${brand}`;
  return {
    clientId: client?.id || null,
    company,
    contact: oneLine(out.contact, 200) || (client && client.company ? client.name : ''),
    email: client?.email || '', phone: client?.phone || '',
    title: subject, currency, issueDate, validUntil,
    items: lines, note: block(out.note, 600), terms: oneLine(out.terms, 200),
    rateCard: !!card, warnings, via: 'ai',
  };
}

/**
 * A quotation draft from the typed request: with AI when it is on, otherwise (or when it fails)
 * with the built-in reader. Returns the draft; draft.via is 'ai' or 'rules', and draft.aiNote
 * explains a fallback.
 */
export async function draftQuote(env, text, { items = null, terms = [], clients = [], today = todayColombo() } = {}, opts = {}) {
  const rules = () => ({ ...buildDraft(text, { items, clients, today }), via: 'rules' });
  try {
    const prompt = [
      `Today: ${today}`,
      `Client list (id | company | contact):\n${clientLines(clients)}`,
      items?.length ? `Rate card items (ref | name | section), without prices:\n${cardLines(items)}` : 'There is no rate card.',
      terms?.length ? `Standard terms:\n${terms.slice(0, 12).map((t) => `- ${oneLine(t, 200)}`).join('\n')}` : '',
      `The team's request:\n"""\n${String(text).slice(0, 5000)}\n"""`,
    ].filter(Boolean).join('\n\n');
    const out = await askGemini(env, { system: SYSTEM, prompt, schema: SCHEMA }, opts);
    const draft = shapeAiQuote(out, text, { items, clients, today });
    if (!draft.items.length) return { ...rules(), aiNote: AI_FALLBACK_TEXT.bad_output };
    return draft;
  } catch (e) {
    if (!(e instanceof BillingAiError)) throw e;
    return { ...rules(), aiNote: AI_FALLBACK_TEXT[e.reason] || '' };
  }
}
