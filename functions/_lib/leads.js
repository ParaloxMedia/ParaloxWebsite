// Shared by /api/lead (website forms) and /api/admin/leads (the CMS).
import { bad } from './util.js';

export const STAGES = ['new', 'contacted', 'proposal', 'won', 'lost'];
export const SOURCES = ['contact', 'founder', 'manual', 'livekit', 'enquiry', 'check'];
export const POTENTIALS = ['high', 'potential', 'low', 'unrated'];

const TEXT = { name: 200, email: 200, phone: 60, company: 200, interest: 500, message: 10000, notes: 20000 };

export const shapeLead = (r) => ({
  id: r.id, createdAt: r.created_at, updatedAt: r.updated_at, updatedBy: r.updated_by,
  name: r.name, email: r.email, phone: r.phone, company: r.company, source: r.source,
  interest: r.interest, message: r.message, stage: r.stage, value: r.value,
  followUp: r.follow_up, notes: r.notes, potential: r.potential || null, data: JSON.parse(r.data || '{}'),
});

/** Checks and tidies the editable fields in body. Returns { fields } or { error: Response }. */
export function cleanLead(body, { partial = false } = {}) {
  const f = {};
  for (const [k, max] of Object.entries(TEXT)) {
    if (body[k] === undefined) continue;
    if (body[k] !== null && typeof body[k] !== 'string') return { error: bad(`${k} must be text`) };
    f[k] = String(body[k] ?? '').trim().slice(0, max);
  }
  if (body.stage !== undefined) {
    if (!STAGES.includes(body.stage)) return { error: bad('Unknown stage') };
    f.stage = body.stage;
  }
  if (body.potential !== undefined) {
    if (body.potential !== null && !POTENTIALS.includes(body.potential)) return { error: bad('Unknown potential') };
    f.potential = body.potential;
  }
  if (body.value !== undefined) {
    const v = body.value === '' || body.value === null ? null : Number(body.value);
    if (v !== null && (!Number.isFinite(v) || v < 0 || v > 1e9)) return { error: bad('Value must be a positive number') };
    f.value = v;
  }
  if (body.followUp !== undefined) {
    const d = body.followUp || null;
    if (d !== null && !/^\d{4}-\d{2}-\d{2}$/.test(d)) return { error: bad('Follow-up must be a date') };
    f.follow_up = d;
  }
  if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) return { error: bad('Check the email address') };
  if (f.email) f.email = f.email.toLowerCase();
  if (!partial && !f.name) return { error: bad('Add a name') };
  if (partial && f.name === '') return { error: bad('Add a name') };
  return { fields: f };
}
