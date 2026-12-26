// Bills dropped in one Google Drive folder, fetched through a small Apps Script web app
// (google-apps-script/ExpenseBills.gs) that only sees that folder.
// Switched on when both Pages secrets are set:
//   EXPENSE_DRIVE_URL  the web app URL (https://script.google.com/macros/s/…/exec)
//   EXPENSE_DRIVE_KEY  the same long random key saved as KEY in the script's properties
const URL_RE = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;
export const MAX_LIST = 100;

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
  if (!out.ok) throw new Error(out.error === 'Not allowed' ? 'The Apps Script refused the key: check EXPENSE_DRIVE_KEY.' : 'Google Drive request failed.');
  return out;
}

const ID_RE = /^[\w-]{10,200}$/;
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f/\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

/**
 * Files waiting in the folder and its month subfolders (one level; Processed folders are skipped
 * by the script): [{ id, name, mimeType, size, folder }]. folder is the month subfolder's name,
 * '' for the top folder. Anything odd is dropped.
 */
export async function listDriveBills(env, deps) {
  const out = await driveCall(env, { action: 'list' }, deps);
  return (Array.isArray(out.files) ? out.files : [])
    .filter((f) => ID_RE.test(String(f?.id || '')) && TYPES.includes(f.mimeType))
    .slice(0, MAX_LIST)
    .map((f) => ({ id: f.id, name: clean(f.name, 200) || 'bill', mimeType: f.mimeType, size: Number(f.size) || 0, folder: clean(f.folder, 80) }));
}

/** The file's bytes. */
export async function getDriveBill(env, id, deps) {
  if (!ID_RE.test(String(id))) throw new Error('Bad file id');
  const out = await driveCall(env, { action: 'get', id }, deps);
  if (typeof out.data !== 'string') throw new Error('Google Drive sent no file.');
  const bin = atob(out.data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/** Moves the file into the folder's "Processed" subfolder (best effort). */
export async function markDriveBill(env, id, deps) {
  try { await driveCall(env, { action: 'done', id }, deps); return true; } catch { return false; }
}
