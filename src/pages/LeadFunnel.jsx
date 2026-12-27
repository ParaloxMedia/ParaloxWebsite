// Lead generation pages:
//  /business-check  swipe cards (yes / no / not sure), then a score with the gaps and
//                   the services that fix them, then on to the enquiry.
//  /start-project   a project enquiry answered mostly with taps: services, why, what
//                   kind, budget, timeline, then contact details.
// Both save to /api/lead, which rates the lead against the rate card on the server.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CONTACT } from '../data/content';
import { AUDIENCES, BUDGETS, BUDGET_UNSURE, BUSINESS_TYPES, CHALLENGES, CHECK_CHOICES, GOALS, OFFER_TYPES, PROFILE_DETAIL_MAX, SERVICES, TEAM_SIZES, TIMELINES, questionsFor, scoreCheck } from '../data/leadgen';
import { ABOUT_MAX, PARALOX_SERVICES, cleanAbout, fallbackReport } from '../data/bcReport';
import { ABOUT_MIN, visitQuestions } from '../data/bcQuestions';
import { navigate, prefersReducedMotion } from '../hooks/useHashRoute';
import { track } from '../lib/oaiPixel';
import paxPeek from '../assets/img/pax-peek.webp';
import BcBrochure from './BcBrochure';
import '../styles/leadgen.css';
import '../styles/bcheck.css';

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
  box: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3z',
  media: 'M3.5 5h17v14h-17zM10 9.2v5.6l4.6-2.8z',
  trend: 'M3 17l6-6 4 4 7.5-7.5M15 7.5h5.5V13',
  bot: 'M5 9h14v10H5zM12 9V5M10.5 4.5h3M9 13.5v1.5M15 13.5v1.5M3 13v3M21 13v3',
  pulse: 'M2 12h4.5l2.5-6 4 13 3-9 1.5 2H22',
  doc: 'M7 3h7l5 5v13H7zM14 3v5h5M10 17v-3M13 17v-5M16 17v-2',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  shield: 'M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6zM9 12l2 2 4-4',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v6M12 7.5h.01',
  print: 'M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z',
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
  brand: { c: '#FA89C9', icon: 'box', label: 'Brand' },
  website: { c: '#74AFFF', icon: 'globe', label: 'Website & SEO' },
  content: { c: '#FFC66D', icon: 'media', label: 'Content & media' },
  growth: { c: '#52E2BA', icon: 'trend', label: 'Marketing' },
  ai: { c: '#B290FF', icon: 'bot', label: 'AI & automation' },
};
const LETTERS = ['a', 'b', 'c', 'd'];
const areaWord = (n) => (n >= 75 ? 'Strong' : n >= 45 ? 'Room to grow' : 'Needs attention');
const SWIPE_SAID = { yes: 'True', no: 'Not true', unsure: 'Not sure' };
const PROGRESS_KEY = 'plx-check-progress'; // answers kept in this tab while the check is open
const newSeed = () => 1 + Math.floor(Math.random() * 2 ** 31);
// One id per completed check, so a reload updates the same saved check instead of adding another.
const newCheckId = () => [...crypto.getRandomValues(new Uint8Array(24))].map((b) => 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'[b % 56]).join('');
const ID_MAX = 120;
const buzz = () => { try { navigator.vibrate?.(12); } catch { /* not supported */ } };

// The example on the landing page and behind "View sample report": a real result, worked out
// from a fixed set of answers for a services business.
const SAMPLE_TYPE = 'services';
const SAMPLE = (() => {
  const pick = ['yes', 'unsure', 'yes', 'yes', 'unsure', 'yes', 'unsure', 'no', 'yes', 'yes', 'unsure', 'no'];
  const answers = Object.fromEntries(questionsFor(SAMPLE_TYPE).map((q, n) => [q.id, pick[n]]));
  return { answers, result: scoreCheck(answers, SAMPLE_TYPE) };
})();

// Photo behind each business card (cut from one generated grid), with the icon in front.
const BIZ_IMG = (k) => `/business-check/${k}.webp`;
// Tint of each business card.
const BIZ_TINT = {
  restaurant: '#FB923C', retail: '#F472B6', ecommerce: '#60A5FA', services: '#A78BFA', realestate: '#FBBF24',
  education: '#34D399', health: '#F87171', b2b: '#38BDF8', other: '#B69CFF',
};

/** Counts from 0 to `to` once `run` is true (instantly with reduced motion). */
function useTween(to, run, ms = 1400) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!run) return undefined;
    if (prefersReducedMotion()) { setV(to); return undefined; }
    let raf, t0;
    const from = 0;
    const tick = (t) => { t0 ??= t; const k = Math.min(1, (t - t0) / ms); setV(from + (to - from) * (1 - Math.pow(1 - k, 3))); if (k < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, run, ms]);
  return v;
}

/** PAX's words, typed out once. */
function Typed({ text }) {
  const [n, setN] = useState(() => (prefersReducedMotion() ? text.length : 0));
  useEffect(() => { setN(prefersReducedMotion() ? text.length : 0); }, [text]);
  useEffect(() => {
    if (n >= text.length) return undefined;
    const t = setTimeout(() => setN((v) => Math.min(text.length, v + 2)), 18);
    return () => clearTimeout(t);
  }, [n, text]);
  return <>{text.slice(0, n)}<span className="bc-caret" aria-hidden="true" style={{ opacity: n < text.length ? 1 : 0 }} /></>;
}

/** PAX peeking over the card: floats, blinks, and leans towards the pointer. */
function Pax() {
  const ref = useRef(null);
  useEffect(() => {
    if (prefersReducedMotion() || !window.matchMedia?.('(pointer:fine)').matches) return undefined;
    let raf = 0;
    const move = (e) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const el = ref.current; if (!el) return;
        const r = el.getBoundingClientRect();
        const x = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (window.innerWidth / 2)));
        const y = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / (window.innerHeight / 2)));
        el.style.setProperty('--lx', x.toFixed(3)); el.style.setProperty('--ly', y.toFixed(3));
      });
    };
    window.addEventListener('pointermove', move, { passive: true });
    return () => { window.removeEventListener('pointermove', move); cancelAnimationFrame(raf); };
  }, []);
  return (
    <div className="bc-pax" ref={ref} aria-hidden="true">
      <div className="bc-pax-body">
        <img src={paxPeek} alt="" width="900" height="601" />
        <i className="bc-lid l" /><i className="bc-lid r" />
      </div>
    </div>
  );
}

