// Lead generation pages:
//  /business-check  swipe cards (yes / no / not sure), then a score with the gaps and
//                   the services that fix them, then on to the enquiry.
//  /start-project   a project enquiry answered mostly with taps: services, why, what
//                   kind, budget, timeline, then contact details.
// Both save to /api/lead, which rates the lead against the rate card on the server.
import { useEffect, useMemo, useRef, useState } from 'react';
import { CONTACT } from '../data/content';
import { BUDGETS, BUDGET_UNSURE, CHALLENGES, CHECK_AREAS, CHECK_QUESTIONS, SERVICES, TIMELINES, scoreCheck } from '../data/leadgen';
import { navigate, prefersReducedMotion } from '../hooks/useHashRoute';
import { track } from '../lib/oaiPixel';
import '../styles/leadgen.css';

const CHECK_KEY = 'plx-business-check';

const ICONS = {
  chat: 'M4 5h16v11H9l-5 4zM8 10h.01M12 10h.01M16 10h.01',
  flow: 'M5 4h5v5H5zM14 15h5v5h-5zM7.5 9v3.5a2.5 2.5 0 0 0 2.5 2.5h4',
  code: 'M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 4l-3 16',
  spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM18.5 15.5l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z',
  play: 'M4 5h16v14H4zM10 9.5v5l4.5-2.5z',
  social: 'M7 7h10a3 3 0 0 1 3 3v4a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-4a3 3 0 0 1 3-3zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM16.5 9.5h.01',
  growth: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  brand: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  x: 'M6 6l12 12M18 6L6 18',
  q: 'M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5h.01',
  back: 'M15 6l-6 6 6 6',
};
const Ico = ({ n, size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[n]} /></svg>
);

function Shell({ kicker, title, lede, children }) {
  return (
    <section className="lg" aria-labelledby="lgTitle">
      <div className="lg-glow" aria-hidden="true" />
      <div className="wrap lg-body">
        <header className="lg-head">
          <span className="lg-chip mono">{kicker}</span>
          <h1 id="lgTitle" className="lg-title">{title}<span className="dot">.</span></h1>
          {lede && <p className="lg-lede">{lede}</p>}
        </header>
        {children}
      </div>
    </section>
  );
}

/* ---------- Business Check ---------- */

