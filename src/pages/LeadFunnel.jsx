// Lead generation pages:
//  /business-check  swipe cards (yes / no / not sure), then a score with the gaps and
//                   the services that fix them, then on to the enquiry.
//  /start-project   a project enquiry answered mostly with taps: services, why, what
//                   kind, budget, timeline, then contact details.
// Both save to /api/lead, which rates the lead against the rate card on the server.
import { useEffect, useMemo, useRef, useState } from 'react';
import { CONTACT } from '../data/content';
import { BUDGETS, BUDGET_UNSURE, BUSINESS_TYPES, CHALLENGES, CHECK_AREAS, SERVICES, TEAM_SIZES, TIMELINES, questionsFor, scoreCheck } from '../data/leadgen';
import { navigate, prefersReducedMotion } from '../hooks/useHashRoute';
import { track } from '../lib/oaiPixel';
import paxWave from '../assets/img/junior.webp';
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
  food: 'M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M16 3c-1.7 0-3 2-3 5v4h3v9M16 3v18',
  shop: 'M4 9l1.5-5h13L20 9M4 9h16v11H4zM4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0A2.7 2.7 0 0 0 20 9M10 20v-5h4v5',
  cart: 'M3 4h2l2.4 11h10.2L20 8H6.2M9.5 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM17 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
  case: 'M3 8h18v11H3zM8 8V5h8v3M3 13h18',
  house: 'M3 11l9-7 9 7M5 9.5V20h14V9.5M10 20v-6h4v6',
  cap: 'M2 9l10-5 10 5-10 5zM6 11v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5M22 9v6',
  heart: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
  factory: 'M3 20V10l6 4v-4l6 4V5h4v15zM3 20h18',
  dots: 'M6 12h.01M12 12h.01M18 12h.01',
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

const AREA_STYLE = {
  brand: { c: '#F472B6', icon: 'brand' },
  website: { c: '#60A5FA', icon: 'code' },
  content: { c: '#FBBF24', icon: 'play' },
  growth: { c: '#34D399', icon: 'growth' },
  ai: { c: '#A78BFA', icon: 'chat' },
};
// Tint of each business card. A type with img in BUSINESS_TYPES shows that photo instead of the icon.
const BIZ_TINT = {
  restaurant: '#FB923C', retail: '#F472B6', ecommerce: '#60A5FA', services: '#A78BFA', realestate: '#FBBF24',
  education: '#34D399', health: '#F87171', b2b: '#38BDF8', other: '#B69CFF',
};
const BIZ_ART = { other: paxWave };

/** PAX, small, with a line of advice in a speech bubble. */
const Guide = ({ children }) => (
  <div className="lg-guide"><img src="/brand/pax-button.webp" alt="" width="44" height="44" /><p>{children}</p></div>
);

const buzz = () => { try { navigator.vibrate?.(12); } catch { /* not supported */ } };

/** Counts from 0 to `to` once `run` is true (instantly with reduced motion). */
function useTween(to, run, ms = 1400) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!run) return undefined;
    if (prefersReducedMotion()) { setV(to); return undefined; }
    let raf, t0;
    const tick = (t) => { t0 ??= t; const k = Math.min(1, (t - t0) / ms); setV(to * (1 - Math.pow(1 - k, 3))); if (k < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, run, ms]);
  return v;
}

