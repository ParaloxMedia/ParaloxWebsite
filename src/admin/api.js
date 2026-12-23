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

export const upload = (file) => {
  const form = new FormData();
  form.append('file', file);
  return api('upload', { method: 'POST', form });
};

export const fileUrl = (key, inline) => `/api/admin/file?key=${encodeURIComponent(key)}${inline ? '&inline=1' : ''}`;
