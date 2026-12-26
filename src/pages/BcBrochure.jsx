// The Business Check report as a printable Paralox brochure (A4, six pages).
// Hidden on screen; when the results page prints ("Download report", or Ctrl/Cmd+P) it is the
// only thing printed, so "Save as PDF" gives a designed report.
import { CONTACT, SOCIALS } from '../data/content';
import { PARALOX_SERVICES } from '../data/bcReport';
import logoWhite from '../assets/img/logo-white.png';
import logoPurple from '../assets/img/logo-purple.png';
import paxPeek from '../assets/img/pax-peek.webp';
import present from '../assets/img/present-report.jpg';
import duo from '../assets/img/ai-hero.webp';
import '../styles/bcbrochure.css';

const SERVICE_ICON = { branding: 'brand', seo: 'globe', geo: 'spark', website: 'code', content: 'media', marketing: 'trend', automation: 'bot' };
const LEVELS = [
  { key: 'starting', range: '0–44', label: 'Getting started', c: '#FA89C9', text: 'Big gaps that cost you customers. Fix the top three first.' },
  { key: 'growing', range: '45–74', label: 'Growing', c: '#FFC66D', text: 'A base to build on, with a few gaps holding you back.' },
  { key: 'strong', range: '75–100', label: 'Strong', c: '#52E2BA', text: 'Your basics are in place. Scale what already works.' },
];
const word = (n) => (n >= 75 ? 'Strong' : n >= 45 ? 'Room to grow' : 'Needs attention');

/** Dotted grid, as on the cover of a print brochure. */
const Dots = ({ cols = 8, rows = 3, className }) => (
  <svg className={className} viewBox={`0 0 ${cols * 14} ${rows * 14}`} width={cols * 14} height={rows * 14} aria-hidden="true">
    {Array.from({ length: cols * rows }, (_, n) => <circle key={n} cx={7 + (n % cols) * 14} cy={7 + Math.floor(n / cols) * 14} r="1.6" />)}
  </svg>
);

/** A loose network of points and lines, the "connected" motif. */
const NET = [[20, 160], [60, 110], [52, 40], [110, 70], [150, 18], [170, 120], [120, 150], [190, 60], [210, 170]];
const LINKS = [[0, 1], [1, 2], [1, 3], [2, 3], [3, 4], [3, 5], [5, 6], [1, 6], [4, 7], [5, 7], [5, 8], [6, 8], [0, 6]];
const Net = ({ className }) => (
  <svg className={className} viewBox="0 0 230 190" aria-hidden="true">
    {LINKS.map(([a, b], n) => <line key={n} x1={NET[a][0]} y1={NET[a][1]} x2={NET[b][0]} y2={NET[b][1]} />)}
    {NET.map(([x, y], n) => <circle key={n} cx={x} cy={y} r={n % 3 ? 2.4 : 4} />)}
  </svg>
);

/** Concentric arcs, the corner motif. */
const Rings = ({ className }) => (
  <svg className={className} viewBox="0 0 200 200" aria-hidden="true">
    {Array.from({ length: 9 }, (_, n) => <circle key={n} cx="200" cy="0" r={40 + n * 16} />)}
  </svg>
);

function Donut({ score }) {
  const r = 52, c = 2 * Math.PI * r;
  return (
    <svg className="bcb-donut" viewBox="0 0 130 130" aria-hidden="true">
      <defs><linearGradient id="bcbDonut" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#E9D8FF" /><stop offset=".6" stopColor="#A26BFF" /><stop offset="1" stopColor="#7C3AED" /></linearGradient></defs>
      <circle cx="65" cy="65" r={r} className="bcb-trk" />
      <circle cx="65" cy="65" r={r} className="bcb-val" strokeDasharray={c} strokeDashoffset={c * (1 - score / 100)} transform="rotate(-90 65 65)" />
      <text x="65" y="68" textAnchor="middle" className="bcb-num">{score}</text>
      <text x="65" y="88" textAnchor="middle" className="bcb-sub">out of 100</text>
    </svg>
  );
}

