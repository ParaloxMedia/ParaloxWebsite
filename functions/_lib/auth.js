// Admin sign-in: Cloudflare Access sits in front of /admin and /api/admin and
// signs every request it lets through. We verify that signature here too, so the
// API stays closed even if the Access application is misconfigured or removed.
//
// Env: ACCESS_TEAM_DOMAIN  e.g. paralox.cloudflareaccess.com
//      ACCESS_AUD          the Access application's Audience (AUD) tag
//      ADMIN_EMAILS        optional comma-separated allowlist on top of Access
//      DEV_ADMIN_EMAIL     local development only; honoured on localhost alone

let certs = { at: 0, keys: [] };

const b64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), (c) => c.charCodeAt(0));
const parse = (s) => JSON.parse(new TextDecoder().decode(b64url(s)));

async function keysFor(team) {
  if (Date.now() - certs.at < 10 * 60 * 1000 && certs.keys.length) return certs.keys;
  const res = await fetch(`https://${team}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error('Could not load Access certificates');
  certs = { at: Date.now(), keys: (await res.json()).keys || [] };
  return certs.keys;
}

function tokenFrom(request) {
  const h = request.headers.get('Cf-Access-Jwt-Assertion');
  if (h) return h;
  const m = (request.headers.get('Cookie') || '').match(/(?:^|;\s*)CF_Authorization=([^;]+)/);
  return m ? m[1] : null;
}

/** Returns { email } for a signed-in admin, or null. */
export async function adminFrom(request, env) {
  const host = new URL(request.url).hostname;
  if (env.DEV_ADMIN_EMAIL && (host === 'localhost' || host === '127.0.0.1')) return { email: env.DEV_ADMIN_EMAIL, dev: true };

  const team = (env.ACCESS_TEAM_DOMAIN || '').replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!team || !env.ACCESS_AUD) return null; // not configured: stay closed

  const token = tokenFrom(request);
  if (!token) return null;
  const [h, p, sig] = token.split('.');
  if (!h || !p || !sig) return null;

  try {
    const header = parse(h);
    const payload = parse(p);
    if (header.alg !== 'RS256') return null;
    const jwk = (await keysFor(team)).find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64url(sig), new TextEncoder().encode(`${h}.${p}`));
    if (!ok) return null;

    const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!aud.includes(env.ACCESS_AUD)) return null;
    if (payload.iss !== `https://${team}`) return null;
    const t = Date.now() / 1000;
    if (!payload.exp || payload.exp < t || (payload.nbf && payload.nbf > t + 60)) return null;

    const email = String(payload.email || '').toLowerCase();
    if (!email) return null;
    const allow = (env.ADMIN_EMAILS || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
    if (allow.length && !allow.includes(email)) return null;
    return { email };
  } catch {
    return null;
  }
}
