// /quote/<token>: the app shell for a shared quotation, with private-page headers and a link
// preview naming the quotation, so a link sent on WhatsApp reads "Quotation Q-2026-001 · Acme".
// No amounts in the preview: anyone who sees the chat sees it.
import { TOKEN_RE } from '../_lib/billing.js';

const IMAGE = '/og/invoice.jpg';
// _headers doesn't apply to Functions, so the private-page headers are set here.
const HEADERS = {
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Strict-Transport-Security': 'max-age=300',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'Cache-Control': 'no-store',
};

export async function previewFor(env, token) {
  const generic = { title: 'Your quotation from Paralox Media', description: 'View and download your quotation from Paralox Media.' };
  if (!env.DB || !TOKEN_RE.test(token || '')) return generic;
  try {
    const q = await env.DB.prepare("SELECT number, company, title FROM quotations WHERE token = ? AND status != 'draft'").bind(token).first();
    if (!q) return generic;
    return { title: `Quotation ${q.number}${q.company ? ` · ${q.company}` : ''}`, description: `${q.title ? `${q.title}. ` : ''}From Paralox Media. View and download it any time.` };
  } catch {
    return generic;
  }
}

export async function onRequestGet(context) {
  const { request, env, params } = context;
  const [token] = params.path || [];
  const res = await context.next();
  if (!(res.headers.get('Content-Type') || '').includes('text/html')) return res;

  const url = new URL(request.url);
  const image = `${url.origin}${IMAGE}`;
  const { title, description } = await previewFor(env, token);
  const meta = {
    'og:title': title, 'og:description': description, 'og:url': `${url.origin}${url.pathname}`, 'og:image': image, 'og:image:secure_url': image, 'og:image:alt': title,
    'twitter:title': title, 'twitter:description': description, 'twitter:image': image, description,
  };
  const set = { element(el) { const k = el.getAttribute('property') || el.getAttribute('name'); if (k in meta) el.setAttribute('content', meta[k]); } };

  const out = new HTMLRewriter()
    .on('title', { element(el) { el.setInnerContent(title); } })
    .on('meta[property^="og:"]', set)
    .on('meta[name^="twitter:"]', set)
    .on('meta[name="description"]', set)
    .on('link[rel="canonical"]', { element(el) { el.remove(); } })
    .transform(res);

  const headers = new Headers(out.headers);
  for (const [k, v] of Object.entries(HEADERS)) headers.set(k, v);
  headers.set('Content-Security-Policy', "frame-ancestors 'none'");
  headers.delete('ETag'); headers.delete('Content-Length');
  return new Response(out.body, { status: res.status, headers });
}
