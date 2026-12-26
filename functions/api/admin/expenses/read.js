// POST multipart { file } → the details read from a bill or bank slip (date, amount, payee…),
// for the person to check before saving. Nothing is stored. Needs ANTHROPIC_API_KEY.
import { bad, json, needBindings } from '../../../_lib/util.js';
import { BILL_TYPES_TEXT, billType, isHeif, readRegulars, seesAll } from '../../../_lib/expenses.js';
import { readSlip, readerOn } from '../../../_lib/readSlip.js';
import { BillReadError, assessRead, billReaderOn, readBill } from '../../../_lib/geminiBill.js';

const READ_MAX = 5 * 1024 * 1024; // Claude takes images up to 5 MB; phone photos are made smaller first

export async function onRequestPost({ request, env, data }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  if (!billReaderOn(env) && !readerOn(env)) return bad('Reading bills automatically isn’t switched on yet (see EXPENSES_AI_SETUP.md).', 503);
  let form;
  try { form = await request.formData(); } catch { return bad('Expected a file upload'); }
  const file = form.get('file');
  if (!file || typeof file === 'string') return bad('No file');
  if (file.size > READ_MAX) return bad('That file is too large to read (max 5 MB). Fill in the details yourself.');
  const bytes = await file.arrayBuffer();
  const type = billType(bytes);
  if (!type) return bad(`Upload the bill as a ${BILL_TYPES_TEXT}.`);
  // Salary names and amounts only go to people who may see them.
  const regulars = seesAll(data.admin) ? (await readRegulars(env)).filter((r) => r.active !== false) : [];
  // Gemini (free tier) when switched on; empty fields stay empty for the person to fill in.
  if (billReaderOn(env)) {
    try {
      const r = await readBill(env, bytes, type, regulars);
      return json({ read: { ...r, currency: r.currency || 'LKR', category: r.category || 'other', issues: assessRead(r) } });
    } catch (e) {
      const reason = e instanceof BillReadError ? e.reason : 'error';
      return bad(reason === 'quota' ? 'The free AI limit was reached. Fill in the details yourself, or try again later.' : 'Couldn’t read this file. Fill in the details yourself.', reason === 'quota' ? 429 : 502);
    }
  }
  // Claude reads JPG, PNG, WebP and PDF but not HEIC: the photo is still saved with the expense.
  if (isHeif(type)) return bad('This iPhone photo (HEIC) can’t be read automatically here. Fill in the details yourself; the photo is still saved with the expense.', 415);
  try {
    return json({ read: await readSlip(env, bytes, type, regulars) });
  } catch (e) {
    console.error('readSlip', e?.status || '', e?.message || e);
    return bad('Couldn’t read this file. Fill in the details yourself.', 502);
  }
}
