// Runs before every build. Writes public/sitemap.xml from the site's pages and
// every Pulse article, so new articles are listed without editing XML by hand.
import { readFile, writeFile } from 'node:fs/promises';

const SITE = 'https://paraloxmedia.com';
const OUT = new URL('../public/sitemap.xml', import.meta.url);
const today = new Date().toISOString().slice(0, 10);

// Keep in step with PAGES in src/App.jsx.
const PAGES = [
  { path: '/jobs-2027', priority: '0.8', changefreq: 'monthly' },
  { path: '/',            priority: '1.0', changefreq: 'weekly', images: ['/brand/paralox-media-logo.png', '/brand/paralox-media-icon-512.png', '/og/home.jpg'] },
  { path: '/ai-agency-sri-lanka', priority: '0.9', changefreq: 'monthly' },
  { path: '/ai-video-sri-lanka', priority: '0.9', changefreq: 'monthly' },
  { path: '/ai-engineering-sri-lanka', priority: '0.9', changefreq: 'monthly' },
  { path: '/seo-web-development-sri-lanka', priority: '0.9', changefreq: 'monthly' },
  { path: '/ai',          priority: '0.9', changefreq: 'monthly' },
  { path: '/engineering', priority: '0.9', changefreq: 'monthly' },
  { path: '/media',       priority: '0.9', changefreq: 'monthly' },
  { path: '/growth',      priority: '0.9', changefreq: 'monthly' },
  { path: '/works',       priority: '0.8', changefreq: 'monthly' },
  ...['ai', 'engineering', 'media', 'growth'].map((k) => ({ path: `/works/${k}`, priority: '0.7', changefreq: 'monthly' })),
  { path: '/about',       priority: '0.8', changefreq: 'monthly' },
  // His photos, listed so image search connects them to his name.
  { path: '/abubakker-bakthathi', priority: '0.8', changefreq: 'monthly', images: ['/team/abubakker/abubakker-bakthathi-card.jpg', '/team/abubakker/abubakker-bakthathi.jpg', '/team/abubakker/abubakker-bakthathi-banner.jpg', '/team/abubakker/abubakker-bakthathi-portrait.jpg'] },
  { path: '/careers',     priority: '0.7', changefreq: 'weekly' },
  { path: '/contact',     priority: '0.8', changefreq: 'yearly' },
  { path: '/business-check', priority: '0.8', changefreq: 'monthly' },
  { path: '/start-project', priority: '0.8', changefreq: 'monthly' },
  { path: '/pulse',       priority: '0.7', changefreq: 'weekly' },
];

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const entry = ({ path, lastmod, priority, changefreq, images = [] }) =>
  `  <url>\n    <loc>${esc(SITE + path)}</loc>\n    <lastmod>${lastmod}</lastmod>\n` +
  `    <changefreq>${changefreq}</changefreq>\n    <priority>${priority}</priority>\n` +
  images.map((i) => `    <image:image><image:loc>${esc(SITE + i)}</image:loc></image:image>\n`).join('') +
  `  </url>`;

// pulse.js imports images, so Node can't import it; read ids and dates from the source.
const src = await readFile(new URL('../src/data/pulse.js', import.meta.url), 'utf8');
const PULSE_POSTS = [...src.matchAll(/\bid:\s*["']([^"']+)["'][^\n]*?\biso:\s*["'](\d{4}-\d{2}-\d{2})["']/g)]
  .map(([, id, iso]) => ({ id, iso }));
if (!PULSE_POSTS.length) throw new Error('sitemap: no Pulse posts found in src/data/pulse.js; check the id/iso format');

// Project case studies (projects.js also imports images), read the same way.
const projSrc = await readFile(new URL('../src/data/projects.js', import.meta.url), 'utf8');
const projectList = [...projSrc.matchAll(/\bid:\s*["']([^"']+)["'][\s\S]*?\biso:\s*["'](\d{4}-\d{2}-\d{2})["']/g)]
  .map(([, id, iso]) => ({ id, iso }));

// Open roles (careers.js imports images too): one page each.
const jobSrc = await readFile(new URL('../src/data/careers.js', import.meta.url), 'utf8');
const jobs = [...jobSrc.matchAll(/\bid:\s*["']([^"']+)["']([\s\S]*?)\bposted:\s*["'](\d{4}-\d{2}-\d{2})["']/g)]
  .map(([, id, block, posted]) => ({ id, posted, filled: /\bfilled:\s*true/.test(block) }));

// Edits from the CMS (src/data/cms.json, written by scripts/fetch-cms.mjs): hidden
// items drop out, new ones are added, and a role's filled flag can change.
const CMS = JSON.parse(await readFile(new URL('../src/data/cms.json', import.meta.url), 'utf8').catch(() => '{}'));
const cms = (c) => (Array.isArray(CMS[c]) ? CMS[c] : []);
function withCms(collection, base, dateOf) {
  const byId = new Map(cms(collection).map((r) => [r.id, r]));
  const kept = base.filter((b) => !byId.get(b.id)?.hidden).map((b) => {
    const r = byId.get(b.id);
    return r ? { ...b, ...(dateOf(r.data) && { date: dateOf(r.data) }), data: r.data } : b;
  });
  const ids = new Set(base.map((b) => b.id));
  const added = cms(collection).filter((r) => !ids.has(r.id) && !r.hidden).map((r) => ({ id: r.id, date: dateOf(r.data) || today, data: r.data }));
  return [...kept, ...added];
}
const lastmod = (d) => (d && d <= today ? d : today);

const posts = withCms('pulse', PULSE_POSTS.map((p) => ({ id: p.id, date: p.iso })), (d) => d?.iso)
  .sort((a, b) => (a.date < b.date ? 1 : -1))
  .map((p) => ({ path: `/pulse/${encodeURIComponent(p.id)}`, lastmod: lastmod(p.date), priority: '0.6', changefreq: 'yearly' }));
const projects = withCms('works', projectList.map((p) => ({ id: p.id, date: p.iso })), (d) => d?.project?.iso)
  .map((p) => ({ path: `/work/${encodeURIComponent(p.id)}`, lastmod: lastmod(p.date), priority: '0.7', changefreq: 'yearly' }));
const roles = withCms('roles', jobs.map((j) => ({ id: j.id, date: j.posted, filled: j.filled })), (d) => d?.posted)
  .filter((j) => !(j.data && 'filled' in j.data ? j.data.filled : j.filled)) // filled roles are not listed
  .map((j) => ({ path: `/careers/${encodeURIComponent(j.id)}`, lastmod: lastmod(j.date), priority: '0.7', changefreq: 'weekly' }));

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${[...PAGES.map((p) => ({ ...p, lastmod: today })), ...roles, ...projects, ...posts].map(entry).join('\n')}
</urlset>
`;

await writeFile(OUT, xml);
console.log(`sitemap: ${PAGES.length} pages + ${roles.length} roles + ${projects.length} projects + ${posts.length} articles → public/sitemap.xml`);
