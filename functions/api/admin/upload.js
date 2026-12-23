// POST multipart { file } → stores an image and returns its public /uploads/ URL.
// Images go to D1 (free; the admin page shrinks them first). With an R2 bucket bound
// as FILES, files go there instead, and videos and PDFs are accepted too.
import { bad, json, now, safeName } from '../../_lib/util.js';

const R2_TYPES = /^(image\/(jpeg|png|webp|gif|avif|svg\+xml)|video\/(mp4|webm)|application\/pdf)$/;
const D1_TYPES = /^image\/(jpeg|png|webp|gif|avif)$/;
const R2_MAX = 95 * 1024 * 1024; // Cloudflare's request limit is 100 MB
const D1_MAX = 1.5 * 1024 * 1024; // D1 rows max out at 2 MB

export async function onRequestPost({ request, env, data }) {
  if (!env.FILES && !env.DB) return bad('CMS is not connected: missing DB binding. See CMS_SETUP.md.', 503);
  let form;
  try { form = await request.formData(); } catch { return bad('Expected a file upload'); }
  const file = form.get('file');
  if (!file || typeof file === 'string') return bad('No file');
  const rand = [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const key = `${new Date().getUTCFullYear()}/${rand}-${safeName(file.name).toLowerCase()}`;

  if (env.FILES) {
    if (!R2_TYPES.test(file.type)) return bad('Upload a JPG, PNG, WebP, GIF, AVIF, SVG, MP4, WebM or PDF file.');
    if (file.size > R2_MAX) return bad('Files must be under 95 MB.');
    await env.FILES.put(`uploads/${key}`, file.stream(), { httpMetadata: { contentType: file.type, cacheControl: 'public, max-age=31536000, immutable' } });
  } else {
    if (!D1_TYPES.test(file.type)) return bad('Upload a JPG, PNG, WebP, GIF or AVIF image. Videos: paste their address instead.');
    if (file.size > D1_MAX) return bad('That image is too large (max 1.5 MB). Try a smaller one.');
    await env.DB.prepare('INSERT INTO images (key, type, size, data, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(key, file.type, file.size, await file.arrayBuffer(), now(), data.admin?.email || null).run();
  }
  return json({ ok: true, url: `/uploads/${key}`, type: file.type, size: file.size });
}
