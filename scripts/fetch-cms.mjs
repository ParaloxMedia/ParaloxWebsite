// Runs before every build (and `npm run dev`). Downloads the edits made in the
// CMS (/admin) from the live site's /api/content and saves them to
// src/data/cms.json, which src/data/cms.js applies on top of the code content.
// Uploaded images are copied into public/uploads/ so link previews and the
// build's image checks find them; videos keep streaming from R2.
//
// Env: CMS_ORIGIN    where the CMS API lives (default https://paraloxmedia.com)
//      CMS_REQUIRED  1: a failed download stops the build instead of publishing the
//                    site without its CMS edits. On by default in Cloudflare Pages
//                    builds (CF_PAGES=1); set CMS_REQUIRED=0 to turn it off.
// A site where the CMS isn't deployed or connected yet (404, HTML or 503) never
// stops the build: there are no edits to lose.
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ORIGIN = (process.env.CMS_ORIGIN || 'https://paraloxmedia.com').replace(/\/$/, '');
const REQUIRED = process.env.CMS_REQUIRED === '1' || (process.env.CF_PAGES === '1' && process.env.CMS_REQUIRED !== '0');
const OUT = fileURLToPath(new URL('../src/data/cms.json', import.meta.url));
const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
const EMPTY = { works: [], pulse: [], services: [], roles: [] };

class NotDeployed extends Error {}

async function get(url, ms = 20000) {
  const res = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}

let data;
try {
  const res = await fetch(`${ORIGIN}/api/content`, { signal: AbortSignal.timeout(20000), headers: { Accept: 'application/json' } });
  const isJson = (res.headers.get('content-type') || '').includes('json');
  if (res.status === 404 || res.status === 405 || !isJson) throw new NotDeployed('the CMS is not deployed there yet');
  if (res.status === 503) throw new NotDeployed('the CMS database is not connected yet');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  data = await res.json();
  if (!data || !Array.isArray(data.works)) throw new Error('unexpected response');
} catch (err) {
  if (REQUIRED && !(err instanceof NotDeployed)) {
    console.error(`cms: could not load ${ORIGIN}/api/content (${err.message}). Stopping the build so the site isn't published without its CMS edits (CMS_REQUIRED).`);
    process.exit(1);
  }
  if (!existsSync(OUT)) await writeFile(OUT, `${JSON.stringify(EMPTY)}\n`);
  console.warn(`cms: could not load ${ORIGIN}/api/content (${err.message}); keeping the saved src/data/cms.json.`);
  process.exit(0);
}

const out = Object.fromEntries(Object.keys(EMPTY).map((k) => [k, (data[k] || []).sort((a, b) => (a.id < b.id ? -1 : 1))]));
await writeFile(OUT, `${JSON.stringify(out, null, 2)}\n`);

// Copy uploaded images into public/uploads/ (same paths), so they ship as static files.
const urls = new Set();
JSON.stringify(out, (k, v) => {
  if (typeof v === 'string' && /^\/uploads\/[\w./-]+\.(jpe?g|png|webp|gif|avif)$/i.test(v) && !v.includes('..')) urls.add(v);
  return v;
});
let copied = 0;
for (const u of urls) {
  const file = PUBLIC + u.slice(1);
  if (existsSync(file)) continue;
  try {
    const res = await get(ORIGIN + u, 60000);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, Buffer.from(await res.arrayBuffer()));
    copied += 1;
  } catch (err) {
    const msg = `cms: could not copy ${u} (${err.message})`;
    if (REQUIRED) { console.error(msg); process.exit(1); }
    console.warn(msg);
  }
}
const n = Object.values(out).reduce((s, l) => s + l.length, 0);
console.log(`cms: ${n} edits (${Object.entries(out).map(([k, l]) => `${l.length} ${k}`).join(', ')}), ${copied} new images → src/data/cms.json`);