const SPARKS = [[8, 30, 1], [92, 6, .7], [97, 40, 1.2], [4, 70, .6], [86, 74, .8], [18, 2, .5]];

function Dial({ score, run }) {
  const v = useTween(score, run);
  const r = 46, c = 2 * Math.PI * r;
  return (
    <div className="bc-dial">
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <defs><linearGradient id="bcDial" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#DFC4FF" /><stop offset=".55" stopColor="#9759FF" /><stop offset="1" stopColor="#B482FF" /></linearGradient></defs>
        <circle cx="60" cy="60" r={r} className="track" />
        <circle cx="60" cy="60" r={r - 9} className="ticks" />
        <circle cx="60" cy="60" r={r} className="bar" strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} />
      </svg>
      <b>{Math.round(v)}</b><small>out of 100</small>
    </div>
  );
}

function Bar({ a, run, n }) {
  const v = useTween(a.score, run, 1200 + n * 120);
  const st = AREA_STYLE[a.key];
  return (
    <li style={{ '--c': st.c, '--w': `${run ? a.score : 0}%`, '--n': n }}>
      <span className="bc-bar-ic"><Ico n={st.icon} size={17} /></span>
      <span className="bc-bar-name">{st.label}</span>
      <b>{Math.round(v)}</b>
      <i className="bc-bar"><span /></i>
    </li>
  );
}

/** PAX holding the health score card. */
function ScoreCard({ result, sample, onInfo }) {
  const ref = useRef(null);
  const [run, setRun] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setRun(true); return undefined; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setRun(true); io.disconnect(); } }, { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, [result]);
  return (
    <div className="bc-report" ref={ref}>
      <div className="bc-sparks" aria-hidden="true">{SPARKS.map(([x, y, s], n) => <i key={n} style={{ left: `${x}%`, top: `${y}%`, '--s': s, '--n': n }} />)}</div>
      <Pax />
      <div className="bc-card">
        <div className="bc-card-head">
          <h2>Business health score</h2>
          {sample ? <span className="bc-chip">Sample report</span>
            : <button type="button" className="bc-icon-btn" onClick={onInfo} aria-label="How the score works"><Ico n="info" size={20} /></button>}
        </div>
        <div className="bc-card-body">
          <Dial score={result.score} run={run} />
          <ul className="bc-bars">{result.areas.map((a, n) => <Bar key={a.key} a={a} run={run} n={n} />)}</ul>
        </div>
      </div>
    </div>
  );
}

/** One question as a card: swipe right for yes, left for no, down for not sure. */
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
      <span className="lg-card-area"><i style={{ background: st.c }} />{st.label}<em>{n}/{total}</em></span>
      <p className="lg-card-q">{text}</p>
      <span className="lg-card-hint">Swipe right if true, left if not</span>
    </div>
  );
}


function Modal({ title, onClose, children }) {
  const box = useRef(null);
  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    box.current?.querySelector('.bc-close')?.focus();
    const o = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', key); document.body.style.overflow = o; };
  }, [onClose]);
  return (
    <div className="bc-modal" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="bc-modal-box" role="dialog" aria-modal="true" aria-label={title} ref={box}>
        <h2>{title}</h2>
        <button type="button" className="bc-close" onClick={onClose} aria-label="Close"><Ico n="x" size={20} /></button>
        {children}
      </div>
    </div>
  );
}

function Accordion({ items, first = 0, render }) {
  const [open, setOpen] = useState(first);
  return (
    <div className="bc-acc">
      {items.map((it, n) => {
        const on = open === n;
        return (
          <div key={it.key} className={`bc-acc-item${on ? ' on' : ''}`} style={it.c ? { '--c': it.c } : undefined}>
            <button type="button" className="bc-acc-head" aria-expanded={on} onClick={() => setOpen(on ? -1 : n)}>
              {it.icon && <span className="bc-acc-ic"><Ico n={it.icon} size={20} /></span>}
              <span>{it.title}</span>
              <i className="bc-pm" aria-hidden="true" />
            </button>
            <div className="bc-acc-body"><div>{render(it)}</div></div>
          </div>
        );
      })}
    </div>
  );
}

const FAQS = [
  { key: 'cover', title: 'What does the check cover?', a: 'Twelve questions across your brand, website and search, content, marketing, and AI and automation, worded for your kind of business.' },
  { key: 'pax', title: 'Who is PAX?', a: 'PAX is the Paralox AI business consultant. PAX scores your answers with rules our team wrote, then an AI agent studies your answers and what you tell us about your business to write your take, your plan and the steps for your business. When the AI is busy, PAX uses the advice our team wrote for your kind of business.' },
  { key: 'score', title: 'How is my score calculated?', a: 'Each answer scores 0, 40, 70 or 100. Each area is the average of its questions, with the gaps that cost a business most counting more. Your score is the average of the five areas.' },
  { key: 'free', title: 'Can I see my results for free?', a: 'Yes. Your score, top three fixes and four-week plan appear straight away. No sign-up and no email.' },
  { key: 'data', title: 'What happens to my answers?', a: 'To write your report, your answers and description are sent to our server and processed by a third-party AI service, with phone numbers, emails and links removed. That service may use them to improve its products. Paralox Media saves your business name, location, any contact details you choose to give, what you offer, who to and your main goal, your answers and your report, so our team can follow up and prepare for a consultation. Your name, location and contact details are never sent to the AI service, and we don’t share them. To have your check deleted, email info@paraloxmedia.com.' },
];

const HOW = [
  ['Tell us about your business', 'Pick your kind of business, team size, what you offer and who to. PAX words the questions for you.'],
  ['Answer 12 questions', 'Choose the answer that best matches what you do today. One tap moves you on.'],
  ['See your score and plan', 'Each area gets a score out of 100, with your top three fixes and a four-week plan.'],
];

