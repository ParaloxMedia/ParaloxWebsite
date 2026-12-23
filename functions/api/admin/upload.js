// POST multipart { file } → stores an image, video or PDF in R2 and returns its public /uploads/ URL.
import { bad, json, needBindings, safeName } from '../../_lib/util.js';

const TYPES = /^(image\/(jpeg|png|webp|gif|avif|svg\+xml)|video\/(mp4|webm)|application\/pdf)$/;
const MAX = 95 * 1024 * 1024; // Cloudflare's request limit is 100 MB

export async function onRequestPost({ request, env }) {
  const miss = needBindings(env, 'FILES'); if (miss) return miss;
  let form;
  try { form = await request.formData(); } catch { return bad('Expected a file upload'); }
  const file = form.get('file');
  if (!file || typeof file === 'string') return bad('No file');
  if (!TYPES.test(file.type)) return bad('Upload a JPG, PNG, WebP, GIF, AVIF, SVG, MP4, WebM or PDF file.');
  if (file.size > MAX) return bad('Files must be under 95 MB.');
  const rand = [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const key = `uploads/${new Date().getUTCFullYear()}/${rand}-${safeName(file.name).toLowerCase()}`;
  await env.FILES.put(key, file.stream(), { httpMetadata: { contentType: file.type, cacheControl: 'public, max-age=31536000, immutable' } });
  return json({ ok: true, url: `/${key}`, type: file.type, size: file.size });
}
