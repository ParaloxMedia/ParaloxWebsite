import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost } from '../functions/api/livekit-lead.js';

const secret = 'x'.repeat(48);
const makeRequest = (body, auth = `Bearer ${secret}`, type = 'application/json') => new Request('https://example.test/api/livekit-lead', { method: 'POST', headers: { 'Content-Type': type, ...(auth ? { Authorization: auth } : {}) }, body });
function setup() {
const rows = new Map();
const DB = { prepare(sql) { assert.match(sql, /INSERT OR IGNORE/); return { bind(...args) { return { async run() { if (!rows.has(args[0])) rows.set(args[0], args); } }; } }; } };
return { rows, env: { DB, LIVEKIT_LEAD_SECRET: secret } };
}

test('authentication fails closed before writing', async () => {
const { rows, env } = setup();
assert.equal((await onRequestPost({ request: makeRequest('{}'), env: { DB: env.DB } })).status, 503);
assert.equal((await onRequestPost({ request: makeRequest('{}', ''), env })).status, 401);
assert.equal((await onRequestPost({ request: makeRequest('{}', 'Bearer wrong'), env })).status, 401);
assert.equal(rows.size, 0);
});

test('validates content, JSON, job identity, and size', async () => {
    const { rows, env } = setup();
    assert.equal((await onRequestPost({ request: makeRequest('{}', undefined, 'text/plain'), env })).status, 415);
    assert.equal((await onRequestPost({ request: makeRequest('{'), env })).status, 400);
    assert.equal((await onRequestPost({ request: makeRequest(JSON.stringify({ job_id: '../bad' })), env })).status, 400);
    assert.equal((await onRequestPost({ request: makeRequest('x'.repeat(65537)), env })).status, 413);
    assert.equal(rows.size, 0);
    });

    test('stores discussion and contact once per job without overwriting CRM edits', async () => {
        const { rows, env } = setup();
        const payload = { job_id: 'AJ_123', summary: 'Discussed social media growth.', results: { contact_identification: { contact_name: 'Ada', work_email: 'ADA@EXAMPLE.TEST', phone_number: '+15550100', company_name: 'Example', finished: 'yes' } } };
        assert.equal((await onRequestPost({ request: makeRequest(JSON.stringify(payload)), env })).status, 200);
        const row = rows.get('livekit:AJ_123');
        assert.equal(row[3], 'Ada');
        assert.equal(row[4], 'ada@example.test');
        assert.equal(row[5], '+15550100');
        assert.equal(row[6], 'Example');
        assert.match(row[8], /Discussed social media growth/);
        assert.match(row[8], /phone_number/);
        assert.equal(JSON.parse(row[9]).livekitJobId, 'AJ_123');
        payload.summary = 'retry must not overwrite';
        await onRequestPost({ request: makeRequest(JSON.stringify(payload)), env });
        assert.equal(rows.size, 1);
        assert.doesNotMatch(rows.get('livekit:AJ_123')[8], /retry must not overwrite/);
    })