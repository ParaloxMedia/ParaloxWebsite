// Shared helpers for the CMS Pages Functions.

export const COLLECTIONS = ['works', 'pulse', 'services', 'roles'];
export const STATUSES = ['new', 'shortlisted', 'interview', 'hired', 'rejected'];
export const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,119}$/;

export const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  });

export const bad = (message, status = 400) => json({ error: message }, status);

export const now = () => new Date().toISOString();

/** A random id such as 2026-12-23-k3j9x2a8. */
export const newId = () => {
  const r = crypto.getRandomValues(new Uint8Array(6));
  return `${now().slice(0, 10)}-${[...r].map((b) => b.toString(36).padStart(2, '0')).join('').slice(0, 10)}`;
};

/** A file name safe for storage keys and download headers. */
export const safeName = (name = 'file') =>
  String(name).normalize('NFKD').replace(/[^\w.\- ]+/g, '').replace(/\s+/g, '-').slice(-80) || 'file';

export const readJson = async (request) => {
  try { return await request.json(); } catch { return null; }
};

/** Fails with a clear message when the D1/R2 bindings are not set up yet. */
export function needBindings(env, ...names) {
  const missing = names.filter((n) => !env[n]);
  return missing.length ? bad(`CMS is not connected: missing ${missing.join(', ')} binding. See CMS_SETUP.md.`, 503) : null;
}

/** ArrayBuffer to base64 without blowing the call stack on large files. */
export function toBase64(buf) {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
