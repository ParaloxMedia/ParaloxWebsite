import { useRef, useState } from 'react';
import { JOB_PROFILES, TASK_KINDS, findProfiles, taskOutlook } from '../data/jobs2027';
import '../styles/jobs2027.css';
import '../styles/jobs2027-editorial.css';
import { JobsMarket, JobsConsultation, JobsSources } from '../components/JobsMarket';
import { buildConsultation } from '../data/jobs2027Market';

import JobsReportPreview from '../components/JobsReportPreview';
import JobsCharacters from '../components/JobsCharacters';
import JobsQuickCheck from '../components/JobsQuickCheck';
import '../styles/jobs2027-experience.css';

export default function Jobs2027() {
  const [downloading, setDownloading] = useState(false);
  const [pdfError, setPdfError] = useState('');
  const [documentOpen, setDocumentOpen] = useState(false);
  const explorer = useRef(null);
  const instant = useRef(null);
  const [browseMode, setBrowseMode] = useState('all');
  const [market, setMarket] = useState('lk');
  const [context, setContext] = useState('local');
  const [stage, setStage] = useState('working');
  const [query, setQuery] = useState('');
  const [role, setRole] = useState(null);
  const [selected, setSelected] = useState([]);
  const [goal, setGoal] = useState('adapt');
  const [filter, setFilter] = useState('All roles');
  const [comparison, setComparison] = useState('');
  const report = useRef(null);
  const matches = findProfiles(query);
  const tasks = role?.tasks.filter((_, i) => selected.includes(i)) || [];
  const advice = role ? buildConsultation(role, market, context, stage) : null;
  const other = JOB_PROFILES.find(p => p.id === comparison);
  function choose(p) {
    setRole(p); setSelected(p.tasks.map((_, i) => i)); setComparison('');

  }
  const scrollTo = ref => ref.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  const browseRoles = matches.filter(p => (filter === 'All roles' || p.field === filter) && (browseMode === 'all' || (browseMode === 'routine' ? p.tasks.filter(t => t.kind === 'assist').length >= 2 : p.tasks.filter(t => t.kind === 'human').length >= 3)));
  const plan = role ? [
    `Week 1: Track time spent on ${tasks[0]?.name.toLowerCase() || 'your main tasks'}. Note where quality and judgment matter.`,
    `Week 2: ${advice.action}`,
    `Week 3: ${advice.stage}`,
    goal === 'adapt' ? 'Week 4: Propose one workflow improvement to your team. Agree on quality checks and measure time saved.' : `Week 4: Review local ${role.adjacent[0].toLowerCase()} vacancies. Compare requirements, training costs and your transferable skills.`,
  ] : [];
  const reportData = { role, tasks, market, context, stage, goal, advice, plan };
  async function downloadPdf() {
    if (!role || !tasks.length || downloading) return;
    setDownloading(true); setPdfError('');
    try {
      const { downloadJobsPdf } = await import('../lib/jobsPdf');
      downloadJobsPdf(reportData);
    } catch { setPdfError('The PDF could not be created. Please try downloading again.'); }
    finally { setDownloading(false); }
  }
  return <div className="jobs27">
    <div className="j27-shell">
      <div className="j27-mast"><span>PARALOX / FIELD GUIDE</span><span>WORK & AI · 2027 EDITION</span></div>
      <div ref={instant} className="j27-instant-anchor"><JobsQuickCheck role={role} tasks={tasks} onChoose={choose} onDetails={() => { scrollTo(report); report.current?.focus({ preventScroll: true }); }} onReport={downloadPdf} downloading={downloading} market={market} setMarket={setMarket} /></div>
      {pdfError && <p role="alert" className="j27-empty">{pdfError}</p>}
      <div className="j27-journey"><span><b>01</b> Explore your role</span><span><b>02</b> Get your consultation</span><span><b>03</b> Take your plan with you</span></div>
      <section ref={explorer} className="j27-explorer" aria-labelledby="j27-search-title"><div className="j27-search-head"><h2 id="j27-search-title">Where could you go next?</h2><span>{JOB_PROFILES.length} role profiles</span></div>
        <div className="j27-browse-modes" aria-label="Browse by task mix">{[['all','All profiles'],['routine','More routine digital tasks'],['human','More human-led tasks']].map(([key,label]) => <button key={key} aria-pressed={browseMode === key} onClick={() => setBrowseMode(key)}>{label}</button>)}</div><p className="j27-caption j27-browse-note">Browse example task mixes, not a ranking of job safety. Profiles can appear in both groups.</p>
        <label htmlFor="j27-search">What do you do?</label><div className="j27-search"><span aria-hidden="true">⌕</span><input id="j27-search" type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Try software developer, teacher, designer…" /><span className="j27-search-hint">Find your role ↙</span></div>
        <div className="j27-filters" aria-label="Filter roles">{['All roles', 'Technology', 'Creative', 'Business', 'Education', 'Care & practical', 'Industry & services'].map(f => <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f}</button>)}</div>
        <div className="j27-role-grid">{browseRoles.map(p => <button key={p.id} onClick={() => { choose(p); scrollTo(instant); }} className={role?.id === p.id ? 'selected' : ''}><span><small>{p.field}</small>{p.title}</span><span aria-hidden="true">↗</span></button>)}</div>
        {!browseRoles.length && <p role="status" className="j27-empty">No matching profile yet. Try a broader title, “All roles” and “All profiles”. Choose a related role only if its tasks match your work.</p>}
        <p className="j27-caption">Start with a role, then tailor the consultation to the tasks you actually do.</p>
      </section>
      {role && <section className="j27-report" ref={report} tabIndex={-1} aria-label={`${role.title} consultation`}>
        <div className="j27-report-title"><div><p className="j27-eyebrow">YOUR ROLE, RECONSIDERED</p><h2>{role.title}</h2><p>{taskOutlook(tasks)}</p></div><button className="j27-primary" onClick={downloadPdf} disabled={!tasks.length || downloading}>{downloading ? 'Preparing PDF…' : 'Download my PDF ↓'}</button></div>
        <div className="j27-personalise"><div><h3>Make this about your day.</h3><p>Keep the tasks you do. This changes your task map and outlook.</p><label htmlFor="j27-goal">My focus for 2027</label><select id="j27-goal" value={goal} onChange={e => setGoal(e.target.value)}><option value="adapt">Grow in my current role</option><option value="change">Explore a career change</option></select></div><fieldset><legend>Tasks in my role</legend>{role.tasks.map((t, i) => <label key={t.name}><input type="checkbox" checked={selected.includes(i)} onChange={() => setSelected(s => s.includes(i) ? s.filter(n => n !== i) : [...s, i])} />{t.name}</label>)}</fieldset></div>
        <JobsConsultation role={role} market={market} context={context} setContext={setContext} stage={stage} setStage={setStage} advice={advice} onDownload={downloadPdf} downloading={downloading} canDownload={tasks.length > 0} />
        {!tasks.length ? <p role="status" className="j27-empty">Select at least one task to see your consultation.</p> : <><div className="j27-taskmap">{Object.entries(TASK_KINDS).map(([kind, info]) => <article className={`j27-task ${kind}`} key={kind}><span className="j27-task-label">{info.label}<b>{tasks.filter(t => t.kind === kind).length}</b></span><p>{info.detail}</p><ul>{tasks.filter(t => t.kind === kind).map(t => <li key={t.name}>{t.name}</li>)}</ul>{!tasks.some(t => t.kind === kind) && <small>No selected tasks in this group.</small>}</article>)}</div>
        <p className="j27-caption">Task counts describe this selected profile, not the share of your working hours or the probability of losing your job.</p>
        <div className="j27-next"><div><p className="j27-eyebrow">BUILD ON YOUR HUMAN STRENGTHS</p><h3>Skills worth your attention.</h3>{role.skills.map((s, i) => <div className="j27-skill" key={s}><span>0{i + 1}</span>{s}</div>)}<h4>Adjacent roles to explore</h4><p>{role.adjacent.join(' · ')}</p><small>These are possible directions, not guaranteed vacancies or safer jobs. Check local demand and entry requirements.</small></div><div className="j27-plan"><p className="j27-eyebrow">FROM INSIGHT TO ACTION</p><h3>Your next 30 days.</h3><ol>{plan.map(p => <li key={p}>{p}</li>)}</ol></div></div></>}
        <div className="j27-compare"><label htmlFor="j27-compare">How does another role compare?</label><select id="j27-compare" value={comparison} onChange={e => setComparison(e.target.value)}><option value="">Choose another role</option>{JOB_PROFILES.filter(p => p.id !== role.id).map(p => <option value={p.id} key={p.id}>{p.title}</option>)}</select>{other && <div className="j27-comparison">{[ { ...role, tasks }, other].map(p => <article key={p.id}><h4>{p.title}</h4><p>{taskOutlook(p.tasks)}</p><small>{p.id === role.id ? 'Your selected tasks' : 'Full editorial profile'}</small>{Object.entries(TASK_KINDS).map(([k, v]) => <p key={k}>{v.label} <b>{p.tasks.filter(t => t.kind === k).length}</b></p>)}</article>)}</div>}</div>
      </section>}
      <section className="j27-human-story">        <JobsCharacters variant="work" label="Stylized characters sharing ideas around a laptop with an AI helper" /><div><p className="j27-eyebrow">PEOPLE FIRST. TECHNOLOGY SECOND.</p><h2>There’s a person<br />behind every job title.</h2><p>Your experience, your market and the people you work with all matter. Use the task profile as a starting point, then make the consultation about your day.</p><button className="j27-primary" onClick={() => role ? scrollTo(report) : scrollTo(instant)}>{role ? 'Tailor my consultation ↗' : 'Find my starting point ↗'}</button></div></section>
      <JobsMarket market={market} setMarket={setMarket} />
      <section className="j27-document-feature"><div className="j27-paper-stack" aria-hidden="true"><div className="j27-mini-paper"><span>PARALOX <i>2027</i></span><small>YOUR CAREER FIELD GUIDE</small><strong>Your work.<br />Your next move.</strong><div className="j27-mini-cover">YOUR PERSONALISED PLAN<b>Built around you.</b></div><div className="j27-mini-lines"><i /><i /><i /></div><footer>CLARITY → ACTION</footer></div><span className="j27-paper-label">A plan you can keep. ↗</span></div><div><p className="j27-eyebrow">MORE THAN AN ANSWER ON A SCREEN</p><h2>Leave with a plan.<br /><em>Come back with progress.</em></h2><p>Your consultation becomes a designed career field guide: your task landscape, the skills to build, and four weeks of practical next steps.</p><ul><li>Your role and market, in context</li><li>Personal recommendations and source notes</li><li>A designed PDF to download and keep</li></ul><button className="j27-primary" disabled={role && !tasks.length} onClick={() => role ? setDocumentOpen(true) : document.getElementById('j27-search')?.focus() }>{role ? 'Preview my report ↗' : 'Choose a role to start ↗'}</button></div></section>
      <JobsSources />
      <section className="j27-method"><div><p className="j27-eyebrow">A CLEARER VIEW, NOT A CRYSTAL BALL</p><h2>Jobs are bundles of tasks.<br />Start there.</h2></div><div><p>AI can change a task without replacing the person doing the job. Your industry, employer, location and responsibilities all shape what happens next.</p><p>These profiles combine research context with Paralox’s editorial guidance. WEF provides global employer expectations through 2032; Anthropic describes observed Claude use; EDB and SLASSCOM provide Sri Lankan industry context. The consultation applies those sources to your selections, without predicting your employment outcome. “2027” is the action-plan year. No live labour-market data is used.</p><details><summary>How the consultation works</summary><p>We group example tasks into AI-assisted, shared and human-led work. The outlook is based on the proportion of selected tasks in the AI-assisted group: at least 60% gives “More routine work to rethink”; 30–59% gives “A changing mix of work”; below 30% gives “Strong human-led core”. Tasks are counted equally, not weighted by time. Skills and adjacent roles are curated for each profile. The market, work context and career stage change the consultation and action plan, not the task labels. Those labels are editorial examples, not values taken from WEF or Anthropic datasets.</p><p>Research context: <a href="https://www.anthropic.com/economic-index" target="_blank" rel="noreferrer">Anthropic Economic Index ↗</a>. Observed AI usage is not a measure of job displacement. Interaction inspiration: <a href="https://willaitakemyjob.tech/" target="_blank" rel="noreferrer">Will AI take my job? ↗</a>. Neither source endorses these profiles.</p></details></div></section>
      <section className="j27-cta"><JobsCharacters variant="consult" compact label="Two original animated characters discussing their next career move" /><div><p className="j27-eyebrow">MAKE YOUR NEXT MOVE WITH CONTEXT</p><h2>Want to talk it through?</h2><p>Choose your role above for a short consultation, or contact Paralox to discuss your situation.</p></div><a className="j27-primary" href="/contact">Ask about a consultation ↗</a></section>
      <p className="j27-character-credit">Original character illustrations and animated scenes by Paralox.</p>
      {documentOpen && role && <JobsReportPreview data={reportData} onClose={() => setDocumentOpen(false)} />}
    </div>
  </div>;
}
