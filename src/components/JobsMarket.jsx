import { JOB_SOURCES, WORK_CONTEXTS, CAREER_STAGES } from '../data/jobs2027Market';
import { CONTACT } from '../data/content';

const SourceLink = ({ id, children }) => <a href={JOB_SOURCES.find(s => s.id === id).url} target="_blank" rel="noreferrer">{children} ↗</a>;
export function JobsMarket({ market, setMarket }) {
  return <section className="j27-market" aria-labelledby="j27-market-title">
    <div className="j27-market-top"><div><p className="j27-eyebrow">GLOBAL EVIDENCE. LOCAL DECISIONS.</p><h2 id="j27-market-title">Where are you building your career?</h2></div><div className="j27-market-switch" aria-label="Career market"><button aria-pressed={market === 'lk'} onClick={() => setMarket('lk')}>Sri Lanka</button><button aria-pressed={market === 'global'} onClick={() => setMarket('global')}>Global outlook</button></div></div>
    {market === 'lk' ? <>
      <p className="j27-market-lede">Cost competitiveness is part of the story. The next question is what you can deliver with it.</p>
      <div className="j27-evidence-grid">
        <article><small>SECTOR CONTEXT · EDB</small><h3>A service economy with depth.</h3><p>EDB describes Sri Lanka’s BPM offering through competitive operating costs, skilled people and offshore services including customer support and finance.</p><SourceLink id="edb">Read the sector overview</SourceLink></article>
        <article><small>INDUSTRY SIGNAL · SLASSCOM</small><h3>The role mix is evolving.</h3><p>The public 2026 report overview includes additional AI/ML roles, skills requirements and AI’s impact on workforce practices. It does not establish demand for every occupation.</p><SourceLink id="slasscom">Read the industry overview</SourceLink></article>
        <article className="j27-editorial"><small>PARALOX’S INTERPRETATION</small><h3>Move from hours to outcomes.</h3><p>If clients can automate routine work, a low hourly rate alone may become less persuasive. Show domain knowledge, verified quality and ownership of the result.</p><span>Advice to test with your clients, not a national forecast.</span></article>
      </div>
      <div className="j27-it-shift"><div><small>FOR SRI LANKAN IT & BPO</small><h3>Keep the cost advantage.<br />Build a stronger reason to hire you.</h3></div><ul><li><b>Routine delivery → reliable systems.</b> Add integrations, test automation, evaluation and support to basic coding or data work.</li><li><b>Task execution → domain knowledge.</b> Understand the client’s finance, retail, travel or operational problem.</li><li><b>More output → proof of value.</b> Track quality and turnaround time. Explain decisions clearly to local and overseas clients.</li></ul></div>
      <p className="j27-caption">Sri Lankan recommendations below are editorial applications of these sources. They are not WEF country estimates, salary benchmarks or live vacancy counts.</p>
    </> : <>
      <p className="j27-market-lede">The WEF report asks what employers expect by 2032. Anthropic observes how people use Claude today. These answer different questions.</p>
      <div className="j27-evidence-grid">
        <article><small>WEF · 2027–2032 EXPECTATIONS</small><h3>Technology is not one trajectory.</h3><p>Employers expect growth in AI/ML and process automation, while web developers and software testers appear among faster-declining roles. A broad “IT” label hides important differences.</p><SourceLink id="wef">Report, pages 6 and 22–25</SourceLink></article>
        <article><small>WEF · SKILLS OUTLOOK</small><h3>Build human and technical skills.</h3><p>Employers expect 40% of core skills to change over five years. AI literacy matters alongside analytical thinking, creativity and collaboration.</p><SourceLink id="wef">Report, page 7</SourceLink></article>
        <article><small>ANTHROPIC · OBSERVED USAGE</small><h3>Usage is a task-level signal.</h3><p>The December 2026 release covers Claude use through October 2026 across products and occupations. It does not tell you the probability that a worker will lose their job.</p><SourceLink id="anthropic">Read the data release</SourceLink></article>
      </div><p className="j27-caption">WEF reflects a survey of major employers, not a census of all workers. Its 2032 forecasts are not predictions for 2027 or for Sri Lanka specifically.</p>
    </>}
  </section>;
}
export function JobsConsultation({ role, market, context, setContext, stage, setStage, advice, goal }) {
  const message = `Hello Paralox,\n\nI would like to discuss my career plan.\nRole: ${role.title}\nMarket: ${market === 'lk' ? 'Sri Lanka' : 'Global'}\nWork context: ${WORK_CONTEXTS[context].label}\nCareer stage: ${CAREER_STAGES[stage].label}\nGoal: ${goal === 'adapt' ? 'Grow in my role' : 'Explore a career change'}\n\nSuggested first step: ${advice.action}\n\nMy question: `;
  return <section className="j27-consult" aria-labelledby="j27-consult-title">
    <div className="j27-consult-heading"><p className="j27-eyebrow">YOUR SHORT CONSULTATION</p><h3 id="j27-consult-title">{advice.heading}</h3><p>Tailor the advice to how you work and where you are in your career.</p></div>
    <div className="j27-consult-inputs"><label htmlFor="j27-context">Who do you work with?<select id="j27-context" value={context} onChange={e => setContext(e.target.value)}>{Object.entries(WORK_CONTEXTS).map(([key, v]) => <option value={key} key={key}>{v.label}</option>)}</select></label><label htmlFor="j27-stage">Your career stage<select id="j27-stage" value={stage} onChange={e => setStage(e.target.value)}>{Object.entries(CAREER_STAGES).map(([key, v]) => <option value={key} key={key}>{v.label}</option>)}</select></label></div>
    <div className="j27-consult-body"><div><small>{advice.setting}</small><h4>What this means for you</h4><p>{advice.outlook}</p><p>{advice.context}</p></div><div><h4>Your practical next move</h4><p>{advice.action}</p><p>{advice.stage}</p></div></div>
    <div className="j27-consult-footer"><span>Paralox editorial guidance · updated 2 January 2027<br />Review local vacancies and training requirements before committing.</span><a className="j27-primary" href={`mailto:${CONTACT.email}?subject=${encodeURIComponent('Jobs 2027 career consultation')}&body=${encodeURIComponent(message)}`}>Discuss this plan by email ↗</a></div><p className="j27-caption">Opens an email draft with your selections. You review and send it; no booking is made.</p>
  </section>;
}
export function JobsSources() {
  return <section className="j27-sources" aria-labelledby="j27-sources-title"><p className="j27-eyebrow">READ THE EVIDENCE</p><h2 id="j27-sources-title">Different sources. Different perspectives.</h2><div className="j27-source-grid">{JOB_SOURCES.map(s => <article key={s.id}><small>{s.scope}</small><h3><a href={s.url} target="_blank" rel="noreferrer">{s.title} ↗</a></h3><p>{s.note}</p></article>)}</div><p className="j27-caption">Sources reviewed 2 January 2027. Profiles, task classifications and consultation advice are written by Paralox; none of these organisations endorses this tool.</p></section>;
}
