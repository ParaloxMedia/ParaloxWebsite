// Small pieces shared by the CMS screens (Admin.jsx, Leads.jsx).
import { Icon } from './icons';

export const go = (path) => { window.history.pushState(null, '', path); window.dispatchEvent(new Event('adm:nav')); };

export const A = ({ to, className, children, ...rest }) => (
  <a href={to} className={className} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); go(to); }} {...rest}>{children}</a>
);

export const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const fmtTime = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
export const initials = (n = '') => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';

export function Pill({ tone = 'violet', children }) { return <span className={`adm-pill ${tone}`}>{children}</span>; }

export function Empty({ icon = 'inbox', title, children }) {
  return <div className="adm-empty"><span><Icon n={icon} size={22} /></span><b>{title}</b>{children && <p>{children}</p>}</div>;
}

export const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
export function downloadCsv(name, lines) {
  const url = URL.createObjectURL(new Blob([`\ufeff${lines.join('\n')}`], { type: 'text/csv' }));
  Object.assign(document.createElement('a'), { href: url, download: `${name}-${new Date().toISOString().slice(0, 10)}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
