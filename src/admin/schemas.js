// What the CMS can edit, and how each item is built from code + CMS edits.
import { BASE_PROJECTS } from '../data/projects';
import { BASE_PULSE_POSTS } from '../data/pulse';
import { BASE_ROLES } from '../data/careers';
import { BASE_PILLARS, BASE_WORK } from '../data/content';
import { SERVICE_FIELDS, cardFor, normalizeProject, workIdOf } from '../data/cms';
import { GLYPHS } from '../lib/glyphs';

const GLYPH_OPTIONS = Object.keys(GLYPHS);
const PILLAR_OPTIONS = ['AI', 'Engineering', 'Media', 'Growth'];
const PILLAR_KEYS = [['ai', 'AI'], ['engineering', 'Engineering'], ['media', 'Media'], ['growth', 'Growth']];
const iconCard = [
  { key: 'glyph', label: 'Icon', type: 'select', options: GLYPH_OPTIONS },
  { key: 'title', label: 'Title', type: 'text' },
  { key: 'text', label: 'Text', type: 'textarea', rows: 2 },
];
const photo = [
  { key: 'src', label: 'Photo', type: 'image' },
  { key: 'caption', label: 'Caption', type: 'text' },
  { key: 'whole', label: 'Never crop (e.g. a magazine page)', type: 'checkbox' },
];

/* ---------- Field lists. key is a path: "project.title" edits value.project.title ---------- */

const WORK_FIELDS = [
  { group: 'Case study', help: 'The page at /work/<web address>.' },
  { key: 'project.title', label: 'Project title', type: 'text', required: true },
  { key: 'project.client', label: 'Client', type: 'text' },
  { key: 'project.pillar', label: 'Main pillar', type: 'select', options: PILLAR_OPTIONS },
  { key: 'project.iso', label: 'Date', type: 'date', help: 'Sorts the works; newest first.' },
  { key: 'project.year', label: 'Year shown', type: 'text', placeholder: '2026' },
  { key: 'project.kicker', label: 'Kicker', type: 'text', help: 'Small line above the headline, e.g. “Production partner to WPP Media”.' },
  { key: 'project.headline', label: 'Headline', type: 'text' },
  { key: 'project.summary', label: 'Summary', type: 'textarea', rows: 3, help: 'Also used for search results and link previews.' },
  { key: 'project.hero', label: 'Header image', type: 'image', help: 'Wide image, at least 1600 px. Also the link-preview picture.' },
  { key: 'project.story', label: 'Story', type: 'lines', help: 'One paragraph per line.' },
  { key: 'project.facts', label: 'Facts', type: 'pairs', labels: ['Label', 'Value'] },
  { group: 'Media' },
  { key: 'project.videos', label: 'Videos', type: 'list', item: 'video', fields: [
    { key: 'src', label: 'Video (MP4)', type: 'video' },
    { key: 'poster', label: 'Poster image', type: 'image' },
    { key: 'title', label: 'Title', type: 'text' },
    { key: 'text', label: 'Caption', type: 'text' },
    { key: 'duration', label: 'Length (e.g. PT1M42S)', type: 'text' },
    { key: 'portrait', label: 'Vertical video', type: 'checkbox' },
  ] },
  { key: 'project.photos', label: 'Photos', type: 'list', item: 'photo', fields: photo },
  { key: 'project.reels', label: 'Instagram reels', type: 'tags', help: 'The code from each reel link: instagram.com/reel/<code>/' },
  { key: 'project.deliverables', label: 'What we delivered', type: 'list', item: 'deliverable', fields: iconCard },
  { key: 'project.cta', label: 'Button', type: 'object', fields: [{ key: 'label', label: 'Label', type: 'text' }, { key: 'href', label: 'Link', type: 'text' }] },
  { group: 'Card on the Works pages', help: 'Leave blank to use the case study’s title, summary and header image.' },
  { key: 'card.title', label: 'Card title', type: 'text' },
  { key: 'card.code', label: 'Tag', type: 'text', placeholder: 'AI film' },
  { key: 'card.meta', label: 'Meta line', type: 'text', placeholder: 'Media · With WPP Media' },
  { key: 'card.text', label: 'Card text', type: 'textarea', rows: 2 },
  { key: 'card.image', label: 'Card image', type: 'image' },
  { key: 'card.glyph', label: 'Icon', type: 'select', options: GLYPH_OPTIONS },
  { key: 'card.chips', label: 'Chips', type: 'tags' },
  { key: 'card.pillars', label: 'Listed under', type: 'multi', options: PILLAR_KEYS, help: 'The first is its main pillar.' },
  { key: 'card.home', label: 'Show on the home page', type: 'checkbox', defaultTrue: true },
];