/** The "For your business" tab: written by AI when the visitor agreed, otherwise from the answers. */
function Tailored({ t }) {
  if (t.loading) return <div className="bc-tl-loading"><span className="bc-dots" aria-hidden="true"><i /><i /><i /></span> PAX, our AI agent, is studying your answers and writing your plan…</div>;
  const r = t.report;
  return (
    <div className="bc-tl">
      <span className={`bc-tl-src ${r.source}`}>{r.source === 'ai' ? <><Ico n="spark" size={14} /> Written by PAX, our agentic AI consultant, from your answers. Check it before acting on it.</> : <><Ico n="doc" size={14} /> Prepared by PAX from your answers</>}</span>
      <h3 className="bc-tl-h">{r.headline}</h3>
      <p className="bc-tl-sum">{r.summary}</p>
      <ol className="bc-tl-list">
        {r.solutions.map((x, n) => (
          <li key={n}>
            <b>{x.title}</b>
            <p>{x.detail}</p>
            <span className="bc-svc">{PARALOX_SERVICES[x.service]?.label}</span>
          </li>
        ))}
      </ol>
      <h4 className="bc-tl-sub">Paralox services that fit</h4>
      <div className="bc-tl-svcs">
        {r.services.map((x) => (
          <div key={x.key}><b>{PARALOX_SERVICES[x.key]?.label}</b><p>{x.why}</p></div>
        ))}
      </div>
    </div>
  );
}

/** Fixed overlays go straight on <body>: the page's slide animation would trap them otherwise. */
const toBody = (node) => (typeof document === 'undefined' ? null : createPortal(node, document.body));

