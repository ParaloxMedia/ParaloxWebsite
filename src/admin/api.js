// Small fetch wrapper for the CMS API (functions/api/admin/*).
export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

export async function api(path, { method = 'GET', body, form } = {}) {
  const res = await fetch(`/api/admin/${path}`, {
    method,
    credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: form || (body ? JSON.stringify(body) : undefined),
  });
  const isJson = (res.headers.get('content-type') || '').includes('json');
  const out = isJson ? await res.json().catch(() => ({})) : {};
  if (!res.ok || !isJson) {
    const msg = out.error || (res.status === 404 || !isJson ? 'The CMS API is not deployed here yet.' : `Request failed (${res.status})`);
    throw new ApiError(msg, isJson ? res.status : 404);
  }
  return out;
}

// What the server can store, from /api/admin/me: images (D1 or R2), files (R2: videos too).
export const storage = { images: true, files: false };

// Photos are shrunk in the browser first (WebP, at most 1600 px wide), so uploads stay
// small enough for the free D1 database and pages load fast.
const MAX_W = 1600;
async function shrink(file) {
  if (!/^image\/(jpeg|png|webp|avif)$/.test(file.type)) return file; // GIF/SVG as they are
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return file;
  const scale = Math.min(1, MAX_W / bmp.width);
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * scale), height: Math.round(bmp.height * scale) });
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  for (const q of [0.85, 0.75, 0.6]) {
    const blob = await new Promise((r) => c.toBlob(r, 'image/webp', q));
    if (blob && blob.type === 'image/webp' && blob.size <= 1.4 * 1024 * 1024) {
      return blob.size < file.size || scale < 1 ? new File([blob], file.name.replace(/\.\w+$/, '') + '.webp', { type: 'image/webp' }) : file;
    }
  }
  return file;
}

export const upload = async (file) => {
  const form = new FormData();
  form.append('file', await shrink(file));
  return api('upload', { method: 'POST', form });
};

export const fileUrl = (key, inline) => `/api/admin/file?key=${encodeURIComponent(key)}${inline ? '&inline=1' : ''}`;