const PULSE_FIELDS = [
  { group: 'Post' },
  { key: 'title', label: 'Title', type: 'text', required: true },
  { key: 'kind', label: 'Type', type: 'select', options: [['news', 'News'], ['event', 'Event'], ['insight', 'Insight']] },
  { key: 'pillar', label: 'Label', type: 'text', placeholder: 'Company News', help: 'Events are labelled Upcoming or Past automatically.' },
  { key: 'iso', label: 'Date', type: 'date', required: true },
  { key: 'mins', label: 'Minutes to read', type: 'number' },
  { key: 'featured', label: 'Featured', type: 'checkbox' },
  { key: 'glyph', label: 'Icon', type: 'select', options: GLYPH_OPTIONS },
  { key: 'kicker', label: 'Kicker', type: 'text', help: 'Small line above the title.' },
  { key: 'excerpt', label: 'Excerpt', type: 'textarea', rows: 3, help: 'Shown on cards and in link previews.' },
  { key: 'answer', label: 'Quick answer', type: 'textarea', rows: 2 },
  { key: 'body', label: 'Article', type: 'lines', help: 'One paragraph per line.' },
  { group: 'Photos and extras' },
  { key: 'hero', label: 'Header image', type: 'image', help: 'Defaults to the first photo.' },
  { key: 'photos', label: 'Photos', type: 'list', item: 'photo', fields: photo },
  { key: 'highlights', label: 'Highlights', type: 'list', item: 'highlight', fields: iconCard },
  { key: 'faq', label: 'Questions and answers', type: 'list', item: 'question', fields: [{ key: 'q', label: 'Question', type: 'text' }, { key: 'a', label: 'Answer', type: 'textarea', rows: 2 }] },
  { key: 'event', label: 'Event details', type: 'object', fields: [
    { key: 'venue', label: 'Venue', type: 'text' }, { key: 'location', label: 'Location', type: 'text' },
    { key: 'time', label: 'Time', type: 'text' }, { key: 'seats', label: 'Seats', type: 'text' },
  ] },
  { key: 'reel', label: 'Instagram reel', type: 'object', fields: [
    { key: 'code', label: 'Reel code', type: 'text' }, { key: 'label', label: 'Label', type: 'text' }, { key: 'text', label: 'Text', type: 'text' },
  ] },
  { key: 'cta', label: 'Button', type: 'object', fields: [{ key: 'label', label: 'Label', type: 'text' }, { key: 'href', label: 'Link', type: 'text' }] },
];

const ROLE_FIELDS = [
  { group: 'Role' },
  { key: 'title', label: 'Job title', type: 'text', required: true },
  { key: 'filled', label: 'Filled (hide from the careers page)', type: 'checkbox' },
  { key: 'urgent', label: 'Hiring urgently', type: 'checkbox' },
  { key: 'team', label: 'Team', type: 'select', options: ['AI', 'Engineering', 'Media', 'Growth', 'Operations'] },
  { key: 'type', label: 'Type shown', type: 'text', placeholder: 'Full-time' },
  { key: 'employmentType', label: 'Employment type (for Google Jobs)', type: 'multi', options: [['FULL_TIME', 'Full-time'], ['PART_TIME', 'Part-time'], ['CONTRACTOR', 'Contract'], ['INTERN', 'Internship'], ['TEMPORARY', 'Temporary']] },
  { key: 'location', label: 'Location', type: 'text', placeholder: 'Colombo · Hybrid' },
  { key: 'onsite', label: 'Needs on-site work', type: 'checkbox' },
  { key: 'portfolio', label: 'Portfolio link required', type: 'checkbox', defaultTrue: true },
  { key: 'posted', label: 'Date posted', type: 'date' },
  { key: 'poster', label: 'Hiring poster', type: 'image' },
  { key: 'summary', label: 'Summary', type: 'textarea', rows: 3 },
  { key: 'duties', label: 'What you will do', type: 'lines', help: 'One per line.' },
  { key: 'requirements', label: 'What we are looking for', type: 'lines', help: 'One per line.' },
];

const SERVICE_FIELDS_UI = [
  { group: 'Pillar page' },
  { key: 'lede', label: 'Intro', type: 'textarea', rows: 3 },
  { key: 'cta', label: 'Button label', type: 'text' },
  { key: 'servicesTitle', label: 'Services heading', type: 'lines', help: 'Two lines.' },
  { key: 'servicesLede', label: 'Services intro', type: 'textarea', rows: 2 },
  { key: 'services', label: 'Services', type: 'list', item: 'service', fields: [
    { key: 'name', label: 'Service', type: 'text' },
    { key: 'text', label: 'Description', type: 'textarea', rows: 3 },
    { key: 'tags', label: 'Tags', type: 'tags' },
  ] },
];

/* ---------- Collections ---------- */

const cardsById = new Map(BASE_WORK.map((c) => [workIdOf(c), c]));
const PILLAR_TITLES = { ai: 'AI', engineering: 'Engineering', media: 'Media', growth: 'Growth' };