/** Five-area radar chart, with the 75 "strong" line. */
function Radar({ areas, style }) {
  const cx = 150, cy = 128, R = 92;
  const pt = (n, v) => {
    const a = -Math.PI / 2 + (n * 2 * Math.PI) / areas.length;
    return [cx + Math.cos(a) * R * (v / 100), cy + Math.sin(a) * R * (v / 100)];
  };
  const poly = (v) => areas.map((_, n) => pt(n, typeof v === 'function' ? v(n) : v).join(',')).join(' ');
  return (
    <svg className="bcb-radar" viewBox="-30 0 360 262" aria-hidden="true">
      <defs><linearGradient id="bcbRadar" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#B98BFF" stopOpacity=".75" /><stop offset="1" stopColor="#6D28D9" stopOpacity=".55" /></linearGradient></defs>
      {[25, 50, 75, 100].map((v) => <polygon key={v} points={poly(v)} className={v === 75 ? 'bcb-ring bcb-target' : 'bcb-ring'} />)}
      {areas.map((_, n) => { const [x, y] = pt(n, 100); return <line key={n} x1={cx} y1={cy} x2={x} y2={y} className="bcb-spoke" />; })}
      <polygon points={poly((n) => Math.max(4, areas[n].score))} className="bcb-shape" />
      {areas.map((a, n) => { const [x, y] = pt(n, Math.max(4, a.score)); return <circle key={a.key} cx={x} cy={y} r="4.5" fill={style[a.key].c} className="bcb-dot" />; })}
      {areas.map((a, n) => {
        const [x, y] = pt(n, 122);
        const anchor = Math.abs(x - cx) < 8 ? 'middle' : x > cx ? 'start' : 'end';
        return (
          <text key={a.key} x={x} y={y} textAnchor={anchor} className="bcb-lbl">
            <tspan x={x} dy="0">{style[a.key].label}</tspan>
            <tspan x={x} dy="13" className="bcb-val" fill={style[a.key].c}>{a.score}</tspan>
          </text>
        );
      })}
    </svg>
  );
}

/** Horizontal score bars with a "strong" marker at 75. */
function Bars({ areas, style, Ico }) {
  return (
    <div className="bcb-bars">
      {areas.map((a) => (
        <div key={a.key} className="bcb-barrow" style={{ '--c': style[a.key].c, '--w': `${Math.max(2, a.score)}%` }}>
          <span className="bcb-nm"><i><Ico n={style[a.key].icon} size={13} /></i>{style[a.key].label}</span>
          <span className="bcb-trk"><b /><em /></span>
          <span className="bcb-sc">{a.score}</span>
          <span className="bcb-wd">{word(a.score)}</span>
        </div>
      ))}
      <p className="bcb-bars-key"><i /> Dashed line: 75, the score of a strong area</p>
    </div>
  );
}

/** How the answers split: true / not sure / not true. */
function Mix({ answers }) {
  const vals = Object.values(answers || {});
  const yes = vals.filter((v) => v === 'yes' || v === 'd').length;
  const unsure = vals.filter((v) => v === 'unsure' || v === 'b' || v === 'c').length;
  const no = vals.length - yes - unsure;
  const parts = [[yes, '#52E2BA', 'True'], [unsure, '#FFC66D', 'Not sure / partly'], [no, '#FA89C9', 'Not true']];
  const total = vals.length || 1, r = 34, c = 2 * Math.PI * r;
  let at = 0;
  return (
    <div className="bcb-mix">
      <svg viewBox="0 0 90 90" aria-hidden="true">
        <circle cx="45" cy="45" r={r} fill="none" stroke="#ece6fb" strokeWidth="12" />
        {parts.map(([n, col], k) => {
          const len = (n / total) * c;
          const el = <circle key={k} cx="45" cy="45" r={r} fill="none" stroke={col} strokeWidth="12" strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-at} transform="rotate(-90 45 45)" />;
          at += len;
          return el;
        })}
        <text x="45" y="50" textAnchor="middle">{vals.length}</text>
      </svg>
      <ul>{parts.map(([n, col, l]) => <li key={l}><i style={{ background: col }} />{l}<b>{n}</b></li>)}</ul>
    </div>
  );
}

