import VoiceAgent from './components/VoiceAgent';
import { useEffect, useLayoutEffect, useState } from 'react';
import { POSTS } from './data/content';
import { ROUTE_META, SITE } from './seo/routeMeta';
import { useRoute, navigate, pathFor, keyFromLocation, prefersReducedMotion, finePointer } from './hooks/useHashRoute';
import { GlassDefs } from './components/Glass';
import Loader from './components/Loader';
import CookieConsent from './components/CookieConsent';
import { trackPageView } from './lib/oaiPixel';
import Nav from './components/Nav';
import Footer from './components/Footer';
import FinalCta from './components/FinalCta';
import Home from './pages/Home';
import Pillar from './pages/Pillar';
import About from './pages/About';
import Pulse from './pages/Pulse';
import Article from './pages/Article';
import Contact from './pages/Contact';
import Project from './pages/Project';
import RateCard from './pages/RateCard';
import Pay from './pages/Pay';
import PayInvoice from './pages/PayInvoice';
import QuoteView from './pages/QuoteView';
import Works from './pages/Works';
import Careers from './pages/Careers';
import AiAgency from './pages/AiAgency';
import Founder from './pages/Founder';
import { BusinessCheck, StartProject } from './pages/LeadFunnel';
import { LANDING_PAGES } from './data/aiAgency';
import Job from './pages/Job';
import Jobs2027 from './pages/Jobs2027';
import { ROLES, VACANCIES } from './data/careers';
import { PROJECTS } from './data/projects';

const PILLAR_KEYS = ['ai', 'engineering', 'media', 'growth'];
const LANDING_KEYS = LANDING_PAGES.map((l) => l.path.slice(1));
// abubakker-bakthathi: the founder's page, reachable by URL and search, not linked in the nav.
const PAGES = ['home', 'about', 'pulse', 'contact', 'works', 'careers', 'abubakker-bakthathi', 'business-check', 'start-project', ...LANDING_KEYS, ...PILLAR_KEYS];

/** Resolve a route key into { view, nav, post, anchor }. */
function resolve(hash) {
  if (['jobs-2027', 'job-risk-2027'].includes(hash)) return { view: 'jobs-2027', nav: '' };
  const post = POSTS.find((p) => p.id === hash);
  if (post) return { view: 'article', nav: 'pulse', post };
  if (hash === 'services-home') return { view: 'home', nav: 'home', anchor: 'services-home' };
  // Home scrolled to Selected work (the address stays /).
  if (hash === 'work') return { view: 'home', nav: 'home', anchor: 'work' };
  const project = hash.startsWith('work/') && PROJECTS.find((x) => `work/${x.id}` === hash);
  if (project) return { view: 'project', nav: 'home', project };
  // Private pages: only reachable by a shared link; the token decrypts the content.
  if (/^rate-card\/[A-Za-z0-9_-]+$/.test(hash)) return { view: 'ratecard', nav: '', token: hash.slice('rate-card/'.length) };
  // A client's invoices and payments: /pay/<token>, made in Paralox Hub → Invoices.
  if (/^pay\/[A-Za-z0-9]{20,64}$/.test(hash)) return { view: 'pay', nav: '', token: hash.slice('pay/'.length) };
  // A shared quotation: /quote/<token>, made in Paralox Hub → Quotations.
  if (/^quote\/[A-Za-z0-9]{20,64}$/.test(hash)) return { view: 'quote', nav: '', token: hash.slice('quote/'.length) };
  const payInv = hash.match(/^pay\/([A-Za-z0-9]{20,64})\/invoice\/(INV[A-Z0-9]{6,20})$/);
  if (payInv) return { view: 'payinvoice', nav: '', token: payInv[1], invoiceId: payInv[2] };
  // An open role: /careers/<id>.
  const job = hash.startsWith('careers/') && VACANCIES.find((v) => `careers/${v.id}` === hash);
  if (job) return { view: 'job', nav: '', job };
  // A filled role's old link opens the careers page.
  if (hash.startsWith('careers/') && ROLES.some((v) => `careers/${v.id}` === hash)) return { view: 'careers', nav: '' };
  const workPillar = hash.match(/^works\/(ai|engineering|media|growth)$/);
  if (workPillar) return { view: 'works', nav: '', pillar: workPillar[1] };
  if (PAGES.includes(hash)) return { view: hash, nav: hash };
  return { view: 'home', nav: 'home' };
}

/* ---------- Global pointer effects (delegated, so they work on every page) ---------- */
const Spring = (k, c, m, x = 0) => ({ k, c, m, x, v: 0, t: x });
const step = (s, h) => { const a = (-s.k * (s.x - s.t) - s.c * s.v) / s.m; s.v += a * h; s.x += s.v * h; };
const moving = (s) => Math.abs(s.x - s.t) > 0.01 || Math.abs(s.v) > 0.01;