function Results({ result, sample, biz, bizKey, about, team, answers, tailored, onStart, onHome, onPlan, onRetake, onInfo, shareText }) {
  const [tab, setTab] = useState(tailored ? 'tailored' : 'fixes');
  const [saved, setSaved] = useState(false);     // "report downloaded, now book" prompt
  const [bar, setBar] = useState(false);         // sticky consultation bar
  const [barOff, setBarOff] = useState(false);
  const nextRef = useRef(null);
  const download = () => {
    const after = () => { window.removeEventListener('afterprint', after); setTimeout(() => setSaved(true), 300); };
    window.addEventListener('afterprint', after);
    window.print();
  };
  // The consultation bar shows a few seconds after the report, and hides while the
  // consultation panel itself is on screen.
  useEffect(() => {
    if (sample) return undefined;
    let shown = false, panel = false;
    const t = setTimeout(() => { shown = true; setBar(!panel); }, 4000);
    const io = typeof IntersectionObserver !== 'undefined' && nextRef.current
      ? new IntersectionObserver(([e]) => { panel = e.isIntersecting; if (shown) setBar(!panel); }, { threshold: 0.25 })
      : null;
    if (io) io.observe(nextRef.current);
    return () => { clearTimeout(t); io?.disconnect(); };
  }, [sample]);
  const top = result.fixes.slice(0, 3);
  const best = [...result.areas].sort((a, b) => b.score - a.score)[0];
  const worst = [...result.areas].sort((a, b) => a.score - b.score)[0];
  const ai = !tailored?.loading && tailored?.report?.source === 'ai' ? tailored.report : null;
  const take = ai?.take ? ai.take : top.length
    ? `${AREA_STYLE[best.key].label} scored highest. Start with ${AREA_STYLE[worst.key].label}, your lowest-scoring area: ${top[0].why.charAt(0).toLowerCase()}${top[0].why.slice(1)}`
    : 'Every answer is a top score. Re-check one area a month so it stays that way, and put your effort into growth.';
  const plan = ai?.weeks ? ai.weeks.map((w, n) => ({ key: `ai${n}`, title: w.title, text: w.detail, area: [...top.map((q) => q.area), best.key][n] || best.key })) : [
    ...top.map((q) => ({ key: q.id, title: q.task || q.label, text: q.tip, area: q.area })),
    { key: 'review', title: 'Review the results', text: 'Compare your numbers with week one. Take the check again and choose the next task for your team.', area: best.key },
  ];
  return (
    <div className="bc-wrap bc-results">
      <div className="bc-res-left">
        <ScoreCard result={result} sample={sample} onInfo={onInfo} />
        <div className="bc-take">
          <span><Ico n="spark" size={18} /> PAX’s take</span>
          <p><Typed text={take} /></p>
        </div>
      </div>
      <div className="bc-res-right">
        <span className="bc-kicker"><Ico n="pulse" size={22} /> {sample ? 'Sample report' : `AI business check · ${biz.label}`}</span>
        <h1 className="bc-h1 sm">{sample ? 'Sample' : 'Your'} <span className="grad">results.</span></h1>
        <div className="bc-tabs" role="tablist">
          {tailored && <button type="button" role="tab" aria-selected={tab === 'tailored'} className={tab === 'tailored' ? 'on' : ''} onClick={() => setTab('tailored')}>For your {biz.noun}</button>}
          <button type="button" role="tab" aria-selected={tab === 'fixes'} className={tab === 'fixes' ? 'on' : ''} onClick={() => setTab('fixes')}>Top {top.length || 3} fixes</button>
          <button type="button" role="tab" aria-selected={tab === 'plan'} className={tab === 'plan' ? 'on' : ''} onClick={() => setTab('plan')}>4-week plan</button>
          <button type="button" role="tab" aria-selected={tab === 'full'} className={tab === 'full' ? 'on' : ''} onClick={() => setTab('full')}>Full report</button>
        </div>
        {tailored && (
          <div className={`bc-tab${tab === 'tailored' ? ' on' : ''}`} role="tabpanel" aria-busy={tailored.loading}>
            <h3 className="bc-ptitle">Made for your {biz.noun}</h3>
            <Tailored t={tailored} />
          </div>
        )}
        <div className={`bc-tab${tab === 'fixes' ? ' on' : ''}`} role="tabpanel">
          <h3 className="bc-ptitle">Your top fixes</h3>
          {top.length ? (
            <Accordion items={top.map((q) => ({ key: q.id, title: q.task || q.label, icon: AREA_STYLE[q.area].icon, c: AREA_STYLE[q.area].c, q }))} render={({ q }) => (
              <>
                <p>{q.why}</p>
                <p><b>First step</b>{q.tip}</p>
                <p><b>Check progress</b>{q.check}</p>
                {q.idea && <p className="bc-idea"><b>Idea for your {biz.noun}</b>{q.idea}</p>}
                {!sample && answers && <p className="bc-you">You answered: {SWIPE_SAID[answers[q.id]] || CHECK_CHOICES[answers[q.id]] || answers[q.id]}</p>}
                <p className="bc-pro"><b>How Paralox can do it</b>{q.paralox} <span className="bc-svc"><Ico n={SERVICES[q.fix].icon} size={14} />{SERVICES[q.fix].label}</span></p>
              </>
            )} />
          ) : <p className="bc-empty">No gaps to fix. Every answer was a top score.</p>}
        </div>
        <div className={`bc-tab${tab === 'plan' ? ' on' : ''}`} role="tabpanel">
          <h3 className="bc-ptitle">Your 4-week plan</h3>
          <ol className="bc-plan">
            {plan.map((w, n) => (
              <li key={w.key} style={{ '--c': AREA_STYLE[w.area].c, '--n': n }}>
                <span>Week {n + 1}</span>
                <div><b>{w.title}</b><p>{w.text}</p></div>
              </li>
            ))}
          </ol>
        </div>
        <div className={`bc-tab${tab === 'full' ? ' on' : ''}`} role="tabpanel">
          <h3 className="bc-ptitle">Full report, area by area</h3>
          <div className="bc-full">
            {result.areas.map((a) => {
              const st = AREA_STYLE[a.key];
              const good = result.strengths.filter((q) => q.area === a.key);
              const todo = result.gaps.filter((q) => q.area === a.key);
              return (
                <section key={a.key} className="bc-full-area" style={{ '--c': st.c }}>
                  <h3><Ico n={st.icon} size={20} /> {st.label} <b>{a.score}</b><em>{areaWord(a.score)}</em></h3>
                  {good.length > 0 && <p className="bc-full-good"><Ico n="check" size={15} /> Working well: {good.map((q) => q.label).join(', ')}</p>}
                  {todo.map((q) => (
                    <div key={q.id} className="bc-full-item">
                      <b>{q.task || q.label}</b>
                      <p>{q.tip}</p>
                      {q.idea && <p className="bc-full-idea">Idea: {q.idea}</p>}
                    </div>
                  ))}
                  {!todo.length && <p className="bc-full-good">Nothing to fix here. Keep it up.</p>}
                </section>
              );
            })}
          </div>
        </div>
        <div className="bc-actions">
          {sample ? (
            <>
              <button type="button" className="bc-cta" onClick={onStart}><Ico n="spark" size={20} /> Start my free check</button>
              <button type="button" className="bc-link" onClick={onHome}>Back to overview</button>
            </>
          ) : (
            <>
              <button type="button" className="bc-cta bc-cta-glow" onClick={onPlan}><Ico n="chat" size={20} /> Book my free consultation</button>
              <button type="button" className="bc-link" onClick={download} title="Opens print, where you can save it as a PDF"><Ico n="print" size={18} /> Download report</button>
              <button type="button" className="bc-link" onClick={onRetake}>Retake</button>
            </>
          )}
        </div>
      </div>
      {!sample && (
        <div className="bc-next" id="consultation" ref={nextRef}>
          <img className="bc-next-pax" src={paxPeek} alt="" aria-hidden="true" width="180" />
          <div>
            <span className="bc-kicker"><Ico n="spark" size={18} /> Your next step · free</span>
            <h2>Turn this report into results, with a free consultation.</h2>
            <p>Our team goes through your score with you, shows what businesses like yours are doing, and agrees the first steps for your {biz.noun}. On a call, on WhatsApp or at our Colombo office.</p>
            <ul className="bc-next-perks">
              <li><Ico n="check" size={15} /> 100% free, no obligation</li>
              <li><Ico n="chat" size={15} /> On a call, on WhatsApp or in person</li>
              <li><Ico n="doc" size={15} /> Your report, explained step by step</li>
            </ul>
          </div>
          <div className="bc-next-btns">
            <button type="button" className="bc-cta bc-cta-glow" onClick={onPlan}>Book my free consultation <span aria-hidden="true">→</span></button>
            <a className="bc-link" href={`${CONTACT.whatsapp}?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener">Or message us on WhatsApp ↗</a>
          </div>
        </div>
      )}
      {!sample && bar && !barOff && !saved && toBody(
        <div className="bc bc-sbar-host"><div className="bc-sbar" role="complementary" aria-label="Free consultation">
          <img src="/brand/pax-button.webp" alt="" width="40" height="40" />
          <p><b>Want help with these fixes?</b><span>Book a free consultation with our team.</span></p>
          <button type="button" className="bc-cta sm" onClick={onPlan}>Book free consultation</button>
          <button type="button" className="bc-sbar-x" aria-label="Hide" onClick={() => setBarOff(true)}><Ico n="x" size={16} /></button>
        </div></div>,
      )}
      {saved && toBody(
        <div className="bc bc-sbar-host"><Modal title="Your report is ready" onClose={() => setSaved(false)}>
          <div className="bc-saved">
            <img src={paxPeek} alt="" aria-hidden="true" width="200" />
            <h3>Your report is saved. What’s next?</h3>
            <p>A report is the start. In a free consultation our team walks you through it and agrees the first three steps for your {biz.noun}, so the fixes actually get done.</p>
            <div className="bc-actions">
              <button type="button" className="bc-cta bc-cta-glow" onClick={() => { setSaved(false); onPlan(); }}><Ico n="chat" size={20} /> Book my free consultation</button>
              <a className="bc-link" href={`${CONTACT.whatsapp}?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener">WhatsApp us ↗</a>
            </div>
            <button type="button" className="bc-saved-later" onClick={() => setSaved(false)}>Maybe later</button>
          </div>
        </Modal></div>,
      )}
      {!sample && (
        <>
          {toBody(<BcBrochure result={result} biz={biz} bizKey={bizKey} team={team} about={about} report={tailored?.report} take={take} plan={plan} answers={answers}
            style={AREA_STYLE} Ico={Ico} said={Object.fromEntries(Object.entries(answers || {}).map(([k, v]) => [k, SWIPE_SAID[v] || CHECK_CHOICES[v] || v]))} />)}
        </>
      )}
    </div>
  );
}

export function BusinessCheck() {
  const [view, setViewRaw] = useState('home'); // home | business | team | offer | name | about | q | result | sample
  const [dir, setDir] = useState('fwd');
  const [modal, setModal] = useState(null); // how | faq | score
  const [i, setI] = useState(0);
  // wording: the AI's version of each question for this business (wordingFor: the description it
  // was made from); seed: this visit's question order.
  // businessName, location (asked) and contactName, phone, email (optional) are saved with the check for
  // the Paralox team and never sent to the AI. checkId: this check's id.
  // offer, audience (+ optional short details) and goal (optional, on the about step): not scored;
  // they help PAX's report and the consultation. A resumed older visit has none, so it asks for them.
  const [profile, setProfile] = useState({ business: null, team: null, offer: null, offerDetail: '', audience: null, audienceDetail: '', offerDone: false, goal: null, businessName: '', location: '', contactName: '', phone: '', email: '', nameDone: false, about: '', aboutDone: false, wording: null, wordingFor: '', seed: null, checkId: null });
  const [tailoring, setTailoring] = useState(false);
  const [tailored, setTailored] = useState(null); // { key, loading, report }
  const [answers, setAnswers] = useState({});
  const [picked, setPicked] = useState(null); // the answer being confirmed (260 ms)
  const timer = useRef(null);
  const QS = useMemo(() => visitQuestions(questionsFor(profile.business), { wording: profile.wording, seed: profile.seed }), [profile.business, profile.wording, profile.seed]);
  const total = QS.length;
  const done = QS.filter((q) => answers[q.id]).length;
  const result = useMemo(() => (view === 'result' ? scoreCheck(answers, profile.business) : null), [view, answers, profile.business]);
  const biz = BUSINESS_TYPES[profile.business] || BUSINESS_TYPES.other;
  const ORDER = ['home', 'sample', 'business', 'team', 'offer', 'name', 'about', 'q', 'result'];

  const setView = (to) => {
    setDir(ORDER.indexOf(to) < ORDER.indexOf(view) ? 'back' : 'fwd');
    setViewRaw(to);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  // Keep the answers in this tab, so "Exit check" can be resumed. A new tab starts fresh.
  useEffect(() => {
    try {
      const s = JSON.parse(sessionStorage.getItem(PROGRESS_KEY) || 'null');
      if (s?.profile) { setProfile((p) => ({ ...p, ...s.profile })); setAnswers(s.answers || {}); }
    } catch { /* private mode */ }
  }, []);
  useEffect(() => {
    try { sessionStorage.setItem(PROGRESS_KEY, JSON.stringify({ profile, answers })); } catch { /* private mode */ }
  }, [profile, answers]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const start = () => {
    if (!profile.business) return setView('business');
    if (!profile.team) return setView('team');
    if (!profile.offerDone) return setView('offer');
    if (!profile.nameDone) return setView('name');
    if (!profile.aboutDone) return setView('about');
    const next = QS.findIndex((q) => !answers[q.id]);
    if (next === -1) return setView('result');
    setI(next); setView('q');
  };
  const choose = (value, then) => {
    if (picked) return;
    buzz();
    setPicked(value);
    timer.current = setTimeout(() => { setPicked(null); then(); }, prefersReducedMotion() ? 60 : 260);
  };
  const answer = (k) => {
    setAnswers((v) => ({ ...v, [QS[i].id]: k }));
    if (i + 1 >= total) setView('result'); else { setDir('fwd'); setI(i + 1); }
  };
  const press = (a) => document.getElementById('lg-active-card')?.dispatchEvent(new Event(`lg:${a}`));
  const prev = () => {
    if (i > 0) { setDir('back'); setI(i - 1); } else setView('about');
  };
  const retake = () => { setAnswers({}); setTailored(null); setProfile((p) => ({ ...p, seed: newSeed(), checkId: newCheckId() })); setI(0); setView('q'); };
  const toPlan = () => {
    try { sessionStorage.setItem(CHECK_KEY, JSON.stringify({ answers, services: result?.services || [], business: profile.business, team: profile.team, about: cleanAbout(profile.about) })); } catch { /* private mode */ }
    navigate('/start-project');
  };

  // A-D (or 1-4) answer the question on screen.
  useEffect(() => {
    if (view !== 'team') return undefined; // the swipe card has its own keys
    const key = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || modal) return;
      const n = 'abcd'.indexOf(e.key.toLowerCase()) >= 0 ? 'abcd'.indexOf(e.key.toLowerCase()) : '1234'.indexOf(e.key);
      if (n < 0) return;
      const k = Object.keys(TEAM_SIZES)[n]; if (k) pickTeam(k);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const pickBiz = (k) => choose(k, () => {
    if (profile.business !== k) setAnswers({});
    setProfile((p) => (p.business === k && p.seed ? p : { ...p, business: k, wording: null, wordingFor: '', seed: newSeed(), checkId: newCheckId() }));
    setView('team');
  });
  const pickTeam = (k) => choose(k, () => {
    setProfile((p) => ({ ...p, team: k }));
    setView(profile.offerDone ? 'name' : 'offer');
  });
  const toQuestions = () => {
    const next = QS.findIndex((q) => !answers[q.id]);
    setI(next === -1 ? 0 : next); setView('q');
  };
  // With a description, PAX's AI rewords the questions for this business first (up to ~9 s);
  // without one, or if the AI is unavailable, the questions keep their own wording.
  const aboutNext = (skip) => {
    if (tailoring) return;
    const about = skip ? '' : cleanAbout(profile.about);
    const useful = about.replace(/[^\p{L}\p{N}]/gu, '').length >= ABOUT_MIN;
    if (!useful || about === profile.wordingFor) {
      setProfile((p) => ({ ...p, about, aboutDone: true, ...(useful ? {} : { wording: null, wordingFor: '' }) }));
      return toQuestions();
    }
    setTailoring(true);
    const ctrl = new AbortController();
    const stop = setTimeout(() => ctrl.abort(), 9000);
    fetch('/api/business-check/questions', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctrl.signal,
      body: JSON.stringify({ business: profile.business, team: profile.team, about }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((d) => {
        clearTimeout(stop);
        const wording = d?.wording && typeof d.wording === 'object' ? d.wording : null;
        setProfile((p) => ({ ...p, about, aboutDone: true, wording, wordingFor: wording ? about : '' }));
        setTailoring(false);
        toQuestions();
      });
  };

  // The tailored report: PAX's AI agent writes it when the AI is available; otherwise (not set up,
  // limit reached, error) the report made from the answers stays. Fetched once per set of answers.
  const context = { offer: profile.offer, offerDetail: profile.offerDetail, audience: profile.audience, audienceDetail: profile.audienceDetail, goal: profile.goal };
  const reportKey = view === 'result' ? JSON.stringify([profile.business, profile.team, profile.about, context, answers]) : null;
  useEffect(() => {
    if (!reportKey || tailored?.key === reportKey) return undefined;
    const local = fallbackReport({ result, type: profile.business, team: profile.team, about: profile.about, ...context });
    setTailored({ key: reportKey, loading: true, report: local });
    const checkId = profile.checkId || newCheckId();
    if (!profile.checkId) setProfile((p) => ({ ...p, checkId }));
    const ctrl = new AbortController();
    const stop = setTimeout(() => ctrl.abort(), 20000);
    const done = (report) => setTailored((t) => (t?.key === reportKey ? { key: reportKey, report } : t));
    fetch('/api/business-check/report', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctrl.signal,
      body: JSON.stringify({
        checkId, business: profile.business, team: profile.team, answers, about: profile.about, wording: profile.wording || undefined,
        businessName: profile.businessName, location: profile.location, contactName: profile.contactName, phone: profile.phone, email: profile.email, ...context,
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => done(d?.report?.solutions ? d.report : local))
      .catch(() => done(local))
      .finally(() => clearTimeout(stop));
    return () => { clearTimeout(stop); ctrl.abort(); };
  }, [reportKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const modals = (
    <>
      {modal === 'how' && (
        <Modal title="How it works" onClose={() => setModal(null)}>
          <ol className="bc-how">{HOW.map(([t, d]) => <li key={t}><b>{t}</b><p>{d}</p></li>)}</ol>
          <div className="bc-actions">
            <button type="button" className="bc-cta" onClick={() => { setModal(null); start(); }}><Ico n="spark" size={20} /> Start my free check</button>
            <button type="button" className="bc-link" onClick={() => { setModal(null); setView('sample'); }}>View sample report</button>
          </div>
        </Modal>
      )}
      {(modal === 'faq' || modal === 'score') && (
        <Modal title="FAQs" onClose={() => setModal(null)}>
          <Accordion items={FAQS} first={modal === 'score' ? 2 : 0} render={(f) => <p>{f.a}</p>} />
        </Modal>
      )}
    </>
  );

  let body;
  if (view === 'home') {
    const resume = profile.business && done > 0 && done < total;
    body = (
      <div className="bc-wrap bc-hero">
        <div className="bc-intro">
          <span className="bc-kicker"><Ico n="pulse" size={24} /> Free AI business check</span>
          <h1 className="bc-h1">How healthy is <span className="grad">your business?</span></h1>
          <p className="bc-lede">Answer 12 quick questions. PAX, our AI business consultant, studies your answers and gives you a score, your top fixes and a four-week action plan, made for your business. Then talk it through with our team in a free consultation.</p>
          <div className="bc-actions">
            <button type="button" className="bc-cta" onClick={start}><Ico n="spark" size={22} /> {resume ? `Continue my check (${done}/${total})` : 'Start my free check'}</button>
            <button type="button" className="bc-link" onClick={() => setView('sample')}><Ico n="doc" size={20} /> View sample report</button>
          </div>
          <div className="bc-meta"><span><Ico n="clock" size={17} /> 2 minutes</span><i /><span><Ico n="shield" size={17} /> No sign-up required</span></div>
          <div className="bc-help"><button type="button" onClick={() => setModal('how')}>How it works</button><button type="button" onClick={() => setModal('faq')}>FAQs</button></div>
        </div>
        <ScoreCard result={SAMPLE.result} sample />
      </div>
    );
  } else if (view === 'sample') {
    body = <Results result={SAMPLE.result} sample biz={BUSINESS_TYPES[SAMPLE_TYPE]} onStart={start} onHome={() => setView('home')} />;
  } else if (view === 'result') {
    const top = result.fixes.slice(0, 3);
    const share = `Hi Paralox, I'd like a free consultation. My Business Check (${biz.label}): ${result.score}/100. Top fixes: ${top.map((q) => q.task || q.label).join(', ') || 'none'}.`;
    body = <Results result={result} biz={biz} bizKey={profile.business || 'other'} about={cleanAbout(profile.about)} team={TEAM_SIZES[profile.team]} answers={answers} tailored={tailored?.key === reportKey ? tailored : { loading: true, report: fallbackReport({ result, type: profile.business, team: profile.team, about: profile.about, ...context }) }} onPlan={toPlan} onRetake={retake} onInfo={() => setModal('score')} shareText={share} />;
  } else if (view === 'business') {
    body = (
      <div className="bc-wrap bc-quiz wide">
        <div className="bc-q-top"><span className="bc-area" style={{ '--c': '#BE9BFF' }}><Ico n="case" size={20} /> About you</span><span className="bc-count">Step <b>1</b> of 5</span></div>
        <div className="bc-segs five" aria-hidden="true"><i className="now" /><i /><i /><i /><i /></div>
        <h2 className="bc-q">What kind of business do you run?</h2>
        <div className="bc-guide"><img src="/brand/pax-button.webp" alt="" width="48" height="48" /><p>Pick the one closest to you. I’ll word the questions for your kind of business.</p></div>
        <div className="bc-biz">
          {Object.entries(BUSINESS_TYPES).map(([k, b], n) => {
            const on = picked === k || (!picked && profile.business === k);
            return (
              <button key={k} type="button" className={`bc-biz-card${on ? ' on' : ''}`} style={{ '--c': BIZ_TINT[k], '--n': n }} aria-pressed={on} onClick={() => pickBiz(k)}>
                <span className="bc-biz-art" aria-hidden="true"><img src={BIZ_IMG(k)} alt="" loading="lazy" decoding="async" width="504" height="333" onError={(e) => { e.currentTarget.remove(); }} /><span className="bc-biz-ic"><Ico n={b.icon} size={34} /></span></span>
                <span className="bc-biz-name">{b.label}</span>
                <span className="bc-radio" aria-hidden="true"><Ico n="check" size={13} /></span>
              </button>
            );
          })}
        </div>
        <div className="bc-q-nav"><button type="button" onClick={() => setView('home')}>Back to overview</button></div>
      </div>
    );
  } else if (view === 'team') {
    body = (
      <div className="bc-wrap bc-quiz">
        <div className="bc-q-top"><span className="bc-area" style={{ '--c': '#BE9BFF' }}><Ico n="case" size={20} /> About you</span><span className="bc-count">Step <b>2</b> of 5</span></div>
        <div className="bc-segs five" aria-hidden="true"><i className="done" /><i className="now" /><i /><i /><i /></div>
        <h2 className="bc-q">How big is your team?</h2>
        <div className="bc-answers">
          {Object.entries(TEAM_SIZES).map(([k, l], n) => {
            const on = picked === k || (!picked && profile.team === k);
            return (
              <button key={k} type="button" className={`bc-ans${on ? ' on' : ''}`} style={{ '--n': n }} aria-pressed={on} onClick={() => pickTeam(k)}>
                <span className="bc-letter">{LETTERS[n].toUpperCase()}</span><span>{l}</span><span className="bc-radio" aria-hidden="true"><Ico n="check" size={13} /></span>
              </button>
            );
          })}
        </div>
        <div className="bc-q-nav"><button type="button" onClick={() => setView('business')}>Previous question</button><button type="button" onClick={() => setView('home')}>Exit check</button></div>
      </div>
    );
  } else if (view === 'offer') {
    const ready = Boolean(profile.offer && profile.audience);
    const set = (k, v) => setProfile((p) => ({ ...p, [k]: v }));
    const group = (name, legend, help, options, key) => (
      <fieldset className="bc-choice">
        <legend>{legend}</legend>
        <p className="bc-choice-help" id={`${name}-help`}>{help}</p>
        <div className="bc-choice-opts" role="radiogroup" aria-describedby={`${name}-help`}>
          {Object.entries(options).map(([k, o]) => (
            <label key={k} className={`bc-choice-opt${profile[key] === k ? ' on' : ''}`}>
              <input type="radio" name={name} value={k} checked={profile[key] === k} onChange={() => set(key, k)} />
              <span className="bc-choice-text"><b>{o.label}</b><small>{o.hint}</small></span>
              <span className="bc-radio" aria-hidden="true"><Ico n="check" size={13} /></span>
            </label>
          ))}
        </div>
      </fieldset>
    );
    const submitOffer = (e) => {
      e.preventDefault(); if (!ready) return;
      setProfile((p) => ({ ...p, offerDetail: p.offer === 'other' ? cleanAbout(p.offerDetail).slice(0, PROFILE_DETAIL_MAX) : '', audienceDetail: cleanAbout(p.audienceDetail).slice(0, PROFILE_DETAIL_MAX), offerDone: true }));
      setView('name');
    };
    body = (
      <div className="bc-wrap bc-quiz">
        <div className="bc-q-top"><span className="bc-area" style={{ '--c': '#BE9BFF' }}><Ico n="case" size={20} /> About you</span><span className="bc-count">Step <b>3</b> of 5</span></div>
        <div className="bc-segs five" aria-hidden="true"><i className="done" /><i className="done" /><i className="now" /><i /><i /></div>
        <h2 className="bc-q">What do you offer, and who to?</h2>
        <div className="bc-guide"><img src="/brand/pax-button.webp" alt="" width="48" height="48" /><p>This doesn’t change your score. It helps me aim your plan. Mixed or not sure? Pick “Both”, “Something else” or “Not sure yet”.</p></div>
        <form className="bc-fields bc-offer" onSubmit={submitOffer}>
          {group('bc-offer', 'What do you offer?', 'Pick one.', OFFER_TYPES, 'offer')}
          {profile.offer === 'other' && (
            <label className="bc-field"><span>What do you offer? <i>optional</i></span><input value={profile.offerDetail} onChange={(e) => set('offerDetail', e.target.value.slice(0, PROFILE_DETAIL_MAX))} placeholder="e.g. boat tours, rentals, a mix that changes" maxLength={PROFILE_DETAIL_MAX} /></label>
          )}
          {group('bc-audience', 'Who are your main customers?', 'Pick the group that buys most.', AUDIENCES, 'audience')}
          <label className="bc-field"><span>Describe them in a few words <i>optional</i></span><input value={profile.audienceDetail} onChange={(e) => set('audienceDetail', e.target.value.slice(0, PROFILE_DETAIL_MAX))} placeholder="e.g. tourists in Galle, office workers, schools" maxLength={PROFILE_DETAIL_MAX} /></label>
          <p className="bc-about-note ai"><Ico n="spark" size={15} /> Your choices and these few words go to PAX’s AI agent with your answers to write your report, with phone numbers, emails and links removed. Please don’t include names or anything private.</p>
          <div className="bc-actions"><button type="submit" className="bc-cta" disabled={!ready}><Ico n="spark" size={20} /> Continue</button></div>
        </form>
        <div className="bc-q-nav"><button type="button" onClick={() => setView('team')}>Previous question</button><button type="button" onClick={() => setView('home')}>Exit check</button></div>
      </div>
    );
  } else if (view === 'name') {
    const field = (k) => (e) => setProfile((p) => ({ ...p, [k]: e.target.value.slice(0, ID_MAX) }));
    const ready = profile.businessName.trim().length >= 2 && profile.location.trim().length >= 2;
    const submitName = (e) => { e.preventDefault(); if (!ready) return; setProfile((p) => ({ ...p, businessName: p.businessName.trim(), location: p.location.trim(), nameDone: true })); setView('about'); };
    body = (
      <div className="bc-wrap bc-quiz">
        <div className="bc-q-top"><span className="bc-area" style={{ '--c': '#BE9BFF' }}><Ico n="case" size={20} /> About you</span><span className="bc-count">Step <b>4</b> of 5</span></div>
        <div className="bc-segs five" aria-hidden="true"><i className="done" /><i className="done" /><i className="done" /><i className="now" /><i /></div>
        <h2 className="bc-q">What’s your {biz.noun} called, and where is it?</h2>
        <form className="bc-fields" onSubmit={submitName}>
          <label className="bc-field"><span>Business name</span><input required autoComplete="organization" value={profile.businessName} onChange={field('businessName')} placeholder="e.g. Ocean Spice Restaurant" maxLength={ID_MAX} /></label>
          <label className="bc-field"><span>Location</span><input required autoComplete="address-level2" value={profile.location} onChange={field('location')} placeholder="Town or city, e.g. Negombo" maxLength={ID_MAX} /></label>
          <p className="bc-fields-sub">Want us to send tips or talk it through? Optional:</p>
          <label className="bc-field"><span>Your name <i>optional</i></span><input autoComplete="name" value={profile.contactName} onChange={field('contactName')} maxLength={80} /></label>
          <label className="bc-field"><span>Phone / WhatsApp <i>optional</i></span><input type="tel" autoComplete="tel" inputMode="tel" value={profile.phone} onChange={field('phone')} placeholder="07X XXX XXXX" maxLength={30} /></label>
          <label className="bc-field"><span>Email <i>optional</i></span><input type="email" autoComplete="email" value={profile.email} onChange={field('email')} maxLength={200} /></label>
          <p className="bc-about-note ai"><Ico n="shield" size={15} /> Paralox Media saves these details with your answers and report so our team can follow up and prepare for a consultation. They’re never sent to the AI service, and we don’t share them.</p>
          <div className="bc-actions">
            <button type="submit" className="bc-cta" disabled={!ready}><Ico n="spark" size={20} /> Continue</button>
          </div>
        </form>
        <div className="bc-q-nav"><button type="button" onClick={() => setView('offer')}>Previous question</button><button type="button" onClick={() => setView('home')}>Exit check</button></div>
      </div>
    );
  } else if (view === 'about') {
    const left = ABOUT_MAX - profile.about.length;
    body = (
      <div className="bc-wrap bc-quiz">
        <div className="bc-q-top"><span className="bc-area" style={{ '--c': '#BE9BFF' }}><Ico n="case" size={20} /> About you</span><span className="bc-count">Step <b>5</b> of 5 · optional</span></div>
        <div className="bc-segs five" aria-hidden="true"><i className="done" /><i className="done" /><i className="done" /><i className="done" /><i className="now" /></div>
        <h2 className="bc-q">What does your {biz.noun} do?</h2>
        <div className="bc-guide"><img src="/brand/pax-button.webp" alt="" width="48" height="48" /><p>Tell me what you do and I’ll study it with your answers to build your plan. For example: “Seafood restaurant in Negombo, busy weekends, quiet weekdays.”</p></div>
        <fieldset className="bc-choice bc-goal">
          <legend>What do you want most right now? <i>optional</i></legend>
          <div className="bc-chips" role="radiogroup">
            {Object.entries(GOALS).map(([k, g]) => (
              <label key={k} className={`bc-chip${profile.goal === k ? ' on' : ''}`}>
                <input type="radio" name="bc-goal" value={k} checked={profile.goal === k} onChange={() => setProfile((p) => ({ ...p, goal: k }))} /><span>{g.label}</span>
              </label>
            ))}
            {profile.goal && <button type="button" className="bc-chip-clear" onClick={() => setProfile((p) => ({ ...p, goal: null }))}>Clear choice</button>}
          </div>
        </fieldset>
        <label className="bc-about">
          <textarea rows={3} maxLength={ABOUT_MAX} value={profile.about} aria-label="Describe your business (optional)" placeholder="What you sell, where, and what you want more of" onChange={(e) => setProfile((p) => ({ ...p, about: e.target.value.slice(0, ABOUT_MAX) }))} />
          <span className={`bc-about-count${left < 30 ? ' low' : ''}`}>{left} characters left</span>
        </label>
        <p className="bc-about-note"><Ico n="shield" size={15} /> Please don’t include names, phone numbers, emails or anything private.</p>
        <p className="bc-about-note ai"><Ico n="spark" size={15} /> PAX’s AI agent uses this description to word your questions, and your answers to write your report. They’re processed by a third-party AI service, which may use them to improve its products. Phone numbers, emails and links are removed first.</p>
        <div className="bc-actions">
          <button type="button" className="bc-cta" onClick={() => aboutNext(false)} disabled={tailoring} aria-busy={tailoring}>
            {tailoring ? <><span className="bc-dots" aria-hidden="true"><i /><i /><i /></span> PAX is writing your questions…</> : <><Ico n="spark" size={20} /> Continue to the questions</>}
          </button>
          {!tailoring && <button type="button" className="bc-link" onClick={() => aboutNext(true)}>Skip this step</button>}
        </div>
        <div className="bc-q-nav"><button type="button" onClick={() => setView('name')}>Previous question</button><button type="button" onClick={() => setView('home')}>Exit check</button></div>
      </div>
    );
  } else {
    const q = QS[i], peek = QS[i + 1];
    const st = AREA_STYLE[q.area];
    body = (
      <div className="bc-wrap bc-quiz bc-swipe">
        <div className="bc-q-top"><span className="bc-area" style={{ '--c': st.c }}><Ico n={st.icon} size={20} /> {st.label}</span><span className="bc-count">Question <b>{i + 1}</b> of {total}</span></div>
        <div className="bc-segs" aria-hidden="true">{QS.map((x, n) => <i key={x.id} className={n === i ? 'now' : answers[x.id] ? 'done' : ''} />)}</div>
        <h2 className="bc-q sm">Is this true for your {biz.noun}?</h2>
        {profile.wording && <p className="bc-worded"><Ico n="spark" size={14} /> Worded for your {biz.noun} by PAX</p>}
        <div className="lg-deck">
          {peek && <div className="lg-card peek" aria-hidden="true" style={{ '--c': AREA_STYLE[peek.area].c }}><span className="lg-card-area"><i style={{ background: AREA_STYLE[peek.area].c }} />{AREA_STYLE[peek.area].label}</span><p className="lg-card-q">{peek.q}</p></div>}
          <SwipeCard key={q.id} q={q} text={q.q} n={i + 1} total={total} onAnswer={answer} />
        </div>
        <div className="lg-swipe-btns">
          <button type="button" className="lg-round no" onClick={() => press('no')} aria-label="Not true"><Ico n="x" size={26} /></button>
          <button type="button" className="lg-round unsure" onClick={() => press('unsure')} aria-label="Not sure"><Ico n="q" size={22} /></button>
          <button type="button" className="lg-round yes" onClick={() => press('yes')} aria-label="True"><Ico n="check" size={26} /></button>
        </div>
        <div className="lg-swipe-labels" aria-hidden="true"><span>Not true</span><span>Not sure</span><span>True</span></div>
        <div className="bc-q-nav"><button type="button" onClick={prev}>Previous question</button><button type="button" onClick={() => setView('home')}>Exit check</button></div>
      </div>
    );
  }

  return (
    <section className="bc" aria-label="AI Business Check">
      <div className="bc-bg" aria-hidden="true">
        <div className="bc-glow" />
        <svg className="bc-waves" viewBox="0 0 1440 400" preserveAspectRatio="none">
          {[0, 1, 2, 3, 4].map((n) => <path key={n} d={`M0 ${250 + n * 18} C 300 ${120 + n * 30}, 520 ${380 - n * 10}, 820 ${240 + n * 12} S 1260 ${110 + n * 22}, 1440 ${200 + n * 16}`} style={{ '--n': n }} />)}
        </svg>
      </div>
      <div key={view} className={`bc-view ${dir}`}>{body}</div>
      {modals}
    </section>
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
        setProfile({ business: saved.business || null, team: saved.team || null, about: typeof saved.about === 'string' ? saved.about.slice(0, 300) : '' });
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
