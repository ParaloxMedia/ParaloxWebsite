// GET /api/admin/access → main admins (from OWNER_EMAILS) and who else may see billing.
// PUT { billing: [emails] } → sets the billing list. Main admins only.
import { bad, json, needBindings, readJson } from '../../_lib/util.js';
import { emailList, readAccess, saveAccess } from '../../_lib/access.js';

const ownersOnly = (data) => (data.admin?.owner ? null : json({ error: 'Only main admins can change access.' }, 403));

export async function onRequestGet({ env, data }) {
  const no = ownersOnly(data); if (no) return no;
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  return json({ owners: emailList(env.OWNER_EMAILS), configured: !!data.admin.configured, ...(await readAccess(env)) });
}

export async function onRequestPut({ request, env, data }) {
  const no = ownersOnly(data); if (no) return no;
  const miss = needBindings(env, 'DB'); if (miss) return miss;
  const body = await readJson(request);
  if (!body || !Array.isArray(body.billing)) return bad('Expected { billing: [emails] }');
  if (body.billing.length > 50) return bad('Add up to 50 people.');
  const bad1 = body.billing.map((e) => String(e).trim()).filter((e) => e && !emailList(e).length);
  if (bad1.length) return bad(`Not an email address: ${bad1[0]}`);
  const owners = emailList(env.OWNER_EMAILS);
  const access = { billing: emailList(body.billing.join(',')).filter((e) => !owners.includes(e)) };
  await saveAccess(env, access);
  return json({ owners, configured: !!data.admin.configured, ...access });
}
