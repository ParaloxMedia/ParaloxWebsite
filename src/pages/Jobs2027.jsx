// Jobs 2027: how much of your job AI and robots already do, and where to go next. Numbers come from the
// Anthropic Economic Index (src/data/jobExposure.json) and the WEF Future of Jobs Report 2027
// (src/data/wef2027.json); the consultation from src/content/career-paths.md.
// Everything runs in the browser: nothing a visitor types is sent anywhere.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createGuide, roleOf } from '../data/careerGuide';
import '../styles/jobs2027.css';

const POPULAR = ['Software engineer', 'Graphic designer', 'Accountant', 'Data entry operator', 'Teacher', 'Nurse', 'Tuk tuk driver', 'Digital marketer'];
const TYPED = ['software engineer', 'graphic designer', 'accountant', 'nurse', 'video editor', 'teacher', 'data analyst'];
const WHO = [
  { id: 'student', label: 'I’m a student', hint: 'Choose the path your degree should lead to', icon: '◎' },
  { id: 'pro', label: 'I’m working', hint: 'See where your experience is safest', icon: '◆' },
  { id: 'switch', label: 'I’m changing career', hint: 'Find a move with a strong human core', icon: '↗' },
];
const STUDENT_LEVELS = [['early', '1st or 2nd year'], ['final', 'Final year'], ['graduate', 'Just graduated']];
const PRO_LEVELS = [['0-2', 'Under 2 years'], ['2-5', '2–5 years'], ['5-10', '5–10 years'], ['10+', 'Over 10 years']];
/** A job title that isn't in the data: Gemini picks the closest one or two occupations, the numbers stay ours. */
async function matchByAi(G, title) {
  try {
    const res = await fetch('/api/jobs-match', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title }) });
    const { socs } = res.ok ? await res.json() : {};
    if (!socs?.length) return null;
    const label = title.replace(/(^|\s)(\p{Ll})/gu, (m, a, c) => a + c.toUpperCase());
    return G.blend(socs, label, '', 'ai');
  } catch { return null; }
}
const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const tone = (j) => (j.share < 30 ? 'low' : j.robots > j.ai ? 'robot' : 'ai');

/** Adds .in to elements with data-reveal as they scroll into view, including ones added later. */
function useReveal(root) {
  useEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    const instant = reduced() || !('IntersectionObserver' in window);
    const io = instant ? null : new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
    const scan = () => el.querySelectorAll('[data-reveal]:not(.in):not([data-seen])').forEach((n) => { n.dataset.seen = ''; if (instant) n.classList.add('in'); else io.observe(n); });
    scan();
    const mo = new MutationObserver(scan);
    mo.observe(el, { childList: true, subtree: true });
    return () => { mo.disconnect(); io?.disconnect(); };
  }, [root]);
}

/** The placeholder types job titles one after another. */
function useTyped(active) {
  const [text, setText] = useState('');
  useEffect(() => {
    if (!active || reduced()) { setText(TYPED[0]); return undefined; }
    let i = 0, c = 0, dir = 1, timer;
    const tick = () => {
      const w = TYPED[i];
      c += dir; setText(w.slice(0, c));
      if (dir > 0 && c === w.length) { dir = -1; timer = setTimeout(tick, 1600); return; }
      if (dir < 0 && c === 0) { dir = 1; i = (i + 1) % TYPED.length; }
      timer = setTimeout(tick, dir > 0 ? 75 : 35);
    };
    timer = setTimeout(tick, 600);
    return () => clearTimeout(timer);
  }, [active]);
  return text;
}

