// CRM: /admin/leads. Enquiries from the Contact and Founder forms, plus leads added by
// hand, moved through stages in a table or a drag-and-drop board.
import { useEffect, useState } from 'react';
import { Icon } from './icons';
import { A, Empty, Pill, csvCell, downloadCsv, fmtDate, fmtTime, go, initials } from './ui';

export const LEAD_STAGES = {
  new: { label: 'New', tone: 'violet' },
  contacted: { label: 'Contacted', tone: 'blue' },
  proposal: { label: 'Proposal', tone: 'amber' },
  won: { label: 'Won', tone: 'green' },
  lost: { label: 'Lost', tone: 'grey' },
};
const SOURCES = { contact: 'Contact form', founder: 'Founder consultation', enquiry: 'Project enquiry', check: 'Business Check', livekit: 'Voice agent', manual: 'Added by hand' };
export const POTENTIAL = {
  high: { label: 'High potential', tone: 'green' },
  potential: { label: 'Potential', tone: 'blue' },
  low: { label: 'Low potential', tone: 'grey' },
  unrated: { label: 'Needs a call', tone: 'amber' },
};
const PotentialPill = ({ p }) => (POTENTIAL[p] ? <Pill tone={POTENTIAL[p].tone}>{POTENTIAL[p].label}</Pill> : <span className="muted">—</span>);
const EXTRA = [['topic', 'Topic'], ['duration', 'Session'], ['preferredTime', 'Preferred time'], ['page', 'Sent from page']];

const money = (v) => (v || v === 0 ? `LKR ${Number(v).toLocaleString('en-US', { maximumFractionDigits: 0 })}` : '—');
const today = () => new Date().toISOString().slice(0, 10);
const due = (l) => l.followUp && l.followUp <= today() && !['won', 'lost'].includes(l.stage);
const sum = (list) => list.reduce((t, l) => t + (Number(l.value) || 0), 0);

function FollowUp({ lead }) {
  if (!lead.followUp) return <span className="muted">—</span>;
  return <span className={due(lead) ? 'adm-due' : 'muted'}>{due(lead) && <Icon n="info" size={14} />}{fmtDate(lead.followUp)}</span>;
}

