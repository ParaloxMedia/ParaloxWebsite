import test from 'node:test';
import assert from 'node:assert/strict';
import { createJobsReport } from '../src/lib/jobsReport.js';
import { JOB_PROFILES } from '../src/data/jobs2027.js';
import { buildConsultation } from '../src/data/jobs2027Market.js';
const inputs = role => ({ role, tasks: role.tasks, market:'lk',context:'export',stage:'working',goal:'adapt',advice:buildConsultation(role,'lk','export','working'),plan:['Week 1: Audit your work.','Week 2: Build a sample.','Week 3: Review quality.','Week 4: Measure progress.'] });
test('every role produces a complete standalone report with print styling and source links', () => {
 for (const role of JOB_PROFILES) {
  const html=createJobsReport(inputs(role));
  assert.equal((html.match(/<section class="page">/g)||[]).length,3);
  assert.ok(html.includes('@page{size:A4'));
  assert.ok(html.includes('WEF') && html.includes('SLASSCOM'));
  assert.ok(html.includes('Overseas') || html.includes('overseas'));
  assert.ok(!html.includes('undefined'));
  assert.ok(!html.includes('<script'));
 }
});
test('report escapes text so imported profile content cannot become markup', () => {
 const role={...JOB_PROFILES[0],title:'<img src=x onerror=alert(1)>'};
 const html=createJobsReport(inputs(role));
 assert.ok(!html.includes('<img src=x'));
 assert.ok(html.includes('&lt;img src=x'));
});
test('task landscape uses only selected tasks', () => {
 const data=inputs(JOB_PROFILES[0]);data.tasks=[data.role.tasks[0]];
 const html=createJobsReport(data);
 assert.ok(html.includes(data.tasks[0].name));
 assert.ok(!html.includes(data.role.tasks[1].name));
 assert.equal((html.match(/No selected tasks\./g)||[]).length,2);
});
