// What each bank statement line probably is, for the team to check and approve. Shared by Paralox Hub
// (src/admin/Statements.jsx) and the server (functions/api/admin/billing/statements/*), and tested.
// Suggestions only: nothing is created until a person approves the month's lines.

/** What a line can become. Money in: an invoice paid, a new paid invoice, or not business income. */
export const DECISIONS = {
  match_invoice: { label: 'Invoice paid', dir: 'in' },
  invoice: { label: 'New invoice (paid)', dir: 'in' },
  expense: { label: 'Expense', dir: 'out' },
  match_expense: { label: 'Already an expense', dir: 'out' },
  transfer: { label: 'Transfer between our accounts', dir: 'both' },
  not_business: { label: 'Not business (loan, owner, personal)', dir: 'both' },
};
export const decisionsFor = (direction) => Object.keys(DECISIONS).filter((k) => DECISIONS[k].dir === 'both' || DECISIONS[k].dir === direction);

const CHARGES = /\b(cefts charges|charges?|fees?|commission|sms alert|stamp duty|service charge)\b/i;
const KEYWORDS = [
  ['salaries', /\b(salary|salaries|payroll|wages?|epf|etf|allowance|bonus)\b/i],
  ['software', /\b(workspace|google one|claude|chat ?gpt|openai|adobe|canva|figma|notion|subscriptions?|aws|cloudflare|github|zoom|microsoft|office 365|apple\.com|icloud|dropbox|capcut|envato|shutterstock|domain|hosting)\b/i],
  ['ads', /\b(meta ads|facebook|fb ads|instagram ads|google ads|tiktok ads|linkedin ads|ad spend|boost)\b/i],
  ['freelancers', /\b(shoot|photography|photographer|videograph\w*|editing|editor|edit|freelanc\w*|graphics?|design(?:er)?|model|talent|voice ?over)\b/i],
  ['production', /\b(equipment|rental|studio|camera|lens|drone|lighting|props?)\b/i],
  ['travel', /\b(uber|pickme|taxi|fuel|petrol|diesel|parking|transport|bus|train|flight|airline|toll)\b/i],
  ['meals', /\b(restaurant|cafe|coffee|food|lunch|dinner|breakfast|kfc|pizza|burger|kitchen|bakery|meals?)\b/i],
  ['internet', /\b(dialog|mobitel|slt|hutch|airtel|internet|broadband|fibre|data)\b/i],
  ['rent', /\b(rent|ceb|electricity|leco|water bill|nwsdb)\b/i],
  ['marketing', /\b(event|printing|print|banner|sponsor\w*|merch\w*)\b/i],
  ['office', /\b(stationery|office supplies|courier)\b/i],
  ['tax', /\b(ird|tax|vat|registrar|roc|gazette)\b/i],
];
const NOT_INCOME = /\b(loan|capital|investment|director|owner|shareholder|refund)\b/i;
const TRANSFER = /\b(petty|top ?up|reload|card payment|own account|transfer to)\b/i;
const STOP = new Set(['mr', 'mrs', 'ms', 'miss', 'dr', 'pvt', 'private', 'ltd', 'limited', 'llc', 'inc', 'co', 'company', 'the', 'and', 'lanka', 'sri', 'from', 'ibft', 'payment', 'advance', 'invoice']);

const words = (s = '') => String(s).toLowerCase().replace(/\(.*$/, (m) => m.replace(/[()]/g, ' ')).split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w));
const titleCase = (s) => s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/\s+/g, ' ').trim();

/**
 * Who and what, from the transaction details. "CEFTS/6056/Sanjeewa/Salary July" → payee "Sanjeewa",
 * memo "Salary July". key is the payee in plain words: rules learned from approvals use it.
 */
