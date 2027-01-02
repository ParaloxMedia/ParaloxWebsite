// Builds src/data/jobExposure.json for /jobs-2027 from Anthropic's Economic Index data (CC BY 4.0):
//   labor_market_impacts/2026_12/job_exposure.csv    observed AI exposure per occupation (Dec 2026)
//   robot_exposure/robot_exposure_tasks.csv          robot exposure tier and time share per task
// Download both from https://huggingface.co/datasets/Anthropic/EconomicIndex into one folder, then:
//   node scripts/build-job-exposure.mjs <folder>
//
// For each occupation (O*NET-SOC, 6-digit):
//   ai     = Anthropic's observed exposure: how much of the job's tasks Claude is already used for at work.
//   robots = share of the job's working time spent on tasks a robot can already do in a real, human
//            work setting (exposure tier E2 or E3), from the detailed .00 occupation where there is one.
//   share  = the larger of the two, the figure shown first. Both parts are shown with it.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
if (!dir) { console.error('Usage: node scripts/build-job-exposure.mjs <folder with job_exposure.csv and robot_exposure_tasks.csv>'); process.exit(1); }

/** RFC 4180 CSV: quoted fields may hold commas, quotes and line breaks. */
function* csvRows(text) {
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false; } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') yield row;
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); yield row; }
}
function table(file) {
  const it = csvRows(readFileSync(join(dir, file), 'utf8'));
  const head = it.next().value;
  return { head, rows: it };
}

const robots = new Map(); // onetsoc_code → { title, e2 }
{
  const { head, rows } = table('robot_exposure_tasks.csv');
  const at = (k) => head.indexOf(k);
  const [C, T, S, E] = ['onetsoc_code', 'occupation_title', 'time_share', 'exposure_tier'].map(at);
  for (const r of rows) {
    const o = robots.get(r[C]) || { title: r[T], e2: 0 };
    if (r[E] === 'E2' || r[E] === 'E3') o.e2 += Number(r[S]) || 0;
    robots.set(r[C], o);
  }
}
const robotFor = (soc) => {
  const main = robots.get(`${soc}.00`);
  if (main) return main.e2;
  const subs = [...robots.entries()].filter(([k]) => k.startsWith(soc)).map(([, v]) => v.e2);
  return subs.length ? subs.reduce((a, b) => a + b, 0) / subs.length : 0;
};

const jobs = [];
{
  const { head, rows } = table('job_exposure.csv');
  const [C, T, X] = ['occ_code', 'title', 'observed_exposure'].map((k) => head.indexOf(k));
  for (const r of rows) {
    const ai = Math.round(Number(r[X]) * 100);
    const rb = Math.round(Math.min(1, robotFor(r[C])) * 100);
    jobs.push([r[C], r[T], ai, rb]);
  }
}
jobs.sort((a, b) => a[1].localeCompare(b[1]));
const out = { source: 'Anthropic Economic Index: observed exposure (Dec 2026) and robot exposure (Sep 2026), CC BY 4.0. Tasks: O*NET.', fields: ['soc', 'title', 'ai', 'robots'], jobs };
writeFileSync(new URL('../src/data/jobExposure.json', import.meta.url), `${JSON.stringify(out)}\n`);
console.log(`${jobs.length} occupations written to src/data/jobExposure.json`);
