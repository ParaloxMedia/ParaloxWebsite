// Paralox Hub (the portal at /admin). Signed in through Cloudflare Access; data from functions/api/admin/*.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, fileUrl, storage } from './api';
import { Icon } from './icons';
import { COLLECTIONS, dataToSave, itemsOf, slugify } from './schemas';
import { Field, OtherFields, getPath, setPath } from './fields';
import { A, Empty, Pill, csvCell, downloadCsv, fmtDate, fmtTime, go, initials } from './ui';
import { LeadDetail, LeadNew, LeadRules, Leads, LEAD_STAGES } from './Leads';
import { SERVICES as LEAD_SERVICES } from '../data/leadgen';
import { Billing, BillingSettings, ClientDetail, ClientNew, InvoiceCreate, useBilling } from './Billing';
import Access from './Access';
import { Expenses, ProfitLoss, useExpenses } from './Expenses';
import { Statements } from './Statements';
import { QuoteDetail, QuoteNew, QuotePrint, Quotations, useQuotations } from './Quotations';
import { BusinessCheckDetail, BusinessChecks, useBusinessChecks } from './BusinessChecks';
import './admin.css';

/* ---------- Routing inside /admin ---------- */

const parse = () => {
  const [, , view = 'dashboard', id = null] = window.location.pathname.split('/').map(decodeURIComponent);
  return { view, id };
};
function useAdminRoute() {
  const [r, setR] = useState(parse);
  useEffect(() => {
    const on = () => setR(parse());
    window.addEventListener('popstate', on); window.addEventListener('adm:nav', on);
    return () => { window.removeEventListener('popstate', on); window.removeEventListener('adm:nav', on); };
  }, []);
  return r;
}

/* ---------- Helpers ---------- */

const STATUS = {
  new: { label: 'New', tone: 'violet' },
  shortlisted: { label: 'Shortlisted', tone: 'blue' },
  interview: { label: 'Interview', tone: 'amber' },
  hired: { label: 'Hired', tone: 'green' },
  rejected: { label: 'Rejected', tone: 'grey' },
};
const firstName = (email = '') => { const n = email.split('@')[0].split(/[._-]/)[0]; return n ? n[0].toUpperCase() + n.slice(1) : 'there'; };

const ANSWERS = [
  ['About the candidate', [['location', 'Current location'], ['workSetup', 'Preferred work setup'], ['currentTitle', 'Current job title'], ['experience', 'Experience']]],
  ['Availability', [['startDate', 'Can start'], ['expectedSalary', 'Expected salary'], ['employmentType', 'Employment type']]],
  ['How they found us', [['source', 'Found via'], ['referral', 'Referred by']]],
  ['Their answers', [['whyJoin', 'Why join Paralox Media?'], ['whyFit', 'Why are you a good fit?'], ['proudProject', 'Project they are most proud of'], ['aiTools', 'AI tools in their workflow'], ['comfortableFeedback', 'Comfortable with feedback and deadlines?'], ['ownEquipment', 'Has their own equipment?'], ['additionalInfo', 'Anything else']]],
];



function Toast({ toast }) {
  if (!toast) return null;
  return <div className={`adm-toast${toast.error ? ' err' : ''}`} role="status"><Icon n={toast.error ? 'info' : 'check'} /> {toast.text}</div>;
}

/* ---------- Shell ---------- */

const NAV = [
  { title: 'Main menu', items: [
    { view: 'dashboard', label: 'Dashboard', icon: 'home' },
    { view: 'applications', label: 'Applications', icon: 'inbox', badge: 'new' },
    { view: 'leads', label: 'Leads', icon: 'star', badge: 'leads' },
    { view: 'business-checks', label: 'Business Checks', icon: 'pulse' },
    { view: 'lead-rules', label: 'Potential rules', icon: 'settings' },
  ] },
  { title: 'Finance', items: [
    { view: 'invoices', label: 'Invoices', icon: 'file', badge: 'checking', need: 'billing' },
    { view: 'quotations', label: 'Quotations', icon: 'pen', need: 'billing' },
    { view: 'expenses', label: 'Expenses', icon: 'receipt' },
    { view: 'statements', label: 'Statements', icon: 'file', need: 'billing' },
    { view: 'profit-loss', label: 'Profit & loss', icon: 'trend', need: 'billing' },
    { view: 'billing-settings', label: 'Payment settings', icon: 'settings', need: 'billing' },
  ] },
  { title: 'Content', items: [
    { view: 'works', label: 'Works', icon: 'briefcase' },
    { view: 'pulse', label: 'Pulse', icon: 'pulse' },
    { view: 'services', label: 'Services', icon: 'layers' },
    { view: 'roles', label: 'Careers', icon: 'users' },
  ] },
  { title: 'General', items: [
    { view: 'publish', label: 'Publish', icon: 'rocket', badge: 'pending' },
    { view: 'access', label: 'Team access', icon: 'users', need: 'owner' },
    { href: '/', label: 'View website', icon: 'globe' },
    { href: typeof window === 'undefined' ? '/cdn-cgi/access/logout' : '/cdn-cgi/access/logout?returnTo=' + encodeURIComponent(window.location.origin + '/cms-sign-in.html'), label: 'Log out', icon: 'logout' },
  ] },
];

function Sidebar({ route, can, counts, collapsed, setCollapsed, open, setOpen, onSearch, publish, onPublish, publishing, connected }) {
  return (
    <aside className={`adm-side${collapsed ? ' collapsed' : ''}${open ? ' open' : ''}`}>
      <div className="adm-brand">
        <A to="/admin" className="adm-logo"><img src="/brand/paralox-media-icon-512.png" alt="" /><span>Paralox<small>Hub</small></span></A>
        <button type="button" className="adm-icon-btn hide-sm" aria-label={collapsed ? 'Expand menu' : 'Collapse menu'} onClick={() => setCollapsed(!collapsed)}><Icon n="panel" /></button>
        <button type="button" className="adm-icon-btn show-sm" aria-label="Close menu" onClick={() => setOpen(false)}><Icon n="x" /></button>
      </div>
      <button type="button" className="adm-search" onClick={onSearch}>
        <Icon n="search" /><span>Search</span><kbd>⌘</kbd><kbd>K</kbd>
      </button>
      <nav>
        {NAV.filter((g) => !g.need || can[g.need]).map((g) => (
          <div className="adm-nav-group" key={g.title}>
            <p>{g.title}</p>
            {g.items.filter((it) => !it.need || can[it.need]).map((it) => {
              const badge = it.badge === 'new' ? counts.newApps : it.badge === 'leads' ? counts.leads : it.badge === 'pending' ? counts.pending : it.badge === 'checking' ? counts.checking : 0;
              const body = <><Icon n={it.icon} /><span>{it.label}</span>{badge > 0 && <em>{badge}</em>}</>;
              return it.href
                ? <a key={it.label} href={it.href} className="adm-nav-item" title={it.label}>{body}</a>
                : <A key={it.view} to={it.view === 'dashboard' ? '/admin' : `/admin/${it.view}`} className={`adm-nav-item${route.view === it.view ? ' active' : ''}`} title={it.label} onClickCapture={() => setOpen(false)}>{body}</A>;
            })}
          </div>
        ))}
      </nav>
      <div className="adm-upsell">
        <div className="adm-upsell-top">
          <span className="adm-upsell-ic"><Icon n="star" /></span>
          <div>
            <b>{publish?.pending ? `${publish.pending} unpublished change${publish.pending === 1 ? '' : 's'}` : 'Site is up to date'}</b>
            <small>{publish?.lastPublish ? `Last published ${fmtTime(publish.lastPublish)}` : 'Publish to update the website'}</small>
          </div>
        </div>
        <button type="button" className="adm-btn dark block" onClick={onPublish} disabled={publishing || !connected}>
          {publishing ? 'Starting build…' : 'Publish to website'}
        </button>
      </div>
    </aside>
  );
}

