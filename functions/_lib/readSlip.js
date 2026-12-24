// Reads a bill, bank transfer slip or receipt (photo or PDF) with Claude and returns the
// details Paralox Hub needs for an expense. Needs the Pages secret ANTHROPIC_API_KEY;
// without it the Hub still works, people just type the details in.
import Anthropic from '@anthropic-ai/sdk';
import { EXPENSE_CATEGORIES } from './expenses.js';

export const readerOn = (env) => !!env.ANTHROPIC_API_KEY;

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['kind', 'date', 'amount', 'currency', 'payee', 'title', 'reference', 'category', 'regularId', 'confidence'],
  properties: {
    kind: { type: 'string', enum: ['bank_slip', 'receipt', 'invoice', 'other'] },
    date: { type: 'string', description: 'Payment date as YYYY-MM-DD, or empty if not shown' },
    amount: { type: 'number', description: 'Total amount paid, as a plain number. 0 if not shown' },
    currency: { type: 'string', enum: ['LKR', 'USD'] },
    payee: { type: 'string', description: 'Who was paid: shop, company or the beneficiary name on a transfer' },
    title: { type: 'string', description: 'Short description of what the payment was for, under 80 characters' },
    reference: { type: 'string', description: 'Bank or receipt reference number, or empty' },
    category: { type: 'string', enum: Object.keys(EXPENSE_CATEGORIES) },
    regularId: { type: 'string', description: 'id of the matching monthly payment from the list, or empty' },
    confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
  },
};

const SYSTEM = `You read payment documents for Paralox Media, a creative agency in Colombo, Sri Lanka, and pull out the details for its expense records.
Documents are usually Sri Lankan bank transfer slips or online-banking confirmations (Commercial Bank, Sampath, HNB, BOC, NDB and others), shop receipts, or supplier invoices and subscription bills.
- amount: the total actually paid, without currency symbols or thousands separators. For a transfer, the transferred amount (not the balance or fee).
- currency: LKR unless the document clearly shows US dollars.
- date: the payment or transaction date. Sri Lankan documents usually write dates day first (03/12/2026 is 3 December 2026).
- payee: for a transfer, the beneficiary (account name); for a receipt, the shop or company.
- category, one of: ${Object.entries(EXPENSE_CATEGORIES).map(([k, v]) => `${k} (${v})`).join(', ')}. A transfer to a person that the monthly payments list marks as salary is "salaries".
- regularId: if a monthly payments list is given and this payment clearly matches one entry (same payee, or same purpose and a similar amount), give its id; otherwise an empty string.
- If something isn't on the document, leave the text empty or the amount 0 rather than guessing, and lower the confidence.`;

/**
 * @param {Uint8Array|ArrayBuffer} bytes  the file
 * @param {string} type                    application/pdf, image/jpeg, image/png or image/webp
 * @param {{id:string,name:string,payee?:string,amount?:number,currency?:string,category?:string}[]} regulars
 */
export async function readSlip(env, bytes, type, regulars = []) {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 1, timeout: 45_000 });
  const data = toBase64(bytes);
  const doc = type === 'application/pdf'
    ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } }
    : { type: 'image', source: { type: 'base64', media_type: type, data } };
  const list = regulars.length
    ? `Monthly payments list:\n${regulars.map((r) => `- id ${r.id}: ${r.name}${r.payee ? `, paid to ${r.payee}` : ''}${r.amount ? `, usually ${r.currency || 'LKR'} ${r.amount}` : ''}${r.category ? `, ${r.category}` : ''}`).join('\n')}`
    : 'There is no monthly payments list.';
  const response = await client.beta.messages.create({
    model: 'claude-opus-5-5',
    max_tokens: 2000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    system: SYSTEM,
    messages: [{ role: 'user', content: [doc, { type: 'text', text: `${list}\n\nRead this document.` }] }],
  });
  if (response.stop_reason === 'refusal') throw new Error('The reader could not read this file.');
  const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  let out;
  try { out = JSON.parse(text); } catch { throw new Error('The reader could not read this file.'); }
  // Keep only what's valid.
  const date = /^\d{4}-\d{2}-\d{2}$/.test(out.date || '') && !Number.isNaN(Date.parse(out.date)) ? out.date : '';
  const amount = Number(out.amount) > 0 ? Math.round(Number(out.amount) * 100) / 100 : 0;
  return {
    kind: out.kind || 'other',
    date,
    amount,
    currency: out.currency === 'USD' ? 'USD' : 'LKR',
    vendor: String(out.payee || '').slice(0, 120),
    title: String(out.title || '').slice(0, 200),
    reference: String(out.reference || '').slice(0, 80),
    category: EXPENSE_CATEGORIES[out.category] ? out.category : 'other',
    regularId: regulars.some((r) => r.id === out.regularId) ? out.regularId : '',
    confidence: out.confidence || 'low',
  };
}

function toBase64(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