function SwipeCard({ q, n, total, onAnswer }) {
  const ref = useRef(null);
  const drag = useRef(null);
  const [dx, setDx] = useState(0);
  const [leaving, setLeaving] = useState(null);
  const answer = (a) => {
    if (leaving) return;
    if (prefersReducedMotion()) { onAnswer(a); return; }
    setLeaving(a);
    setTimeout(() => onAnswer(a), 230);
  };
  useEffect(() => {
    const key = (e) => {
      if (e.key === 'ArrowRight') answer('yes');
      else if (e.key === 'ArrowLeft') answer('no');
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') answer('unsure');
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  const down = (e) => { if (leaving) return; drag.current = { x: e.clientX, id: e.pointerId }; ref.current.setPointerCapture(e.pointerId); };
  const move = (e) => { if (drag.current) setDx(e.clientX - drag.current.x); };
  const up = () => {
    if (!drag.current) return;
    drag.current = null;
    if (dx > 90) answer('yes'); else if (dx < -90) answer('no');
    setDx(0);
  };
  const x = leaving === 'yes' ? 600 : leaving === 'no' ? -600 : dx;
  const y = leaving === 'unsure' ? 420 : 0;
  const style = { transform: `translate(${x}px, ${y}px) rotate(${x / 18}deg)`, transition: drag.current ? 'none' : undefined, opacity: leaving ? 0 : 1 };
  return (
    <div className="lg-card" ref={ref} style={style} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      role="group" aria-label={`Question ${n} of ${total}`}>
      <span className="lg-stamp yes" style={{ opacity: Math.max(0, Math.min(1, x / 90)) }}>Yes</span>
      <span className="lg-stamp no" style={{ opacity: Math.max(0, Math.min(1, -x / 90)) }}>No</span>
      <span className="mono lg-card-area">{CHECK_AREAS[q.area]} · {n}/{total}</span>
      <p className="lg-card-q">{q.q}</p>
      <span className="lg-card-hint">Swipe right for yes, left for no</span>
    </div>
  );
}

function ScoreRing({ score }) {
  const r = 52, c = 2 * Math.PI * r;
  return (
    <svg className="lg-ring" viewBox="0 0 120 120" aria-hidden="true">
      <circle cx="60" cy="60" r={r} className="track" />
      <circle cx="60" cy="60" r={r} className="bar" strokeDasharray={c} strokeDashoffset={c * (1 - score / 100)} />
    </svg>
  );
}

export function BusinessCheck() {
  const [i, setI] = useState(-1); // -1: intro; CHECK_QUESTIONS.length: result
  const [answers, setAnswers] = useState({});
  const done = i >= CHECK_QUESTIONS.length;
  const result = useMemo(() => (done ? scoreCheck(answers) : null), [done, answers]);
  const answer = (a) => { setAnswers((v) => ({ ...v, [CHECK_QUESTIONS[i].id]: a })); setI(i + 1); };
  const next = () => {
    try { sessionStorage.setItem(CHECK_KEY, JSON.stringify({ answers, services: result.services })); } catch { /* private mode */ }
    navigate('/start-project');
  };

  if (i < 0) {
    return (
      <Shell kicker="Free · 2 minutes" title="Business Check" lede="Ten quick yes-or-no questions about your brand, website, content, marketing and automation. You get a score, the gaps holding you back, and what to fix first.">
        <div className="lg-panel lg-intro">
          <ul className="lg-areas">{Object.values(CHECK_AREAS).map((a) => <li key={a}><Ico n="check" size={16} />{a}</li>)}</ul>
          <button type="button" className="btn btn-primary" onClick={() => setI(0)}>Start the check <span className="arr">→</span></button>
          <small className="lg-note">No sign-up needed to see your score.</small>
        </div>
      </Shell>
    );
  }

  if (!done) {
    const q = CHECK_QUESTIONS[i], peek = CHECK_QUESTIONS[i + 1];
    return (
      <Shell kicker="Business Check" title="Is this true for you?">
        <div className="lg-deck-wrap">
          <div className="lg-progress" aria-hidden="true"><span style={{ width: `${(i / CHECK_QUESTIONS.length) * 100}%` }} /></div>
          <div className="lg-deck">
            {peek && <div className="lg-card peek" aria-hidden="true"><span className="mono lg-card-area">{CHECK_AREAS[peek.area]}</span><p className="lg-card-q">{peek.q}</p></div>}
            <SwipeCard key={q.id} q={q} n={i + 1} total={CHECK_QUESTIONS.length} onAnswer={answer} />
          </div>
          <div className="lg-swipe-btns">
            <button type="button" className="lg-round no" onClick={() => answer('no')} aria-label="No"><Ico n="x" size={26} /></button>
            <button type="button" className="lg-round unsure" onClick={() => answer('unsure')} aria-label="Not sure"><Ico n="q" size={22} /></button>
            <button type="button" className="lg-round yes" onClick={() => answer('yes')} aria-label="Yes"><Ico n="check" size={26} /></button>
          </div>
          <div className="lg-swipe-labels" aria-hidden="true"><span>No</span><span>Not sure</span><span>Yes</span></div>
          {i > 0 && <button type="button" className="lg-text-btn" onClick={() => setI(i - 1)}><Ico n="back" size={16} /> Previous question</button>}
        </div>
      </Shell>
    );
  }

  return (
    <Shell kicker="Your Business Check" title={`${result.status.label}`} lede={result.status.text}>
      <div className="lg-result">
        <div className="lg-panel lg-score">
          <div className="lg-score-ring"><ScoreRing score={result.score} /><b>{result.score}<small>/100</small></b></div>
          <ul className="lg-bars">
            {result.areas.map((a) => (
              <li key={a.key}><span>{a.label}</span><i><em style={{ width: `${a.score}%` }} className={a.score >= 75 ? 'good' : a.score >= 45 ? 'mid' : 'low'} /></i><b>{a.score}</b></li>
            ))}
          </ul>
        </div>
        <div className="lg-panel">
          <h2 className="lg-h2">What's holding you back</h2>
          {result.gaps.length ? (
            <ul className="lg-gaps">{result.gaps.map((q) => <li key={q.id}><span className={answers[q.id]}>{answers[q.id] === 'no' ? 'Missing' : 'Unsure'}</span>{q.q}</li>)}</ul>
          ) : <p className="lg-muted">No gaps found. Let's talk about scaling what already works.</p>}
          {result.services.length > 0 && <>
            <h2 className="lg-h2">What to fix first</h2>
            <div className="lg-recs">{result.services.map((k) => <span key={k} className="lg-rec"><Ico n={SERVICES[k].icon} size={18} />{SERVICES[k].label}</span>)}</div>
          </>}
          <div className="lg-cta">
            <button type="button" className="btn btn-primary" onClick={next}>Get my free plan <span className="arr">→</span></button>
            <small className="lg-note">A few taps about your goals and budget. We reply within one working day.</small>
          </div>
          <button type="button" className="lg-text-btn" onClick={() => { setAnswers({}); setI(0); }}>Take the check again</button>
        </div>
      </div>
    </Shell>
  );
}

/* ---------- Project enquiry ---------- */

function Choice({ on, onClick, children, icon, sub, multi }) {
  return (
    <button type="button" className={`lg-choice${on ? ' on' : ''}${icon ? ' tile' : ''}`} aria-pressed={on} onClick={onClick}>
      {icon && <span className="lg-choice-ic"><Ico n={icon} /></span>}
      <span className="lg-choice-txt"><b>{children}</b>{sub && <small>{sub}</small>}</span>
      {multi && <span className="lg-tick"><Ico n="check" size={14} /></span>}
    </button>
  );
}

export function StartProject() {
  const [check, setCheck] = useState(null);
  const [a, setA] = useState({ country: '', currency: 'LKR', services: [], timeline: '', challenges: [] });
  const [step, setStep] = useState(0);
  const [c, setC] = useState({ name: '', phone: '', email: '', company: '', note: '', company_website: '' });
  const [status, setStatus] = useState('idle'); // idle | sending | sent | failed
  const [err, setErr] = useState('');
  const top = useRef(null);

  // Coming from the Business Check: start with the services it recommended.
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(CHECK_KEY) || 'null');
      if (saved?.answers) {
        setCheck(saved.answers);
        setA((v) => ({ ...v, services: (saved.services || []).filter((k) => SERVICES[k]).map((key) => ({ key, purpose: [], type: null, budget: null })) }));
      }
    } catch { /* ignore */ }
  }, []);

  const steps = ['country', 'services', ...a.services.map((s) => `svc:${s.key}`), 'timeline', 'challenges', 'contact'];
  const cur = steps[Math.min(step, steps.length - 1)];
  const go = (n) => { setStep(n); requestAnimationFrame(() => top.current?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' })); };
  const next = () => go(step + 1);
  const back = () => go(Math.max(0, step - 1));
  const setSvc = (key, patch) => setA((v) => ({ ...v, services: v.services.map((s) => (s.key === key ? { ...s, ...patch } : s)) }));
  const toggleSvc = (key) => setA((v) => ({
    ...v, services: v.services.some((s) => s.key === key) ? v.services.filter((s) => s.key !== key)
      : v.services.length >= 3 ? v.services : [...v.services, { key, purpose: [], type: null, budget: null }],
  }));
  const bands = [...BUDGETS[a.currency], BUDGET_UNSURE];

  const submit = async (e) => {
    e.preventDefault();
    if (status === 'sending') return;
    const phoneOk = c.phone.replace(/\D/g, '').length >= 7, emailOk = /^\S+@\S+\.\S+$/.test(c.email.trim());
    if (!c.name.trim()) { setErr('Add your name.'); return; }
    if (!phoneOk && !emailOk) { setErr('Add a WhatsApp number or an email so we can reply.'); return; }
    if (c.email.trim() && !emailOk) { setErr('Check the email address.'); return; }
    setErr(''); setStatus('sending');
    try {
      const res = await fetch('/api/lead', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source: check ? 'check' : 'enquiry', name: c.name, phone: c.phone, email: c.email, company: c.company, message: c.note,
          company_website: c.company_website, page: window.location.pathname,
          answers: { ...a, check },
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setStatus('sent');
      try { sessionStorage.removeItem(CHECK_KEY); } catch { /* ignore */ }
      track('lead_created', {}, { name: c.name, email: c.email, phone: c.phone });
    } catch { setStatus('failed'); }
  };

  const summary = () => [`Hello Paralox Media, I'm ${c.name}${c.company ? ` from ${c.company}` : ''}.`,
    `I'm interested in: ${a.services.map((s) => SERVICES[s.key].label).join(', ') || 'not sure yet'}.`, c.note].filter(Boolean).join('\n');

  if (status === 'sent') {
    return (
      <Shell kicker="Thank you" title={`Got it, ${c.name.split(' ')[0]}`} lede="Your answers are with our team. We'll reply within one working day with ideas, a rough plan and the next step.">
        <div className="lg-panel lg-intro">
          <a className="btn btn-primary" href={`${CONTACT.whatsapp}?text=${encodeURIComponent(summary())}`} target="_blank" rel="noopener">Need us sooner? WhatsApp us <span className="arr">↗</span></a>
          <a className="lg-text-btn" href="/">Back to the home page</a>
        </div>
      </Shell>
    );
  }

  const pct = Math.round((step / (steps.length - 1)) * 100);
  let body;
  if (cur === 'country') {
    body = <>
      <h2 className="lg-q">Where is your business?</h2>
      <div className="lg-choices two">
        <Choice on={a.country === 'Sri Lanka'} onClick={() => { setA((v) => ({ ...v, country: 'Sri Lanka', currency: 'LKR', services: v.services.map((s) => ({ ...s, budget: null })) })); next(); }}>Sri Lanka</Choice>
        <Choice on={a.country === 'Outside Sri Lanka'} onClick={() => { setA((v) => ({ ...v, country: 'Outside Sri Lanka', currency: 'USD', services: v.services.map((s) => ({ ...s, budget: null })) })); next(); }}>Outside Sri Lanka</Choice>
      </div>
    </>;
  } else if (cur === 'services') {
    body = <>
      <h2 className="lg-q">What can we help with?</h2>
      <p className="lg-sub">Pick up to three.{check ? ' We picked these from your Business Check; change them as you like.' : ''}</p>
      <div className="lg-choices tiles">
        {Object.entries(SERVICES).map(([k, s]) => <Choice key={k} multi icon={s.icon} sub={s.blurb} on={a.services.some((x) => x.key === k)} onClick={() => toggleSvc(k)}>{s.label}</Choice>)}
      </div>
      <div className="lg-nav"><button type="button" className="lg-text-btn" onClick={back}><Ico n="back" size={16} /> Back</button>
        <button type="button" className="btn btn-primary" disabled={!a.services.length} onClick={next}>Next <span className="arr">→</span></button></div>
    </>;
  } else if (cur.startsWith('svc:')) {
    const item = a.services.find((s) => `svc:${s.key}` === cur), def = SERVICES[item.key];
    const tog = (p) => setSvc(item.key, { purpose: item.purpose.includes(p) ? item.purpose.filter((x) => x !== p) : [...item.purpose, p] });
    body = <>
      <span className="lg-svc"><Ico n={def.icon} size={18} />{def.label}</span>
      <h2 className="lg-q">{def.purposeQ}</h2>
      <p className="lg-sub">Pick all that apply.</p>
      <div className="lg-choices chips">{def.purpose.map((p) => <Choice key={p} multi on={item.purpose.includes(p)} onClick={() => tog(p)}>{p}</Choice>)}</div>
      <h2 className="lg-q">{def.typeQ}</h2>
      <div className="lg-choices chips">{def.type.map((t) => <Choice key={t} on={item.type === t} onClick={() => setSvc(item.key, { type: t })}>{t}</Choice>)}</div>
      <h2 className="lg-q">Budget for {def.label.toLowerCase()}{def.monthly ? ', per month' : ''}</h2>
      <div className="lg-choices chips">{bands.map((b) => <Choice key={b.id} on={item.budget === b.id} onClick={() => setSvc(item.key, { budget: b.id })}>{b.label}</Choice>)}</div>
      <div className="lg-nav"><button type="button" className="lg-text-btn" onClick={back}><Ico n="back" size={16} /> Back</button>
        <button type="button" className="btn btn-primary" disabled={!item.budget || !item.purpose.length} onClick={next}>Next <span className="arr">→</span></button></div>
    </>;
  } else if (cur === 'timeline') {
    body = <>
      <h2 className="lg-q">When do you want to start?</h2>
      <div className="lg-choices two">{TIMELINES.map((t) => <Choice key={t.id} on={a.timeline === t.id} onClick={() => { setA((v) => ({ ...v, timeline: t.id })); next(); }}>{t.label}</Choice>)}</div>
      <div className="lg-nav"><button type="button" className="lg-text-btn" onClick={back}><Ico n="back" size={16} /> Back</button></div>
    </>;
  } else if (cur === 'challenges') {
    const tog = (x) => setA((v) => ({ ...v, challenges: v.challenges.includes(x) ? v.challenges.filter((y) => y !== x) : [...v.challenges, x] }));
    body = <>
      <h2 className="lg-q">What's the biggest gap you feel right now?</h2>
      <p className="lg-sub">Optional. Pick any that fit.</p>
      <div className="lg-choices chips">{CHALLENGES.map((x) => <Choice key={x} multi on={a.challenges.includes(x)} onClick={() => tog(x)}>{x}</Choice>)}</div>
      <div className="lg-nav"><button type="button" className="lg-text-btn" onClick={back}><Ico n="back" size={16} /> Back</button>
        <button type="button" className="btn btn-primary" onClick={next}>{a.challenges.length ? 'Next' : 'Skip'} <span className="arr">→</span></button></div>
    </>;
  } else {
    const set = (k) => (e) => setC((v) => ({ ...v, [k]: e.target.value }));
    body = (
      <form onSubmit={submit} noValidate>
        <h2 className="lg-q">Where should we send your plan?</h2>
        <p className="lg-sub">We reply within one working day. No spam.</p>
        <div className="lg-fields">
          <label><span>Your name</span><input value={c.name} onChange={set('name')} autoComplete="name" required /></label>
          <label><span>WhatsApp number</span><input type="tel" inputMode="tel" value={c.phone} onChange={set('phone')} autoComplete="tel" placeholder="+94 7X XXX XXXX" /></label>
          <label><span>Email <i>(optional if you gave WhatsApp)</i></span><input type="email" value={c.email} onChange={set('email')} autoComplete="email" /></label>
          <label><span>Business name <i>(optional)</i></span><input value={c.company} onChange={set('company')} autoComplete="organization" /></label>
          <label className="wide"><span>Anything else? <i>(optional)</i></span><textarea rows={3} value={c.note} onChange={set('note')} /></label>
          <label className="lg-hp" aria-hidden="true">Company website<input tabIndex={-1} autoComplete="off" value={c.company_website} onChange={set('company_website')} /></label>
        </div>
        {err && <p className="lg-err" role="alert">{err}</p>}
        {status === 'failed' && (
          <p className="lg-err" role="alert">We couldn't send it just now. <a href={`${CONTACT.whatsapp}?text=${encodeURIComponent(summary())}`} target="_blank" rel="noopener">Send it on WhatsApp instead ↗</a></p>
        )}
        <div className="lg-nav"><button type="button" className="lg-text-btn" onClick={back}><Ico n="back" size={16} /> Back</button>
          <button type="submit" className="btn btn-primary" disabled={status === 'sending'}>{status === 'sending' ? 'Sending…' : 'Send my answers'} <span className="arr">→</span></button></div>
      </form>
    );
  }

  return (
    <Shell kicker={check ? 'Your free plan' : 'Start a project'} title={check ? 'Almost there' : 'Tell us what you need'} lede={step === 0 ? 'A few taps, hardly any typing. It helps us come back with a plan that fits your goals and budget.' : null}>
      <div className="lg-panel lg-wizard" ref={top}>
        <div className="lg-progress" aria-label={`Step ${step + 1} of ${steps.length}`}><span style={{ width: `${pct}%` }} /></div>
        <div key={cur} className="lg-step">{body}</div>
      </div>
    </Shell>
  );
}
