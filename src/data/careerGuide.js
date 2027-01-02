// Jobs 2027: the numbers and the consultation. Reads src/content/career-paths.md (the paths and advice,
// edited in plain words) and src/data/jobExposure.json (how much of each job AI and robots already do,
// from the Anthropic Economic Index). No network, no AI call: everything runs on the visitor's device.

/** The markdown guide as data: fields with their paths, stages, "where to go" jobs and job-title aliases. */
export function parseGuide(md) {
  const guide = { fields: {}, stages: {}, where: [], aliases: [] };
  let block = null, path = null;
  const list = (v) => v.split(';').map((s) => s.trim()).filter(Boolean);
  const camel = (k) => k.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
  for (const raw of md.split('\n')) {
    const line = raw.trim();
    let m;
    if ((m = line.match(/^# (field|stage|where): *(.+)$/))) {
      path = null;
      block = { kind: m[1], id: m[2].trim() };
      if (m[1] === 'field') guide.fields[block.id] = Object.assign(block, { paths: [] });
      else if (m[1] === 'stage') guide.stages[block.id] = block;
      else guide.where.push(Object.assign(block, { soc: block.id }));
      continue;
    }
    if (line === '# aliases') { block = { kind: 'aliases' }; path = null; continue; }
    if (/^# /.test(line)) { block = null; path = null; continue; }
    if (!block) continue;
    if (block.kind === 'aliases') {
      // `name; name => 15-1252 | field`, or a role that spans two jobs: `=> 13-1111 + 15-1221 | field`
      if ((m = line.match(/^(.+?)=>\s*([\d-]+(?:\s*\+\s*[\d-]+)*)\s*\|\s*([\w-]*)$/))) {
        const socs = m[2].split('+').map((x) => x.trim());
        guide.aliases.push({ names: list(m[1].toLowerCase()), soc: socs[0], socs, field: m[3] || '' });
      }
      continue;
    }
    if ((m = line.match(/^## path: *(.+)$/)) && block.kind === 'field') { path = { title: m[1].trim() }; block.paths.push(path); continue; }
    if ((m = line.match(/^([a-z-]+): *(.*)$/))) {
      const key = camel(m[1]), value = m[2].trim();
      const target = path || block;
      target[key] = ['jobs', 'learn', 'bestFor', 'study', 'actions', 'plan'].includes(key) ? list(value) : value;
    }
  }
  return guide;
}

export const shareOf = (j) => Math.max(j.ai, j.robots);
export function band(share) {
  if (share >= 60) return { id: 'high', label: 'High risk', text: 'Most of this work is already being done by machines somewhere. Move toward the parts that need you.' };
  if (share >= 30) return { id: 'medium', label: 'Medium risk', text: 'A real part of this work is already being done by machines. The job is changing, not disappearing.' };
  return { id: 'low', label: 'Low risk', text: 'Little of this work is done by machines today. Keep building the skills that make it so.' };
}

/**
 * Which outfit the hero mascot wears for a job (O*NET-SOC code): a laptop for software, a cap and wheel
 * for drivers, scrubs for health, and so on. Codes are matched by their longest listed prefix.
 */
const SOC_ROLE = [
  ['11-9013', 'farm'], ['27-4', 'media'], ['27-3', 'media'], ['27-', 'creative'], ['15-', 'tech'], ['17-', 'trades'], ['53-', 'driver'], ['29-', 'health'], ['31-', 'health'],
  ['25-', 'teacher'], ['35-', 'chef'], ['47-', 'trades'], ['49-', 'trades'], ['51-', 'trades'], ['45-', 'farm'],
  ['11-', 'office'], ['13-', 'office'], ['23-', 'office'], ['41-', 'office'], ['43-', 'office'],
];
export const roleOf = (soc = '') => SOC_ROLE.find(([p]) => soc.startsWith(p))?.[1] || 'default';

const SOC_FIELD = [['15-2', 'data-science'], ['15-', 'computer-science'], ['27-1', 'graphic-design'], ['27-3', 'marketing'], ['27-', 'media'], ['13-2', 'accounting'], ['13-', 'business'], ['11-2', 'marketing'], ['11-', 'business'], ['43-3', 'accounting'], ['43-', 'business'], ['41-', 'marketing'], ['29-', 'health'], ['31-', 'health'], ['25-', 'education'], ['23-', 'law'], ['17-', 'engineering'], ['35-', 'hospitality']];
/** "Graphic design" → "graphic design", but "AI engineering" and "IT" keep their capitals. */
const soft = (s) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
const UPPER = { ai: 'AI', hr: 'HR', it: 'IT', ux: 'UX', ui: 'UI', qa: 'QA', bi: 'BI', ml: 'ML', ceo: 'CEO', seo: 'SEO', pr: 'PR', erp: 'ERP', sap: 'SAP', bpo: 'BPO', ios: 'iOS', '3d': '3D' };
/** A title inside a sentence: lower case, but AI, HR, IT and the like keep their capitals. */
const inSentence = (t) => t.toLowerCase().replace(/\b([a-z0-9]+)\b/g, (w) => UPPER[w] || w);
const titleCase = (s) => s.replace(/(^|[\s/(-])([a-z])/g, (m, a, c) => a + c.toUpperCase()).replace(/\b([A-Za-z0-9]+)\b/g, (w) => UPPER[w.toLowerCase()] || w);

/** Everything the page needs, from the guide text and the exposure data. */
export function createGuide(md, exposure, wef = null) {
  const g = parseGuide(md);
  /** The WEF Future of Jobs Report 2027 industry profile a field points to (its `wef:` line), or null. */
  const industryOf = (field) => (wef && field?.wef ? wef.industries.find((i) => i.name === field.wef) || null : null);
  const jobs = new Map(exposure.jobs.map(([soc, title, ai, robots]) => [soc, { soc, title, ai, robots, share: Math.max(ai, robots) }]));
  const job = (soc) => jobs.get(soc) || null;
  const fieldOf = (soc, alias) => alias?.field || SOC_FIELD.find(([p]) => soc.startsWith(p))?.[1] || '';
  const avg = (xs) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0);

  /**
   * A searchable result for one job, or for a role that spans two (an AI consultant is part management
   * analyst, part AI research scientist): the AI and robot shares are the average of the jobs, and
   * `blend` names them so the page can say where the number comes from.
   */
  function blend(socs, label, field = '', via = '') {
    const list = [...new Set(socs)].map(job).filter(Boolean);
    if (!list.length) return null;
    const f = field || fieldOf(list[0].soc);
    if (list.length === 1) return { ...list[0], label, field: f, ...(via && { via }) };
    const ai = avg(list.map((j) => j.ai)), robots = avg(list.map((j) => j.robots));
    return { soc: list[0].soc, socs: list.map((j) => j.soc), title: list.map((j) => j.title).join(' + '), ai, robots, share: Math.max(ai, robots), label, field: f, blend: list.map((j) => j.title), ...(via && { via }) };
  }

  // Word matching, for titles typed in a different order or with extra words ("senior data analyst",
  // "HR consultant"): seniority words are ignored, plurals folded, the last word counts most.
  const SKIP = new Set(['and', 'of', 'the', 'a', 'an', 'in', 'at', 'for', 'to', 'senior', 'junior', 'jr', 'sr', 'lead', 'head', 'principal', 'staff', 'trainee', 'intern', 'freelance', 'freelancer', 'remote', 'part', 'time', 'full', 'ii', 'iii']);
  const words = (t) => t.toLowerCase().split(/[^a-z0-9+#]+/).filter((w) => w && !SKIP.has(w)).map((w) => (w.length > 3 ? w.replace(/ies$/, 'y').replace(/s$/, '') : w));
  const same = (a, b) => a === b || (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a)));

  /** Job titles for the search box: common titles people type first, then every occupation in the data. */
  function search(query, limit = 8) {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const out = [], seen = new Set();
    const socs = new Set();
    const add = (label, codes, field, rank, isTitle, via) => {
      const key = codes.join('+');
      if (seen.has(label.toLowerCase()) || (isTitle && socs.has(key))) return;
      const j = blend(codes, label, field, via);
      if (!j) return;
      seen.add(label.toLowerCase()); socs.add(key); out.push({ ...j, rank });
    };
    for (const a of g.aliases) for (const n of a.names) {
      if (n === q) add(titleCase(n), a.socs, a.field, 0);
      else if (n.startsWith(q)) add(titleCase(n), a.socs, a.field, 1);
      else if (n.includes(q)) add(titleCase(n), a.socs, a.field, 2);
    }
    for (const j of jobs.values()) {
      const t = j.title.toLowerCase();
      if (t.startsWith(q) || t.includes(` ${q}`)) add(j.title, [j.soc], fieldOf(j.soc), t.startsWith(q) ? 3 : 4, true);
    }
    // Nothing by phrase: the closest title by words, shown under what was typed.
    if (!out.length) {
      const qw = words(q);
      const head = qw[qw.length - 1];
      if (head && head.length >= 2) {
        const score = (t) => { const tw = words(t); const hit = qw.filter((w) => tw.some((x) => same(w, x))); return hit.includes(head) ? hit.length + 1 : hit.length === qw.length ? hit.length : 0; };
        const cands = [
          ...g.aliases.flatMap((a) => a.names.map((n) => ({ n, socs: a.socs, field: a.field }))),
          ...[...jobs.values()].map((j) => ({ n: j.title, socs: [j.soc], field: fieldOf(j.soc) })),
        ].map((c) => ({ ...c, s: score(c.n) })).filter((c) => c.s > 0)
          .sort((a, b) => b.s - a.s || a.n.length - b.n.length);
        cands.slice(0, limit * 4).forEach((c, i) => add(`${titleCase(query.trim())} (closest: ${titleCase(c.n)})`, c.socs, c.field, 5 + i / 1000, true, 'words'));
      }
    }
    return out.sort((a, b) => a.rank - b.rank || a.label.length - b.label.length).slice(0, limit);
  }
  /** The best single match for what someone typed, or null. */
  const lookup = (query) => search(query, 1)[0] || null;

  const common = () => {
    const socs = new Set([...g.aliases.map((a) => a.soc), ...g.where.map((w) => w.soc), ...Object.values(g.fields).flatMap((f) => f.paths.flatMap((p) => p.jobs))]);
    return [...socs].map(job).filter(Boolean);
  };
  const lists = {
    exposed: [...jobs.values()].sort((a, b) => b.share - a.share || a.title.localeCompare(b.title)).slice(0, 30),
    safest: common().sort((a, b) => a.share - b.share || a.title.localeCompare(b.title)).slice(0, 30),
    where: g.where.map((w) => ({ ...job(w.soc), degree: w.degree === 'yes', lk: w.lk })).filter((w) => w.soc),
  };

  /** Jobs in the same family that machines do less of: the nearest safer moves. */
  function saferNearby(soc, n = 4) {
    const me = job(soc);
    if (!me) return [];
    const family = [...jobs.values()].filter((j) => j.soc !== soc && j.soc.slice(0, 4) === soc.slice(0, 4) && j.share < me.share);
    const wider = [...jobs.values()].filter((j) => j.soc !== soc && j.soc.slice(0, 2) === soc.slice(0, 2) && j.share < me.share);
    return (family.length >= 2 ? family : wider).sort((a, b) => a.share - b.share || a.title.localeCompare(b.title)).slice(0, n);
  }

  function stageId(who, level) {
    if (who === 'student') return { early: 'student-early', final: 'student-final', graduate: 'graduate' }[level] || 'student-early';
    if (who === 'switch') return 'switching';
    return { '0-2': 'pro-early', '2-5': 'pro-mid', '5-10': 'pro-senior', '10+': 'pro-lead' }[level] || 'pro-mid';
  }

  /**
   * The consultation report. input: { who: 'student' | 'pro' | 'switch', field (students), job (an item
   * from search, for pro/switch), level: early | final | graduate | 0-2 | 2-5 | 5-10 | 10+ }.
   */
  function consult({ who, field: fieldId, job: picked, level }) {
    const stage = g.stages[stageId(who, level)];
    const fid = who === 'student' ? fieldId : picked?.field || fieldOf(picked?.soc || '');
    const field = g.fields[fid] || null;
    let paths;
    if (field) {
      paths = field.paths.map((p) => {
        const list = p.jobs.map(job).filter(Boolean);
        const share = avg(list.map((j) => j.share));
        const fit = (p.bestFor || []).includes(stage.favour);
        return { ...p, jobs: list, share, fit };
      });
    } else {
      // No study field for this job: the safer jobs nearby and the growing jobs, as paths.
      const near = saferNearby(picked.soc, 3).map((j) => ({ title: j.title, jobs: [j], share: j.share, chooseIf: 'It builds on work close to what you do now.', learn: [], firstStep: 'Talk to someone doing this job and ask what it took to get in.' }));
      const grow = lists.where.filter((w) => !w.degree && w.soc !== picked.soc).slice(0, 3).map((w) => ({ title: w.title, jobs: [w], share: w.share, chooseIf: w.lk, learn: [], firstStep: 'Find a recognised training course for it near you.' }));
      paths = [...near, ...grow].map((p) => ({ ...p, fit: true }));
    }
    // Paths that fit the person's stage first, each group by how much of the work machines already do.
    paths.sort((a, b) => Number(!a.fit) - Number(!b.fit) || a.share - b.share);
    if (who !== 'student' && picked) paths = paths.filter((p) => !(p.jobs.length === 1 && p.jobs[0].soc === picked.soc) || paths.length <= 2);
    const best = paths[0] || null;

    const mine = who === 'student' ? null : picked?.blend ? picked : job(picked?.soc);
    const shares = paths.map((p) => p.share);
    const share = mine ? mine.share : avg(shares);
    const subject = who === 'student' ? (field ? `${field.title} student` : 'Student') : picked?.label || mine?.title || 'Your job';
    const summary = mine
      ? `${mine.robots > mine.ai ? 'Robots can already do' : 'AI already does'} ${mine.share ? `${mine.share}%` : 'almost none'} of the work of ${inSentence(mine.blend ? picked.label : mine.title)}.${mine.share < 20 ? ' Your work has a strong human core: grow within it.' : best ? ` Best next move for you: ${best.title} (${best.share}%).` : ''}`
      : `For ${field ? soft(field.title) : 'your'} students, machines already do ${Math.min(...shares)}% to ${Math.max(...shares)}% of the work in the jobs ahead.${best ? ` Best fit for where you are now: ${best.title} (${best.share}%).` : ''}`;
    return {
      who, subject, share, band: band(share), ai: mine?.ai ?? null, robots: mine?.robots ?? null, job: mine,
      range: shares.length ? [Math.min(...shares), Math.max(...shares)] : null,
      field, stage, paths, best, summary, lk: field?.lk || 'Check local demand, training costs and qualifications before you commit to a change.',
      nearby: mine ? saferNearby(mine.soc) : [],
      industry: industryOf(field),
    };
  }

  return { guide: g, job, blend, search, lookup, lists, saferNearby, consult, fields: Object.values(g.fields), source: exposure.source, wef, industryOf };
}