const Foot = ({ n, dark }) => (
  <div className={`bcb-foot${dark ? ' bcb-foot-dark' : ''}`}><span>Paralox Media · AI Business Check</span><span>paraloxmedia.com</span><b>{String(n).padStart(2, '0')}</b></div>
);

export default function BcBrochure({ result, biz, bizKey, team, about, report, take, plan, answers, style, Ico, said }) {
  const date = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const top = result.fixes.slice(0, 3);
  const sorted = [...result.areas].sort((a, b) => b.score - a.score);
  const best = sorted[0], worst = sorted[sorted.length - 1];
  const ai = report?.source === 'ai';
  const services = report?.services?.length ? report.services : result.services.map((k) => ({ key: k, why: PARALOX_SERVICES[k]?.blurb }));
  const solutions = report?.solutions || [];
  return (
    <div className="bcb-root" aria-hidden="true">
      {/* 1 · Cover */}
      <section className="bcb-page bcb-cover">
        <div className="bcb-cover-photo"><img src={`/business-check/${bizKey}.webp`} alt="" /></div>
        <Dots className="bcb-dots bcb-tl" cols={9} rows={2} />
        <Net className="bcb-net bcb-cover" />
        <div className="bcb-cover-top">
          <img src={logoWhite} alt="Paralox Media" />
          <span>Free AI Business Check</span>
        </div>
        <div className="bcb-cover-title">
          <span className="bcb-kick">{biz.label}{team ? ` · ${team}` : ''}</span>
          <h1>Business<br /><em>Growth Report</em></h1>
          <p>Your score, your top fixes and a four-week plan, prepared by PAX, the AI business consultant of Paralox Media.</p>
        </div>
        <div className="bcb-cover-card">
          <img className="bcb-cover-pax" src={paxPeek} alt="" />
          <Donut score={result.score} />
          <div className="bcb-cover-stats">
            <b>Business health score</b>
            <span className="bcb-st">{result.status.label}</span>
            <dl>
              <div><dt>Strongest area</dt><dd>{style[best.key].label} · {best.score}</dd></div>
              <div><dt>Focus first</dt><dd>{style[worst.key].label} · {worst.score}</dd></div>
              <div><dt>Prepared</dt><dd>{date}</dd></div>
            </dl>
          </div>
        </div>
        <Dots className="bcb-dots bcb-bl" cols={8} rows={2} />
      </section>

      {/* 2 · At a glance */}
      <section className="bcb-page bcb-light">
        <Rings className="bcb-rings" />
        <div className="bcb-head"><span className="bcb-no">01</span><div><span className="bcb-kick">At a glance</span><h2>Your {biz.noun}, in numbers</h2></div></div>
        <div className="bcb-glance">
          <div className="bcb-about">
            <h3>About your business</h3>
            <p>{about ? `“${about}”` : `A ${biz.noun}${team ? ` with a team of ${team.toLowerCase()}` : ''}, checked across brand, website and search, content, marketing, and AI and automation.`}</p>
            <h3 className="bcb-headline">{report?.headline}</h3>
            <p>{report?.summary || result.status.text}</p>
            <blockquote className="bcb-take"><span><Ico n="spark" size={13} /> PAX’s take</span>{take}</blockquote>
          </div>
          <div className="bcb-chart">
            <h4>Score by area</h4>
            <Radar areas={result.areas} style={style} />
          </div>
        </div>
        <div className="bcb-glance2">
          <div className="bcb-chart bcb-wide"><h4>How each area compares</h4><Bars areas={result.areas} style={style} Ico={Ico} /></div>
          <div className="bcb-chart"><h4>Your 12 answers</h4><Mix answers={answers} /></div>
        </div>
        <div className="bcb-levels">
          <h4>What your score means</h4>
          <div className="bcb-levels-row">
            {LEVELS.map((l) => (
              <div key={l.key} className={`bcb-level${result.status.key === l.key ? ' bcb-on' : ''}`} style={{ '--c': l.c }}>
                <span className="bcb-rg">{l.range}</span>
                <b>{l.label}{result.status.key === l.key ? <em>You are here · {result.score}</em> : null}</b>
                <p>{l.text}</p>
              </div>
            ))}
          </div>
          <div className="bcb-scale"><i style={{ left: `${result.score}%` }}><span>{result.score}</span></i></div>
        </div>
        <Foot n={2} />
      </section>

      {/* 3 · Top fixes */}
      <section className="bcb-page bcb-dark">
        <Rings className="bcb-rings" />
        <div className="bcb-head"><span className="bcb-no">02</span><div><span className="bcb-kick">Where to start</span><h2>Your top {top.length || 3} fixes</h2></div></div>
        <p className="bcb-intro">The biggest gaps first: the ones that cost a {biz.noun} the most customers. Each has a free first step you can take this week.</p>
        {top.length ? (
          <div className="bcb-fixes">
            {top.map((q, n) => (
              <article key={q.id} className="bcb-fix" style={{ '--c': style[q.area].c }}>
                <span className="bcb-fix-ic"><Ico n={style[q.area].icon} size={22} /><b>{n + 1}</b></span>
                <div>
                  <span className="bcb-fix-area">{style[q.area].label}{said?.[q.id] ? ` · You said: ${said[q.id]}` : ''}</span>
                  <h3>{q.task || q.label}</h3>
                  <p>{q.why}</p>
                  <div className="bcb-fix-grid">
                    <p><b>First step</b>{q.tip}</p>
                    <p><b>Check it worked</b>{q.check}</p>
                    {q.idea && <p className="bcb-idea"><b>Idea for your {biz.noun}</b>{q.idea}</p>}
                    <p className="bcb-pro"><b>How Paralox can do it</b>{q.paralox}</p>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : <p className="bcb-intro">No gaps to fix: every answer was a top score. Re-check one area a month and put your effort into growth.</p>}
        <Foot n={3} dark />
      </section>

      {/* 4 · Made for your business */}
      <section className="bcb-page bcb-dark bcb-alt">
        <Dots className="bcb-dots bcb-tr" cols={8} rows={3} />
        <div className="bcb-head"><span className="bcb-no">03</span><div><span className="bcb-kick">{ai ? 'Written by PAX, our AI consultant' : 'Prepared by PAX'}</span><h2>Made for your {biz.noun}</h2></div></div>
        <p className="bcb-intro">{report?.summary}</p>
        <div className="bcb-sols">
          {solutions.map((x, n) => (
            <article key={n}>
              <span className="bcb-sol-ic"><Ico n={SERVICE_ICON[x.service] || 'spark'} size={20} /></span>
              <div><h3>{x.title}</h3><p>{x.detail}</p><span className="bcb-tag">{PARALOX_SERVICES[x.service]?.label}</span></div>
            </article>
          ))}
        </div>
        <div className="bcb-head bcb-sm"><div><span className="bcb-kick">How we can help</span><h2>Paralox services that fit</h2></div></div>
        <div className="bcb-svcs">
          {services.map((x) => (
            <article key={x.key}>
              <span className="bcb-sol-ic"><Ico n={SERVICE_ICON[x.key] || 'spark'} size={20} /></span>
              <div><h3>{PARALOX_SERVICES[x.key]?.label}</h3><p>{x.why}</p></div>
            </article>
          ))}
        </div>
        {ai && <p className="bcb-note">Written by AI from your answers. Check it before acting on it.</p>}
        <div className="bcb-cta">
          <img src={paxPeek} alt="" />
          <div><b>Want our team to do this for you?</b><p>Book a free consultation: we’ll go through this report with you and agree the first steps for your {biz.noun}.</p></div>
          <span className="bcb-cta-btn">WhatsApp {CONTACT.phone}</span>
        </div>
        <Foot n={4} dark />
      </section>

      {/* 5 · Plan + area by area */}
      <section className="bcb-page bcb-light">
        <div className="bcb-head"><span className="bcb-no">04</span><div><span className="bcb-kick">Your next month</span><h2>Your 4-week plan</h2></div></div>
        <div className="bcb-plan-wrap">
          <ol className="bcb-plan">
            {plan.map((w, n) => (
              <li key={w.key} style={{ '--c': style[w.area].c }}>
                <span className="bcb-wk">Week<b>{n + 1}</b></span>
                <div><h3>{w.title}</h3><p>{w.text}</p></div>
              </li>
            ))}
          </ol>
          <img className="bcb-plan-art" src={present} alt="" />
        </div>
        <div className="bcb-head bcb-sm"><div><span className="bcb-kick">The full picture</span><h2>Area by area</h2></div></div>
        <table className="bcb-table">
          <thead><tr><th>Area</th><th>Score</th><th>Working well</th><th>To fix</th></tr></thead>
          <tbody>
            {result.areas.map((a) => {
              const good = result.strengths.filter((q) => q.area === a.key).map((q) => q.label);
              const todo = result.gaps.filter((q) => q.area === a.key).map((q) => q.task || q.label);
              return (
                <tr key={a.key} style={{ '--c': style[a.key].c }}>
                  <td><span className="bcb-ar"><i><Ico n={style[a.key].icon} size={13} /></i>{style[a.key].label}</span></td>
                  <td><b className="bcb-sc">{a.score}</b><span className="bcb-wd">{word(a.score)}</span></td>
                  <td>{good.join(', ') || '—'}</td>
                  <td>{todo.join(', ') || 'Nothing to fix'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <Foot n={5} />
      </section>

      {/* 6 · Get in touch */}
      <section className="bcb-page bcb-end">
        <div className="bcb-end-top">
          <Dots className="bcb-dots bcb-tl" cols={9} rows={2} />
          <img className="bcb-end-art" src={duo} alt="" />
          <img className="bcb-end-logo" src={logoPurple} alt="Paralox Media" />
        </div>
        <div className="bcb-end-body">
          <Net className="bcb-net bcb-br" />
          <h2>Book your <em>free consultation</em></h2>
          <p className="bcb-lead">A report is the start. Our team goes through your score with you, shows what businesses like yours are doing, and agrees the first steps for your {biz.noun}, so the fixes actually get done.</p>
          <ul className="bcb-perks">
            <li><Ico n="check" size={14} /> Free, no obligation</li>
            <li><Ico n="chat" size={14} /> On a call, on WhatsApp or at our office</li>
            <li><Ico n="doc" size={14} /> Your report, explained step by step</li>
          </ul>
          <div className="bcb-allsvcs">
            {Object.entries(PARALOX_SERVICES).map(([k, v]) => (
              <span key={k}><i><Ico n={SERVICE_ICON[k]} size={14} /></i><b>{v.label}</b></span>
            ))}
          </div>
          <div className="bcb-contact">
            <div>
              <h3>Contact us</h3>
              <ul>
                <li><b>Website</b> paraloxmedia.com/business-check</li>
                <li><b>WhatsApp / call</b> {CONTACT.phone}</li>
                <li><b>Email</b> {CONTACT.email}</li>
                <li><b>Visit</b> {CONTACT.address}</li>
              </ul>
            </div>
            <div>
              <h3>Follow us</h3>
              <ul>{SOCIALS.map((s) => <li key={s.key}><b>{s.label}</b> {s.url.replace(/^https?:\/\/(www\.)?/, '')}</li>)}</ul>
            </div>
          </div>
        </div>
        <Foot n={6} dark />
      </section>
    </div>
  );
}
