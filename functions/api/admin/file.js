// GET /api/admin/file?key=applications/<id>/<name>[&inline=1] → a private application file (CV or work sample).
import { bad, needBindings } from '../../_lib/util.js';

export async function onRequestGet({ request, env }) {
  const miss = needBindings(env, 'FILES'); if (miss) return miss;
  const p = new URL(request.url).searchParams;
  const key = p.get('key') || '';
  if (!/^applications\/[\w-]+\/[\w.\- ]+$/.test(key)) return bad('Unknown file', 404);
  const obj = await env.FILES.get(key);
  if (!obj) return bad('File not found', 404);
  const name = key.split('/').pop();
  const type = obj.httpMetadata?.contentType || 'application/octet-stream';
  // Only PDFs open in the browser; everything else downloads.
  const inline = p.get('inline') === '1' && type === 'application/pdf';
  return new Response(obj.body, {
    headers: {
      'Content-Type': type,
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${name}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
