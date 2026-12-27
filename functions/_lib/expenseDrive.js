// Bills dropped in one Google Drive folder, read through a small Apps Script web app
// (google-apps-script/ExpenseBills.gs) that only sees that folder and only has read-only Drive access.
// The Hub never asks it to change anything in Drive: it copies each bill into its own database.
// Switched on when both Pages secrets are set:
//   EXPENSE_DRIVE_URL  the web app URL (https://script.google.com/macros/s/…/exec)
//   EXPENSE_DRIVE_KEY  the same long random key saved as KEY in the script's properties
const URL_RE = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;
export const MAX_LIST = 100;
export const CURSOR_RE = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z\|[\w-]{10,200}$/;

export const expenseDriveOn = (env) => URL_RE.test(String(env?.EXPENSE_DRIVE_URL || '').trim()) && String(env?.EXPENSE_DRIVE_KEY || '').length >= 24;

export async function driveCall(env, body, { fetchImpl = fetch, timeoutMs = 25000 } = {}) {
  if (!expenseDriveOn(env)) throw new Error('The Google Drive folder isn’t connected.');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res;
  try {
    res = await fetchImpl(String(env.EXPENSE_DRIVE_URL).trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...body, key: env.EXPENSE_DRIVE_KEY }),
      redirect: 'follow',
      signal: ctrl.signal,
    });
  } catch {
    throw new Error('Google Drive did not answer. Try again in a minute.');
  } finally {
    clearTimeout(timer);
  }
  const out = await res.json().catch(() => null);
  if (!out) throw new Error('Google Drive did not answer. Check the Apps Script deployment.');
  if (!out.ok) {
    const msg = out.error === 'Not allowed' ? 'The Apps Script refused the key: check EXPENSE_DRIVE_KEY.'
      : out.error === 'Too many files' ? 'The Drive folder holds more than 5,000 bills. Point the script’s FOLDER_ID at a folder with fewer bills.'
      : 'Google Drive request failed.';
    throw Object.assign(new Error(msg), { code: out.error });
  }
  return out;
}

const ID_RE = /^[\w-]{10,200}$/;
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f/\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/heic-sequence', 'image/heif-sequence']; // HEIC/HEIF: iPhone photos
// Drive often gives an iPhone photo a generic type (uploaded from Windows or the web): those are
// looked at only when the name says HEIC/HEIF. The bytes still decide (billType) once fetched.
const GENERIC = ['', 'application/octet-stream', 'binary/octet-stream', 'application/x-octet-stream'];
const HEIF_NAME = /\.(heic|heif|hif)$/i;
/** Is this Drive file worth fetching? Same rule as the Apps Script's. */
export const driveListable = (mimeType, name = '') => TYPES.includes(mimeType) || (GENERIC.includes(String(mimeType ?? '').toLowerCase()) && HEIF_NAME.test(String(name)));

/**
 * One page of bills in the folder and its month subfolders (one level; Processed folders are
 * skipped by the script), in a fixed order: date created, then id. `after` is the key of the last
 * file already seen ('' = from the start).
 * → { files: [{ id, name, mimeType, size, folder, key }], more }. folder is the month subfolder's
 * name, '' for the top folder. Anything odd is dropped.
 */
export async function listDriveBills(env, after = '', deps) {
  if (after && !CURSOR_RE.test(after)) after = '';
  const out = await driveCall(env, { action: 'list', after }, deps);
  const files = (Array.isArray(out.files) ? out.files : [])
    .filter((f) => ID_RE.test(String(f?.id || '')) && driveListable(f.mimeType, f.name))
    .map((f) => ({ id: f.id, name: clean(f.name, 200) || 'bill', mimeType: f.mimeType || 'application/octet-stream', size: Number(f.size) || 0, folder: clean(f.folder, 80), key: `${String(f.created || '')}|${f.id}` }))
    .filter((f) => CURSOR_RE.test(f.key) && (!after || f.key > after))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .slice(0, MAX_LIST);
  return { files, more: out.more === true };
}

/** The file's bytes. Drive is only read, never changed. */
export async function getDriveBill(env, id, deps) {
  if (!ID_RE.test(String(id))) throw new Error('Bad file id');
  const out = await driveCall(env, { action: 'get', id }, deps);
  if (typeof out.data !== 'string') throw new Error('Google Drive sent no file.');
  const bin = atob(out.data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}
