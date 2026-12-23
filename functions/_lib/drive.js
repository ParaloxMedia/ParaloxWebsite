// Applications kept in Google Drive by the careers Apps Script (google-apps-script/Code.gs).
// When APPS_SCRIPT_URL and APPS_SCRIPT_ADMIN_KEY are set, the CMS lists them from Drive
// and saves status and notes there, instead of using D1.
export const driveOn = (env) => !!(env.APPS_SCRIPT_URL && env.APPS_SCRIPT_ADMIN_KEY);

export async function drive(env, body) {
  const res = await fetch(env.APPS_SCRIPT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...body, key: env.APPS_SCRIPT_ADMIN_KEY }),
    redirect: 'follow',
  });
  const out = await res.json().catch(() => null);
  if (!out) throw new Error('Google Drive did not answer. Check the Apps Script deployment.');
  if (!out.ok) throw new Error(out.error === 'Not allowed' ? 'The Apps Script refused the CMS key: check ADMIN_KEY matches APPS_SCRIPT_ADMIN_KEY.' : out.error || 'Google Drive request failed');
  return out;
}
