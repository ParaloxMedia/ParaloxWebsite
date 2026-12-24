// Every /api/admin/* request must come from a signed-in admin (see _lib/auth.js).
import { adminFrom } from '../../_lib/auth.js';
import { permsFor } from '../../_lib/access.js';
import { json } from '../../_lib/util.js';

export async function onRequest(context) {
  const admin = await adminFrom(context.request, context.env);
  if (!admin) return json({ error: 'Not signed in' }, 401);
  // Writes must come from the admin page itself, not another site.
  const m = context.request.method;
  if (m !== 'GET' && m !== 'HEAD') {
    const origin = context.request.headers.get('Origin');
    if (origin && origin !== new URL(context.request.url).origin) return json({ error: 'Bad origin' }, 403);
  }
  context.data.admin = { ...admin, ...(await permsFor(admin.email, context.env)) };
  return context.next();
}
