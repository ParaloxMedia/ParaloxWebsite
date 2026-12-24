// Receives an authenticated LiveKit Agent Builder call summary and creates one CRM lead per job.
const reply = (status, body) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const clean = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';

async function authorized(actual, secret) {
    if (!actual || !secret || secret.length < 32) return false;
    const enc = new TextEncoder();
    const [a, b] = await Promise.all([actual, `Bearer ${secret}`].map(v => crypto.subtle.digest('SHA-256', enc.encode(v))));
    const x = new Uint8Array(a), y = new Uint8Array(b);
    let diff = 0;
    for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
    return diff === 0;
}

async function readBody(request) {
    if (!request.body) return '';
    const reader = request.body.getReader(), decoder = new TextDecoder();
    let size = 0, body = '';
    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 65536) { await reader.cancel(); return null; }
        body += decoder.decode(value, { stream: true });
    }
    return body + decoder.decode();
}

export async function onRequestPost({ request, env }) {
    if (!env.DB || !env.LIVEKIT_LEAD_SECRET) return reply(503, { ok: false });
    if (!await authorized(request.headers.get('Authorization'), env.LIVEKIT_LEAD_SECRET)) return reply(401, { ok: false });
    if (!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')) return reply(415, { ok: false });
    const raw = await readBody(request);
    if (raw === null) return reply(413, { ok: false });
    let payload;
    try { payload = JSON.parse(raw); } catch { return reply(400, { ok: false }); }
    if (!payload || typeof payload !== 'object' || !/^[A-Za-z0-9_-]{1,128}$/.test(payload.job_id || '')) return reply(400, { ok: false });
    const results = payload.results && typeof payload.results === 'object' && !Array.isArray(payload.results) ? payload.results : {};
    const contact = results.contact_identification && typeof results.contact_identification === 'object' ? results.contact_identification : {};
    const summary = clean(payload.summary, 10000);
    const details = JSON.stringify(results, null, 2).slice(0, 20000);
    const message = [summary, details !== '{}' ? `Collected details:\n${details}` : ''].filter(Boolean).join('\n\n');
    const at = new Date().toISOString();
    const data = JSON.stringify({ livekitJobId: payload.job_id, startedAt: clean(payload.started_at, 64), endedAt: clean(payload.ended_at, 64) });
    await env.DB.prepare("INSERT OR IGNORE INTO leads (id, created_at, updated_at, name, email, phone, company, source, interest, message, stage, notes, data) VALUES (?, ?, ?, ?, ?, ?, ?, 'livekit', ?, ?, 'new', '', ?)")
    .bind(`livekit:${payload.job_id}`, at, at, clean(contact.contact_name, 200) || 'Voice visitor', clean(contact.work_email, 200).toLowerCase(), clean(contact.phone_number, 80), clean(contact.company_name, 200), clean(contact.discussion_summary, 300) || 'Voice call', message, data).run();
    return reply(200, { ok: true });
}