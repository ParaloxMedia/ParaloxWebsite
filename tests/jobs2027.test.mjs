import test from 'node:test';
import assert from 'node:assert/strict';
import { JOB_PROFILES, findProfiles, taskOutlook } from '../src/data/jobs2027.js';
import { buildConsultation, LOCAL_ROLE_ADVICE, WORK_CONTEXTS, CAREER_STAGES, JOB_SOURCES } from '../src/data/jobs2027Market.js';

test('local job titles resolve to appropriate profiles', () => {
  for (const [query, id] of [[' QA engineer ', 'qa'], ['wordpress', 'web'], ['process associate', 'bpo'], ['garment merchandiser', 'apparel'], ['hotel receptionist', 'tourism'], ['cashier', 'retail'], ['field officer', 'agriculture']]) {
    assert.ok(findProfiles(query).some(p => p.id === id), query);
  }
  assert.equal(findProfiles('unlisted-specialism-xyz').length, 0);
});
test('all 20 roles have complete consultations across both markets and all work contexts', () => {
  assert.equal(JOB_PROFILES.length, 20);
  assert.equal(new Set(JOB_PROFILES.map(p => p.id)).size, 20);
  for (const role of JOB_PROFILES) {
    assert.equal(LOCAL_ROLE_ADVICE[role.id].length, 3);
    for (const market of ['lk', 'global']) for (const context of Object.keys(WORK_CONTEXTS)) for (const stage of Object.keys(CAREER_STAGES)) {
      const advice = buildConsultation(role, market, context, stage);
      for (const value of Object.values(advice)) assert.ok(typeof value === 'string' && value.trim().length > 0 && !value.includes('undefined'));
      assert.equal(advice.heading.includes('Sri Lanka'), market === 'lk');
    }
  }
});
test('consultation changes with market, client context and career stage', () => {
  const role = JOB_PROFILES[0];
  const base = buildConsultation(role, 'lk', 'local', 'working');
  assert.notEqual(base.outlook, buildConsultation(role, 'global', 'local', 'working').outlook);
  assert.notEqual(base.context, buildConsultation(role, 'lk', 'export', 'working').context);
  assert.notEqual(base.stage, buildConsultation(role, 'lk', 'local', 'starting').stage);
});
test('task outlook handles empty selections and threshold boundaries', () => {
  assert.equal(taskOutlook([]), 'Choose your tasks');
  const tasks = count => Array.from({length: 10}, (_, i) => ({kind: i < count ? 'assist' : 'human'}));
  assert.equal(taskOutlook(tasks(2)), 'Strong human-led core');
  assert.equal(taskOutlook(tasks(3)), 'A changing mix of work');
  assert.equal(taskOutlook(tasks(5)), 'A changing mix of work');
  assert.equal(taskOutlook(tasks(6)), 'More routine work to rethink');
});
test('source list includes global and Sri Lankan references', () => {
  assert.deepEqual(JOB_SOURCES.map(s => s.id), ['wef', 'anthropic', 'edb', 'slasscom']);
  for (const source of JOB_SOURCES) assert.equal(new URL(source.url).protocol, 'https:');
});
