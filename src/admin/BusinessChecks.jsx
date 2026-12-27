// Business Checks: /admin/business-checks. Everyone who completed the AI Business Check on the
// website, grouped by business: how many reports each one made, their questions and answers, the
// report they saw, a link to that business's tab in the Google Sheet, and each check's own Google
// Drive folder (like Applications): its name, Open Drive folder, and Create / Try again when needed.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from './api';
import { Icon } from './icons';
import { A, Empty, Pill, csvCell, downloadCsv, fmtDate, fmtTime, go } from './ui';
import { CHECK_AREAS } from '../data/leadgen';

const ANSWER = { yes: ['True', 'green'], unsure: ['Not sure', 'amber'], no: ['Not true', 'grey'], a: ['Not yet', 'grey'], b: ['Partly', 'amber'], c: ['Mostly', 'blue'], d: ['Yes, completely', 'green'] };
const AREA = CHECK_AREAS; // brand, website, content, growth, ai
// A folder still 'pending' after this long was cut off (the page closed, a timeout): offer a retry.
const STALE_MS = 3 * 60 * 1000;
export const driveState = (drive, now = Date.now()) => {
  if (!drive?.available) return 'unavailable';
  if (drive.status === 'pending') return drive.at && now - Date.parse(drive.at) > STALE_MS ? 'stale' : 'pending';
  return drive.status || 'none';
};
const scoreTone = (n) => (n >= 75 ? 'green' : n >= 50 ? 'blue' : n >= 30 ? 'amber' : 'grey');
/** Checks from the same business: same name, ignoring case, spaces and "(Pvt) Ltd". */
export const businessKey = (c) => String(c.businessName || '').toLowerCase().replace(/\(pvt\)|\b(pvt|private|ltd|limited|plc)\b/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim() || `unnamed:${c.id}`;

export function useBusinessChecks(say, enabled) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const load = useCallback(() => api('business-checks').then((r) => { setD(r); setErr(''); }).catch((e) => setErr(e.message)), []);
  useEffect(() => { if (enabled && !d) load(); }, [enabled, d, load]);
  const actions = {
    load,
    one: (id) => api(`business-checks/${id}`).then((r) => r.check),
    // Make or update the check's Drive folder. Returns the check as saved, also after a failure
    // (the reason is saved on it), or null when the Hub couldn't ask at all.
    folder: async (c) => {
      const patch = (check) => setD((v) => v && ({ ...v, checks: v.checks.map((x) => (x.id === check.id ? { ...x, drive: check.drive } : x)) }));
      try {
        const { check } = await api(`business-checks/${c.id}/drive`, { method: 'POST' });
        patch(check); say('Drive folder ready'); return check;
      } catch (e) {
        say(e.message, true);
        try { const check = (await api(`business-checks/${c.id}`)).check; patch(check); return check; } catch { return null; }
      }
    },
    remove: async (c) => {
      try { await api(`business-checks/${c.id}`, { method: 'DELETE' }); say('Check deleted'); setD((v) => ({ ...v, checks: v.checks.filter((x) => x.id !== c.id) })); return true; } catch (e) { say(e.message, true); return false; }
    },
  };
  return { d, err, actions };
}

/** Businesses, newest activity first: { key, name, location, type, checks[], last, contact, sheetUrl }. */
export function groupChecks(checks) {
  const map = new Map();
  for (const c of checks) {
    const k = businessKey(c);
    if (!map.has(k)) map.set(k, { key: k, checks: [] });
    map.get(k).checks.push(c);
  }
  return [...map.values()].map((g) => {
    const list = g.checks.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const last = list[0];
    const withContact = list.find((c) => c.phone || c.email || c.contactName);
    return {
      key: g.key, name: last.businessName || 'Unnamed business', location: last.location, type: last.businessLabel, checks: list, last,
      contact: withContact ? { name: withContact.contactName, phone: withContact.phone, email: withContact.email, checkId: withContact.id, at: withContact.createdAt } : null,
      sheetUrl: list.find((c) => c.sheetUrl && c.sheetUrl !== 'ok')?.sheetUrl || '',
    };
  });
}

/**
 * The contact shown on a check: only what that check itself holds. Details another check of the same
 * business left are not shown as this one's; `elsewhere` points to that check instead.
 */
