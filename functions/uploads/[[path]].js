// Public files uploaded in the CMS, at /uploads/<year>/<name>: images from D1, or
// anything from R2 when a FILES bucket is bound. Application files are never here.
const HEADERS = { 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' };

export async function onRequestGet(context) {
  const { env, params, request } = context;
  const path = (params.path || []).join('/');
  if (!path || path.includes('..')) return new Response('Not found', { status: 404 });

  // Uploads never change, so the edge keeps each one after the first request.
  const cache = caches.default;
  const hit = await cache.match(request);
  if (hit) return hit;

  let res = null;
  if (env.FILES) res = await fromR2(env, `uploads/${path}`, request);
  if (!res && env.DB) {
    const row = await env.DB.prepare('SELECT type, data FROM images WHERE key = ?').bind(path).first();
    if (row) {
      const body = row.data instanceof ArrayBuffer ? row.data : new Uint8Array(row.data);
      res = new Response(body, { headers: { ...HEADERS, 'Content-Type': row.type } });
    }
  }
  if (!res) return new Response('Not found', { status: 404 });
  if (res.status === 200) context.waitUntil(cache.put(request, res.clone()));
  return res;
}

async function fromR2(env, key, request) {
  const range = request.headers.get('Range');
  const obj = await env.FILES.get(key, range ? { range: request.headers } : undefined);
  if (!obj) return null;
  const headers = new Headers(HEADERS);
  obj.writeHttpMetadata(headers);
  headers.set('ETag', obj.httpEtag);
  headers.set('Accept-Ranges', 'bytes');
  if (headers.get('Content-Type') === 'image/svg+xml') headers.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
  if (range && obj.range) {
    const { offset = 0, length = obj.size - offset } = obj.range;
    headers.set('Content-Range', `bytes ${offset}-${offset + length - 1}/${obj.size}`);
    headers.set('Content-Length', String(length));
    return new Response(obj.body, { status: 206, headers });
  }
  headers.set('Content-Length', String(obj.size));
  return new Response(obj.body, { headers });
}