function useGlobalEffects() {
  useEffect(() => {
    if (prefersReducedMotion() || !finePointer()) return undefined;

    // Magnetic primary / white buttons
    const mags = new Map();
    let raf = 0, prev = 0;
    const loop = (t) => {
      const dt = Math.min(0.05, prev ? (t - prev) / 1000 : 0.016); prev = t;
      const h = dt / 2;
      mags.forEach((m, el) => {
        for (let i = 0; i < 2; i++) { step(m.x, h); step(m.y, h); step(m.s, h); }
        el.style.translate = `${m.x.x.toFixed(2)}px ${m.y.x.toFixed(2)}px`;
        el.style.scale = m.s.x.toFixed(4);
        if (!moving(m.x) && !moving(m.y) && !moving(m.s) && m.x.t === 0 && m.s.t === 1) {
          el.style.translate = ''; el.style.scale = ''; mags.delete(el);
        }
      });
      raf = mags.size ? requestAnimationFrame(loop) : 0;
      if (!raf) prev = 0;
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };
    const get = (el) => {
      let m = mags.get(el);
      if (!m) { m = { x: Spring(220, 18, 0.5), y: Spring(220, 18, 0.5), s: Spring(220, 18, 0.5, 1) }; mags.set(el, m); }
      return m;
    };
    let magEl = null;
    const resetMag = (el) => { const m = mags.get(el); if (m) { m.x.t = 0; m.y.t = 0; m.s.t = 1; kick(); } };

    // Tilt
    let tiltEl = null;
    const clearTilt = () => { if (tiltEl) { tiltEl.classList.remove('is-tilt'); tiltEl.style.removeProperty('--rx'); tiltEl.style.removeProperty('--ry'); tiltEl = null; } };

    // Parallax sections
    let parEl = null;
    const clearPar = () => {
      if (!parEl) return;
      parEl.style.setProperty('--mx', 0); parEl.style.setProperty('--my', 0);
      const sc = parEl.querySelector('.tilt3d'); if (sc) sc.style.transform = '';
      parEl = null;
    };

    const onMove = (e) => {
      const tgt = e.target instanceof Element ? e.target : null;

      const b = tgt && tgt.closest('.btn-primary, .btn-white');
      if (magEl && magEl !== b) resetMag(magEl);
      magEl = b;
      if (b) {
        const r = b.getBoundingClientRect(), m = get(b);
        const dx = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (r.width / 2)));
        const dy = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / (r.height / 2)));
        m.x.t = dx * 8; m.y.t = dy * 8 * 0.6; if (m.s.t !== 0.97) m.s.t = 1.03;
        kick();
      }

      const t = tgt && tgt.closest('[data-tilt]');
      if (tiltEl !== t) clearTilt();
      if (t) {
        const r = t.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
        t.classList.add('is-tilt'); t.style.setProperty('--ry', `${x * 22}deg`); t.style.setProperty('--rx', `${-y * 22}deg`);
        tiltEl = t;
      }

      const sec = tgt && tgt.closest('[data-parallax]');
      if (parEl !== sec) clearPar();
      if (sec) {
        const r = sec.getBoundingClientRect();
        const mx = (e.clientX - r.left) / r.width - 0.5, my = (e.clientY - r.top) / r.height - 0.5;
        sec.style.setProperty('--mx', mx.toFixed(3)); sec.style.setProperty('--my', my.toFixed(3));
        const sc = sec.querySelector('.tilt3d');
        if (sc) sc.style.transform = `perspective(1200px) rotateY(calc(var(--sry) + ${(mx * 8).toFixed(2)}deg)) rotateX(calc(var(--srx) - ${(my * 6).toFixed(2)}deg))`;
        parEl = sec;
      }
    };
    const onDown = (e) => { const b = e.target instanceof Element && e.target.closest('.btn-primary, .btn-white'); if (b) { get(b).s.t = 0.97; kick(); } };
    const onUp = (e) => { const b = e.target instanceof Element && e.target.closest('.btn-primary, .btn-white'); if (b) { get(b).s.t = 1.03; kick(); } };
    const onLeaveDoc = () => { if (magEl) resetMag(magEl); magEl = null; clearTilt(); clearPar(); };

    document.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('pointerup', onUp);
    document.documentElement.addEventListener('pointerleave', onLeaveDoc);
    return () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('pointerup', onUp);
      document.documentElement.removeEventListener('pointerleave', onLeaveDoc);
      cancelAnimationFrame(raf);
    };
  }, []);
}