function SearchPalette({ open, onClose, entries }) {
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const ref = useRef(null);
  useEffect(() => { if (open) { setQ(''); setI(0); setTimeout(() => ref.current?.focus(), 10); } }, [open]);
  const hits = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (t ? entries.filter((e) => `${e.title} ${e.sub}`.toLowerCase().includes(t)) : entries).slice(0, 12);
  }, [q, entries]);
  if (!open) return null;
  const pick = (e) => { onClose(); go(e.to); };
  return (
    <div className="adm-modal-bg" onMouseDown={onClose}>
      <div className="adm-palette" onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label="Search">
        <div className="adm-palette-in"><Icon n="search" />
          <input ref={ref} value={q} placeholder="Search works, posts, roles, applicants…" onChange={(e) => { setQ(e.target.value); setI(0); }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setI((n) => Math.min(hits.length - 1, n + 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setI((n) => Math.max(0, n - 1)); }
              else if (e.key === 'Enter' && hits[i]) pick(hits[i]);
              else if (e.key === 'Escape') onClose();
            }} />
          <kbd>Esc</kbd>
        </div>
        <ul>
          {hits.map((h, n) => (
            <li key={h.to}><button type="button" className={n === i ? 'on' : ''} onMouseEnter={() => setI(n)} onClick={() => pick(h)}>
              <Icon n={h.icon} /><span><b>{h.title}</b><small>{h.sub}</small></span><em>{h.kind}</em>
            </button></li>
          ))}
          {!hits.length && <li className="adm-palette-none">Nothing matches “{q}”.</li>}
        </ul>
      </div>
    </div>
  );
}

/* ---------- Dashboard ---------- */

function monthKey(d) { return d.toISOString().slice(0, 7); }

