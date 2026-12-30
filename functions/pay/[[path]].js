// /pay/<token> and /pay/<token>/invoice/<id>: the app shell, with link-preview tags naming the
// client, so a link shared on WhatsApp reads "Invoice for <company>" instead of the home page.
// No amounts in the preview: anyone who sees the chat sees it.
import { INVOICE_ID_RE, TOKEN_RE } from '../_lib/billing.js';

const IMAGE = '/og/invoice.jpg';
// _headers doesn't apply to Functions, so the /* and /pay/* headers are set here.
const HEADERS = {
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Strict-Transport-Security': 'max-age=300',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'Cache-Control': 'no-store',
};

async function previewFor(env, token, invoiceId) {
  const generic = { title: 'Your invoices from Paralox Media', description: 'View, download and pay your Paralox Media invoices securely by card or bank transfer.' };
  if (!env.DB || !TOKEN_RE.test(token || '')) return generic;
  try {
    const c = await env.DB.prepare('SELECT id, name, company FROM billing_clients WHERE token = ?').bind(token).first();
    if (!c) return generic;
    const who = c.company || c.name;
    if (invoiceId && INVOICE_ID_RE.test(invoiceId)) {
      const inv = await env.DB.prepare("SELECT number, title FROM invoices WHERE id = ? AND client_id = ? AND status NOT IN ('void', 'draft')").bind(invoiceId, c.id).first();
      if (inv) return { title: `Invoice ${inv.number} · ${who}`, description: `${inv.title ? `${inv.title}. ` : ''}From Paralox Media. View, download and pay securely online.` };
    }
    const { n } = await env.DB.prepare("SELECT COUNT(*) AS n FROM invoices WHERE client_id = ? AND status IN ('due', 'checking')").bind(c.id).first();
    return {
      title: `${n === 1 ? 'Invoice' : 'Invoices'} for ${who} · Paralox Media`,
      description: n ? `${n} invoice${n === 1 ? '' : 's'} to pay. View, download and pay securely by card or bank transfer.` : `Your invoices from Paralox Media. View and download them any time.`,
    };
  } catch {
    return generic;
  }
}

export async function onRequestGet(context) {
  const { request, env, params } = context;
  const [token, kind, invoiceId] = params.path || [];
  const res = await context.next();
  if (!(res.headers.get('Content-Type') || '').includes('text/html')) return res;

  const url = new URL(request.url);
  const image = `${url.origin}${IMAGE}`;
  const { title, description } = await previewFor(env, token, kind === 'invoice' ? invoiceId : null);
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