export function payeeOf(details = '') {
  const d = String(details).trim();
  let payee = '', memo = d;
  const parts = d.split('/').map((x) => x.trim());
  if (/^(CEFTS|SLIPS|IBFT|CEFT)$/i.test(parts[0]) && parts.length >= 3) {
    const rest = /^\d{3,5}$/.test(parts[1]) ? parts.slice(2) : parts.slice(1);
    payee = rest[0] || '';
    memo = rest.slice(1).join('/').trim();
  } else if (CHARGES.test(d)) {
    payee = 'Bank'; memo = d;
  }
  const key = (words(payee).join(' ') || words(d).join(' ')).slice(0, 80);
  return { payee: payee ? titleCase(payee.replace(/\(.*$/, '')).replace(/\bMr\b\s*/i, '').trim() : '', memo, key };
}

/** SHA-256 of a line's identity: the same line uploaded again (or in an overlapping statement) is known. */
export async function lineId(account, line) {
  const raw = [account.kind, account.tail || '', line.date, line.time || '', line.reference || '', line.direction, line.cents, line.balance ?? ''].join('|');
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const daysBetween = (a, b) => Math.abs(Date.parse(`${String(a).slice(0, 10)}T00:00:00Z`) - Date.parse(`${String(b).slice(0, 10)}T00:00:00Z`)) / 864e5;
const same = (amount, c) => Math.round(Number(amount) * 100) === c;

/** The client a statement line names, by the words of their company or contact name. */
export function clientFromText(clients = [], text = '') {
  const w = new Set(words(text));
  let best = null, bestScore = 0;
  for (const c of clients) {
    const cw = [...new Set([...words(c.company), ...words(c.name)])];
    const hit = cw.filter((x) => w.has(x)).length;
    const score = cw.length ? hit / Math.min(cw.length, 3) : 0;
    if (hit && score > bestScore) { best = c; bestScore = score; }
  }
  return bestScore >= 0.5 ? best : null;
}

/**
 * The suggestion for one line. ctx: { invoices, expenses, clients, rules, taken: Set of record ids
 * already used by an earlier line in this statement or linked before, currency, account: bank | petty }.
 * Returns { decision, sure, why, category, title, vendor, clientId, invoiceId, expenseId, group }.
 */
export function suggestLine(line, ctx = {}) {
  const { invoices = [], expenses = [], clients = [], rules = {}, taken = new Set(), currency = 'LKR' } = ctx;
  const { payee, memo, key } = payeeOf(line.details);
  const text = `${payee} ${memo} ${line.details}`;
  const base = { category: '', title: memo || line.details, vendor: payee, clientId: '', invoiceId: '', expenseId: '', group: '' };
  const rule = key ? rules[`${line.direction}:${key}`] : null;

  // Money into the petty cash card is a top-up from the bank, not income.
  if (ctx.account === 'petty' && line.direction === 'in') return { ...base, decision: 'transfer', sure: true, why: 'Top-up of the petty cash card from the bank' };

  if (line.direction === 'in') {
    // An invoice for this amount: open ones first, then ones already marked paid around this date.
    const named = clientFromText(clients, text);
    const cands = invoices.filter((i) => i.currency === currency && !taken.has(i.id) && i.status !== 'void' && i.status !== 'draft' && i.status !== 'refunded'
      && ((['due', 'checking'].includes(i.status) && same(i.amount, line.cents))
        || (i.status === 'paid' && (same(i.paidAmount ?? i.amount, line.cents) || same(i.amount, line.cents)) && daysBetween(i.paidAt || i.issueDate, line.date) <= 10)));
    const scored = cands.map((i) => ({ i, score: (named && i.clientId === named.id ? 4 : 0) + (rule?.clientId && i.clientId === rule.clientId ? 3 : 0) + (memo.includes(i.number) ? 5 : 0) + (i.status === 'paid' ? 1 : 0) - Math.min(daysBetween(i.issueDate || line.date, line.date), 90) / 90 }))
      .sort((a, b) => b.score - a.score);
    if (scored.length) {
      const top = scored[0];
      // Sure only with more than the amount: the client's name, a learned rule or the invoice number,
      // or the one invoice already marked paid with this amount. An amount alone is always checked.
      const sure = top.score >= 3 || (scored.length === 1 && top.i.status === 'paid');
      const client = clients.find((c) => c.id === top.i.clientId);
      return { ...base, decision: 'match_invoice', invoiceId: top.i.id, clientId: top.i.clientId, sure: !!sure,
        why: `${top.i.status === 'paid' ? 'Already marked paid' : 'Open invoice'} ${top.i.number} for ${client ? client.company || client.name : 'this client'}, same amount${named && named.id === top.i.clientId ? ' and the client’s name' : ''}${scored.length > 1 ? ` (${scored.length} invoices have this amount: check)` : ''}` };
    }
    if (rule && rule.decision !== 'invoice' && rule.decision !== 'match_invoice') return { ...base, decision: rule.decision, category: rule.category || '', title: rule.title || base.title, sure: true, why: `As you decided before for ${payee || key}` };
    if (NOT_INCOME.test(text)) return { ...base, decision: 'not_business', sure: false, why: 'Looks like a loan or capital, not income from a client' };
    const clientId = rule?.clientId || named?.id || '';
    return { ...base, decision: 'invoice', clientId, sure: false, why: clientId ? `No invoice for this amount: a paid invoice can be made for ${(clients.find((c) => c.id === clientId) || {}).company || 'this client'}` : 'No invoice for this amount and no client recognised: choose the client' };
  }

  // Money out. An expense already added for this amount near this date (e.g. from its slip): don't add it twice.
  const exp = expenses.filter((e) => e.currency === currency && !taken.has(e.id) && same(e.amount, line.cents) && daysBetween(e.date, line.date) <= 5)
    .sort((a, b) => daysBetween(a.date, line.date) - daysBetween(b.date, line.date))[0];
  if (exp) return { ...base, decision: 'match_expense', expenseId: exp.id, category: exp.category, sure: true, why: `Already added: ${exp.title || exp.vendor} on ${exp.date}` };
  if (CHARGES.test(line.details) && line.cents <= 500000) return { ...base, decision: 'expense', category: 'fees', title: 'Bank charges', vendor: 'Bank', group: 'fees', sure: true, why: 'Bank charge: added up into one expense for the month' };
  if (rule) return { ...base, decision: rule.decision, category: rule.category || '', title: memo || rule.title || base.title, sure: true, why: `As you decided before for ${payee || key}` };
  if (TRANSFER.test(text)) return { ...base, decision: 'transfer', sure: false, why: 'Looks like money moved to our own card or account' };
  const hit = KEYWORDS.find(([, re]) => re.test(text));
  if (hit) {
    const cat = hit[0];
    const title = cat === 'salaries' ? `${memo || 'Salary'}${payee ? ` – ${payee}` : ''}` : (memo || line.details);
    return { ...base, decision: 'expense', category: cat, title, sure: cat === 'salaries' || cat === 'software', why: `“${(text.match(hit[1]) || [''])[0]}” in the details` };
  }
  return { ...base, decision: 'expense', category: 'other', sure: false, why: /^[\d\s]+$/.test(line.details) ? 'No description on the statement (only a number): say what it was, or Transfer if it went to the petty cash card' : 'Not recognised: choose the category' };
}

/** Suggestions for a whole statement, in order, so one invoice or expense is used by one line only. */
export function suggestAll(lines, ctx) {
  const taken = new Set(ctx.taken || []);
  return lines.map((l) => {
    const s = suggestLine(l, { ...ctx, taken });
    if (s.invoiceId) taken.add(s.invoiceId);
    if (s.expenseId) taken.add(s.expenseId);
    return s;
  });
}
