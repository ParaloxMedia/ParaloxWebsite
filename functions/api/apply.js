// POST /api/apply (multipart) ← the /careers form.
// Saves the application to D1 and the CV / work sample to R2 (private), where the
// CMS shows them. When APPS_SCRIPT_URL is set, the application is also forwarded
// to the Google Apps Script, so the Drive folder and emails keep working.
import { bad, json, needBindings, newId, now, safeName, toBase64 } from '../_lib/util.js';

// Every answer the form sends (see EMPTY in src/pages/Careers.jsx).
const FIELDS = [
  'fullName', 'email', 'phone', 'location', 'workSetup',
  'position', 'experience', 'currentTitle', 'startDate', 'expectedSalary', 'employmentType',
  'portfolioLink', 'linkedinUrl', 'source', 'referral',
  'whyJoin', 'whyFit', 'proudProject', 'aiTools', 'comfortableFeedback', 'ownEquipment', 'additionalInfo',
];
const CV_TYPES = ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
const MAX_CV = 10 * 1024 * 1024;
const MAX_SAMPLE = 25 * 1024 * 1024;

export async function onRequestPost({ request, env, waitUntil }) {
  const miss = needBindings(env, 'DB', 'FILES'); if (miss) return miss;
  let form;
  try { form = await request.formData(); } catch { return bad('Expected a form submission'); }

  // Bots fill every field, including this hidden one.
  if (form.get('company_website')) return json({ ok: true });

  const d = {};
  for (const k of FIELDS) d[k] = String(form.get(k) ?? '').trim().slice(0, 5000);
  if (!d.fullName || !d.email || !d.phone || !d.position) return bad('Please fill in your name, email, phone and the role.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) return bad('Please check your email address.');

  const cv = form.get('cv');
  if (!cv || typeof cv === 'string' || !cv.size) return bad('Please attach your CV.');
  if (!CV_TYPES.includes(cv.type)) return bad('Your CV must be a PDF or Word document.');
  if (cv.size > MAX_CV) return bad('Your CV must be under 10 MB.');
  let sample = form.get('workSamples');
  if (!sample || typeof sample === 'string' || !sample.size) sample = null;
  if (sample && sample.size > MAX_SAMPLE) return bad('The work sample must be under 25 MB. Share larger work as a link.');

  const id = newId();
  const at = now();
  const cvName = safeName(cv.name);
  const cvKey = `applications/${id}/cv-${cvName}`;
  const sampleName = sample ? safeName(sample.name) : null;
  const sampleKey = sample ? `applications/${id}/sample-${sampleName}` : null;

  // Read once: the bytes go to R2 and, optionally, to the Apps Script.
  const cvBuf = await cv.arrayBuffer();
  const sampleBuf = sample ? await sample.arrayBuffer() : null;
  await env.FILES.put(cvKey, cvBuf, { httpMetadata: { contentType: cv.type } });
  if (sample) await env.FILES.put(sampleKey, sampleBuf, { httpMetadata: { contentType: sample.type || 'application/octet-stream' } });

  await env.DB.prepare(
    `INSERT INTO applications (id, created_at, full_name, email, phone, position, status, notes, data, cv_key, cv_name, sample_key, sample_name, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'new', '', ?, ?, ?, ?, ?, ?)`,
  ).bind(id, at, d.fullName, d.email.toLowerCase(), d.phone, d.position, JSON.stringify(d), cvKey, cv.name.slice(0, 200), sampleKey, sample ? sample.name.slice(0, 200) : null, at).run();

  if (env.APPS_SCRIPT_URL) {
    const body = JSON.stringify({
      ...d, submittedAt: at,
      cv: toBase64(cvBuf), cvName: cv.name, cvType: cv.type,
      ...(sample && { workSamples: toBase64(sampleBuf), workSamplesName: sample.name, workSamplesType: sample.type || 'application/octet-stream' }),
    });
    waitUntil(fetch(env.APPS_SCRIPT_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body }).catch(() => {}));
  }

  return json({ ok: true, id });
}
