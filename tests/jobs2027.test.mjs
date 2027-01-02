// Jobs 2027: the exposure data, the markdown guide, search and the consultation report, and its PDF.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGuide, parseGuide, band, roleOf } from '../src/data/careerGuide.js';
import { createCareerReport } from '../src/lib/careerReportPdf.js';

const md = readFileSync(new URL('../src/content/career-paths.md', import.meta.url), 'utf8');
const data = JSON.parse(readFileSync(new URL('../src/data/jobExposure.json', import.meta.url), 'utf8'));
const G = createGuide(md, data);

test('the exposure data matches the Anthropic Economic Index figures', () => {
  assert.ok(data.jobs.length > 700);
  assert.deepEqual(G.job('15-1251'), { soc: '15-1251', title: 'Computer Programmers', ai: 75, share: 75 });
  assert.equal(G.job('53-3054').share, 0); // taxi drivers: AI only, robots are left out
  assert.ok(!('robots' in G.job('53-3054')));
  assert.equal(G.job('43-5021').share, 4); // couriers: their AI share, not the robot one
  assert.equal(G.lists.exposed[0].title, 'Computer Programmers');
  assert.ok(G.lists.exposed.every((j, i, a) => i === 0 || a[i - 1].share >= j.share));
});

test('every code in the guide exists in the data, and every field has paths and stages are complete', () => {
  const g = parseGuide(md);
  const codes = [...Object.values(g.fields).flatMap((f) => f.paths.flatMap((p) => p.jobs)), ...g.where.map((w) => w.soc), ...g.aliases.flatMap((a) => a.socs)];
  assert.deepEqual(codes.filter((c) => !G.job(c)), []);
  assert.ok(Object.keys(g.fields).length >= 12);
  for (const f of Object.values(g.fields)) {
    assert.ok(f.title && f.lk && f.paths.length >= 3, f.id);
    for (const p of f.paths) assert.ok(p.chooseIf && p.firstStep && p.learn.length && p.bestFor.length, `${f.id}: ${p.title}`);
  }
  for (const id of ['student-early', 'student-final', 'graduate', 'pro-early', 'pro-mid', 'pro-senior', 'pro-lead', 'switching']) {
    const s = g.stages[id];
    assert.ok(s && s.headline && s.actions.length === 3 && s.plan.length === 3 && ['early', 'mid', 'senior'].includes(s.favour), id);
  }
  assert.ok(g.aliases.every((a) => !a.field || g.fields[a.field]), 'alias fields exist');
});

test('search finds the titles people type, then any occupation', () => {
  assert.equal(G.lookup('graphic designer').soc, '27-1024');
  assert.equal(G.lookup('tuk tuk driver').soc, '53-3054');
  assert.equal(G.lookup('Software Engineer').field, 'computer-science');
  assert.equal(G.lookup('dental hyg').title, 'Dental Hygienists');
  assert.equal(G.search('graph').filter((j) => j.soc === '27-1024').length, 1); // no duplicate of the same job
  assert.equal(G.lookup('zzzz'), null);
});

test('newer titles: two-job roles average both, and unknown titles find the closest job by words', () => {
  const ai = G.lookup('AI consultant');
  assert.equal(ai.label, 'AI Consultant');
  assert.deepEqual(ai.socs, ['13-1111', '15-1221']);
  assert.equal(ai.ai, Math.round((G.job('13-1111').ai + G.job('15-1221').ai) / 2));
  assert.equal(ai.share, ai.ai);
  assert.match(G.consult({ who: 'pro', job: ai, level: '2-5' }).summary, /of the work of AI consultant/);
  assert.equal(G.lookup('pickme driver').soc, '53-3054');
  const near = G.lookup('senior data analyst');
  assert.equal(near.via, 'words');
  assert.equal(near.soc, '15-2051');
  assert.equal(G.lookup('blockchain consultant').soc, '13-1111');
  assert.equal(G.blend(['15-1252', 'nope'], 'Dev').soc, '15-1252');
  assert.equal(roleOf(G.lookup('farmer').soc), 'farm');
});

test('risk bands', () => {
  assert.equal(band(75).id, 'high');
  assert.equal(band(37).id, 'medium');
  assert.equal(band(5).id, 'low');
});

test('a first-year graphic design student gets paths ranked by risk and fit', () => {
  const r = G.consult({ who: 'student', field: 'graphic-design', level: 'early' });
  assert.equal(r.stage.id, 'student-early');
  assert.equal(r.paths.length, 4);
  assert.equal(r.best.title, 'UI and product design'); // low share and fits an early stage
  assert.deepEqual(r.range, [Math.min(...r.paths.map((p) => p.share)), Math.max(...r.paths.map((p) => p.share))]);
  assert.match(r.summary, /^For graphic design students, AI already does \d+% to \d+% of the work in the jobs ahead\./);
  assert.equal(r.ai, null);
});

