// POST multipart { file } → the details read from a bill or bank slip (date, amount, payee…),
// for the person to check before saving. Nothing is stored. Needs ANTHROPIC_API_KEY.
import { bad, json, needBindings } from '../../../_lib/util.js';
import { billType, readRegulars, seesAll } from '../../../_lib/expenses.js';
import { readSlip, readerOn } from '../../../_lib/readSlip.js';

const READ_MAX = 5 * 1024 * 1024; // Claude takes images up to 5 MB; phone photos are made smaller first

export async function onRequestPost({ request, env, data }) {
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  if (!readerOn(env)) return bad('Reading bills automatically isn’t switched on yet (ANTHROPIC_API_KEY).', 503);
  let form;
  try { form = await request.formData(); } catch { return bad('Expected a file upload'); }
  const file = form.get('file');
  if (!file || typeof file === 'string') return bad('No file');
  if (file.size > READ_MAX) return bad('That file is too large to read (max 5 MB). Fill in the details yourself.');
  const bytes = await file.arrayBuffer();
  const type = billType(bytes);
  if (!type) return bad('Upload the bill as a PDF, JPG, PNG or WebP.');
  // Salary names and amounts only go to people who may see them.
  const regulars = seesAll(data.admin) ? (await readRegulars(env)).filter((r) => r.active !== false) : [];
  try {
    return json({ read: await readSlip(env, bytes, type, regulars) });
  } catch (e) {
    console.error('readSlip', e?.status || '', e?.message || e);
    return bad('Couldn’t read this file. Fill in the details yourself.', 502);
  }
}