export default function Jobs2027() {
  const [G, setG] = useState(null);
  useEffect(() => {
    let live = true;
    Promise.all([import('../content/career-paths.md?raw'), import('../data/jobExposure.json'), import('../data/wef2027.json')])
      .then(([md, data, wef]) => { if (live) setG(createGuide(md.default, data.default, wef.default)); });
    return () => { live = false; };
  }, []);
  const [picked, setPicked] = useState(null);
  const [tab, setTab] = useState('exposed');
  const [consultFor, setConsultFor] = useState(null);
  const resultRef = useRef(null);
  const rootRef = useRef(null);
  useReveal(rootRef);

  // The mascot shows the answer first, so the page stays on the hero; on phones it scrolls up to the mascot.
  const check = (j) => {
    setPicked(j);
    if (window.matchMedia('(max-width: 900px)').matches) setTimeout(() => document.getElementById('j27-you')?.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' }), 60);
  };
  const go = (id, t) => { if (t) setTab(t); document.getElementById(id)?.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' }); };

  return (
    <div className="j27" ref={rootRef}>
      <Hero G={G} onCheck={check} go={go} job={picked} onSee={() => resultRef.current?.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' })} />
      {picked && G && <div ref={resultRef}><Result key={picked.soc + picked.label} j={picked} G={G} onConsult={() => { setConsultFor(picked); go('j27-consult'); }} onAgain={() => go('j27-top')} /></div>}
      {G && <Lists G={G} tab={tab} setTab={setTab} onPick={check} />}
      {G?.wef && <Outlook wef={G.wef} />}
      {G && <Consult G={G} preset={consultFor} />}
      <Method source={G?.source} />
    </div>
  );
}

/**
 * "You": the 3D mascot in the hero (three.js, loaded only here). Checking a job scans them, then turns
 * the share of the job machines already do into robot, with a badge that counts up alongside.
 */
function Mascot({ job, onSee }) {
  const canvasRef = useRef(null);
  const api = useRef(null);
  const [state, setState] = useState('idle'); // idle | busy | done | flat
  const [n, setN] = useState(0);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true, io;
    import('../three/mascot.js').then(({ mountMascot, supportsWebGL }) => {
      if (!live || !canvasRef.current) return;
      if (!supportsWebGL()) { setState('flat'); return; }
      try { api.current = mountMascot(canvasRef.current, { mobile: window.matchMedia('(max-width: 700px)').matches, still: reduced() }); } catch { setState('flat'); return; }
      setReady(true);
      io = new IntersectionObserver(([e]) => api.current?.setVisible(e.isIntersecting));
      io.observe(canvasRef.current);
    }).catch(() => live && setState('flat'));
    return () => { live = false; io?.disconnect(); api.current?.dispose(); api.current = null; };
  }, []);
  useEffect(() => {
    if (!job) return undefined;
    const share = job.share;
    api.current?.setRole(roleOf(job.soc));
    const total = ready && api.current ? api.current.setShare(share, tone(job)) : 0;
    if (!total) { setN(share); setState('done'); return undefined; }
    setState('busy'); setN(0);
    const seam = 900 + share * 13, t0 = performance.now() + Math.max(0, total - seam);
    let raf;
    const tick = (now) => {
      const p = Math.min(1, Math.max(0, (now - t0) / seam));
      setN(Math.round(share * (1 - (1 - p) ** 3)));
      if (p < 1) raf = requestAnimationFrame(tick); else setState('done');
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [job, ready]);
  const machine = job && job.robots > job.ai ? 'robot' : 'AI';
  return (
    <div className="j27-you" id="j27-you" data-state={state}>
      <canvas ref={canvasRef} aria-hidden="true" />
      <div className="j27-tag" aria-live="polite">
        {!job ? (
          <><small>Hello, this is</small><b>You</b><span className="j27-tag-pill low">100% human, for now</span></>
        ) : (
          <>
            <small>{job.label}</small>
            <b className="j27-tag-n">{n}<i>%</i></b>
            <span className={`j27-tag-pill ${tone(job)}`}>{state === 'busy' ? 'Scanning your work…' : `${machine === 'robot' ? 'robots could do it' : 'done by AI'} · ${100 - job.share}% still you`}</span>
            <span className="j27-tag-bar"><em className={tone(job)} style={{ width: `${n}%` }} /></span>
            {state === 'done' && <button type="button" onClick={onSee}>See what it means ↓</button>}
          </>
        )}
      </div>
    </div>
  );
}

function Hero({ G, onCheck, go, job, onSee }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState('');
  const typed = useTyped(!q);
  const hits = useMemo(() => (G && q.trim() ? G.search(q, 6) : []), [G, q]);
  const [asking, setAsking] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (!G || asking) return;
    const typed = q.trim();
    if (!typed) { setMsg('Type your job first.'); return; }
    const j = hits[0] || G.lookup(q);
    if (j && !j.via) { setQ(j.label); setOpen(false); setMsg(''); onCheck(j); return; }
    // Not in our list: Gemini picks the closest jobs in the data (only the title is sent), else the nearest by words.
    setOpen(false); setAsking(true); setMsg('Not in our list yet. Finding the closest jobs…');
    const ai = await matchByAi(G, typed);
    setAsking(false);
    const found = ai || j;
    if (!found) { setMsg('We couldn’t find that job. Try a simpler title, like “designer” or “accountant”.'); return; }
    setQ(found.label); setMsg(''); onCheck(found);
  };
  const pick = (j) => { setQ(j.label); setOpen(false); setMsg(''); onCheck(j); };
  return (
    <section className="j27-hero" id="j27-top">
      <nav className="j27-links" aria-label="Jobs 2027">
        <button type="button" onClick={() => go('j27-lists', 'exposed')}>Most exposed jobs</button>
        <button type="button" onClick={() => go('j27-lists', 'safest')}>Safest jobs</button>
        <button type="button" onClick={() => go('j27-lists', 'where')}>Where to go in 2027</button>
        <button type="button" onClick={() => go('j27-outlook')}>2032 outlook</button>
        <button type="button" className="on" onClick={() => go('j27-consult')}>Get my consultation</button>
      </nav>
      <div className="j27-hero-grid">
      <div className="j27-hero-in">
        <h1><span>How much of</span> <span>your job is</span> <span><em>already</em> AI?</span></h1>
        <p className="j27-sub">Computer programmers: 75% already done with AI. Taxi drivers: robots could do 82%. Find your number, then your next move.</p>
        <form className="j27-ask" onSubmit={submit} role="search">
          <div className="j27-card">
          <label htmlFor="j27-job"><span>Check yours</span>I work as a…</label>
          <div className="j27-field">
            <input id="j27-job" value={q} autoComplete="off" placeholder={typed} aria-autocomplete="list" aria-controls="j27-hits" aria-expanded={open && hits.length > 0}
              onChange={(e) => { setQ(e.target.value); setOpen(true); setMsg(''); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} />
            <button type="submit" disabled={!G || asking}>{G && !asking ? 'Check' : '…'}</button>
            {open && hits.length > 0 && (
              <ul id="j27-hits" className="j27-hits" role="listbox">
                {hits.map((j) => <li key={j.label}><button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(j)}><span>{j.label}</span></button></li>)}
              </ul>
            )}
          </div>
          </div>
        </form>
        <p className="j27-msg" role="status">{msg}</p>
        <div className="j27-popular">
          <span>Most checked</span>
          {POPULAR.map((p) => <button type="button" key={p} disabled={!G} onClick={() => { const j = G.lookup(p); if (j) pick(j); }}>{p}</button>)}
        </div>
      </div>
      <Mascot job={job} onSee={onSee} />
      </div>
      <p className="j27-credit">Real use of AI at work: <a href="https://www.anthropic.com/economic-index" target="_blank" rel="noreferrer">Anthropic Economic Index</a>, Dec 2026. Robots: Anthropic, “What work can robots do?”, 2026. Tasks: O*NET. Outlook: <a href="https://www.weforum.org/reports/the-future-of-jobs-report-2027/" target="_blank" rel="noreferrer">WEF Future of Jobs Report 2027</a>.</p>
    </section>
  );
}

const SCAN = ['Finding the tasks in this job', 'Checking how people use AI for them', 'Checking what robots can do', 'Working out your number'];
const STOPS = [[0, [18, 166, 111]], [30, [124, 58, 237]], [60, [240, 72, 72]], [100, [225, 29, 72]]];
/** The dial colour moves from green (safe) through violet to coral (exposed) as the number climbs. */
const dialColour = (n) => {
  const i = Math.max(1, STOPS.findIndex(([at]) => at >= n));
  const [a, ca] = STOPS[i - 1], [b, cb] = STOPS[i];
  const t = b === a ? 0 : (n - a) / (b - a);
  return `rgb(${ca.map((v, k) => Math.round(v + (cb[k] - v) * t)).join(',')})`;
};
const TICKS = 60;

/**
 * The big number. With `scan`, it first "reads" the job for a moment (the number flickers, the dial sweeps),
 * then counts up with a small overshoot, lights the ticks and lands with a pulse. Calls onLanded once done.
 */
function Ring({ value, cls, scan = false, onLanded }) {
  const [phase, setPhase] = useState(() => (reduced() ? 'done' : scan ? 'scan' : 'count'));
  const [n, setN] = useState(() => (reduced() ? value : 0));
  const [step, setStep] = useState(0);
  const landed = useRef(onLanded);
  landed.current = onLanded;

  useEffect(() => {
    let raf, t0, last = 0;
    if (phase === 'scan') {
      const tick = (t) => {
        t0 ??= t;
        const e = t - t0;
        if (t - last > 70) { last = t; setN(Math.floor(Math.random() * 100)); }
        setStep(Math.min(SCAN.length - 1, Math.floor(e / 420)));
        if (e < 1700) raf = requestAnimationFrame(tick); else { setN(0); setPhase('count'); }
      };
      raf = requestAnimationFrame(tick);
    } else if (phase === 'count') {
      const dur = 1500 + value * 6;
      const back = (p) => 1 + 2.2 * (p - 1) ** 3 + 1.2 * (p - 1) ** 2; // ease-out with a little overshoot
      const tick = (t) => {
        t0 ??= t;
        const p = Math.min(1, (t - t0) / dur);
        setN(Math.min(100, Math.max(0, Math.round(value * back(p)))));
        if (p < 1) raf = requestAnimationFrame(tick); else { setN(value); setPhase('done'); }
      };
      raf = requestAnimationFrame(tick);
    } else landed.current?.();
    return () => cancelAnimationFrame(raf);
  }, [phase, value]);

  const r = 78, c = 2 * Math.PI * r;
  const shown = phase === 'scan' ? 0 : n;
  const col = dialColour(shown);
  return (
    <div className={`j27-ring ${cls} is-${phase}`} style={{ '--dial': col }}>
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <g className="ticks">
          {Array.from({ length: TICKS }, (_, i) => {
            const a = (i / TICKS) * 2 * Math.PI;
            const on = phase !== 'scan' && (i + 0.5) / TICKS <= shown / 100;
            return <line key={i} className={on ? 'on' : ''} x1={100 + 91 * Math.cos(a)} y1={100 + 91 * Math.sin(a)} x2={100 + (i % 5 ? 96 : 99) * Math.cos(a)} y2={100 + (i % 5 ? 96 : 99) * Math.sin(a)} />;
          })}
        </g>
        <circle cx="100" cy="100" r={r} className="track" />
        {phase === 'scan' && <circle cx="100" cy="100" r={r} className="sweep" style={{ strokeDasharray: `${c * 0.18} ${c}` }} />}
        <circle cx="100" cy="100" r={r} className="bar" style={{ strokeDasharray: c, strokeDashoffset: c * (1 - shown / 100) }} />
      </svg>
      <span className="pulse" aria-hidden="true" />
      <div aria-hidden="true">
        <b>{n}<small>%</small></b>
        <span key={phase === 'scan' ? step : 'done'}>{phase === 'scan' ? SCAN[step] : 'already done by machines'}</span>
      </div>
      <p className="j27-sr">{phase === 'done' ? `${value}% already done by machines` : 'Working out your number'}</p>
    </div>
  );
}

function Result({ j, G, onConsult, onAgain }) {
  const b = G.consult({ who: 'pro', job: j, level: '2-5' });
  const [copied, setCopied] = useState('');
  const [landed, setLanded] = useState(false);
  const copy = async () => {
    const text = `${j.label}: AI already does ${j.ai}% of the work and robots could do ${j.robots}%. ${b.band.label}. Check yours: https://paraloxmedia.com/jobs-2027`;
    try { await navigator.clipboard.writeText(text); setCopied('Copied. Paste it anywhere.'); } catch { setCopied('Copy isn’t available in this browser.'); }
  };
  return (
    <section className="j27-result" aria-live="polite">
      <div className="j27-result-card" data-landed={landed || undefined} data-reveal>
        <Ring value={j.share} cls={b.band.id} scan onLanded={() => setLanded(true)} />
        <div className="j27-result-body">
          <p className="j27-eyebrow">{j.label}{!j.blend && !j.via && !j.title.toLowerCase().startsWith(j.label.toLowerCase()) ? ` · ${j.title}` : ''}</p>
          {(j.blend || j.via) && (
            <p className="j27-from">{j.via === 'ai' ? 'Matched by AI to the closest jobs in the data: ' : j.via === 'words' ? 'Closest job in the data: ' : 'Estimated from two jobs: '}{(j.blend || [j.title]).join(' and ')}{j.blend ? ' (the average of both).' : '.'}</p>
          )}
          <h2>{b.summary.split('.')[0]}.</h2>
          <span className={`j27-band ${b.band.id}`}>{b.band.label}</span>
          <p className="j27-lead">{b.band.text}</p>
          <div className="j27-split">
            <div><span>AI</span><i><em className="ai" style={{ '--w': `${j.ai}%` }} /></i><b>{j.ai}%</b></div>
            <div><span>Robots</span><i><em className="robot" style={{ '--w': `${j.robots}%` }} /></i><b>{j.robots}%</b></div>
            <div><span>Still yours</span><i><em className="low" style={{ '--w': `${100 - j.share}%` }} /></i><b>{100 - j.share}%</b></div>
          </div>
          {j.robots > j.ai && j.robots >= 20 && (
            <p className="j27-why"><b>So why are there still {j.label.toLowerCase().replace(/ \(closest.*$/, '')}s around?</b> The robot number is what robots <em>can</em> already do in a real workplace somewhere, such as self-driving taxis in a few cities or harvesting machines on big farms. Spreading that everywhere is slow: the machines are expensive, they need mapped roads or fields, new laws and insurance, and people have to trust them. In Sri Lanka that will take longer. The AI number is different: it is work people already use AI for today.</p>
          )}
          <div className="j27-actions">
            <button type="button" className="j27-primary" onClick={onConsult}>Get my full consultation →</button>
            <button type="button" onClick={copy}>Copy my result</button>
            <button type="button" onClick={onAgain}>Check another job</button>
          </div>
          {copied && <p className="j27-msg" role="status">{copied}</p>}
        </div>
      </div>
      {landed && b.nearby.length > 0 && (
        <div className="j27-nearby" data-reveal>
          <h3>Safer jobs close to yours</h3>
          <ul>{b.nearby.map((n, i) => <li key={n.soc} style={{ '--i': i }}><span>{n.title}</span><i><em className={tone(n)} style={{ '--w': `${Math.max(n.share, 1)}%` }} /></i><b>{n.share}%</b></li>)}</ul>
        </div>
      )}
    </section>
  );
}

function Lists({ G, tab, setTab, onPick }) {
  const [degree, setDegree] = useState(false);
  const [all, setAll] = useState(false);
  useEffect(() => setAll(false), [tab, degree]);
  const rows = tab === 'where' ? G.lists.where.filter((w) => w.degree === degree) : G.lists[tab];
  const TABS = [['exposed', 'Most exposed jobs'], ['safest', 'Safest jobs'], ['where', 'Where to go in 2027']];
  const intro = {
    exposed: 'Jobs where AI or robots already do the most of the work. Purple is AI, coral is robots.',
    safest: 'Common jobs where machines do the least today: hands-on work, care and responsibility.',
    where: 'Little of this work is done by machines, and Sri Lanka and employers abroad need more of it.',
  }[tab];
  return (
    <section className="j27-lists" id="j27-lists">
      <div className="j27-head" data-reveal>
        <p className="j27-eyebrow">The big picture</p>
        <h2>Which jobs are machines taking first?</h2>
      </div>
      <div className="j27-tabs" role="tablist">
        {TABS.map(([k, l]) => <button type="button" role="tab" aria-selected={tab === k} key={k} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      <p className="j27-intro">{intro}</p>
      {tab === 'where' && (
        <div className="j27-seg" role="radiogroup" aria-label="Degree">
          <button type="button" role="radio" aria-checked={!degree} onClick={() => setDegree(false)}>No degree needed</button>
          <button type="button" role="radio" aria-checked={degree} onClick={() => setDegree(true)}>With a degree</button>
        </div>
      )}
      <ol className="j27-rows" key={tab + degree}>
        {(all ? rows : rows.slice(0, 10)).map((j, i) => (
          <li key={j.soc} style={{ '--i': Math.min(i, 14) }}>
            <button type="button" onClick={() => onPick({ ...j, label: j.title, field: '' })}>
              <b className={`j27-pct ${tone(j)}`}>{j.share}%</b>
              <span className="j27-row-t">{j.title}{j.lk && <small>{j.lk}</small>}</span>
              <i className="j27-row-bar"><em className={tone(j)} style={{ '--w': `${Math.max(j.share, 1)}%` }} /></i>
            </button>
          </li>
        ))}
      </ol>
      {rows.length > 10 && (
        <button type="button" className="j27-more" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Show the top 10' : `Show all ${rows.length} jobs`}
        </button>
      )}
    </section>
  );
}

function Consult({ G, preset }) {
  const [who, setWho] = useState('');
  const [field, setField] = useState('');
  const [job, setJob] = useState(null);
  const [q, setQ] = useState('');
  const [level, setLevel] = useState('');
  const [report, setReport] = useState(null);
  const [pdf, setPdf] = useState('');
  const reportRef = useRef(null);
  useEffect(() => { if (preset) { setWho('pro'); setJob(preset); setQ(preset.label); setLevel(''); setReport(null); } }, [preset]);
  const hits = useMemo(() => (q.trim() && (!job || job.label !== q) ? G.search(q, 5) : []), [G, q, job]);
  const levels = who === 'student' ? STUDENT_LEVELS : PRO_LEVELS;
  const ready = who && level && (who === 'student' ? field : job);
  const build = () => {
    const r = G.consult({ who, field, job, level });
    setReport(r); setPdf('');
    setTimeout(() => reportRef.current?.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' }), 60);
  };
  const download = async () => {
    setPdf('Preparing…');
    try { const { saveCareerReport } = await import('../lib/careerReportPdf'); saveCareerReport(report); setPdf(''); } catch { setPdf('The PDF couldn’t be made in this browser.'); }
  };
  return (
    <section className="j27-consult" id="j27-consult">
      <div className="j27-head" data-reveal>
        <p className="j27-eyebrow">Your consultation</p>
        <h2>Which path should you choose?</h2>
        <p className="j27-intro">Tell us where you are. We rank the paths open to you by how much of the work machines already do, and by what fits your stage.</p>
      </div>
      <div className="j27-steps">
        <div className="j27-step" data-reveal>
          <span className="j27-n">1</span><h3>Who are you?</h3>
          <div className="j27-who">
            {WHO.map((w) => <button type="button" key={w.id} aria-pressed={who === w.id} onClick={() => { setWho(w.id); setLevel(''); setReport(null); }}><i aria-hidden="true">{w.icon}</i><b>{w.label}</b><small>{w.hint}</small></button>)}
          </div>
        </div>
        {who === 'student' && (
          <div className="j27-step" data-reveal>
            <span className="j27-n">2</span><h3>What do you study?</h3>
            <div className="j27-picks">{G.fields.map((f) => <button type="button" key={f.id} aria-pressed={field === f.id} onClick={() => { setField(f.id); setReport(null); }}>{f.title}</button>)}</div>
          </div>
        )}
        {(who === 'pro' || who === 'switch') && (
          <div className="j27-step" data-reveal>
            <span className="j27-n">2</span><h3>{who === 'pro' ? 'What do you do now?' : 'What do you do now, before the change?'}</h3>
            <div className="j27-field small">
              <input value={q} placeholder="e.g. accountant, video editor, nurse" aria-label="Your job" onChange={(e) => { setQ(e.target.value); setJob(null); setReport(null); }} />
              {hits.length > 0 && <ul className="j27-hits">{hits.map((j) => <li key={j.label}><button type="button" onClick={() => { setJob(j); setQ(j.label); }}><span>{j.label}</span></button></li>)}</ul>}
            </div>
            {job && <p className="j27-chosen">✓ {job.label} · {job.share}% already done by machines</p>}
          </div>
        )}
        {who && (
          <div className="j27-step" data-reveal>
            <span className="j27-n">3</span><h3>{who === 'student' ? 'Where are you in your studies?' : 'How long have you been working?'}</h3>
            <div className="j27-picks">{levels.map(([k, l]) => <button type="button" key={k} aria-pressed={level === k} onClick={() => { setLevel(k); setReport(null); }}>{l}</button>)}</div>
          </div>
        )}
        {who && <button type="button" className="j27-primary big" disabled={!ready} onClick={build}>Build my report →</button>}
      </div>
      {report && <div ref={reportRef}><Report r={report} onPdf={download} pdf={pdf} /></div>}
    </section>
  );
}

function Report({ r, onPdf, pdf }) {
  return (
    <article className="j27-report" key={r.subject + r.stage.id}>
      <header className="j27-report-top">
        <Ring value={r.share} cls={r.band.id} />
        <div>
          <p className="j27-eyebrow">{r.subject} · {r.stage.title}</p>
          <h2>{r.summary}</h2>
          <span className={`j27-band ${r.band.id}`}>{r.band.label}</span>
          <p className="j27-lead">{r.stage.headline}</p>
        </div>
      </header>
      <h3 className="j27-report-h">Your paths, ranked</h3>
      <ol className="j27-paths">
        {r.paths.map((p, i) => (
          <li key={p.title} className={i === 0 ? 'best' : ''} style={{ '--i': i }}>
            <div className="j27-path-top">
              <span className="j27-rank">{String(i + 1).padStart(2, '0')}</span>
              <h4>{p.title}{i === 0 && <em>Recommended</em>}{!p.fit && <small>Later in your career</small>}</h4>
              <b className={`j27-pct ${p.share < 30 ? 'low' : 'ai'}`}>{p.share}%</b>
            </div>
            <i className="j27-row-bar"><em className={p.share < 30 ? 'low' : 'ai'} style={{ '--w': `${Math.max(p.share, 1)}%` }} /></i>
            <p><b>Choose this if</b> {p.chooseIf}</p>
            {p.learn?.length > 0 && <div className="j27-learn">{p.learn.map((l) => <span key={l}>{l}</span>)}</div>}
            {p.firstStep && <p className="j27-first"><b>First step</b> {p.firstStep}</p>}
            <p className="j27-jobs">{p.jobs.map((j) => `${j.title} ${j.share}%`).join(' · ')}</p>
          </li>
        ))}
      </ol>
      <div className="j27-report-grid">
        <div>
          <h3 className="j27-report-h">What to do now</h3>
          <ul className="j27-todo">{r.stage.actions.map((a) => <li key={a}>{a}</li>)}</ul>
        </div>
        <div>
          <h3 className="j27-report-h">Your next 90 days</h3>
          <ol className="j27-plan">{r.stage.plan.map((p) => { const [m, ...t] = p.split(':'); const rest = t.join(':').trim(); return <li key={p}><b>{m}</b>{rest.charAt(0).toUpperCase() + rest.slice(1)}</li>; })}</ol>
        </div>
      </div>
      {r.industry && <><h3 className="j27-report-h">What employers in your industry expect by 2032</h3><Industry p={r.industry} /></>}
      <div className="j27-lk"><b>In Sri Lanka</b><p>{r.lk}</p></div>
      <div className="j27-report-foot">
        <button type="button" className="j27-primary" onClick={onPdf} disabled={!!pdf}>{pdf || 'Download my report (PDF) ↓'}</button>
        <a href="/contact">Talk it through with Paralox →</a>
      </div>
      <p className="j27-fine">The AI share is work people already do with AI today; the robot share is work robots can already do in a real workplace, which spreads more slowly. Neither is a prediction that the job will disappear. Advice is Paralox’s guidance, not a guarantee of work.</p>
    </article>
  );
}

function Method({ source }) {
  return (
    <section className="j27-method" data-reveal>
      <div>
        <p className="j27-eyebrow">How the numbers work</p>
        <h2>Real use, not guesses.</h2>
      </div>
      <div className="j27-method-body">
        <p><b>AI:</b> Anthropic measured which tasks of each job people already use Claude for at work, across millions of conversations (Anthropic Economic Index, December 2026).</p>
        <p><b>Robots:</b> for physical tasks, the share of working time spent on tasks a robot can already do in a real workplace (Anthropic, “What work can robots do?”, 2026). That is what robots are able to do somewhere, not what they do everywhere: cost, roads, laws and trust decide how fast it spreads, which is why there are still plenty of taxi drivers and farm workers.</p>
        <p><b>Jobs not in the list</b> (newer titles such as AI consultant): some are set to the closest one or two occupations, and when two fit, their numbers are averaged; the result says which. A title we still can’t find is sent to Google Gemini, which only picks the closest occupations from the same list. The numbers always come from the data, never from the AI.</p>
        <p><b>2032 outlook:</b> the World Economic Forum’s Future of Jobs Report 2027 (December 2026) surveyed more than 1,500 employers in 55 economies and 28 industries about the jobs and skills they expect to grow or shrink from 2027 to 2032. These are employers’ expectations, not forecasts for any one person. The report has no Sri Lanka profile, so we show Southern Asia, the nearest region, and say so.</p>
        <p><b>Your number</b> is the larger of the two. It shows work being done by machines today; it isn’t a forecast that your job will disappear. Jobs follow U.S. occupation definitions (O*NET); work in Sri Lanka can differ.</p>
        <p className="j27-fine">{source || 'Anthropic Economic Index, CC BY 4.0.'} World Economic Forum, Future of Jobs Report 2027, figures cited with page numbers. Job titles are matched on your device; only a title that isn’t in our list is sent, on its own, to Google Gemini to find the closest jobs. Nothing about you is sent or stored.</p>
      </div>
    </section>
  );
}

const WEF_URL = 'https://www.weforum.org/reports/the-future-of-jobs-report-2027/';
const cite = (page) => `WEF Future of Jobs Report 2027${page ? `, p. ${page}` : ''}`;

/** A "here vs global" figure: the number, a bar for it and a tick where the global average sits. */
function Versus({ label, v, unit = '%' }) {
  if (!v) return null;
  return (
    <div className="j27-vs">
      <b>{v.here}{unit}</b>
      <span>{label}</span>
      <i><em style={{ '--w': `${v.here}%` }} /><s style={{ '--at': `${v.global}%` }} title={`Global ${v.global}${unit}`} /></i>
      <small>Global {v.global}{unit}</small>
    </div>
  );
}

/** Job roles with their expected net change, as bars either side of zero. */
function NetRoles({ rows, max }) {
  const top = max || Math.max(...rows.map((r) => Math.abs(r.net)), 1);
  return (
    <ul className="j27-net">
      {rows.map((r, i) => (
        <li key={r.role} style={{ '--i': i }}>
          <span>{r.role}</span>
          <i><em className={r.net < 0 ? 'down' : 'up'} style={{ '--w': `${(Math.abs(r.net) / top) * 50}%` }} /></i>
          <b className={r.net < 0 ? 'down' : 'up'}>{r.net > 0 ? '+' : ''}{r.net}%</b>
          {r.global !== null && r.global !== undefined && <small>global {r.global > 0 ? '+' : ''}{r.global}%</small>}
        </li>
      ))}
    </ul>
  );
}

/** What 100 workers can expect: a grid of 100 dots coloured by training outcome. */
function Hundred({ t }) {
  const parts = [['none', 'No training needed', t.none], ['role', 'Upskilled in their role', t.upskilledInRole], ['moved', 'Retrained for another role', t.redeployed], ['left', 'Unlikely to get training', t.unlikely]]
    .filter((p) => p[2]).map(([k, l, v]) => [k, l, v.here, v.global]);
  const sum = parts.reduce((a, p) => a + p[2], 0);
  const dots = parts.flatMap(([k, , n]) => Array(n).fill(k));
  while (dots.length < 100) dots.push(parts[parts.length - 1][0]);
  return (
    <div className="j27-hundred">
      <div className="j27-dots" aria-hidden="true">{dots.slice(0, 100).map((k, i) => <i key={i} className={k} style={{ '--i': i }} />)}</div>
      <ul>{parts.map(([k, l, n, g]) => <li key={k}><i className={k} /> <b>{n}</b> {l} {typeof g === 'number' && <small>global {g}</small>}</li>)}</ul>
      {sum !== 100 && <p className="j27-fine">Shares are rounded in the report.</p>}
    </div>
  );
}

/** One WEF industry profile. */
function Industry({ p }) {
  return (
    <div className="j27-industry">
      <div className="j27-ind-top">
        <p className="j27-eyebrow">{p.name}</p>
        <p>{p.notable}</p>
      </div>
      <div className="j27-vs-row">
        <Versus label="of jobs in this industry set to change by 2032" v={p.churn} />
        <Versus label="of workers’ core skills expected to change" v={p.skillDisruption} />
        <Versus label="of employers expect to hire more people" v={p.workforceGrowth} />
      </div>
      <div className="j27-ind-grid">
        <div>
          <h4>Roles employers named most</h4>
          <NetRoles rows={p.keyRoles} />
        </div>
        <div>
          <h4>Skills on the rise</h4>
          <ol className="j27-rise">{p.skillsOnTheRise.map((s) => <li key={s}>{s}</li>)}</ol>
        </div>
      </div>
      <p className="j27-fine">Net change is expected job creation minus displacement by 2032, as a share of today’s workforce in that role, from employers in this industry. Source: <a href={WEF_URL} target="_blank" rel="noreferrer">{cite(p.page)}</a>.</p>
    </div>
  );
}

function Outlook({ wef }) {
  const [where, setWhere] = useState('global');
  const region = wef.regions.find((r) => r.name === 'Southern Asia');
  const [ind, setInd] = useState('Information and technology services');
  const industry = wef.industries.find((i) => i.name === ind) || wef.industries[0];
  const h = wef.headline;
  const maxGrow = Math.max(...wef.fastestGrowing.map((r) => r.net), ...wef.fastestDeclining.map((r) => -r.net));
  return (
    <section className="j27-outlook" id="j27-outlook">
      <div className="j27-head" data-reveal>
        <p className="j27-eyebrow">What employers expect by 2032</p>
        <h2>{h.created.value} million new jobs. {h.displaced.value} million gone.</h2>
        <p className="j27-intro">The World Economic Forum asked more than {h.employers.toLocaleString()} employers in {h.economies} economies which jobs they will grow and cut between 2027 and 2032. AI is the biggest single reason for both.</p>
      </div>
      <div className="j27-seg" role="radiogroup" aria-label="Where">
        <button type="button" role="radio" aria-checked={where === 'global'} onClick={() => setWhere('global')}>Global</button>
        <button type="button" role="radio" aria-checked={where === 'lk'} onClick={() => setWhere('lk')}>Sri Lanka’s region</button>
      </div>

      {where === 'global' ? (
        <div className="j27-out-body" key="g">
          <div className="j27-stats">
            <div className="up"><b>+{h.created.value}M</b><span>jobs created</span></div>
            <div className="down"><b>−{h.displaced.value}M</b><span>jobs displaced</span></div>
            <div><b>+{h.net.value}M</b><span>net, {h.net.share}% of jobs today</span></div>
            <div><b>{h.skillsChange.value}%</b><span>of core skills change in 5 years</span></div>
          </div>
          <div className="j27-out-grid">
            <div>
              <h3>Growing fastest</h3>
              <NetRoles rows={wef.fastestGrowing} max={maxGrow} />
            </div>
            <div>
              <h3>Shrinking fastest</h3>
              <NetRoles rows={wef.fastestDeclining} max={maxGrow} />
              <p className="j27-note">Web developers and software testers are on the shrinking list: AI is changing tech jobs too. Only {h.aiNetJobs.value} million net jobs come from AI itself; the rest is who does which work.</p>
            </div>
          </div>
          <div className="j27-out-grid">
            <div>
              <h3>If the world had 100 workers</h3>
              <Hundred t={{ none: { here: 100 - h.needTraining.of100 }, upskilledInRole: { here: h.needTraining.upskilledInRole }, redeployed: { here: h.needTraining.redeployed }, unlikely: { here: h.needTraining.unlikely } }} />
              <p className="j27-fine">{h.needTraining.of100} of 100 need training by 2032, up from {h.needTraining.previous} in the 2025 report.</p>
            </div>
            <div>
              <h3>Most jobs gained, in millions</h3>
              <ul className="j27-millions">{wef.largestGains.slice(0, 6).map((r, i) => <li key={r.role} style={{ '--i': i, '--w': `${(r.millions / wef.largestGains[0].millions) * 100}%` }}><span>{r.role}</span><i /><b>+{r.millions}M</b></li>)}</ul>
              <p className="j27-note">The biggest gains are hands-on and care work. The biggest losses: cashiers (−11M), stock clerks and admin assistants (−5M each).</p>
            </div>
          </div>
          <p className="j27-fine">Source: <a href={WEF_URL} target="_blank" rel="noreferrer">{cite()}</a>, pp. 6–8 and 22–25.</p>
        </div>
      ) : (
        <div className="j27-out-body" key="lk">
          <p className="j27-note strong">The report has no Sri Lanka profile. These are employers headquartered in Southern Asia, the nearest region it covers.</p>
          <div className="j27-vs-row">
            <Versus label="of jobs set to change by 2032" v={region.churn} />
            <Versus label="of workers’ core skills expected to change" v={region.skillDisruption} />
            <Versus label="of employers expect to hire more people" v={region.workforceGrowth} />
          </div>
          <div className="j27-out-grid">
            <div>
              <h3>Roles employers named most</h3>
              <NetRoles rows={region.keyRoles} />
            </div>
            <div>
              <h3>If the region had 100 workers</h3>
              <Hundred t={region.training} />
              <h3>Skills on the rise</h3>
              <ol className="j27-rise">{region.skillsOnTheRise.map((s) => <li key={s}>{s}</li>)}</ol>
            </div>
          </div>
          <p className="j27-lead">{region.notable}</p>
          <p className="j27-fine">Source: <a href={WEF_URL} target="_blank" rel="noreferrer">{cite(region.page)}</a>–{region.page + 1}.</p>
        </div>
      )}

      <div className="j27-head small" data-reveal>
        <p className="j27-eyebrow">By industry</p>
        <h3>Pick an industry</h3>
      </div>
      <div className="j27-field small">
        <select value={ind} onChange={(e) => setInd(e.target.value)} aria-label="Industry">
          {wef.industries.map((i) => <option key={i.name}>{i.name}</option>)}
        </select>
      </div>
      <Industry p={industry} key={industry.name} />
    </section>
  );
}