export const COLLECTIONS = {
  works: {
    label: 'Works', singular: 'work', path: (id) => `/work/${id}`,
    fields: WORK_FIELDS, sections: ['project', 'card'],
    base: () => BASE_PROJECTS.map((p) => ({ id: p.id, value: { project: p, card: cardsById.get(p.id) || cardFor(p) } })),
    blank: () => ({ project: { pillar: 'Media', iso: new Date().toISOString().slice(0, 10), year: String(new Date().getFullYear()) }, card: {} }),
    // What the site shows for a new work (defaults filled in), for the list and preview.
    full: (id, v) => { const project = normalizeProject(id, v.project); return { project, card: cardFor(project, v.card) }; },
    title: (v) => v.project?.title || '(untitled)',
    sub: (v) => [v.project?.client, v.project?.pillar].filter(Boolean).join(' · '),
    image: (v) => v.card?.image || v.project?.hero,
    date: (v) => v.project?.iso || '',
  },
  pulse: {
    label: 'Pulse', singular: 'post', path: (id) => `/pulse/${id}`,
    fields: PULSE_FIELDS,
    base: () => BASE_PULSE_POSTS.map((p) => ({ id: p.id, value: p })),
    blank: () => ({ kind: 'news', pillar: 'Company News', iso: new Date().toISOString().slice(0, 10), body: [] }),
    title: (v) => v.title || '(untitled)',
    sub: (v) => [v.pillar || v.kind, v.date || v.iso].filter(Boolean).join(' · '),
    image: (v) => v.hero || v.photos?.find((p) => !p.whole)?.src || v.photos?.[0]?.src || v.logo?.src,
    date: (v) => v.iso || '',
  },
  roles: {
    label: 'Careers', singular: 'role', path: (id) => `/careers/${id}`,
    fields: ROLE_FIELDS,
    base: () => BASE_ROLES.map((r) => ({ id: r.id, value: r })),
    blank: () => ({ team: 'Media', type: 'Full-time', employmentType: ['FULL_TIME'], location: 'Colombo · Hybrid', posted: new Date().toISOString().slice(0, 10), duties: [], requirements: [] }),
    title: (v) => v.title || '(untitled)',
    sub: (v) => [v.team, v.type, v.location].filter(Boolean).join(' · '),
    image: (v) => v.poster,
    date: (v) => v.posted || '',
  },
  services: {
    label: 'Services', singular: 'pillar', path: (id) => `/${id}`, fixed: true,
    fields: SERVICE_FIELDS_UI,
    base: () => Object.entries(BASE_PILLARS).map(([id, p]) => ({ id, value: Object.fromEntries(SERVICE_FIELDS.map((k) => [k, p[k]])) })),
    title: (v, id) => `${PILLAR_TITLES[id] || id} pillar`,
    sub: (v) => `${v.services?.length || 0} services`,
    image: () => null,
    date: () => '',
  },
};

/* ---------- Merging and diffing ---------- */

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Changed top-level keys of `value` compared with `base`. */
export function diff(base = {}, value = {}) {
  const out = {};
  for (const k of Object.keys(value)) if (k !== 'id' && !same(base[k], value[k])) out[k] = value[k];
  return out;
}

/** Items for a collection: code items with their CMS edits, then new CMS items. */
export function itemsOf(key, rows) {
  const c = COLLECTIONS[key];
  const mine = rows.filter((r) => r.collection === key);
  const byId = new Map(mine.map((r) => [r.id, r]));
  const base = c.base();
  const ids = new Set(base.map((b) => b.id));
  const items = base.map((b) => {
    const row = byId.get(b.id);
    const d = row?.data || {};
    const value = c.sections
      ? Object.fromEntries(c.sections.map((s) => [s, { ...b.value[s], ...(d[s] || {}) }]))
      : { ...b.value, ...d };
    const edited = row && (c.sections ? c.sections.some((s) => Object.keys(d[s] || {}).length) : Object.keys(d).length > 0);
    return { id: b.id, base: b.value, value, row, hidden: !!row?.hidden, status: edited ? 'edited' : 'original' };
  });
  for (const row of mine) {
    if (ids.has(row.id)) continue;
    items.unshift({ id: row.id, base: null, value: row.data || {}, row, hidden: row.hidden, status: 'new' });
  }
  if (!c.fixed) items.sort((a, b) => (c.date(a.value) < c.date(b.value) ? 1 : -1));
  return items;
}

/** The data to save for an item being edited. */
export function dataToSave(key, item, value) {
  const c = COLLECTIONS[key];
  if (!item?.base) return value; // a new item stores everything
  if (c.sections) {
    const out = {};
    for (const s of c.sections) { const d = diff(item.base[s], value[s]); if (Object.keys(d).length) out[s] = d; }
    return out;
  }
  return diff(item.base, value);
}

export const slugify = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
