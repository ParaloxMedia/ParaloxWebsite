// Applies edits made in the CMS (/admin) on top of the content written in src/data/.
// scripts/fetch-cms.mjs saves the edits to cms.json before every build, so the
// pages, link previews and sitemap all include them. The admin panel uses the
// same functions to show each item exactly as the site will.
//
// A record whose id matches an item in code patches that item (only the changed
// fields are stored); hidden: true removes it from the site; any other id is a new item.
import CMS from './cms.json';

export const cmsRecords = (collection) => (CMS && Array.isArray(CMS[collection]) ? CMS[collection] : []);

const PILLAR_NAMES = { ai: 'AI', engineering: 'Engineering', media: 'Media', growth: 'Growth' };

/** "2026-10-17" → "October 17, 2026" */
export const longDate = (iso) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return iso || '';
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
};

const words = (list) => (list || []).join(' ').split(/\s+/).filter(Boolean).length;

/* ---------- Works: a case study (PROJECTS) plus its card (WORK) ---------- */

export const workIdOf = (card) => (card?.href?.startsWith('/work/') ? card.href.slice(6) : null);

export function normalizeProject(id, p = {}) {
  const pillar = p.pillar || 'Media';
  const year = p.year || (p.iso || '').slice(0, 4) || String(new Date().getFullYear());
  return {
    title: id, client: '', summary: '', kicker: '', headline: p.title || '',
    story: [], deliverables: [],
    facts: [['Client', p.client || '—'], ['Pillar', pillar], ['Year', year]],
    cta: { label: 'Start a project', href: '/contact' },
    ...p,
    id, pillar, year,
  };
}

export function cardFor(project, card = {}) {
  const key = String(project.pillar || 'media').toLowerCase();
  return {
    code: project.pillar || 'Project',
    glyph: 'spark',
    meta: [PILLAR_NAMES[key] || project.pillar, project.client].filter(Boolean).join(' · '),
    title: project.title,
    text: project.summary,
    chips: [],
    pillars: [key],
    image: project.hero,
    year: project.year,
    ...card,
    href: `/work/${project.id}`,
  };
}

/** Case studies with CMS edits applied. */
export function applyWorksProjects(base, records = cmsRecords('works')) {
  const byId = new Map(records.map((r) => [r.id, r]));
  const out = [];
  for (const p of base) {
    const r = byId.get(p.id);
    if (r?.hidden) continue;
    out.push(r?.data?.project ? { ...p, ...r.data.project, id: p.id } : p);
  }
  const ids = new Set(base.map((p) => p.id));
  const added = records.filter((r) => !ids.has(r.id) && !r.hidden).map((r) => normalizeProject(r.id, r.data?.project));
  return [...added, ...out];
}

/** Work cards with CMS edits applied. New works lead, newest first. */
export function applyWorksCards(base, projects, records = cmsRecords('works')) {
  const byId = new Map(records.map((r) => [r.id, r]));
  const out = [];
  for (const c of base) {
    const r = byId.get(workIdOf(c));
    if (r?.hidden) continue;
    out.push(r?.data?.card ? { ...c, ...r.data.card, href: c.href } : c);
  }
  const ids = new Set(base.map(workIdOf));
  const added = records
    .filter((r) => !ids.has(r.id) && !r.hidden)
    .map((r) => ({ r, p: projects.find((p) => p.id === r.id) || normalizeProject(r.id, r.data?.project) }))
    .sort((a, b) => ((a.p.iso || '') < (b.p.iso || '') ? 1 : -1))
    .map(({ r, p }) => cardFor(p, r.data?.card));
  return [...added, ...out];
}

/* ---------- Pulse posts ---------- */

export function normalizePost(id, p = {}) {
  const kind = ['event', 'news', 'insight'].includes(p.kind) ? p.kind : 'news';
  const body = Array.isArray(p.body) ? p.body : [];
  return {
    kind, glyph: 'spark', title: id, excerpt: '', kicker: '', body, highlights: [],
    pillar: kind === 'insight' ? 'Insight' : kind === 'event' ? 'Event' : 'Company News',
    mins: Math.max(1, Math.round(words(body) / 200)),
    cta: { label: 'Work with us', href: '/contact' },
    ...p,
    id,
    date: p.date || longDate(p.iso),
  };
}

export function applyPulse(base, records = cmsRecords('pulse')) {
  const byId = new Map(records.map((r) => [r.id, r]));
  const out = [];
  for (const p of base) {
    const r = byId.get(p.id);
    if (r?.hidden) continue;
    if (!r?.data) { out.push(p); continue; }
    const next = { ...p, ...r.data, id: p.id };
    if (r.data.iso && !r.data.date) next.date = longDate(r.data.iso);
    out.push(next);
  }
  const ids = new Set(base.map((p) => p.id));
  return [...out, ...records.filter((r) => !ids.has(r.id) && !r.hidden).map((r) => normalizePost(r.id, r.data))];
}

/* ---------- Careers roles ---------- */

export function normalizeRole(id, r = {}) {
  return {
    title: id, team: 'Media', type: 'Full-time', employmentType: ['FULL_TIME'], location: 'Colombo · Hybrid',
    summary: '', duties: [], requirements: [], posted: new Date().toISOString().slice(0, 10),
    ...r,
    id,
  };
}

export function applyRoles(base, records = cmsRecords('roles')) {
  const byId = new Map(records.map((r) => [r.id, r]));
  const out = [];
  for (const role of base) {
    const r = byId.get(role.id);
    if (r?.hidden) continue;
    out.push(r?.data ? { ...role, ...r.data, id: role.id } : role);
  }
  const ids = new Set(base.map((r) => r.id));
  return [...records.filter((r) => !ids.has(r.id) && !r.hidden).map((r) => normalizeRole(r.id, r.data)), ...out];
}

/* ---------- Services (the four pillar pages) ---------- */

export const SERVICE_FIELDS = ['lede', 'cta', 'servicesTitle', 'servicesLede', 'services'];

export function applyServices(base, records = cmsRecords('services')) {
  const out = { ...base };
  for (const r of records) {
    if (!out[r.id] || !r.data) continue;
    const patch = Object.fromEntries(Object.entries(r.data).filter(([k]) => SERVICE_FIELDS.includes(k)));
    out[r.id] = { ...out[r.id], ...patch };
  }
  return out;
}