function LeadTable({ leads }) {
  return (
    <div className="adm-table-wrap">
      <table className="adm-table">
        <thead><tr><th>Lead</th><th className="hide-sm">Company</th><th className="hide-md">Interested in</th><th className="hide-md">Received</th><th className="hide-sm">Follow-up</th><th className="hide-sm">Value</th><th className="hide-sm">Potential</th><th>Stage</th></tr></thead>
        <tbody>
          {leads.map((l) => (
            <tr key={l.id} onClick={() => go(`/admin/leads/${l.id}`)}>
              <td><span className="adm-person"><i>{initials(l.name)}</i><span><b>{l.name}</b><small>{[l.email || l.phone, SOURCES[l.source] || l.source].filter(Boolean).join(' · ')}</small></span></span></td>
              <td className="muted hide-sm">{l.company || '—'}</td>
              <td className="muted hide-md">{l.interest || '—'}</td>
              <td className="muted hide-md">{fmtDate(l.createdAt)}</td>
              <td className="hide-sm"><FollowUp lead={l} /></td>
              <td className="muted hide-sm">{money(l.value)}</td>
              <td className="hide-sm"><PotentialPill p={l.potential} /></td>
              <td><Pill tone={LEAD_STAGES[l.stage]?.tone}>{LEAD_STAGES[l.stage]?.label || l.stage}</Pill></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function LeadBoard({ leads, onMove }) {
  const [over, setOver] = useState(null);
  const [dragId, setDragId] = useState(null);
  const drop = (stage) => (e) => {
    e.preventDefault(); setOver(null);
    const lead = leads.find((l) => l.id === (e.dataTransfer.getData('text/plain') || dragId));
    if (lead && lead.stage !== stage) onMove(lead, stage);
  };
  return (
    <div className="adm-board">
      {Object.entries(LEAD_STAGES).map(([k, s]) => {
        const col = leads.filter((l) => l.stage === k);
        return (
          <div key={k} className={`adm-board-col${over === k ? ' over' : ''}`}
            onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (over !== k) setOver(k); }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(null); }}
            onDrop={drop(k)}>
            <div className="adm-board-head"><Pill tone={s.tone}>{s.label}</Pill><em>{col.length}</em><span className="grow" /><small>{sum(col) ? money(sum(col)) : ''}</small></div>
            <div className="adm-board-list">
              {col.map((l) => (
                <A key={l.id} to={`/admin/leads/${l.id}`} className={`adm-board-card${dragId === l.id ? ' dragging' : ''}`} draggable
                  onDragStart={(e) => { e.dataTransfer.setData('text/plain', l.id); e.dataTransfer.effectAllowed = 'move'; setDragId(l.id); }}
                  onDragEnd={() => { setDragId(null); setOver(null); }}>
                  <b>{l.name}</b>
                  {(l.company || l.interest) && <small>{[l.company, l.interest].filter(Boolean).join(' · ')}</small>}
                  {POTENTIAL[l.potential] && <span className="adm-board-pot"><PotentialPill p={l.potential} /></span>}
                  <span className="adm-board-meta">
                    {l.value ? <span>{money(l.value)}</span> : null}
                    {l.followUp && <FollowUp lead={l} />}
                    {!l.value && !l.followUp && <span className="muted">{fmtDate(l.createdAt)}</span>}
                  </span>
                </A>
              ))}
              {!col.length && <p className="adm-board-none">Drop a lead here</p>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function exportLeads(leads) {
  const keys = ['createdAt', 'name', 'email', 'phone', 'company', 'source', 'interest', 'stage', 'value', 'followUp', 'message', 'notes'];
  downloadCsv('paralox-leads', [keys.map(csvCell).join(','), ...leads.map((l) => keys.map((k) => l[k]).map(csvCell).join(','))]);
}

export function Leads({ leads, onSave, offline }) {
  const [tab, setTab] = useState('open');
  const [q, setQ] = useState('');
  const [source, setSource] = useState('');
  const [pot, setPot] = useState('');
  const [mode, setMode] = useState(() => localStorage.getItem('adm:leads-view') || 'board');
  useEffect(() => { localStorage.setItem('adm:leads-view', mode); }, [mode]);
  const match = (l) => (!source || l.source === source) && (!pot || l.potential === pot)
    && (!q || `${l.name} ${l.email} ${l.phone} ${l.company} ${l.interest}`.toLowerCase().includes(q.toLowerCase()));
  const base = leads.filter(match);
  const tabs = [['open', 'Open', (l) => !['won', 'lost'].includes(l.stage)], ['due', 'Follow-up due', due], ['all', 'All', () => true],
    ...Object.entries(LEAD_STAGES).map(([k, v]) => [k, v.label, (l) => l.stage === k])];
  const inTab = tabs.find((t) => t[0] === tab)[2];
  const list = mode === 'board' ? base : base.filter(inTab);
  const open = leads.filter((l) => !['won', 'lost'].includes(l.stage));
  const won = leads.filter((l) => l.stage === 'won');
  const closed = won.length + leads.filter((l) => l.stage === 'lost').length;
  return (
    <>
      <div className="adm-stats">
        <div className="adm-stat feature"><div className="adm-stat-head"><span>Open leads</span></div><div className="adm-stat-body"><b>{open.length}</b><small>{leads.filter((l) => l.stage === 'new').length} new · {open.filter((l) => l.potential === 'high').length} high potential</small></div></div>
        <div className="adm-stat"><div className="adm-stat-head"><span>Pipeline value</span></div><div className="adm-stat-body"><b>{money(sum(open))}</b><small>expected, open leads</small></div></div>
        <div className="adm-stat"><div className="adm-stat-head"><span>Won</span></div><div className="adm-stat-body"><b>{money(sum(won))}</b><small>{won.length} deal{won.length === 1 ? '' : 's'}{closed ? `, ${Math.round((won.length / closed) * 100)}% win rate` : ''}</small></div></div>
        <div className="adm-stat"><div className="adm-stat-head"><span>Follow-ups due</span></div><div className="adm-stat-body"><b>{leads.filter(due).length}</b><small>today or overdue</small></div></div>
      </div>
      <section className="adm-card flush">
        {mode === 'table' && (
          <div className="adm-tabs">
            {tabs.map(([k, l, f]) => <button type="button" key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}<em>{base.filter(f).length}</em></button>)}
          </div>
        )}
        <div className="adm-toolbar">
          <label className="adm-input-ic"><Icon n="search" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email, company" /></label>
          <select value={source} onChange={(e) => setSource(e.target.value)}><option value="">All sources</option>{Object.entries(SOURCES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <select value={pot} onChange={(e) => setPot(e.target.value)}><option value="">Any potential</option>{Object.entries(POTENTIAL).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
          <span className="grow" />
          <div className="adm-toggle" role="group" aria-label="View">
            <button type="button" className={mode === 'board' ? 'on' : ''} onClick={() => setMode('board')}><Icon n="layers" size={16} /> Board</button>
            <button type="button" className={mode === 'table' ? 'on' : ''} onClick={() => setMode('table')}><Icon n="menu" size={16} /> Table</button>
          </div>
          <button type="button" className="adm-btn" onClick={() => exportLeads(list)} disabled={!list.length}><Icon n="download" /> Export CSV</button>
          <button type="button" className="adm-btn primary" onClick={() => go('/admin/leads/new')} disabled={offline}><Icon n="plus" /> Add lead</button>
        </div>
        {mode === 'board'
          ? (leads.length ? <LeadBoard leads={list} onMove={(l, stage) => onSave(l, { stage })} /> : null)
          : <LeadTable leads={list} />}
        {!list.length && <Empty icon="users" title={leads.length ? 'No leads match' : 'No leads yet'}>{leads.length ? 'Try another filter.' : 'Enquiries from the Business Check, Start a project, Contact and Founder pages and PAX calls appear here. You can also add a lead by hand.'}</Empty>}
      </section>
    </>
  );
}

const Input = ({ label, wide, children }) => <div className={`adm-field${wide ? ' wide' : ''}`}><label className="adm-label">{label}</label>{children}</div>;

export function LeadDetail({ lead, onSave, onDelete }) {
  const pick = (l) => ({ name: l.name, email: l.email, phone: l.phone, company: l.company, interest: l.interest, value: l.value ?? '', followUp: l.followUp || '', notes: l.notes });
  const [f, setF] = useState(() => pick(lead));
  const [saving, setSaving] = useState(false);
  useEffect(() => setF(pick(lead)), [lead]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k) => (e) => setF((v) => ({ ...v, [k]: e.target.value }));
  const changed = Object.keys(f).filter((k) => String(f[k] ?? '') !== String(pick(lead)[k] ?? ''));
  const save = async (patch) => { setSaving(true); await onSave(lead, patch); setSaving(false); };
  const saveFields = () => save(Object.fromEntries(changed.map((k) => [k, k === 'value' && f[k] !== '' ? Number(f[k]) : f[k]])));
  const extra = EXTRA.filter(([k]) => lead.data?.[k]);
  const wa = lead.phone ? lead.phone.replace(/\D/g, '').replace(/^0/, '94') : '';
  return (
    <div className="adm-detail">
      <div className="adm-detail-main">
        <section className="adm-card">
          <div className="adm-applicant">
            <i>{initials(lead.name)}</i>
            <div><h2>{lead.name}</h2><p>{[lead.company, SOURCES[lead.source], `received ${fmtTime(lead.createdAt)}`].filter(Boolean).join(' · ')}</p></div>
          </div>
          <div className="adm-seg" role="group" aria-label="Stage">
            {Object.entries(LEAD_STAGES).map(([k, v]) => (
              <button type="button" key={k} className={lead.stage === k ? `on ${v.tone}` : ''} disabled={saving} onClick={() => lead.stage !== k && save({ stage: k })}>{v.label}</button>
            ))}
          </div>
        </section>
        {(lead.message || lead.interest || extra.length > 0) && (
          <section className="adm-card">
            <h3 className="adm-h3">Their enquiry</h3>
            <dl className="adm-dl">
              {lead.interest && <div><dt>Interested in</dt><dd>{lead.interest}</dd></div>}
              {extra.map(([k, l]) => <div key={k}><dt>{l}</dt><dd>{lead.data[k]}</dd></div>)}
            </dl>
            {lead.message && <dl className="adm-dl long" style={{ marginTop: 14 }}><div><dt>Message</dt><dd>{lead.message}</dd></div></dl>}
          </section>
        )}
        <section className="adm-card">
          <h3 className="adm-h3">Details</h3>
          <div className="adm-form">
            <Input label="Name"><input value={f.name} onChange={set('name')} /></Input>
            <Input label="Company"><input value={f.company} onChange={set('company')} /></Input>
            <Input label="Email"><input type="email" value={f.email} onChange={set('email')} /></Input>
            <Input label="Phone"><input type="tel" value={f.phone} onChange={set('phone')} /></Input>
            <Input label="Interested in" wide><input value={f.interest} onChange={set('interest')} placeholder="Branding, AI agent, website…" /></Input>
          </div>
          <div className="adm-row end"><button type="button" className="adm-btn primary" disabled={saving || !changed.some((k) => !['value', 'followUp', 'notes'].includes(k))} onClick={saveFields}>Save details</button></div>
        </section>
      </div>
      <aside className="adm-detail-side">
        <section className="adm-card">
          <h3 className="adm-h3">Potential</h3>
          <div className="adm-chips">
            {Object.entries(POTENTIAL).map(([k, v]) => <button type="button" key={k} className={`adm-chip${lead.potential === k ? ' on' : ''}`} disabled={saving} onClick={() => lead.potential !== k && save({ potential: k })}>{v.label}</button>)}
          </div>
          {lead.data?.reasons?.length > 0 && <ul className="adm-reasons">{lead.data.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
          {lead.data?.potentialSetByHand && <p className="adm-help" style={{ marginTop: 8 }}>Set by hand: it stays when the Potential rules change.</p>}
          {!lead.potential && !lead.data?.reasons && <p className="adm-help" style={{ marginTop: 8 }}>Pick one after your first call.</p>}
        </section>
        <section className="adm-card">
          <h3 className="adm-h3">Contact</h3>
          <ul className="adm-contact">
            {lead.email && <li><Icon n="mail" /><a href={`mailto:${lead.email}`}>{lead.email}</a></li>}
            {lead.phone && <li><Icon n="phone" /><a href={`tel:${lead.phone.replace(/[^\d+]/g, '')}`}>{lead.phone}</a>
              <a className="adm-link" href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer">WhatsApp</a></li>}
            {!lead.email && !lead.phone && <li className="muted">No contact details yet.</li>}
          </ul>
        </section>
        <section className="adm-card">
          <h3 className="adm-h3">Deal</h3>
          <div className="adm-form one">
            <Input label="Expected value (LKR)"><input type="number" min="0" step="1" value={f.value} onChange={set('value')} placeholder="0" /></Input>
            <Input label="Next follow-up"><input type="date" value={f.followUp} onChange={set('followUp')} /></Input>
          </div>
          <div className="adm-row end"><button type="button" className="adm-btn primary" disabled={saving || !changed.some((k) => ['value', 'followUp'].includes(k))} onClick={() => save({ value: f.value === '' ? null : Number(f.value), followUp: f.followUp || null })}>Save deal</button></div>
        </section>
        <section className="adm-card">
          <h3 className="adm-h3">Notes</h3>
          <textarea rows={6} value={f.notes} onChange={set('notes')} placeholder="Calls, quotes sent, next steps…" />
          <div className="adm-row end"><button type="button" className="adm-btn primary" disabled={saving || !changed.includes('notes')} onClick={() => save({ notes: f.notes })}>Save notes</button></div>
          {lead.updatedBy && <p className="adm-help" style={{ marginTop: 8 }}>Last change by {lead.updatedBy.split('@')[0]}, {fmtTime(lead.updatedAt)}</p>}
        </section>
        <button type="button" className="adm-btn danger ghost block" onClick={() => onDelete(lead)}><Icon n="trash" /> Delete lead</button>
      </aside>
    </div>
  );
}

export function LeadNew({ onCreate, offline }) {
  const [f, setF] = useState({ name: '', company: '', email: '', phone: '', interest: '', message: '', stage: 'new', value: '', followUp: '' });
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setF((v) => ({ ...v, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    const ok = await onCreate({ ...f, value: f.value === '' ? null : Number(f.value), followUp: f.followUp || null });
    if (!ok) setSaving(false);
  };
  return (
    <form className="adm-card adm-lead-new" onSubmit={submit}>
      <div className="adm-form">
        <Input label={<>Name<i> *</i></>}><input required value={f.name} onChange={set('name')} autoFocus /></Input>
        <Input label="Company"><input value={f.company} onChange={set('company')} /></Input>
        <Input label="Email"><input type="email" value={f.email} onChange={set('email')} /></Input>
        <Input label="Phone"><input type="tel" value={f.phone} onChange={set('phone')} /></Input>
        <Input label="Interested in" wide><input value={f.interest} onChange={set('interest')} placeholder="Branding, AI agent, website…" /></Input>
        <Input label="How they reached us / what they need" wide><textarea rows={4} value={f.message} onChange={set('message')} /></Input>
        <Input label="Stage"><select value={f.stage} onChange={set('stage')}>{Object.entries(LEAD_STAGES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Input>
        <Input label="Expected value (LKR)"><input type="number" min="0" step="1" value={f.value} onChange={set('value')} /></Input>
        <Input label="Next follow-up"><input type="date" value={f.followUp} onChange={set('followUp')} /></Input>
      </div>
      <div className="adm-row end">
        <A to="/admin/leads" className="adm-btn ghost">Cancel</A>
        <button type="submit" className="adm-btn primary" disabled={saving || offline || !f.name.trim()}>{saving ? 'Adding…' : 'Add lead'}</button>
      </div>
    </form>
  );
}

/* ---------- Potential rules ---------- */

// The starting price of each service (LKR, per month for monthly services) that leads
// from the enquiry form are compared with. Kept on the server, never in the public site.
export function LeadRules({ rules, services, onSave, offline }) {
  const [f, setF] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!rules) return;
    setF({ usdToLkr: String(rules.usdToLkr ?? 300), services: Object.fromEntries(Object.keys(services).map((k) => [k, { start: rules.services?.[k]?.start ?? '', high: rules.services?.[k]?.high ?? '' }])) });
  }, [rules, services]);
  if (!f) return <div className="adm-loading"><span /><span /><span /></div>;
  const setSvc = (k, field) => (e) => setF((v) => ({ ...v, services: { ...v.services, [k]: { ...v.services[k], [field]: e.target.value } } }));
  const submit = async (e) => {
    e.preventDefault(); setSaving(true);
    await onSave({ usdToLkr: Number(f.usdToLkr), services: Object.fromEntries(Object.entries(f.services).map(([k, r]) => [k, { start: r.start === '' ? null : Number(r.start), high: r.high === '' ? null : Number(r.high) }])) });
    setSaving(false);
  };
  return (
    <form className="adm-card adm-rules-card" onSubmit={submit}>
      <p className="adm-help top">Leads from the Business Check and Start a project forms are rated by comparing their budget for each service with these prices. <b>Low potential</b>: their budget is below the starting price. <b>Potential</b>: it covers the starting price. <b>High potential</b>: it reaches the high-potential level (twice the starting price if left empty). A service without a starting price is marked <b>Needs a call</b>. Saving re-rates every form lead, except ones you rated by hand.</p>
      <div className="adm-table-wrap">
        <table className="adm-table adm-rules">
          <thead><tr><th>Service</th><th>Starting price (LKR)</th><th>High potential from (LKR)</th></tr></thead>
          <tbody>
            {Object.entries(services).map(([k, s]) => (
              <tr key={k}>
                <td><b>{s.label}</b>{s.monthly && <small className="muted"> · per month</small>}</td>
                <td data-label="Starting price (LKR)"><input type="number" min="0" step="1000" value={f.services[k].start} onChange={setSvc(k, 'start')} placeholder="e.g. 150000" /></td>
                <td data-label="High potential from"><input type="number" min="0" step="1000" value={f.services[k].high} onChange={setSvc(k, 'high')} placeholder="2 × starting price" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="adm-row" style={{ marginTop: 16 }}>
        <label className="adm-field" style={{ maxWidth: 260 }}><span className="adm-label">1 USD in LKR</span><input type="number" min="1" step="1" value={f.usdToLkr} onChange={(e) => setF((v) => ({ ...v, usdToLkr: e.target.value }))} /><span className="adm-help">Converts budgets from overseas visitors, who choose in USD.</span></label>
      </div>
      <div className="adm-row end"><button type="submit" className="adm-btn primary" disabled={saving || offline}>{saving ? 'Saving…' : 'Save and re-rate leads'}</button></div>
    </form>
  );
}