function Dashboard({ me, apps, rows, publish }) {
  const now = new Date();
  const thisM = monthKey(now);
  const lastM = monthKey(new Date(now.getFullYear(), now.getMonth() - 1, 15));
  const inM = (m) => apps.filter((a) => a.createdAt?.startsWith(m)).length;
  const delta = (a, b) => (b ? Math.round(((a - b) / b) * 100) : a ? 100 : 0);
  const live = (k) => itemsOf(k, rows).filter((i) => !i.hidden).length;
  const openRoles = itemsOf('roles', rows).filter((i) => !i.hidden && !i.value.filled).length;

  const months = [...Array(6)].map((_, n) => { const d = new Date(now.getFullYear(), now.getMonth() - 5 + n, 15); return { key: monthKey(d), label: d.toLocaleDateString('en-GB', { month: 'short' }).toUpperCase() }; });
  const series = months.map((m) => {
    const list = apps.filter((a) => a.createdAt?.startsWith(m.key));
    return { ...m, all: list.length, good: list.filter((a) => ['shortlisted', 'interview', 'hired'].includes(a.status)).length };
  });
  const max = Math.max(4, ...series.map((s) => s.all));
  const step = Math.ceil(max / 4);
  const ticks = [4, 3, 2, 1, 0].map((n) => n * step);
  const top = step * 4;

  const cards = [
    { label: 'Applications', value: apps.length, d: delta(inM(thisM), inM(lastM)), sub: 'this month vs last month', to: '/admin/applications' },
    { label: 'New to review', value: apps.filter((a) => a.status === 'new').length, sub: 'waiting for a decision', to: '/admin/applications' },
    { label: 'Live works', value: live('works'), sub: `${live('pulse')} Pulse posts`, to: '/admin/works' },
    { label: 'Open roles', value: openRoles, sub: publish?.pending ? `${publish.pending} unpublished changes` : 'site up to date', to: '/admin/roles' },
  ];

  return (
    <>
      <div className="adm-stats">
        {cards.map((c, n) => (
          <A to={c.to} key={c.label} className={`adm-stat${n === 0 ? ' feature' : ''}`}>
            <div className="adm-stat-head"><span>{c.label}</span><Icon n="dots" /></div>
            <div className="adm-stat-body">
              <b>{c.value.toLocaleString()}</b>
              {c.d !== undefined && <span className={`adm-delta${c.d < 0 ? ' down' : ''}`}><Icon n="trend" size={14} />{c.d > 0 ? '+' : ''}{c.d}%</span>}
              <small>{c.sub}</small>
            </div>
          </A>
        ))}
      </div>

      <div className="adm-grid-2">
        <section className="adm-card">
          <div className="adm-card-head"><h2>Applications flow <span title="Applications received each month, and how many moved forward."><Icon n="info" size={15} /></span></h2></div>
          <div className="adm-legend"><span><i className="a" />Received</span><span><i className="b" />Shortlisted or further</span></div>
          <div className="adm-chart">
            <div className="adm-chart-y">{ticks.map((t) => <span key={t} style={{ bottom: `calc(30px + ${(t / top).toFixed(4)} * (100% - 30px))` }}>{t}</span>)}</div>
            <div className="adm-chart-plot">
              {ticks.map((t) => <i key={t} className="adm-gridline" style={{ bottom: `calc(30px + ${(t / top).toFixed(4)} * (100% - 30px))` }} />)}
              {series.map((s) => (
                <div className={`adm-bar-col${s.key === thisM ? ' now' : ''}`} key={s.key}>
                  <div className="adm-bars">
                    <span className="a" style={{ height: `${(s.all / top) * 100}%`, visibility: s.all ? undefined : 'hidden' }} title={`${s.all} received`} />
                    <span className="b" style={{ height: `${(s.good / top) * 100}%`, visibility: s.good ? undefined : 'hidden' }} title={`${s.good} shortlisted or further`} />
                  </div>
                  <em>{s.label}</em>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="adm-card">
          <div className="adm-card-head"><h2>Recently edited</h2><A to="/admin/publish" className="adm-link">Publish <Icon n="chev" size={14} /></A></div>
          <ul className="adm-feed">
            {rows.slice(0, 6).map((r) => {
              const c = COLLECTIONS[r.collection];
              const item = itemsOf(r.collection, rows).find((i) => i.id === r.id);
              return (
                <li key={`${r.collection}/${r.id}`}>
                  <A to={`/admin/${r.collection}/${r.id}`}>
                    <span className="adm-feed-ic"><Icon n={{ works: 'briefcase', pulse: 'pulse', services: 'layers', roles: 'users' }[r.collection]} /></span>
                    <span><b>{item ? c.title(item.value, r.id) : r.id}</b><small>{c.label} · {r.updatedBy?.split('@')[0]} · {fmtTime(r.updatedAt)}</small></span>
                  </A>
                </li>
              );
            })}
            {!rows.length && <li className="adm-feed-none">No edits yet. Changes you save show up here.</li>}
          </ul>
        </section>
      </div>

      <section className="adm-card flush">
        <div className="adm-card-head pad"><h2>Recent applications</h2><A to="/admin/applications" className="adm-link">View all <Icon n="chev" size={14} /></A></div>
        <AppTable apps={apps.slice(0, 6)} compact />
        {!apps.length && <Empty title="No applications yet">Applications sent from the careers page appear here.</Empty>}
      </section>
      <p className="adm-foot">Signed in as {me?.email}</p>
    </>
  );
}

/* ---------- Applications ---------- */

function AppTable({ apps, compact, selected, setSelected }) {
  const all = selected && apps.length > 0 && apps.every((a) => selected.has(a.id));
  return (
    <div className="adm-table-wrap">
      <table className="adm-table">
        <thead>
          <tr>
            {selected && <th className="cb"><input type="checkbox" checked={all} onChange={() => setSelected(all ? new Set() : new Set(apps.map((a) => a.id)))} aria-label="Select all" /></th>}
            <th>Applicant</th><th>Role</th>{!compact && <th className="hide-md">Experience</th>}<th className="hide-sm">Applied</th><th>Status</th>
          </tr>
        </thead>
        <tbody>
          {apps.map((a) => (
            <tr key={a.id} className={selected?.has(a.id) ? 'sel' : ''} onClick={() => go(`/admin/applications/${a.id}`)}>
              {selected && (
                <td className="cb" onClick={(e) => e.stopPropagation()}>
                  <input type="checkbox" checked={selected.has(a.id)} aria-label={`Select ${a.fullName}`}
                    onChange={() => { const n = new Set(selected); n.has(a.id) ? n.delete(a.id) : n.add(a.id); setSelected(n); }} />
                </td>
              )}
              <td><span className="adm-person"><i>{initials(a.fullName)}</i><span><b>{a.fullName}</b><small>{a.email}</small></span></span></td>
              <td className="muted">{a.position}</td>
              {!compact && <td className="muted hide-md">{a.data?.experience || '—'}</td>}
              <td className="muted hide-sm">{fmtDate(a.createdAt)}</td>
              <td><Pill tone={STATUS[a.status]?.tone}>{STATUS[a.status]?.label || a.status}</Pill></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function exportCsv(apps) {
  const keys = ['createdAt', 'fullName', 'email', 'phone', 'position', 'status'];
  const extra = ANSWERS.flatMap(([, f]) => f.map(([k]) => k));
  const lines = [[...keys, 'portfolioLink', 'linkedinUrl', ...extra, 'notes'].map(csvCell).join(',')];
  for (const a of apps) lines.push([...keys.map((k) => a[k]), a.data?.portfolioLink, a.data?.linkedinUrl, ...extra.map((k) => a.data?.[k]), a.notes].map(csvCell).join(','));
  downloadCsv('paralox-applications', lines);
}

function Applications({ apps, onBulk, onDelete }) {
  const [tab, setTab] = useState('all');
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [selected, setSelected] = useState(new Set());
  const [deleting, setDeleting] = useState(false);
  const roles = [...new Set(apps.map((a) => a.position).filter(Boolean))].sort();
  const list = apps.filter((a) => (tab === 'all' || a.status === tab) && (!role || a.position === role)
    && (!q || `${a.fullName} ${a.email} ${a.phone} ${a.position}`.toLowerCase().includes(q.toLowerCase())));
  const chosen = apps.filter((a) => selected.has(a.id));
  return (
    <section className="adm-card flush">
      <div className="adm-tabs">
        {[['all', 'All'], ...Object.entries(STATUS).map(([k, v]) => [k, v.label])].map(([k, l]) => (
          <button type="button" key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            {l}<em>{k === 'all' ? apps.length : apps.filter((a) => a.status === k).length}</em>
          </button>
        ))}
      </div>
      <div className="adm-toolbar">
        <label className="adm-input-ic"><Icon n="search" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email or phone" /></label>
        <select value={role} onChange={(e) => setRole(e.target.value)}><option value="">All roles</option>{roles.map((r) => <option key={r}>{r}</option>)}</select>
        <span className="grow" />
        {chosen.length > 0 && (
          <select value="" onChange={(e) => { if (e.target.value) { onBulk(chosen, e.target.value); setSelected(new Set()); } }}>
            <option value="">Mark {chosen.length} as…</option>
            {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        )}
        {chosen.length > 0 && <button type="button" className="adm-btn danger" disabled={deleting} onClick={async () => { setDeleting(true); try { await onDelete(chosen); } finally { setSelected(new Set()); setDeleting(false); } }}><Icon n="trash" /> {deleting ? 'Deleting...' : `Delete ${chosen.length}`}</button>}
        <button type="button" className="adm-btn" onClick={() => exportCsv(chosen.length ? chosen : list)} disabled={!list.length}><Icon n="download" /> Export CSV</button>
      </div>
      <AppTable apps={list} selected={selected} setSelected={setSelected} />
      {!list.length && <Empty title={apps.length ? 'No applications match' : 'No applications yet'}>{apps.length ? 'Try another filter.' : 'Applications sent from the careers page appear here, with their CV.'}</Empty>}
    </section>
  );
}

function ApplicationDetail({ app, onSave, onDelete }) {
  const [notes, setNotes] = useState(app.notes || '');
  const [saving, setSaving] = useState(false);
  useEffect(() => setNotes(app.notes || ''), [app.id, app.notes]);
  const d = app.data || {};
  const save = async (patch) => { setSaving(true); await onSave(app, patch); setSaving(false); };
  const link = (u) => (/^https?:\/\//i.test(u || '') ? u : null);
  return (
    <div className="adm-detail">
      <div className="adm-detail-main">
        <section className="adm-card">
          <div className="adm-applicant">
            <i>{initials(app.fullName)}</i>
            <div><h2>{app.fullName}</h2><p>{app.position} · applied {fmtTime(app.createdAt)}</p></div>
          </div>
          <div className="adm-seg" role="group" aria-label="Status">
            {Object.entries(STATUS).map(([k, v]) => (
              <button type="button" key={k} className={`${app.status === k ? `on ${v.tone}` : ''}`} disabled={saving} onClick={() => save({ status: k })}>{v.label}</button>
            ))}
          </div>
        </section>
        {ANSWERS.map(([title, fields]) => {
          const shown = fields.filter(([k]) => d[k]);
          if (!shown.length) return null;
          return (
            <section className="adm-card" key={title}>
              <h3 className="adm-h3">{title}</h3>
              <dl className={`adm-dl${title === 'Their answers' ? ' long' : ''}`}>
                {shown.map(([k, l]) => <div key={k}><dt>{l}</dt><dd>{d[k] === 'yes' ? 'Yes' : d[k] === 'no' ? 'No' : d[k]}{k === 'comfortableFeedback' && d.feedbackNote ? ` — ${d.feedbackNote}` : ''}</dd></div>)}
              </dl>
            </section>
          );
        })}
      </div>
      <aside className="adm-detail-side">
        <section className="adm-card">
          <h3 className="adm-h3">Contact</h3>
          <ul className="adm-contact">
            <li><Icon n="mail" /><a href={`mailto:${app.email}`}>{app.email}</a></li>
            {app.phone && <li><Icon n="phone" /><a href={`tel:${app.phone.replace(/[^\d+]/g, '')}`}>{app.phone}</a>
              <a className="adm-link" href={`https://wa.me/${app.phone.replace(/\D/g, '').replace(/^0/, '94')}`} target="_blank" rel="noopener noreferrer">WhatsApp</a></li>}
            {link(d.portfolioLink) && <li><Icon n="link" /><a href={link(d.portfolioLink)} target="_blank" rel="noopener noreferrer">Portfolio</a></li>}
            {link(d.linkedinUrl) && <li><Icon n="link" /><a href={link(d.linkedinUrl)} target="_blank" rel="noopener noreferrer">LinkedIn</a></li>}
          </ul>
        </section>
        <section className="adm-card">
          <h3 className="adm-h3">Files</h3>
          {[['CV', app.cv], ['Work sample', app.sample]].filter(([, f]) => f).map(([label, f]) => (
            <div className="adm-file" key={label}>
              <span className="adm-file-ic"><Icon n="file" /></span>
              <span className="adm-file-name"><b>{label}</b><small>{f.name}</small></span>
              {f.url ? (
                <a className="adm-icon-btn" href={f.url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${label} in Google Drive`}><Icon n="external" /></a>
              ) : (
                <>
                  {/\.pdf$/i.test(f.key) && <a className="adm-icon-btn" href={fileUrl(f.key, true)} target="_blank" rel="noopener" aria-label={`Open ${label}`}><Icon n="eye" /></a>}
                  <a className="adm-icon-btn" href={fileUrl(f.key)} aria-label={`Download ${label}`}><Icon n="download" /></a>
                </>
              )}
            </div>
          ))}
          {!app.cv && !app.sample && <p className="muted">No files.</p>}
          {app.folderUrl && <a className="adm-btn sm block" href={app.folderUrl} target="_blank" rel="noopener noreferrer"><Icon n="external" /> Open Drive folder</a>}
        </section>
        <section className="adm-card">
          <h3 className="adm-h3">Team notes</h3>
          <textarea rows={5} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Interview notes, next steps…" />
          <div className="adm-row end">
            <button type="button" className="adm-btn primary" disabled={saving || notes === (app.notes || '')} onClick={() => save({ notes })}>Save notes</button>
          </div>
        </section>
        {<button type="button" className="adm-btn danger ghost block" onClick={() => onDelete(app)}><Icon n="trash" /> Delete application and files</button>}
      </aside>
    </div>
  );
}

/* ---------- Content lists and editor ---------- */

const STATE_PILL = { original: ['grey', 'Original'], edited: ['amber', 'Edited'], new: ['violet', 'New'] };

function ContentList({ kind, rows }) {
  const c = COLLECTIONS[kind];
  const [q, setQ] = useState('');
  const items = itemsOf(kind, rows).filter((i) => !q || `${c.title(i.value, i.id)} ${c.sub(i.value)}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <section className="adm-card flush">
      <div className="adm-toolbar">
        <label className="adm-input-ic"><Icon n="search" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${c.label.toLowerCase()}`} /></label>
        <span className="grow" />
        {!c.fixed && <A to={`/admin/${kind}/new`} className="adm-btn primary"><Icon n="plus" /> New {c.singular}</A>}
      </div>
      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead><tr><th>{c.singular[0].toUpperCase() + c.singular.slice(1)}</th><th className="hide-sm">Date</th><th>Status</th><th className="hide-md">Last edit</th></tr></thead>
          <tbody>
            {items.map((i) => {
              const v = i.status === 'new' && c.full ? c.full(i.id, i.value) : i.value;
              const img = c.image(v);
              const [tone, label] = STATE_PILL[i.status];
              return (
                <tr key={i.id} onClick={() => go(`/admin/${kind}/${i.id}`)} className={i.hidden ? 'dim' : ''}>
                  <td>
                    <span className="adm-thing">
                      {!c.fixed && <span className="adm-thumb">{img ? <img src={img} alt="" loading="lazy" /> : <Icon n="image" />}</span>}
                      <span><b>{c.title(v, i.id)}</b><small>{c.sub(v)}</small></span>
                    </span>
                  </td>
                  <td className="muted hide-sm">{c.date(v) ? fmtDate(c.date(v)) : '—'}</td>
                  <td><span className="adm-row"><Pill tone={tone}>{label}</Pill>{i.hidden && <Pill tone="grey">Hidden</Pill>}{kind === 'roles' && v.filled && <Pill tone="grey">Filled</Pill>}</span></td>
                  <td className="muted hide-md">{i.row ? `${fmtTime(i.row.updatedAt)}` : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!items.length && <Empty title="Nothing found" />}
    </section>
  );
}

function Editor({ kind, id, rows, readOnly, onSave, onRemove }) {
  const c = COLLECTIONS[kind];
  const isNew = id === 'new';
  const item = isNew ? null : itemsOf(kind, rows).find((i) => i.id === id);
  const [value, setValue] = useState(() => (isNew ? c.blank() : item?.value));
  const [slug, setSlug] = useState(isNew ? '' : id);
  const [slugTouched, setSlugTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const original = useRef(JSON.stringify(isNew ? c.blank() : item?.value));
  const dirty = JSON.stringify(value) !== original.current;

  useEffect(() => {
    const warn = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  if (!isNew && !item) return <Empty icon="info" title="Not found">This {c.singular} does not exist. <A to={`/admin/${kind}`} className="adm-link">Back to {c.label}</A></Empty>;

  const titlePath = c.fields.find((f) => f.required && f.key)?.key;
  const set = (path, v) => {
    setValue((prev) => setPath(prev, path, v));
    if (isNew && !slugTouched && path === titlePath) setSlug(slugify(v));
  };

  const save = async (hidden = item?.hidden || false) => {
    setErr('');
    const missing = c.fields.filter((f) => f.required && !getPath(value, f.key));
    if (missing.length) { setErr(`Fill in: ${missing.map((f) => f.label).join(', ')}.`); return; }
    const theId = isNew ? slug : id;
    if (!/^[a-z0-9][a-z0-9_-]*$/i.test(theId || '')) { setErr('Add a web address (letters, numbers and dashes).'); return; }
    if (isNew && itemsOf(kind, rows).some((i) => i.id === theId)) { setErr('That web address is already used. Choose another.'); return; }
    setBusy(true);
    const ok = await onSave({ collection: kind, id: theId, data: dataToSave(kind, item, value), hidden });
    setBusy(false);
    if (ok) { original.current = JSON.stringify(value); if (isNew) go(`/admin/${kind}/${theId}`); }
  };

  const sections = c.sections || [null];
  const known = (s) => c.fields.filter((f) => f.key && (s ? f.key.startsWith(`${s}.`) : true)).map((f) => (s ? f.key.slice(s.length + 1) : f.key).split('.')[0]);
  const preview = isNew && c.full ? c.full(slug || 'new', value) : value;
  const img = c.image(preview);

  return (
    <div className="adm-editor">
      <div className="adm-editor-bar">
        <A to={`/admin/${kind}`} className="adm-btn ghost"><Icon n="back" /> {c.label}</A>
        <span className="adm-row">
          {item && <Pill tone={STATE_PILL[item.status][0]}>{STATE_PILL[item.status][1]}</Pill>}
          {item?.hidden && <Pill tone="grey">Hidden</Pill>}
          {dirty && <Pill tone="amber">Unsaved</Pill>}
        </span>
        <span className="grow" />
        {!isNew && <a className="adm-btn ghost" href={c.path(id)} target="_blank" rel="noopener"><Icon n="external" /> View live</a>}
        {item && !c.fixed && (
          <button type="button" className="adm-btn" disabled={busy || readOnly} onClick={() => save(!item.hidden)}>
            <Icon n={item.hidden ? 'eye' : 'eyeoff'} /> {item.hidden ? 'Show on site' : 'Hide from site'}
          </button>
        )}
        {item?.row && (
          <button type="button" className="adm-btn danger ghost" disabled={busy || readOnly} onClick={() => onRemove(kind, item)}>
            <Icon n={item.status === 'new' ? 'trash' : 'undo'} /> {item.status === 'new' ? 'Delete' : 'Undo all edits'}
          </button>
        )}
        <button type="button" className="adm-btn primary" disabled={busy || readOnly || (!dirty && !isNew)} onClick={() => save()}>
          <Icon n="check" /> {busy ? 'Saving…' : 'Save'}
        </button>
      </div>
      {err && <div className="adm-alert err"><Icon n="info" /> {err}</div>}

      <div className="adm-editor-grid">
        <div className="adm-editor-main">
          {isNew && (
            <section className="adm-card">
              <div className="adm-field wide">
                <label className="adm-label">Web address<i> *</i></label>
                <div className="adm-prefix"><span>paraloxmedia.com{c.path('')}</span>
                  <input value={slug} onChange={(e) => { setSlugTouched(true); setSlug(slugify(e.target.value)); }} placeholder="my-new-project" />
                </div>
                <small className="adm-help">Can’t be changed after saving.</small>
              </div>
            </section>
          )}
          {groupFields(c.fields).map((g) => (
            <section className="adm-card" key={g.title}>
              <div className="adm-card-head"><h2>{g.title}</h2></div>
              {g.help && <p className="adm-help top">{g.help}</p>}
              <div className="adm-form">
                {g.fields.map((f) => <Field key={f.key} f={f} readOnly={readOnly} value={getPath(value, f.key)} onChange={(v) => set(f.key, v)} />)}
              </div>
            </section>
          ))}
          {!isNew && sections.map((s) => (
            <OtherFields key={s || 'all'} readOnly={readOnly} known={known(s)} value={s ? value[s] : value}
              onChange={(v) => setValue((prev) => (s ? { ...prev, [s]: v } : v))} />
          ))}
        </div>
        {!c.fixed && (
          <aside className="adm-editor-side">
            <section className="adm-card sticky">
              <h3 className="adm-h3">Preview</h3>
              <div className="adm-preview">
                <div className="adm-preview-img">{img ? <img src={img} alt="" /> : <Icon n="image" size={28} />}</div>
                <b>{c.title(preview, id)}</b>
                <small>{c.sub(preview)}</small>
                <p>{preview.card?.text || preview.project?.summary || preview.excerpt || preview.summary || ''}</p>
              </div>
              <p className="adm-help">Saved changes go live when you <A to="/admin/publish" className="adm-link">publish</A>.</p>
            </section>
          </aside>
        )}
      </div>
    </div>
  );
}

function groupFields(fields) {
  const out = [];
  for (const f of fields) {
    if (f.group) out.push({ title: f.group, help: f.help, fields: [] });
    else (out[out.length - 1] || out[out.push({ title: 'Details', fields: [] }) - 1]).fields.push(f);
  }
  return out;
}

/* ---------- Publish ---------- */

function Publish({ publish, onPublish, publishing, me, refresh }) {
  return (
    <div className="adm-grid-2">
      <section className="adm-card">
        <div className="adm-card-head"><h2>Publish to the website</h2></div>
        <p className="muted">Saving in Paralox Hub stores your changes. Publishing rebuilds the website on Cloudflare with everything saved, so pages, search results and link previews all update. A build takes about 2–4 minutes.</p>
        <div className="adm-publish-big">
          <b>{publish?.pending ?? '—'}</b><span>unpublished change{publish?.pending === 1 ? '' : 's'}</span>
        </div>
        <div className="adm-row">
          <button type="button" className="adm-btn primary" onClick={onPublish} disabled={publishing || !publish?.hook}><Icon n="rocket" /> {publishing ? 'Starting build…' : 'Publish now'}</button>
          <button type="button" className="adm-btn ghost" onClick={refresh}><Icon n="refresh" /> Refresh</button>
        </div>
        {publish && !publish.hook && <div className="adm-alert"><Icon n="info" /> <span>Publishing isn’t set up yet: add a Cloudflare Pages deploy hook as <code>DEPLOY_HOOK_URL</code> (see CMS_SETUP.md).</span></div>}
      </section>
      <section className="adm-card">
        <div className="adm-card-head"><h2>Status</h2></div>
        <dl className="adm-dl">
          <div><dt>Last published</dt><dd>{publish?.lastPublish ? fmtTime(publish.lastPublish) : 'Never from Paralox Hub'}</dd></div>
          <div><dt>Published by</dt><dd>{publish?.lastPublishBy || '—'}</dd></div>
          <div><dt>Database</dt><dd>{me?.db ? <Pill tone="green">Connected</Pill> : <Pill tone="grey">Not connected</Pill>}</dd></div>
          <div><dt>Image uploads</dt><dd>{me?.images ? <Pill tone="green">On</Pill> : <Pill tone="grey">Off</Pill>}</dd></div>
          <div><dt>Applications</dt><dd>{me?.drive ? <Pill tone="green">Google Drive</Pill> : me?.db ? <Pill tone="grey">Database</Pill> : <Pill tone="grey">Not connected</Pill>}</dd></div>
          <div><dt>Signed in as</dt><dd>{me?.email || '—'}</dd></div>
        </dl>
      </section>
    </div>
  );
}

/* ---------- App ---------- */

const TITLES = { dashboard: 'Dashboard', applications: 'Applications', leads: 'Leads', 'business-checks': 'Business Checks', 'lead-rules': 'Potential rules', invoices: 'Invoices', quotations: 'Quotations', 'billing-settings': 'Payment settings', expenses: 'Expenses', 'profit-loss': 'Profit & loss', statements: 'Statements', access: 'Team access', works: 'Works', pulse: 'Pulse', services: 'Services', roles: 'Careers', publish: 'Publish' };

export default function Admin() {
  const route = useAdminRoute();
  const [me, setMe] = useState(null);
  const [offline, setOffline] = useState(''); // why the API is unavailable ('' when fine)
  const [rows, setRows] = useState([]);
  const [apps, setApps] = useState([]);
  const [leads, setLeads] = useState([]);
  const [leadRules, setLeadRules] = useState(null);
  const [publish, setPublish] = useState(null);
  const [publishing, setPublishing] = useState(false);
  const [toast, setToast] = useState(null);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('adm:collapsed') === '1');
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  // On phones the header is sticky; the editor's action bar sticks just below it.
  const topObs = useRef(null);
  const topRef = useCallback((el) => {
    topObs.current?.disconnect();
    if (!el) return;
    const root = el.closest('.adm-root');
    topObs.current = new ResizeObserver(() => root.style.setProperty('--top-h', `${el.offsetHeight}px`));
    topObs.current.observe(el);
  }, []);
  const [loading, setLoading] = useState(true);

  const say = useCallback((text, error) => { setToast({ text, error }); clearTimeout(say.t); say.t = setTimeout(() => setToast(null), 3800); }, []);
  const can = { billing: !!me?.billing, owner: !!me?.owner };
  const billingData = useBilling(say, !loading && !offline && can.billing);
  const billing = { ...billingData, say };
  const quotesData = useQuotations(say, !loading && !offline && can.billing && route.view === 'quotations');
  const checksData = useBusinessChecks(say, !loading && !offline && route.view === 'business-checks');
  const expensesData = useExpenses(say, !loading && !offline && (route.view === 'expenses' || ((route.view === 'profit-loss' || route.view === 'statements') && can.billing)));

  const loadPublish = useCallback(() => api('publish').then(setPublish).catch(() => {}), []);
  const load = useCallback(async () => {
    try {
      const m = await api('me');
      setMe(m); setOffline('');
      storage.images = !!m.images; storage.files = !!m.files;
      const [c, a, l] = await Promise.all([api('content').catch(() => ({ rows: [] })), api('applications').catch(() => ({ applications: [] })), api('leads').catch(() => ({ leads: [] }))]);
      setRows(c.rows); setApps(a.applications); setLeads(l.leads);
      loadPublish();
    } catch (e) {
      setOffline(e.status === 401 ? 'signin' : e.message);
    }
    setLoading(false);
  }, [loadPublish]);

  useEffect(() => {
    document.body.classList.add('adm-body');
    document.title = 'Paralox Hub';
    const robots = document.head.querySelector('meta[name="robots"]') || document.head.appendChild(Object.assign(document.createElement('meta'), { name: 'robots' }));
    robots.setAttribute('content', 'noindex, nofollow');
    load();
    const key = (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearchOpen(true); } };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [load]);
  useEffect(() => { localStorage.setItem('adm:collapsed', collapsed ? '1' : '0'); }, [collapsed]);
  useEffect(() => { window.scrollTo(0, 0); }, [route.view, route.id]);

  const saveContent = async (body) => {
    try {
      const { row } = await api('content', { method: 'PUT', body });
      setRows((rs) => [row, ...rs.filter((r) => !(r.collection === row.collection && r.id === row.id))]);
      say('Saved. Publish to put it on the website.');
      loadPublish();
      return true;
    } catch (e) { say(e.message, true); return false; }
  };
  const removeContent = async (kind, item) => {
    const msg = item.status === 'new' ? `Delete “${COLLECTIONS[kind].title(item.value, item.id)}”? This can’t be undone.` : 'Undo every CMS edit to this item and go back to the original?';
    if (!window.confirm(msg)) return;
    try {
      await api(`content?collection=${kind}&id=${encodeURIComponent(item.id)}`, { method: 'DELETE' });
      setRows((rs) => rs.filter((r) => !(r.collection === kind && r.id === item.id)));
      say(item.status === 'new' ? 'Deleted.' : 'Back to the original.');
      loadPublish();
      if (item.status === 'new') go(`/admin/${kind}`);
    } catch (e) { say(e.message, true); }
  };
  const saveApp = async (app, patch) => {
    try {
      const { application } = await api(`applications/${app.id}`, { method: 'PATCH', body: patch });
      setApps((list) => list.map((a) => (a.id === app.id ? application : a)));
      say('Application updated.');
    } catch (e) { say(e.message, true); }
  };
  const bulk = async (list, status) => {
    for (const a of list) await saveApp(a, { status });
  };
  const deleteSelected = async (list) => { if (!window.confirm(list.every((a) => a.source === 'drive') ? `Move ${list.length} selected application folders and files to Google Drive Trash? Items in Trash are deleted after 30 days.` : `Delete ${list.length} selected applications and files? Non-Drive items cannot be restored.`)) return; let done = 0; try { for (const a of list) { await api(`applications/${a.id}`, { method: 'DELETE' }); setApps((current) => current.filter((x) => x.id !== a.id)); done++; } say(`${done} application(s) deleted.`); } catch (e) { say(`${done} deleted. ${e.message}`, true); } };
  const deleteApp = async (app) => {
    if (!window.confirm(app.source === 'drive' ? `Move ${app.fullName}'s application folder and files to Google Drive Trash? Items in Trash are deleted after 30 days.` : `Delete ${app.fullName}'s application, CV and files? This can't be undone.`)) return;
    try {
      await api(`applications/${app.id}`, { method: 'DELETE' });
      setApps((list) => list.filter((a) => a.id !== app.id));
      say('Application deleted.');
      go('/admin/applications');
    } catch (e) { say(e.message, true); }
  };
  const saveLead = async (lead, patch) => {
    // Show the change at once (the board moves the card); put it back if saving fails.
    setLeads((list) => list.map((l) => (l.id === lead.id ? { ...l, ...patch } : l)));
    try {
      const { lead: saved } = await api(`leads/${lead.id}`, { method: 'PATCH', body: patch });
      setLeads((list) => list.map((l) => (l.id === lead.id ? saved : l)));
      say(patch.stage && Object.keys(patch).length === 1 ? `Moved to ${LEAD_STAGES[patch.stage].label}.` : 'Lead updated.');
      return true;
    } catch (e) {
      setLeads((list) => list.map((l) => (l.id === lead.id ? lead : l)));
      say(e.message, true); return false;
    }
  };
  const createLead = async (body) => {
    try {
      const { lead } = await api('leads', { method: 'POST', body });
      setLeads((list) => [lead, ...list]);
      say('Lead added.');
      go(`/admin/leads/${lead.id}`);
      return true;
    } catch (e) { say(e.message, true); return false; }
  };
  const deleteLead = async (lead) => {
    if (!window.confirm(`Delete the lead ${lead.name}? This can't be undone.`)) return;
    try {
      await api(`leads/${lead.id}`, { method: 'DELETE' });
      setLeads((list) => list.filter((l) => l.id !== lead.id));
      say('Lead deleted.');
      go('/admin/leads');
    } catch (e) { say(e.message, true); }
  };
  const loadRules = useCallback(() => api('lead-rules').then((r) => setLeadRules(r.rules)).catch((e) => say(e.message, true)), [say]);
  const saveRules = async (body) => {
    try {
      const { rules, rerated } = await api('lead-rules', { method: 'PUT', body });
      setLeadRules(rules);
      say(rerated ? `Saved. ${rerated} lead${rerated === 1 ? '' : 's'} re-rated.` : 'Saved.');
      api('leads').then((l) => setLeads(l.leads)).catch(() => {});
    } catch (e) { say(e.message, true); }
  };
  useEffect(() => { if (route.view === 'lead-rules' && !leadRules && !loading) loadRules(); }, [route.view, leadRules, loading, loadRules]);
  const doPublish = async () => {
    if (!window.confirm('Rebuild the website now with every saved change?')) return;
    setPublishing(true);
    try { await api('publish', { method: 'POST' }); say('Build started. The site updates in a few minutes.'); loadPublish(); } catch (e) { say(e.message, true); }
    setPublishing(false);
  };

  const counts = { newApps: apps.filter((a) => a.status === 'new').length, leads: leads.filter((l) => l.stage === 'new').length, pending: publish?.pending || 0, checking: (billingData.d?.invoices || []).filter((i) => i.status === 'checking').length };
  const entries = useMemo(() => [
    ...Object.keys(COLLECTIONS).flatMap((k) => itemsOf(k, rows).map((i) => ({
      to: `/admin/${k}/${i.id}`, kind: COLLECTIONS[k].label, icon: { works: 'briefcase', pulse: 'pulse', services: 'layers', roles: 'users' }[k],
      title: COLLECTIONS[k].title(i.status === 'new' && COLLECTIONS[k].full ? COLLECTIONS[k].full(i.id, i.value) : i.value, i.id), sub: COLLECTIONS[k].sub(i.value),
    }))),
    ...apps.map((a) => ({ to: `/admin/applications/${a.id}`, kind: 'Applicant', icon: 'inbox', title: a.fullName, sub: `${a.position} · ${a.email}` })),
    ...leads.map((l) => ({ to: `/admin/leads/${l.id}`, kind: 'Lead', icon: 'star', title: l.name, sub: [l.company, l.email].filter(Boolean).join(' · ') })),
    ...(billingData.d?.clients || []).map((c) => ({ to: `/admin/invoices/${c.id}`, kind: 'Billing client', icon: 'file', title: c.company || c.name, sub: [c.company ? c.name : '', c.email].filter(Boolean).join(' · ') })),
    ...(billingData.d?.invoices || []).map((i) => ({ to: `/admin/invoices/${i.clientId}`, kind: 'Invoice', icon: 'file', title: i.number, sub: [i.brand, i.title, i.po && `PO ${i.po}`].filter(Boolean).join(' · ') })),
  ], [rows, apps, leads, billingData.d]);

  if (offline === 'signin') {
    return (
      <div className="adm-root adm-center">
        <div className="adm-card adm-signin">
          <img src="/brand/paralox-media-icon-512.png" alt="" />
          <h1>Sign in to Paralox Hub</h1>
          <p className="muted">Your session has ended or this address isn’t on the admin list. Reload to sign in with your work email.</p>
          <button type="button" className="adm-btn primary block" onClick={() => window.location.reload()}>Sign in</button>
        </div>
      </div>
    );
  }

  const readOnly = !!offline;
  const view = route.view in TITLES ? route.view : 'dashboard';
  const app = view === 'applications' && route.id ? apps.find((a) => a.id === route.id) : null;
  const lead = view === 'leads' && route.id && route.id !== 'new' ? leads.find((l) => l.id === route.id) : null;
  const crumbTitle = app ? app.fullName
    : lead ? lead.name
    : view === 'leads' && route.id === 'new' ? 'New lead'
    : view === 'invoices' && route.id === 'new' ? 'New client'
    : view === 'invoices' && route.id === 'create' ? 'Create invoice'
    : view === 'business-checks' && route.id ? (checksData.d?.checks.find((x) => x.id === route.id)?.businessName || 'Check')
    : view === 'quotations' && route.id === 'new' ? 'Create quotation'
    : view === 'quotations' && route.id ? (quotesData.d?.quotations.find((x) => x.id === route.id)?.number || 'Quotation')
    : view === 'invoices' && route.id ? (() => { const c = billingData.d?.clients.find((x) => x.id === route.id); return c ? c.company || c.name : 'Client'; })()
    : route.id && COLLECTIONS[view] ? (route.id === 'new' ? `New ${COLLECTIONS[view].singular}` : (() => { const i = itemsOf(view, rows).find((x) => x.id === route.id); return i ? COLLECTIONS[view].title(i.status === 'new' && COLLECTIONS[view].full ? COLLECTIONS[view].full(i.id, i.value) : i.value, i.id) : route.id; })())
      : null;

  // A quotation's print view: just the A4 sheet, no Hub layout (billing access only).
  if (view === 'quotations' && route.id && route.id !== 'new' && !loading && can.billing && new URLSearchParams(window.location.search).has('print')) return <QuotePrint id={route.id} billing={billing} />;

  let page;
  if (loading) page = <div className="adm-loading"><span /><span /><span /></div>;
  else if (view === 'dashboard') page = <Dashboard me={me} apps={apps} rows={rows} publish={publish} />;
  else if (view === 'applications') page = route.id ? (app ? <ApplicationDetail app={app} onSave={saveApp} onDelete={deleteApp} /> : <Empty icon="info" title="Application not found" />) : <Applications apps={apps} onBulk={bulk} onDelete={deleteSelected} />;
  else if (view === 'leads') page = route.id === 'new' ? <LeadNew onCreate={createLead} offline={readOnly} />
    : route.id ? (lead ? <LeadDetail lead={lead} onSave={saveLead} onDelete={deleteLead} /> : <Empty icon="info" title="Lead not found" />)
    : <Leads leads={leads} onSave={saveLead} offline={readOnly} />;
  else if (view === 'lead-rules') page = <LeadRules rules={leadRules} services={LEAD_SERVICES} onSave={saveRules} offline={readOnly} />;
  else if ((view === 'invoices' || view === 'quotations' || view === 'billing-settings' || view === 'profit-loss' || view === 'statements') && !can.billing && !readOnly) page = <Empty icon="info" title="Billing is limited">You don’t have access to invoices. Ask a main admin to add you in Team access.</Empty>;
  else if (view === 'expenses') page = <Expenses expenses={expensesData} me={me} offline={readOnly} />;
  else if (view === 'statements') page = <Statements billing={billing} expenses={expensesData} offline={readOnly} />;
  else if (view === 'profit-loss') page = <ProfitLoss expenses={expensesData} billing={billingData} />;
  else if (view === 'access') page = <Access me={me} say={say} offline={readOnly} />;
  else if (view === 'invoices') page = route.id === 'new' ? <ClientNew billing={billing} offline={readOnly} />
    : route.id === 'create' ? <InvoiceCreate billing={billing} offline={readOnly} />
    : route.id ? <ClientDetail billing={billing} id={route.id} offline={readOnly} />
    : <Billing billing={billing} offline={readOnly} />;
  else if (view === 'business-checks') page = readOnly ? <Empty icon="info" title="Business Checks need the live Hub" />
    : route.id ? <BusinessCheckDetail checks={checksData} id={route.id} offline={readOnly} /> : <BusinessChecks checks={checksData} />;
  else if (view === 'quotations') page = route.id === 'new' ? <QuoteNew quotes={quotesData} billing={billing} offline={readOnly} />
    : route.id ? <QuoteDetail quotes={quotesData} billing={billing} id={route.id} offline={readOnly} />
    : <Quotations quotes={quotesData} offline={readOnly} />;
  else if (view === 'billing-settings') page = <BillingSettings billing={billing} offline={readOnly} />;
  else if (view === 'publish') page = <Publish publish={publish} onPublish={doPublish} publishing={publishing} me={me} refresh={loadPublish} />;
  else if (COLLECTIONS[view]) page = route.id ? <Editor key={`${view}/${route.id}`} kind={view} id={route.id} rows={rows} readOnly={readOnly} onSave={saveContent} onRemove={removeContent} /> : <ContentList kind={view} rows={rows} />;

  return (
    <div className={`adm-root${collapsed ? ' is-collapsed' : ''}`}>
      <div className="adm-window">
        <Sidebar route={{ view }} can={readOnly ? { billing: true, owner: true } : can} counts={counts} collapsed={collapsed} setCollapsed={setCollapsed} open={menuOpen} setOpen={setMenuOpen}
          onSearch={() => setSearchOpen(true)} publish={publish} onPublish={doPublish} publishing={publishing} connected={!readOnly && !!publish?.hook} />
        {menuOpen && <div className="adm-scrim" onClick={() => setMenuOpen(false)} />}
        <main className="adm-main">
          <header className="adm-top" ref={topRef}>
            <button type="button" className="adm-icon-btn show-sm" aria-label="Open menu" onClick={() => setMenuOpen(true)}><Icon n="menu" /></button>
            <div>
              <div className="adm-crumbs">
                <A to="/admin">Paralox</A><Icon n="chev" size={14} />
                {crumbTitle ? <><A to={`/admin/${view}`}>{TITLES[view]}</A><Icon n="chev" size={14} /><span>{crumbTitle}</span></> : <span>{TITLES[view]}</span>}
              </div>
              <h1>{view === 'dashboard' ? `Welcome back, ${firstName(me?.email)}!` : crumbTitle || TITLES[view]}</h1>
            </div>
          </header>
          <div className="adm-content">
            {offline && <div className="adm-alert"><Icon n="info" /> <span><b>Preview mode.</b> {offline} You’re seeing the content from the code; saving is off until Paralox Hub is connected (see CMS_SETUP.md).</span></div>}
            {page}
          </div>
        </main>
      </div>
      <SearchPalette open={searchOpen} onClose={() => setSearchOpen(false)} entries={entries} />
      <Toast toast={toast} />
    </div>
  );
}