export default function App() {
  const [hash] = useRoute();
  const [tick, setTick] = useState(0);
  const r = resolve(hash);
  const canonicalPath = r.view === 'ratecard' ? `/rate-card/${r.token}`
    : r.view === 'pay' ? `/pay/${r.token}`
    : r.view === 'payinvoice' ? `/pay/${r.token}/invoice/${r.invoiceId}`
    : r.view === 'quote' ? `/quote/${r.token}`
    : r.view === 'article' ? pathFor(r.post.id, true)
    : r.view === 'project' ? `/work/${r.project.id}`
    : r.view === 'job' ? `/careers/${r.job.id}`
    : r.pillar ? `/works/${r.pillar}`
    : r.anchor === 'work' ? '/'
    : pathFor(r.anchor || r.view);

  // Legacy /#about links and unknown paths: show the canonical URL without adding history.
  useEffect(() => {
    if (window.location.pathname !== canonicalPath || window.location.hash) {
      window.history.replaceState(null, '', canonicalPath);
    }
  }, [canonicalPath]);

  // Internal links navigate client-side; re-clicking the current page still acts like navigation.
  useEffect(() => {
    const onClick = (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element && e.target.closest('a[href^="/"]');
      if (!a || a.target || a.hasAttribute('download')) return;
      const url = new URL(a.href);
      if (url.origin !== window.location.origin) return;
      const key = keyFromLocation(url);
      // Only routes the app renders; files and standalone pages (e.g. /ai-creator-camp/) load normally.
      if (resolve(key).view === 'home' && !['home', 'services-home', 'work'].includes(key)) return;
      e.preventDefault();
      // Keep the #anchor (e.g. /#work) so the home page can scroll to that section.
      if (url.pathname === window.location.pathname && !url.hash) setTick((n) => n + 1);
      else navigate(url.pathname + url.hash);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  // Title, description and canonical from the same data the server injects, so
  // what Google sees after rendering matches the HTML it was served.
  useEffect(() => {
    if (r.view === 'ratecard' || r.view === 'pay' || r.view === 'payinvoice') {
      // Private page: no canonical link, kept out of search, link never sent as a referrer.
      document.title = r.view === 'pay' ? 'Your invoices | Paralox' : '2026 Service Rate Card | Paralox Media';
      document.head.querySelector('link[rel="canonical"]')?.remove();
      const robots = document.head.querySelector('meta[name="robots"]') || document.head.appendChild(Object.assign(document.createElement('meta'), { name: 'robots' }));
      robots.setAttribute('content', 'noindex, nofollow, noarchive');
      const ref = document.head.querySelector('meta[name="referrer"]') || document.head.appendChild(Object.assign(document.createElement('meta'), { name: 'referrer' }));
      ref.setAttribute('content', 'no-referrer');
      return;
    }
    const meta = ROUTE_META[canonicalPath] || ROUTE_META['/'];
    document.title = meta.title;
    const tag = (sel, make) => document.head.querySelector(sel) || document.head.appendChild(make());
    tag('meta[name="description"]', () => Object.assign(document.createElement('meta'), { name: 'description' }))
      .setAttribute('content', meta.description);
    tag('link[rel="canonical"]', () => Object.assign(document.createElement('link'), { rel: 'canonical' }))
      .setAttribute('href', `${SITE}${meta.canonical || canonicalPath}`);
  }, [canonicalPath]);

  useLayoutEffect(() => {
    if (r.anchor) {
      const el = document.getElementById(r.anchor);
      if (el) el.scrollIntoView({ behavior: tick ? 'smooth' : 'auto' });
    } else {
      window.scrollTo(0, 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hash, tick]);

  // Measurement pixel page views (does nothing unless the pixel is on and the visitor agreed).
  // Runs after the title effect, so the page name sent is the new page's.
  useEffect(() => { trackPageView(); }, [hash]);


  useGlobalEffects();

  let page;
  if (r.view === 'article') page = <Article post={r.post} />;
  else if (r.view === 'project') page = <Project project={r.project} />;
  else if (r.view === 'ratecard') page = <RateCard token={r.token} />;
  else if (r.view === 'pay') page = <Pay token={r.token} />;
  else if (r.view === 'works') page = <Works pillar={r.pillar} />;
  else if (PILLAR_KEYS.includes(r.view)) page = <Pillar key={r.view} id={r.view} />;
  else if (r.view === 'about') page = <About />;
  else if (r.view === 'pulse') page = <Pulse />;
  else if (r.view === 'contact') page = <Contact />;
  else if (r.view === 'jobs-2027') page = <Jobs2027 />;
  else if (r.view === 'careers') page = <Careers />;
  else if (r.view === 'abubakker-bakthathi') page = <Founder />;
  else if (r.view === 'business-check') page = <BusinessCheck />;
  else if (r.view === 'start-project') page = <StartProject />;
  else if (LANDING_KEYS.includes(r.view)) page = <AiAgency key={r.view} page={LANDING_PAGES.find((l) => l.path === `/${r.view}`)} />;
  else if (r.view === 'job') page = <Job job={r.job} />;
  else page = <Home />;

  // A printable invoice: just the sheet and its toolbar, no site menu or footer.
  if (r.view === 'payinvoice') return <PayInvoice token={r.token} invoiceId={r.invoiceId} />;
  if (r.view === 'quote') return <QuoteView token={r.token} />;

  return (
    <>
      <GlassDefs />
      <Loader />
      <CookieConsent />
      <Nav active={r.nav} lightTop={r.view === 'pulse' || r.view === 'pay' || r.view === 'jobs-2027'} tick={tick} />
      <main id="main" key={r.view === 'article' || r.view === 'project' || r.view === 'ratecard' || r.view === 'pay' || r.view === 'works' || r.view === 'job' ? hash : r.view}>
        {page}
        {r.view !== 'pay' && <VoiceAgent />}
        {r.view !== 'contact' && r.view !== 'pay' && r.view !== 'jobs-2027' && <FinalCta />}
      </main>
      <Footer />
    </>
  );
}