export function contactFor(check, group) {
  const own = Boolean(check.contactName || check.phone || check.email);
  if (own) return { contact: { contactName: check.contactName, phone: check.phone, email: check.email }, elsewhere: null };
  const other = group?.contact && group.contact.checkId !== check.id ? group.contact : null;
  return { contact: null, elsewhere: other ? { checkId: other.checkId, at: other.at } : null };
}

function exportCsv(checks) {
  const head = ['Date', 'Business name', 'Location', 'Contact name', 'Phone', 'Email', 'Business type', 'Team', 'Score', 'Written by', 'About', 'Offers', 'Main customers', 'Main goal'];
  downloadCsv(`business-checks-${new Date().toISOString().slice(0, 10)}.csv`, [head.map(csvCell).join(','), ...checks.map((c) => [fmtTime(c.createdAt), c.businessName, c.location, c.contactName, c.phone, c.email, c.businessLabel, c.teamLabel, c.score, c.source === 'ai' ? 'AI' : 'Rules', c.about, c.offerLabel || '', c.audienceLabel || '', c.goalLabel || ''].map(csvCell).join(','))]);
}

export function BusinessChecks({ checks: data }) {
  const { d, err } = data;
  const [tab, setTab] = useState('businesses');
  const [q, setQ] = useState('');
  const groups = useMemo(() => groupChecks(d?.checks || []), [d]);
  if (err && !d) return <Empty icon="info" title="Business Checks aren’t available">{err}</Empty>;
  if (!d) return <div className="adm-loading"><span /><span /><span /></div>;
  const { checks } = d;
  const match = (s) => !q || s.toLowerCase().includes(q.toLowerCase());
  const month = new Date().toISOString().slice(0, 7);
  const thisMonth = checks.filter((c) => c.createdAt.startsWith(month));
  const avg = checks.length ? Math.round(checks.reduce((t, c) => t + (c.score || 0), 0) / checks.length) : 0;
  const shownGroups = groups.filter((g) => match(`${g.name} ${g.location} ${g.type} ${g.contact?.name || ''} ${g.contact?.phone || ''} ${g.contact?.email || ''}`));
  const shownChecks = checks.filter((c) => match(`${c.businessName} ${c.location} ${c.businessLabel} ${c.contactName} ${c.phone} ${c.email}`));
  return (
    <>
      {d.setup && <div className="adm-alert"><Icon n="info" /> <span>{d.setup}</span></div>}
      {!d.sheet && <div className="adm-alert"><Icon n="info" /> <span><b>Google Sheet copy is off.</b> Checks are saved here. To copy each one to the Sheet in your Drive folder too, follow BUSINESS_CHECKS.md.</span></div>}
      <div className="adm-stats">
        <div className="adm-stat feature"><div className="adm-stat-head"><span>Checks completed</span></div><div className="adm-stat-body"><b>{checks.length}</b><small>{thisMonth.length} this month</small></div></div>
        <div className="adm-stat"><div className="adm-stat-head"><span>Businesses</span></div><div className="adm-stat-body"><b>{groups.length}</b><small>{groups.filter((g) => g.checks.length > 1).length} came back more than once</small></div></div>
        <div className="adm-stat"><div className="adm-stat-head"><span>Left contact details</span></div><div className="adm-stat-body"><b>{groups.filter((g) => g.contact).length}</b><small>businesses to follow up</small></div></div>
        <div className="adm-stat"><div className="adm-stat-head"><span>Average score</span></div><div className="adm-stat-body"><b>{checks.length ? `${avg}/100` : '—'}</b><small>across all checks</small></div></div>
      </div>
      <section className="adm-card flush">
        <div className="adm-tabs">
          <button type="button" className={tab === 'businesses' ? 'on' : ''} onClick={() => setTab('businesses')}>By business<em>{groups.length}</em></button>
          <button type="button" className={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>All checks<em>{checks.length}</em></button>
        </div>
        <div className="adm-toolbar">
          <label className="adm-input-ic"><Icon n="search" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search business, town, contact" /></label>
          <span className="grow" />
          <button type="button" className="adm-btn" onClick={() => exportCsv(shownChecks)} disabled={!shownChecks.length}><Icon n="download" /> Export CSV</button>
        </div>
        {tab === 'businesses' ? shownGroups.length > 0 && (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead><tr><th>Business</th><th className="hide-sm">Contact</th><th>Reports</th><th className="hide-sm">Latest score</th><th className="hide-md">Last check</th></tr></thead>
              <tbody>
                {shownGroups.map((g) => (
                  <tr key={g.key} onClick={() => go(`/admin/business-checks/${g.last.id}`)}>
                    <td><b>{g.name}</b><small className="adm-sub-line">{[g.location, g.type].filter(Boolean).join(' · ')}</small></td>
                    <td className="muted hide-sm">{g.contact ? [g.contact.name, g.contact.phone || g.contact.email].filter(Boolean).join(' · ') : '—'}</td>
                    <td>{g.checks.length}</td>
                    <td className="hide-sm"><Pill tone={scoreTone(g.last.score)}>{g.last.score}/100</Pill></td>
                    <td className="muted hide-md">{fmtDate(g.last.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : shownChecks.length > 0 && (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead><tr><th>When</th><th>Business</th><th className="hide-sm">Type</th><th>Score</th><th className="hide-md">Report</th><th className="hide-sm">Drive folder</th></tr></thead>
              <tbody>
                {shownChecks.map((c) => (
                  <tr key={c.id} onClick={() => go(`/admin/business-checks/${c.id}`)}>
                    <td className="muted">{fmtTime(c.createdAt)}</td>
                    <td><b>{c.businessName || 'Unnamed business'}</b><small className="adm-sub-line">{c.location}</small></td>
                    <td className="muted hide-sm">{c.businessLabel}</td>
                    <td><Pill tone={scoreTone(c.score)}>{c.score}/100</Pill></td>
                    <td className="muted hide-md">{c.source === 'ai' ? 'AI' : 'Rules'}</td>
                    <td className="hide-sm"><DriveCell drive={c.drive} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!(tab === 'businesses' ? shownGroups : shownChecks).length && <Empty icon="pulse" title={checks.length ? 'Nothing matches' : 'No checks yet'}>{checks.length ? 'Try another search.' : 'Each completed AI Business Check on the website appears here, with the business’s answers and report.'}</Empty>}
      </section>
    </>
  );
}

const DRIVE_PILL = { done: null, pending: ['Making…', 'blue'], stale: ['Not confirmed', 'amber'], failed: ['Failed', 'amber'], none: ['No folder', 'grey'], unavailable: null };
function DriveCell({ drive }) {
  const st = driveState(drive);
  if (st === 'done' && drive.url) return <a href={drive.url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} title={`Open ${drive.folderName || 'the Drive folder'}`}><Icon n="external" size={14} /> {drive.folderName || 'Open folder'}</a>;
  const p = DRIVE_PILL[st];
  return p ? <Pill tone={p[1]}>{p[0]}</Pill> : <span className="muted">—</span>;
}

/** The check's own Drive folder: name and Open Drive folder, or why there isn't one and a way to fix it. */
export function DriveFolder({ check, enabled, offline, onFolder }) {
  const [busy, setBusy] = useState(false);
  const d = check.drive || {};
  const st = driveState(d);
  const run = async () => { setBusy(true); try { await onFolder(check); } finally { setBusy(false); } };
  const button = (label) => <button type="button" className="adm-btn sm block" disabled={busy || offline || !enabled} aria-busy={busy} onClick={run}><Icon n="refresh" size={16} /> {busy ? 'Working…' : label}</button>;
  return (
    <section className="adm-card">
      <h3 className="adm-h3">Google Drive folder</h3>
      {st === 'unavailable' ? <p className="adm-help">Apply <code>migrations/0013_business_check_drive.sql</code> so Hub can keep each check’s Drive folder.</p>
        : <div className="adm-stack">
          {d.folderName && <p style={{ margin: 0 }}><Icon n="folder" size={16} /> <b>{d.folderName}</b></p>}
          {st === 'done' && d.url && <a className="adm-btn sm block primary" href={d.url} target="_blank" rel="noopener noreferrer"><Icon n="external" size={16} /> Open Drive folder</a>}
          {st === 'pending' && <p className="adm-help" style={{ margin: 0 }}>Making the folder…{d.at ? ` (started ${fmtTime(d.at)})` : ''}</p>}
          {st === 'stale' && <div className="adm-alert" role="status"><Icon n="info" /> <span>The last try didn’t finish{d.at ? ` (${fmtTime(d.at)})` : ''}. Try again: it won’t make a second folder.</span></div>}
          {st === 'failed' && <div className="adm-alert" role="alert"><Icon n="info" /> <span><b>Couldn’t make the folder{d.at ? ` (${fmtTime(d.at)})` : ''}.</b> {d.error || 'No reason was given.'}</span></div>}
          {st === 'none' && <p className="adm-help" style={{ margin: 0 }}>{enabled ? 'No Drive folder for this check yet.' : 'The Drive folder copy is off. To give each check its own folder with its report, follow BUSINESS_CHECKS.md.'}</p>}
          {enabled && st === 'none' && button('Create Drive folder')}
          {enabled && (st === 'failed' || st === 'stale') && button('Try again')}
          {enabled && st === 'done' && button('Update the report in the folder')}
          {!enabled && st !== 'none' && <p className="adm-help" style={{ margin: 0 }}>The Drive folder copy is off now, so it can’t be updated from Hub.</p>}
        </div>}
    </section>
  );
}

/** This check's own contact details, or where another check of the business has some. */
export function ContactCard({ check, group }) {
  const { contact, elsewhere } = contactFor(check, group);
  const wa = contact?.phone ? `https://wa.me/${contact.phone.replace(/\D/g, '').replace(/^0/, '94')}` : '';
  return (
    <section className="adm-card">
      <h3 className="adm-h3">Contact</h3>
      {contact ? (
        <div className="adm-stack">
          {contact.contactName && <p style={{ margin: 0 }}><b>{contact.contactName}</b></p>}
          {contact.phone && <p style={{ margin: 0 }}><a href={`tel:${contact.phone}`}>{contact.phone}</a></p>}
          {contact.email && <p style={{ margin: 0 }}><a href={`mailto:${contact.email}`}>{contact.email}</a></p>}
          <div className="adm-row">{wa && <a className="adm-btn sm" href={wa} target="_blank" rel="noopener noreferrer">WhatsApp</a>}{contact.email && <a className="adm-btn sm" href={`mailto:${contact.email}`}><Icon n="mail" size={16} /> Email</a>}</div>
        </div>
      ) : (
        <div className="adm-stack">
          <p className="adm-help" style={{ margin: 0 }}>No contact details were given in this check.</p>
          {elsewhere && <p className="adm-help" style={{ margin: 0 }}>Another check from this business has some: <A to={`/admin/business-checks/${elsewhere.checkId}`}>open the {fmtTime(elsewhere.at)} check</A>.</p>}
        </div>
      )}
    </section>
  );
}

/** Every question they were shown, with their answer, or "Not answered" (nothing is filled in). */
export function QuestionList({ check }) {
  const qa = [...new Set([...Object.keys(check.questions || {}), ...Object.keys(check.answers || {})])];
  if (!qa.length) return <p className="adm-help">No questions or answers were saved with this check.</p>;
  return <ul className="adm-bc-qa">{qa.map((qid) => { const v = check.answers?.[qid]; return <li key={qid}><span>{check.questions?.[qid] || qid}</span>{v ? <Pill tone={ANSWER[v]?.[1] || 'grey'}>{ANSWER[v]?.[0] || v}</Pill> : <Pill tone="grey">Not answered</Pill>}</li>; })}</ul>;
}

function Report({ r }) {
  if (!r || !r.headline) return <p className="adm-help">No report saved.</p>;
  return (
    <div className="adm-bc-report">
      <h4>{r.headline}</h4>
      <p>{r.summary}</p>
      {r.take && <p><b>PAX’s take:</b> {r.take}</p>}
      {r.solutions?.length > 0 && <><h5>Solutions</h5><ol>{r.solutions.map((s, i) => <li key={i}><b>{s.title}</b> {s.detail}</li>)}</ol></>}
      {r.weeks?.length > 0 && <><h5>Four-week plan</h5><ol>{r.weeks.map((w, i) => <li key={i}><b>Week {i + 1}: {w.title}</b> {w.detail}</li>)}</ol></>}
      {r.services?.length > 0 && <><h5>Suggested services</h5><ul>{r.services.map((s) => <li key={s.key}><b>{s.key}</b> {s.why}</li>)}</ul></>}
    </div>
  );
}

export function BusinessCheckDetail({ checks: data, id, offline }) {
  const { d, actions } = data;
  const [check, setCheck] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { setCheck(null); setErr(''); actions.one(id).then(setCheck).catch((e) => setErr(e.message)); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <Empty icon="info" title="Check not found">{err}</Empty>;
  if (!d || !check) return <div className="adm-loading"><span /><span /><span /></div>;
  const group = groupChecks(d.checks).find((g) => g.checks.some((c) => c.id === id)) || { checks: [check], name: check.businessName, contact: null, sheetUrl: check.sheetUrl };
  return (
    <div className="adm-detail">
      <div className="adm-detail-main">
        <section className="adm-card">
          <div className="adm-row between">
            <div><h2 style={{ margin: 0 }}>{check.businessName || 'Unnamed business'}</h2><p className="adm-help" style={{ margin: '4px 0 0' }}>{[check.location, check.businessLabel, check.teamLabel, check.country].filter(Boolean).join(' · ')}</p></div>
            <Pill tone={scoreTone(check.score)}>{check.score}/100</Pill>
          </div>
          {(check.businessName || check.contactName) && (
            <dl className="adm-bc-who">
              {check.businessName && <><dt>Company</dt><dd>{check.businessName}{check.location ? `, ${check.location}` : ''}</dd></>}
              {check.contactName && <><dt>Person</dt><dd>{check.contactName}</dd></>}
            </dl>
          )}
          {(check.offerLabel || check.audienceLabel || check.goalLabel) && (
            <p style={{ marginTop: 12 }}>
              {check.offerLabel && <><b>Offers:</b> {check.offerLabel}<br /></>}
              {check.audienceLabel && <><b>Main customers:</b> {check.audienceLabel}<br /></>}
              {check.goalLabel && <><b>Main goal:</b> {check.goalLabel}</>}
            </p>
          )}
          {check.about && <p style={{ marginTop: 12 }}><b>About the business:</b> {check.about}</p>}
          <p className="adm-help">Checked {fmtTime(check.createdAt)}{check.runs > 1 ? ` · report made ${check.runs} times` : ''} · report written by {check.source === 'ai' ? 'AI' : 'the built-in rules'}</p>
          <div className="adm-bc-areas">{check.areas.map((a) => <span key={a.key}><small>{AREA[a.key] || a.key}</small><b>{a.score}</b></span>)}</div>
        </section>
        <section className="adm-card">
          <h3 className="adm-h3">Questions and answers</h3>
          <QuestionList check={check} />
        </section>
        <section className="adm-card">
          <h3 className="adm-h3">The report they saw</h3>
          <Report r={check.report} />
        </section>
      </div>
      <aside className="adm-detail-side">
        <ContactCard check={check} group={group} />
        <DriveFolder check={check} enabled={Boolean(d.drive)} offline={offline} onFolder={async (c) => { const fresh = await actions.folder(c); if (fresh) setCheck(fresh); }} />
        <section className="adm-card">
          <h3 className="adm-h3">{group.checks.length} report{group.checks.length === 1 ? '' : 's'} from this business</h3>
          <ul className="adm-bc-runs">{group.checks.map((c) => <li key={c.id} className={c.id === id ? 'on' : ''}><A to={`/admin/business-checks/${c.id}`}>{fmtTime(c.createdAt)}</A><Pill tone={scoreTone(c.score)}>{c.score}/100</Pill></li>)}</ul>
          {group.sheetUrl && <a className="adm-btn sm block" href={group.sheetUrl} target="_blank" rel="noopener noreferrer"><Icon n="external" size={16} /> Open in Google Sheet</a>}
        </section>
        <button type="button" className="adm-btn danger ghost block" disabled={offline}
          onClick={async () => { if (window.confirm('Delete this check from the Hub? Its Google Sheet row and Drive folder, if any, stay until you remove them there.') && await actions.remove(check)) go('/admin/business-checks'); }}><Icon n="trash" /> Delete this check</button>
      </aside>
    </div>
  );
}