function SwipeCard({ q, text, n, total, onAnswer }) {
  const ref = useRef(null);
  const drag = useRef(null);
  const [dx, setDx] = useState(0);
  const [leaving, setLeaving] = useState(null);
  const st = AREA_STYLE[q.area];
  const answer = (a) => {
    if (leaving) return;
    buzz();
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
  useEffect(() => {
    const el = ref.current;
    const yes = () => answer('yes'), no = () => answer('no'), unsure = () => answer('unsure');
    el.addEventListener('lg:yes', yes); el.addEventListener('lg:no', no); el.addEventListener('lg:unsure', unsure);
    return () => { el.removeEventListener('lg:yes', yes); el.removeEventListener('lg:no', no); el.removeEventListener('lg:unsure', unsure); };
  });
  const down = (e) => { if (leaving) return; drag.current = { x: e.clientX }; ref.current.setPointerCapture(e.pointerId); };
  const move = (e) => { if (drag.current) setDx(e.clientX - drag.current.x); };
  const up = () => {
    if (!drag.current) return;
    drag.current = null;
    if (dx > 90) answer('yes'); else if (dx < -90) answer('no');
    setDx(0);
  };
  const x = leaving === 'yes' ? 600 : leaving === 'no' ? -600 : dx;
  const y = leaving === 'unsure' ? 420 : 0;
  const lean = Math.max(-1, Math.min(1, x / 110));
  const style = {
    '--c': st.c, '--yes': Math.max(0, lean), '--no': Math.max(0, -lean),
    transform: `translate(${x}px, ${y}px) rotate(${x / 18}deg)`, transition: drag.current ? 'none' : undefined, opacity: leaving ? 0 : 1,
  };
  return (
    <div className="lg-card swipe" id="lg-active-card" ref={ref} style={style} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      role="group" aria-label={`Question ${n} of ${total}`}>
      <span className="lg-card-art" aria-hidden="true"><Ico n={st.icon} size={150} /></span>
      <span className="lg-stamp yes" style={{ opacity: Math.max(0, lean) }}>Yes</span>
      <span className="lg-stamp no" style={{ opacity: Math.max(0, -lean) }}>No</span>
      <span className="lg-card-area"><i style={{ background: st.c }} />{CHECK_AREAS[q.area]}<em>{n}/{total}</em></span>
      <p className="lg-card-q">{text}</p>
      <span className="lg-card-hint">Swipe right if true, left if not</span>
    </div>
  );
}

function ScoreRing({ score, shown }) {
  const r = 52, c = 2 * Math.PI * r;
  return (
    <div className="lg-score-ring">
      <svg className="lg-ring" viewBox="0 0 120 120" aria-hidden="true">
        <defs><linearGradient id="lgRing" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#B69CFF" /><stop offset="1" stopColor="#7C3AED" /></linearGradient></defs>
        <circle cx="60" cy="60" r={r} className="track" />
        <circle cx="60" cy="60" r={r} className="bar" strokeDasharray={c} strokeDashoffset={c * (1 - shown / 100)} />
      </svg>
      <b>{Math.round(shown)}<small>/100</small></b>
      <span className="sr">Score {score} out of 100</span>
    </div>
  );
}

/** Five-sided chart of the area scores, drawn outwards from the centre. */
function Radar({ areas, run }) {
  const k = useTween(1, run, 1200);
  const R = 92, cx = 130, cy = 120;
  const pt = (i, v) => { const a = (-90 + i * 72) * (Math.PI / 180); return [cx + Math.cos(a) * R * v, cy + Math.sin(a) * R * v]; };
  const poly = (fn) => areas.map((_, i) => fn(i).join(',')).join(' ');
  return (
    <svg className="lg-radar" viewBox="-30 -14 320 270" role="img" aria-label={areas.map((a) => `${a.label} ${a.score}`).join(', ')}>
      <defs><radialGradient id="lgRad"><stop offset="0" stopColor="#B69CFF" stopOpacity=".55" /><stop offset="1" stopColor="#7C3AED" stopOpacity=".25" /></radialGradient></defs>
      {[0.25, 0.5, 0.75, 1].map((v) => <polygon key={v} points={poly((i) => pt(i, v))} className="ring" />)}
      {areas.map((_, i) => { const [x, y] = pt(i, 1); return <line key={i} x1={cx} y1={cy} x2={x} y2={y} className="axis" />; })}
      <polygon points={poly((i) => pt(i, Math.max(0.04, (areas[i].score / 100) * k)))} className="shape" />
      {areas.map((a, i) => { const [x, y] = pt(i, Math.max(0.04, (a.score / 100) * k)); return <circle key={a.key} cx={x} cy={y} r="4" fill={AREA_STYLE[a.key].c} />; })}
      {areas.map((a, i) => {
        const [x, y] = pt(i, 1.18);
        const anchor = x < cx - 10 ? 'end' : x > cx + 10 ? 'start' : 'middle';
        const top = i === 0 ? y - 16 : y - 6;
        return <text key={a.key} x={x} y={top} textAnchor={anchor}><tspan className="lbl" x={x}>{a.label.split(' ')[0]}</tspan><tspan className="val" x={x} dy="15">{a.score}</tspan></text>;
      })}
    </svg>
  );
}

/** PAX's words, typed out once. */
function Typed({ text }) {
  const [n, setN] = useState(() => (prefersReducedMotion() ? text.length : 0));
  useEffect(() => {
    if (n >= text.length) return undefined;
    const t = setTimeout(() => setN((v) => Math.min(text.length, v + 2)), 18);
    return () => clearTimeout(t);
  }, [n, text]);
  return <>{text.slice(0, n)}<span className="lg-caret" aria-hidden="true" style={{ opacity: n < text.length ? 1 : 0 }} /></>;
}

export function BusinessCheck() {
  const [step, setStepRaw] = useState('intro'); // intro | business | team | swipe | result
  const [dir, setDir] = useState('fwd'); // which way the next step slides in
  const ORDER = ['intro', 'business', 'team', 'swipe', 'result'];
  const setStep = (to) => { setDir(ORDER.indexOf(to) < ORDER.indexOf(step) ? 'back' : 'fwd'); setStepRaw(to); };
  // A new step slides in at the top of the panel, not wherever the last one was scrolled to.
  useEffect(() => {
    if (step === 'intro' || step === 'result') return;
    const el = document.querySelector('.lg-head');
    const top = el ? el.getBoundingClientRect().top : 0;
    if (top < 0) window.scrollTo({ top: window.scrollY + top - 110, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }, [step]);
  const [i, setI] = useState(0);
  const [profile, setProfile] = useState({ business: null, team: null });
  const [answers, setAnswers] = useState({});
  const QS = useMemo(() => questionsFor(profile.business), [profile.business]);
  const result = useMemo(() => (step === 'result' ? scoreCheck(answers, profile.business) : null), [step, answers, profile.business]);
  const shown = useTween(result?.score || 0, !!result);
  const biz = BUSINESS_TYPES[profile.business] || BUSINESS_TYPES.other;
  const total = QS.length;
  const answer = (a) => {
    setAnswers((v) => ({ ...v, [QS[i].id]: a }));
    if (i + 1 >= total) { setStep('result'); window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' }); } else setI(i + 1);
  };
  const press = (a) => document.getElementById('lg-active-card')?.dispatchEvent(new Event(`lg:${a}`));
  const toPlan = () => {
    try { sessionStorage.setItem(CHECK_KEY, JSON.stringify({ answers, services: result.services, ...profile })); } catch { /* private mode */ }
    navigate('/start-project');
  };

  if (step === 'intro') {
    return (
      <Shell kicker="Free · 2 minutes" title="Business Check" lede="A quick health check of your brand, website, content, marketing and automation. You get a score, a diagnosis from PAX, your top three fixes and a simple 4-week plan.">
        <div className="lg-panel lg-intro">
          <div className="lg-hello">
            <p className="lg-bubble"><b>Hi, I’m PAX.</b> Answer 12 quick swipes about your business and I’ll show you what’s holding it back, and how to fix it.</p>
            <img className="lg-hello-pax" src={paxWave} alt="PAX, the Paralox mascot, waving hello" width="572" height="1051" />
          </div>
          <ul className="lg-areas">{Object.entries(CHECK_AREAS).map(([k, a]) => <li key={k}><i style={{ background: AREA_STYLE[k].c }} />{a}</li>)}</ul>
          <button type="button" className="btn btn-primary" onClick={() => setStep('business')}>Start the check <span className="arr">→</span></button>
          <small className="lg-note">12 quick taps. No sign-up needed to see your results.</small>
        </div>
      </Shell>
    );
  }

  if (step === 'business' || step === 'team') {
    const isBiz = step === 'business';
    return (
      <Shell kicker="Business Check · about you" title={isBiz ? 'What kind of business?' : 'How big is the team?'}>
        <div className="lg-panel lg-wizard">
          <div className="lg-progress" aria-hidden="true"><span style={{ width: isBiz ? '3%' : '8%' }} /></div>
          <div key={step} className={`lg-step slide ${dir}`}>
            {isBiz ? (
              <>
                <Guide>Pick the one closest to you. I’ll word the questions for your kind of business.</Guide>
                <div className="lg-biz">
                  {Object.entries(BUSINESS_TYPES).map(([k, b], n) => {
                    const art = b.img || BIZ_ART[k];
                    return (
                      <button key={k} type="button" className={`lg-biz-card${profile.business === k ? ' on' : ''}${art ? ' has-img' : ''}`} style={{ '--c': BIZ_TINT[k], '--n': n }} aria-pressed={profile.business === k}
                        onClick={() => { buzz(); if (profile.business !== k) setAnswers({}); setProfile((p) => ({ ...p, business: k })); setStep('team'); }}>
                        <span className="lg-biz-art" aria-hidden="true">
                          {art ? <img src={art} alt="" loading="lazy" className={art === paxWave ? 'pax' : undefined} /> : <span className="lg-biz-ic"><Ico n={b.icon} size={34} /></span>}
                        </span>
                        <span className="lg-biz-name">{b.label}</span>
                        <span className="lg-biz-tick" aria-hidden="true"><Ico n="check" size={14} /></span>
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <>
                <Guide>Got it. Last one: this helps me size the plan to your team.</Guide>
                <div className="lg-choices two">
                  {Object.entries(TEAM_SIZES).map(([k, l]) => <Choice key={k} on={profile.team === k} onClick={() => { buzz(); setProfile((p) => ({ ...p, team: k })); setI(0); setStep('swipe'); }}>{l}</Choice>)}
                </div>
              </>
            )}
            <div className="lg-nav"><button type="button" className="lg-text-btn" onClick={() => setStep(isBiz ? 'intro' : 'business')}><Ico n="back" size={16} /> Back</button></div>
          </div>
        </div>
      </Shell>
    );
  }

  if (step === 'swipe') {
    const q = QS[i], peek = QS[i + 1];
    return (
      <Shell kicker={`Business Check · your ${biz.noun}`} title="Is this true for you?">
        <div className="lg-deck-wrap">
          <div className="lg-dots" aria-hidden="true">{QS.map((x, n) => <i key={x.id} className={n < i ? `done ${answers[x.id]}` : n === i ? 'now' : ''} style={{ '--c': AREA_STYLE[x.area].c }} />)}</div>
          <div className="lg-deck">
            {peek && <div className="lg-card peek" aria-hidden="true" style={{ '--c': AREA_STYLE[peek.area].c }}><span className="lg-card-area"><i style={{ background: AREA_STYLE[peek.area].c }} />{CHECK_AREAS[peek.area]}</span><p className="lg-card-q">{peek.q}</p></div>}
            <SwipeCard key={q.id} q={q} text={q.q} n={i + 1} total={total} onAnswer={answer} />
          </div>
          <div className="lg-swipe-btns">
            <button type="button" className="lg-round no" onClick={() => press('no')} aria-label="Not true"><Ico n="x" size={26} /></button>
            <button type="button" className="lg-round unsure" onClick={() => press('unsure')} aria-label="Not sure"><Ico n="q" size={22} /></button>
            <button type="button" className="lg-round yes" onClick={() => press('yes')} aria-label="True"><Ico n="check" size={26} /></button>
          </div>
          <div className="lg-swipe-labels" aria-hidden="true"><span>Not true</span><span>Not sure</span><span>True</span></div>
          <button type="button" className="lg-text-btn" onClick={() => (i > 0 ? setI(i - 1) : setStep('team'))}><Ico n="back" size={16} /> Previous</button>
        </div>
      </Shell>
    );
  }

  const strong = [...result.areas].sort((a, b) => b.score - a.score)[0];
  const top = result.fixes.slice(0, 3);
  const plan = [...top.map((q) => ({ title: q.label, text: q.tip, area: q.area })),
    result.fixes[3] ? { title: result.fixes[3].label, text: result.fixes[3].tip, area: result.fixes[3].area } : { title: 'Check your progress', text: 'Take this check again and compare your new score.', area: strong.key }].slice(0, 4);
  const said = top.length
    ? `Your ${biz.noun} is strongest in ${strong.label.toLowerCase()}. The biggest opportunity right now: ${top[0].label.toLowerCase()}. ${top[0].why} Here are your top fixes, with something free you can do this week for each.`
    : `Your ${biz.noun} ticks every box on this check. The next step is scaling what already works: more reach, more automation and better numbers.`;
  const share = `My Paralox Business Check: ${result.score}/100 (${result.status.label}). Top fixes: ${top.map((q) => q.label).join(', ') || 'none'}. I'd like to talk about it.`;

  return (
    <Shell kicker={`Your Business Check · ${biz.label}`} title={result.status.label} lede={result.status.text}>
      <div className="lg-result">
        <div className="lg-panel lg-score">
          <ScoreRing score={result.score} shown={shown} />
          <Radar areas={result.areas} run />
        </div>
        <div className="lg-panel lg-pax">
          <img src="/brand/pax-button.webp" alt="" width="56" height="56" />
          <div>
            <span className="mono">PAX · your diagnosis</span>
            <p><Typed text={said} /></p>
          </div>
        </div>

        {result.strengths.length > 0 && (
          <div className="lg-panel lg-wide">
            <h2 className="lg-h2">What you’re doing well</h2>
            <div className="lg-recs">{result.strengths.map((q) => <span key={q.id} className="lg-strength" style={{ '--c': AREA_STYLE[q.area].c }}><Ico n="check" size={16} />{q.label}</span>)}</div>
          </div>
        )}

        {top.length > 0 && (
          <div className="lg-wide">
            <h2 className="lg-h2 lg-h2-out">Your top {top.length === 1 ? 'fix' : `${top.length} fixes`}</h2>
            <div className="lg-fixes">
              {top.map((q, n) => (
                <article key={q.id} className="lg-fix" style={{ '--c': AREA_STYLE[q.area].c, '--n': n }}>
                  <span className="lg-fix-art" aria-hidden="true"><Ico n={AREA_STYLE[q.area].icon} size={90} /></span>
                  <span className="lg-fix-top"><b>{n + 1}</b><span>{CHECK_AREAS[q.area]}</span><em className={answers[q.id]}>{answers[q.id] === 'no' ? 'Missing' : 'Unsure'}</em></span>
                  <h3>{q.label}</h3>
                  <p className="lg-fix-why">{q.why}</p>
                  <div className="lg-fix-box free"><span className="mono">Free fix this week</span><p>{q.tip}</p></div>
                  <div className="lg-fix-box"><span className="mono">How Paralox does it</span><p>{q.paralox}</p><span className="lg-fix-svc"><Ico n={SERVICES[q.fix].icon} size={15} />{SERVICES[q.fix].label}</span></div>
                </article>
              ))}
            </div>
          </div>
        )}

        <div className="lg-panel lg-wide">
          <h2 className="lg-h2">Your 4-week plan</h2>
          <ol className="lg-plan">
            {plan.map((w, n) => (
              <li key={w.title} style={{ '--c': AREA_STYLE[w.area].c }}>
                <span className="lg-plan-wk mono">Week {n + 1}</span>
                <b>{w.title}</b>
                <p>{w.text}</p>
              </li>
            ))}
          </ol>
        </div>

        <div className="lg-panel lg-wide lg-final">
          <div>
            <h2 className="lg-h2">Want us to fix these for you?</h2>
            <p className="lg-muted">Tell us your goals and budget in a few taps, and we’ll come back within one working day with a plan and prices for your {biz.noun}.</p>
          </div>
          <div className="lg-final-btns">
            <button type="button" className="btn btn-primary" onClick={toPlan}>Get my free plan <span className="arr">→</span></button>
            <a className="lg-text-btn" href={`${CONTACT.whatsapp}?text=${encodeURIComponent(share)}`} target="_blank" rel="noopener">Discuss my results on WhatsApp ↗</a>
            <button type="button" className="lg-text-btn" onClick={() => { setAnswers({}); setI(0); setStep('swipe'); }}>Take the check again</button>
          </div>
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
  const [profile, setProfile] = useState({ business: null, team: null });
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
        setProfile({ business: saved.business || null, team: saved.team || null });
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
          answers: { ...a, check, ...profile },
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
