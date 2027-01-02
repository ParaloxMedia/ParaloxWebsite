// Builds src/data/wef2027.json from the WEF Future of Jobs Report 2027 (December 2026).
// The PDF is not kept in the repo (WEF reserves reproduction rights); download it from
// https://www.weforum.org/reports/the-future-of-jobs-report-2027/ and run:
//   node scripts/build-wef-2027.mjs /path/to/WEF_Future_of_Jobs_Report_2027.pdf
// Only figures printed in the report are taken; nothing is estimated here.
import fs from 'node:fs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';

const file = process.argv[2];
if (!file) { console.error('usage: node scripts/build-wef-2027.mjs <report.pdf>'); process.exit(1); }

const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)), disableFontFace: true }).promise;
const pages = [];
for (let i = 1; i <= doc.numPages; i++) {
  const tc = await (await doc.getPage(i)).getTextContent();
  const rows = []; let line = ''; let lastY = null;
  for (const it of tc.items) {
    const y = Math.round(it.transform[5]);
    if (lastY !== null && Math.abs(y - lastY) > 2) { rows.push(line); line = ''; }
    line += it.str; lastY = y;
  }
  rows.push(line);
  pages.push(rows.map((r) => r.trim()).filter(Boolean));
}

const num = (s) => Number(String(s).replace('−', '-').replace('+', ''));
const after = (rows, marker, n) => {
  const i = rows.findIndex((r) => marker.test(r));
  return i < 0 ? [] : rows.slice(i + 2, i + 2 + n); // skips the "0 100" axis row
};

function keyRoles(rows) {
  const start = rows.findIndex((r) => /Net Global$/.test(r));
  const out = []; let name = '';
  for (const r of rows.slice(start + 1)) {
    if (r.startsWith('Future of Jobs Report')) break;
    const m = r.match(/^([+−-]?\d+)(?:\s+([+−-]?\d+))?$/);
    if (m) { out.push({ role: name.trim(), net: num(m[1]), global: m[2] !== undefined ? num(m[2]) : null }); name = ''; }
    else name += ' ' + r;
  }
  return out;
}

function profile(p1, p2, kind) {
  const name = p1[1].replace(/^1 \/ 2/, '').trim();
  const t = p1.join('\n');
  const notable = t.split('Notable trends\n')[1]?.split('\nTrends expected to drive')[0].replace(/\n/g, ' ').replace(/- /g, '-').replace(/ ,/g, ',');
  const churn = t.match(/(\d+)% of roles are set to\nstructurally shift by 2032\n\(global (\d+)%\)/);
  const t2 = p2.join('\n');
  const disr = t2.match(/(\d+)% of today’s workers’ core\nskills are expected to be\ndisrupted by 2032 \(global (\d+)%\)/);
  const size = t2.match(/(\d+)% of employers expect workforce size to\nincrease \(global (\d+)%\)/);
  const up = t2.split('upskilling outlook\n')[1]?.split('\n').slice(0, 9) || [];
  const pct = (label) => { const i = up.findIndex((r) => r.includes(label)); const m = up[i + 1]?.match(/(\d+)% (\d+)%/); return m ? { here: +m[1], global: +m[2] } : null; };
  return {
    kind, name,
    notable,
    churn: churn && { here: +churn[1], global: +churn[2] },
    keyRoles: keyRoles(p1),
    skillDisruption: disr && { here: +disr[1], global: +disr[2] },
    coreSkills: after(p2, /^Top skills re.uired now/, 5),
    skillsOnTheRise: after(p2, /^Top skills to be increasing in use/, 5),
    training: { none: pct('No training'), upskilledInRole: pct('Upskilled in current role'), redeployed: pct('Upskilled then re-deployed'), unlikely: pct('Unlikely to be upskilled') },
    workforceGrowth: size && { here: +size[1], global: +size[2] },
    page: null,
  };
}

const profiles = [];
for (let i = 0; i < pages.length - 1; i++) {
  const head = pages[i][0];
  if (!['Industry profile', 'Region profile', 'Economy profile'].includes(head) || !pages[i][1]?.startsWith('1 / 2')) continue;
  const p = profile(pages[i], pages[i + 1], head.split(' ')[0].toLowerCase());
  p.page = i + 1;
  profiles.push(p);
}

