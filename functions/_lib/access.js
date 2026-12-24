// Who can do what in Paralox Hub.
//
// Env: OWNER_EMAILS  comma-separated main admins. They see everything, including billing,
//                    and choose who else may see billing (Hub → Team access).
// Everyone else who gets past Cloudflare Access sees Hub without billing, unless a main
// admin has added their email to the billing list (settings table, key 'access').
// While OWNER_EMAILS isn't set, every signed-in admin has full access, as before.

const EMAIL_RE = /^[^@\s,]+@[^@\s,]+\.[^@\s,]+$/;
export const emailList = (s) => [...new Set(String(s || '').split(/[,\s;]+/).map((e) => e.trim().toLowerCase()).filter((e) => EMAIL_RE.test(e)))];

export async function readAccess(env) {
  if (!env.DB) return { billing: [] };
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'access'").first();
  try { const v = JSON.parse(row?.value || '{}'); return { billing: emailList((v.billing || []).join(',')) }; } catch { return { billing: [] }; }
}

export async function saveAccess(env, access) {
  await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('access', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(access)).run();
}

/** { owner, billing, configured } for a signed-in email. */
export async function permsFor(email, env) {
  const owners = emailList(env.OWNER_EMAILS);
  if (!owners.length) return { owner: true, billing: true, configured: false };
  const owner = owners.includes(email);
  const billing = owner || (await readAccess(env).catch(() => ({ billing: [] }))).billing.includes(email);
  return { owner, billing, configured: true };
}