test('a senior software engineer is pointed toward leading, with their own number', () => {
  const r = G.consult({ who: 'pro', job: G.lookup('software engineer'), level: '10+' });
  assert.equal(r.share, 69);
  assert.equal(r.band.id, 'high');
  assert.equal(r.stage.id, 'pro-lead');
  assert.equal(r.best.title, 'Engineering lead or solutions architect');
  assert.match(r.summary, /^AI already does 69% of the work of software developers\./);
  assert.ok(r.nearby.every((n) => n.share < 69));
});

test('a job with no study field gets safer nearby jobs and growing trades', () => {
  const r = G.consult({ who: 'switch', job: G.lookup('tuk tuk driver'), level: '2-5' });
  assert.equal(r.stage.id, 'switching');
  assert.match(r.summary, /^AI already does almost none of the work of taxi drivers\./);
  assert.ok(r.paths.length >= 3);
  assert.ok(r.paths.every((p) => p.share < 82));
  assert.ok(r.best.share <= 10);
});

test('a low-risk job is told to grow within it', () => {
  const r = G.consult({ who: 'pro', job: G.lookup('electrician'), level: '5-10' });
  assert.match(r.summary, /strong human core/);
});

test('a final-year student is never recommended a senior-only path', () => {
  for (const f of G.fields) {
    const r = G.consult({ who: 'student', field: f.id, level: 'final' });
    assert.ok(r.best.bestFor.includes('early'), `${f.id}: ${r.best.title}`);
  }
  const ai = G.consult({ who: 'student', field: 'ai-engineering', level: 'final' });
  assert.match(ai.summary, /^For AI engineering and machine learning students/);
});

test('the report PDF is made with the paths and the plan', () => {
  const r = G.consult({ who: 'student', field: 'data-science', level: 'final' });
  const doc = createCareerReport(r);
  const bytes = doc.output('arraybuffer');
  assert.ok(bytes.byteLength > 3000);
  assert.equal(new TextDecoder().decode(new Uint8Array(bytes).slice(0, 5)), '%PDF-');
  assert.ok(doc.getNumberOfPages() >= 2);
});

const wef = JSON.parse(readFileSync(new URL('../src/data/wef2027.json', import.meta.url), 'utf8'));
const GW = createGuide(md, data, wef);

test('the WEF outlook matches the Future of Jobs Report 2027 figures', () => {
  assert.equal(wef.source.title, 'Future of Jobs Report 2027');
  assert.deepEqual([wef.headline.created.value, wef.headline.displaced.value, wef.headline.net.value], [217, 128, 89]);
  assert.equal(wef.industries.length, 28);
  const aviation = wef.industries.find((i) => i.name === 'Aviation');
  assert.deepEqual(aviation.churn, { here: 12, global: 23 });
  assert.deepEqual(aviation.keyRoles[0], { role: 'Commercial pilots', net: 22, global: null });
  assert.equal(aviation.page, 255);
  const sa = wef.regions.find((r) => r.name === 'Southern Asia');
  assert.deepEqual([sa.churn.here, sa.skillDisruption.here, sa.page], [32, 51, 244]);
  assert.ok(!wef.economies.some((e) => e.name === 'Sri Lanka'), 'no Sri Lanka profile: the page says so');
  for (const p of [...wef.industries, ...wef.regions]) {
    assert.ok(p.notable && p.churn && p.skillDisruption && p.keyRoles.length >= 3, p.name);
    assert.equal(p.skillsOnTheRise.length, 5, p.name);
    assert.ok(p.keyRoles.every((k) => k.role && Number.isFinite(k.net)), p.name);
  }
});

test('every study field points to a WEF industry, and the report carries it into the PDF', () => {
  for (const f of GW.fields) assert.ok(GW.industryOf(f), `${f.id}: ${f.wef}`);
  const r = GW.consult({ who: 'student', field: 'hospitality', level: 'final' });
  assert.equal(r.industry.name, 'Travel and tourism');
  const pro = GW.consult({ who: 'pro', job: GW.lookup('accountant'), level: '2-5' });
  assert.equal(pro.industry.name, 'Professional services');
  assert.equal(G.consult({ who: 'student', field: 'law', level: 'early' }).industry, null, 'works without WEF data');
  const size = (x) => createCareerReport(x).output('arraybuffer').byteLength;
  assert.ok(size(r) > size({ ...r, industry: null }) + 300, 'the PDF has the industry section');
});

test('the hero mascot dresses for the job that was checked', () => {
  const role = (q) => roleOf(G.lookup(q).soc);
  assert.equal(role('software engineer'), 'tech');
  assert.equal(role('tuk tuk driver'), 'driver');
  assert.equal(role('nurse'), 'health');
  assert.equal(role('teacher'), 'teacher');
  assert.equal(role('graphic designer'), 'creative');
  assert.equal(role('video editor'), 'media');
  assert.equal(role('accountant'), 'office');
  assert.equal(roleOf('47-2031'), 'trades');
  assert.equal(roleOf('35-1011'), 'chef');
  assert.equal(roleOf('45-2092'), 'farm');
  assert.equal(roleOf('99-9999'), 'default');
});