const bad = profiles.filter((p) => !p.churn || !p.skillDisruption || p.keyRoles.length < 3 || p.skillsOnTheRise.length !== 5);
if (bad.length) console.warn('incomplete:', bad.map((p) => `${p.kind}:${p.name}`).join(', '));

// Figures from the report's text (Key findings p.6-8, chapter 2 p.22-25), with the page they are on.
const headline = {
  employers: 1500, economies: 55, industries: 28, workers: '24 million',
  created: { value: 217, unit: 'million jobs', page: 6 },
  displaced: { value: 128, unit: 'million jobs', page: 6 },
  net: { value: 89, unit: 'million jobs', share: 6, page: 6 },
  aiNetJobs: { value: 0.4, unit: 'million jobs', page: 6 },
  aiGrowthDriver: { value: 60, page: 6 },
  skillsChange: { value: 40, previous: 39, page: 7 },
  needTraining: { of100: 64, upskilledInRole: 31, redeployed: 19, unlikely: 14, previous: 59, page: 7 },
  aiDeployment: { value: 79, augmented: 40, autonomous: 38, page: 8 },
  redesignJobs: { value: 59, page: 7 },
  degreesRelevance: { value: 23, page: 7 },
  programmingFall: { value: 24, page: 7 },
  aiLiteracyRise: { value: 82, page: 7 },
};
const fastestGrowing = [
  ['Security management specialists', 44], ['Process automation specialists', 43], ['AI and machine learning specialists', 38],
  ['Internet of things specialists', 35], ['Data warehousing specialists', 35], ['Information security analysts', 34],
  ['Mathematicians, actuaries and statisticians', 33], ['Nurses', 33], ['Full stack engineers', 32], ['Big data specialists', 31],
  ['Broadcasting technicians', 29], ['Data analysts and scientists', 25],
].map(([role, net]) => ({ role, net, page: 22 }));
const fastestDeclining = [
  ['Postal workers', -30], ['Data entry clerks', -26], ['Material-recording and stock-keeping clerks', -25],
  ['Web developers', -22], ['Software testers', -16], ['Cashiers', -16], ['Telemarketers', -14],
].map(([role, net]) => ({ role, net, page: 22 }));
const largestGains = [
  ['Agricultural workers', 12], ['Construction trades workers', 10], ['Nurses', 8], ['Gardeners, horticultural and nursery workers', 8],
  ['Food and beverage serving workers', 7], ['Social work and counselling professionals', 5], ['Health technologists and technicians', 4],
  ['Personal care workers', 4], ['Food processing workers', 4], ['Fishing and hunting workers', 3], ['Primary school and early childhood teachers', 2],
].map(([role, millions]) => ({ role, millions, page: 25 }));
const largestLosses = [['Cashiers', -11], ['Material-recording and stock-keeping clerks', -5], ['Administrative assistants', -5]]
  .map(([role, millions]) => ({ role, millions, page: 25 }));

const out = {
  source: {
    title: 'Future of Jobs Report 2027',
    publisher: 'World Economic Forum',
    published: 'December 2026',
    survey: 'Future of Jobs Survey 2026',
    period: '2027–2032',
    url: 'https://www.weforum.org/reports/the-future-of-jobs-report-2027/',
    note: 'Employer survey expectations, not forecasts of any one person’s job. The report has no Sri Lanka economy profile; Southern Asia is the nearest region.',
  },
  headline, fastestGrowing, fastestDeclining, largestGains, largestLosses,
  industries: profiles.filter((p) => p.kind === 'industry'),
  regions: profiles.filter((p) => p.kind === 'region'),
  economies: profiles.filter((p) => p.kind === 'economy').map(({ name, churn, skillDisruption, keyRoles, skillsOnTheRise, workforceGrowth, page }) => ({ name, churn, skillDisruption, keyRoles, skillsOnTheRise, workforceGrowth, page })),
};
fs.writeFileSync(new URL('../src/data/wef2027.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
console.log(`industries ${out.industries.length}, regions ${out.regions.length}, economies ${out.economies.length}`);
