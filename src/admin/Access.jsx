// Team access: main admins (OWNER_EMAILS in Cloudflare) choose who else can see billing.
import { useEffect, useState } from 'react';
import { api } from './api';
import { Icon } from './icons';
import { Empty } from './ui';

const EMAIL_RE = /^[^@\s,]+@[^@\s,]+\.[^@\s,]+$/;

export default function Access({ me, say, offline }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (me?.owner && !offline) api('access').then(setD).catch((e) => setErr(e.message)); }, [me, offline]);
  if (!me?.owner) return <Empty icon="info" title="Only main admins can manage access" />;
  if (err) return <Empty icon="info" title="Team access isn’t available">{err}</Empty>;
  if (!d) return <div className="adm-loading"><span /><span /><span /></div>;

  const save = async (billing, ok) => {
    setBusy(true);
    try { setD(await api('access', { method: 'PUT', body: { billing } })); say(ok); return true; } catch (e) { say(e.message, true); return false; } finally { setBusy(false); }
  };
  const e = email.trim().toLowerCase();
  const valid = EMAIL_RE.test(e);
  const already = d.billing.includes(e) || d.owners.includes(e);
  const add = async (ev) => { ev.preventDefault(); if (valid && !already && await save([...d.billing, e], `${e} can now see billing`)) setEmail(''); };

  return (
    <div className="adm-detail">
      <div className="adm-detail-main">
        {!d.configured && (
          <div className="adm-alert"><Icon n="info" /> <span><b>Billing is open to everyone in Hub.</b> Set <code>OWNER_EMAILS</code> in Cloudflare (Pages → Settings → Variables) to your main admins’ emails. Until then, everyone who can sign in to Hub sees billing.</span></div>
        )}
        <section className="adm-card">
          <h3 className="adm-h3">Main admins</h3>
          <p className="adm-help top">They see everything, including invoices and payment settings, and manage this page. Change them with <code>OWNER_EMAILS</code> in Cloudflare.</p>
          <ul className="adm-access-list">
            {d.owners.length ? d.owners.map((o) => (
              <li key={o}><span className="adm-access-av"><Icon n="star" size={15} /></span><span><b>{o}</b><small>Main admin{o === me.email ? ' · you' : ''}</small></span></li>
            )) : <li className="muted">None set yet.</li>}
          </ul>
        </section>
        <section className="adm-card">
          <h3 className="adm-h3">Can see billing</h3>
          <p className="adm-help top">Only these people (and main admins) see Invoices and Payment settings. Everyone else who signs in to Hub works with leads, applications and content, without billing.</p>
          <form className="adm-access-add" onSubmit={add}>
            <input type="email" value={email} onChange={(ev) => setEmail(ev.target.value)} placeholder="name@paraloxmedia.com" aria-label="Email to give billing access" disabled={offline || busy} />
            <button type="submit" className="adm-btn primary" disabled={offline || busy || !valid || already}><Icon n="plus" size={16} /> Give access</button>
          </form>
          {valid && already && <p className="adm-help" style={{ marginTop: 6 }}>{d.owners.includes(e) ? 'That’s a main admin; they already see billing.' : 'Already on the list.'}</p>}
          <ul className="adm-access-list">
            {d.billing.length ? d.billing.map((b) => (
              <li key={b}><span className="adm-access-av"><Icon n="file" size={15} /></span><span><b>{b}</b><small>Billing access</small></span>
                <button type="button" className="adm-btn sm ghost" disabled={offline || busy} onClick={() => window.confirm(`Remove billing access for ${b}?`) && save(d.billing.filter((x) => x !== b), `${b} no longer sees billing`)}>Remove</button>
              </li>
            )) : <li className="muted">No one else yet.</li>}
          </ul>
        </section>
      </div>
      <aside className="adm-detail-side">
        <section className="adm-card">
          <h3 className="adm-h3">How sign-in works</h3>
          <p className="adm-help">To use Hub at all, a person’s email must be allowed in Cloudflare Access (Zero Trust → Access → Applications → Paralox CMS). This page only decides who among them sees billing.</p>
        </section>
      </aside>
    </div>
  );
}
