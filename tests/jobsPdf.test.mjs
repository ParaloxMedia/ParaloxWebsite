import test from 'node:test';
import assert from 'node:assert/strict';
import { createJobsPdf } from '../src/lib/jobsPdf.js';
import { JOB_PROFILES } from '../src/data/jobs2027.js';
import { buildConsultation } from '../src/data/jobs2027Market.js';

test('all roles produce real three-page PDFs with personalised plans and source links', () => {
  for(const role of JOB_PROFILES) for(const market of ['lk','global']) {
    const advice=buildConsultation(role,market,'export','working');
    const doc=createJobsPdf({role,tasks:role.tasks,market,context:'export',stage:'working',goal:'adapt',advice,plan:[`Week 1: Track ${role.tasks[0].name}.`,`Week 2: ${advice.action}`,`Week 3: ${advice.stage}`,'Week 4: Review your progress.']});
    assert.equal(doc.getNumberOfPages(),3);
    const bytes=Buffer.from(doc.output('arraybuffer'));
    assert.equal(bytes.subarray(0,5).toString(),'%PDF-');
    assert.ok(bytes.toString('latin1').includes('/URI'));
    assert.ok(bytes.length>4000);
  }
});
