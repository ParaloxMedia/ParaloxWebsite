import { useEffect, useState } from 'react';
import JobsCharacters from './JobsCharacters';
import { JOB_PROFILES, TASK_KINDS, findProfiles, taskOutlook } from '../data/jobs2027';

export default function JobsQuickCheck({ role, tasks, onChoose, onDetails, onReport, downloading, market, setMarket }) {
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState('');
  const [active, setActive] = useState('assist');
  useEffect(() => { if (role) { setSearch(role.title); setOpen(false); setMessage(''); setCopied(''); } }, [role]);
  const matches = findProfiles(search);
  const choose = p => { onChoose(p); setSearch(p.title); setOpen(false); setMessage(''); setCopied(''); };
  function check(e) {
    e.preventDefault();
    const q = search.trim().toLowerCase();
    if (!q) { setMessage('Enter your job title, or choose a role below.'); setOpen(false); return; }
    const exact = JOB_PROFILES.find(p => [p.title, ...p.aliases].some(s => s.toLowerCase() === q));
    if (exact || matches.length === 1) choose(exact || matches[0]);
    else { setOpen(true); setMessage(matches.length ? 'Choose the profile that best matches your work.' : 'No profile yet. Try a broader title such as developer, teacher or accountant.'); }
  }
  async function copy() {
    const text = `${role.title} — ${taskOutlook(tasks)}\n${Object.entries(TASK_KINDS).map(([key,v]) => `${v.label}: ${tasks.filter(t => t.kind === key).length} selected tasks`).join('\n')}\nEditorial task guidance, not a job-loss prediction.\nhttps://paraloxmedia.com/jobs-2027`;
    try { await navigator.clipboard.writeText(text); setCopied('Summary copied.'); }
    catch { setCopied('Copy is unavailable in this browser. You can download your career report instead.'); }
  }
  return <section className="j27-check-stage" aria-label="Quick job consultation">
    <div className="j27-check-intro"><p className="j27-eyebrow">AI & YOUR CAREER / 2027</p><h1>What changes.<br />What stays <em>human.</em></h1><p>Start with your job. See the tasks AI can help with, the strengths to build, and your next move.</p>
      <div className="j27-check-market" aria-label="Your market">{[['lk','Sri Lanka'],['global','Global']].map(([key,label]) => <button key={key} aria-pressed={market === key} onClick={() => setMarket(key)}>{label}</button>)}</div>
      <form className="j27-job-pass" onSubmit={check}><label htmlFor="j27-quick-job"><span>YOUR WORK, RECONSIDERED</span>My job is…</label><div className="j27-job-entry"><input id="j27-quick-job" value={search} onChange={e => { setSearch(e.target.value); setOpen(true); setMessage(''); }} onFocus={() => search.trim() && setOpen(true)} onKeyDown={e => { if(e.key === 'Escape') setOpen(false); }} aria-describedby="j27-check-message" aria-controls={open ? 'j27-job-suggestions' : undefined} autoComplete="off" placeholder="Type your job title" /><button type="submit">Explore ↗</button></div>
        {open && search.trim() && matches.length > 0 && <ul id="j27-job-suggestions" className="j27-job-suggestions" aria-label="Matching roles">{matches.slice(0,6).map(p => <li key={p.id}><button type="button" onClick={() => choose(p)}>{p.title}<small>{p.field}</small></button></li>)}</ul>}
      </form><p id="j27-check-message" className="j27-check-message" role="status">{message || (open && search.trim() && !matches.length ? 'No matching profile. Try a broader title.' : '20 curated profiles · Free · No sign-up')}</p>
      <div className="j27-quick-roles"><span>Try a role</span>{['developer','designer','accountant','bpo'].map(id => {const p=JOB_PROFILES.find(r=>r.id===id);return <button key={id} onClick={()=>choose(p)}>{p.title} ↗</button>;})}</div>
    </div>
    <div className={`j27-instant ${role ? 'has-result' : ''}`}>
      <div className="j27-instant-top"><span>YOUR WORK / AT A GLANCE</span><span>{market === 'lk' ? 'LK' : 'WORLD'} · 2027</span></div>
      <JobsCharacters compact variant="work" />
      {role ? <><p className="j27-result-kicker" role="status">Your profile: {role.title}</p><h2>{taskOutlook(tasks)}</h2><div className="j27-task-tokens" aria-hidden="true">{tasks.map((t,i) => <span key={t.name} className={t.kind} style={{'--task-delay':`${i*45}ms`}}>{String(i+1).padStart(2,'0')}<b>{t.kind === 'assist' ? '↗' : t.kind === 'shared' ? '↔' : '◎'}</b></span>)}</div><p className="j27-token-caption">Each tile is one selected task.</p>
      <div className="j27-result-tabs" aria-label="Explore your task groups">{Object.entries(TASK_KINDS).map(([key,v]) => <button key={key} className={key} aria-pressed={active === key} onClick={()=>setActive(key)}><b>{tasks.filter(t=>t.kind===key).length}</b>{v.label}</button>)}</div>
      <div className="j27-result-tasks"><h3>{TASK_KINDS[active].label}</h3><ul>{tasks.filter(t=>t.kind===active).map(t=><li key={t.name}>{t.name}</li>)}</ul>{!tasks.some(t=>t.kind===active) && <p>No selected tasks in this group.</p>}</div>
      <div className="j27-result-actions"><button className="j27-primary" onClick={onDetails}>My full consultation ↓</button><button onClick={onReport} disabled={!tasks.length || downloading}>{downloading ? 'Preparing PDF…' : 'Download PDF ↓'}</button><button onClick={copy}>Copy summary</button></div><p className="j27-copy-status" role="status">{copied}</p><p className="j27-result-note">Task counts, not time shares or job-loss probabilities. Paralox editorial guidance.</p></> : <div className="j27-stage-empty"><h2>A job title is only<br />the beginning.</h2><p>Your work is a mix of tasks.<br />Let’s find out what that mix looks like.</p><div className="j27-empty-legend"><span>AI can assist</span><span>Work together</span><span>Human-led</span></div><small>Choose a role to reveal your task landscape ↖</small></div>}
    </div>
  </section>;
}
