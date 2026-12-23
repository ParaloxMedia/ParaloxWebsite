// Public files uploaded in the CMS (images, videos), served from R2 at /uploads/...
// Application files live under applications/ and are never reachable here.
export async function onRequestGet({ env, params, request }) {
  if (!env.FILES) return new Response('Not found', { status: 404 });
  const key = `uploads/${(params.path || []).join('/')}`;
  if (key.includes('..')) return new Response('Not found', { status: 404 });
  const range = request.headers.get('Range');
  const obj = await env.FILES.get(key, range ? { range: request.headers } : undefined);
  if (!obj) return new Response('Not found', { status: 404 });
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set('ETag', obj.httpEtag);
  headers.set('Accept-Ranges', 'bytes');
  headers.set('X-Content-Type-Options', 'nosniff');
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
