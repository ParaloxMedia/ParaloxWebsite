// The Jobs 2027 consultation as an A4 PDF, made in the browser with jsPDF (nothing is uploaded).
import { jsPDF } from 'jspdf';

const clean = (t) => String(t ?? '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...').replace(/→/g, '->').replace(/[✓↗◎◆]/g, '');
const INK = '#1C1628', PURPLE = '#7C3AED', MUTED = '#6B6778', LINE = '#E3DDF0';
const BAND = { high: '#E5484D', medium: PURPLE, low: '#1F9D6B' };

/** The report as a jsPDF document. r is what createGuide().consult() returns. */
export function createCareerReport(r) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  doc.setProperties({ title: `${clean(r.subject)} - Jobs 2027 career report`, author: 'Paralox Media', subject: 'Jobs 2027 career consultation' });
  const W = 174, X = 18, BOTTOM = 276;
  let y = 0, page = 1;
  const text = (value, x, top, { w = W, size = 10, color = INK, bold = false } = {}) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(color);
    const lines = doc.splitTextToSize(clean(value), w);
    doc.text(lines, x, top, { lineHeightFactor: 1.35 });
    return top + lines.length * size * 0.3528 * 1.35;
  };
  const height = (value, w, size) => { doc.setFontSize(size); return doc.splitTextToSize(clean(value), w).length * size * 0.3528 * 1.35; };
  const head = () => {
    text('PARALOX', X, 16, { size: 12, bold: true }); text('JOBS 2027 / CAREER REPORT', 130, 16, { w: 62, size: 7.5, color: MUTED });
    doc.setDrawColor(LINE); doc.line(X, 21, X + W, 21); y = 32;
  };
  const foot = () => { doc.setDrawColor(LINE); doc.line(X, 283, X + W, 283); text('paraloxmedia.com/jobs-2027', X, 288, { size: 7, color: MUTED }); text(String(page), X + W - 4, 288, { w: 10, size: 7, color: MUTED }); };
  const room = (need) => { if (y + need > BOTTOM) { foot(); doc.addPage(); page++; head(); } };
  const bar = (share, top, color) => { doc.setFillColor('#EEEAF6'); doc.roundedRect(X, top, W, 2.6, 1.3, 1.3, 'F'); doc.setFillColor(color); doc.roundedRect(X, top, Math.max(2, (W * share) / 100), 2.6, 1.3, 1.3, 'F'); };

  head();
  y = text(`${r.subject} · ${r.stage.title}`.toUpperCase(), X, y, { size: 8, color: PURPLE, bold: true }) + 4;
  doc.setFillColor('#15121D'); doc.roundedRect(X, y, W, 52, 4, 4, 'F');
  text(`${r.share}%`, X + 10, y + 26, { w: 60, size: 40, color: '#FFFFFF', bold: true });
  text('of the work is already done by machines', X + 10, y + 35, { w: 56, size: 8.5, color: '#C9C2DA' });
  doc.setFillColor(BAND[r.band.id]); doc.roundedRect(X + 10, y + 41, 26, 6, 3, 3, 'F');
  text(r.band.label.toUpperCase(), X + 12.5, y + 45.2, { w: 24, size: 6.5, color: '#FFFFFF', bold: true });
  text(r.summary, X + 74, y + 13, { w: 92, size: 11.5, color: '#FFFFFF', bold: true });
  y += 62;
  if (r.ai != null) { y = text(`AI ${r.ai}%  ·  Robots ${r.robots}%  ·  Still yours ${100 - r.share}%`, X, y, { size: 9, color: MUTED }) + 4; }
  y = text(r.stage.headline, X, y, { size: 12, color: PURPLE }) + 6;

  y = text('Your paths, ranked', X, y, { size: 15, bold: true }) + 3;
  r.paths.forEach((p, i) => {
    const body = [`Choose this if: ${p.chooseIf || ''}`, p.learn?.length ? `Learn: ${p.learn.join(', ')}` : '', p.firstStep ? `First step: ${p.firstStep}` : '', `Jobs: ${p.jobs.map((j) => `${j.title} ${j.share}%`).join(', ')}`].filter(Boolean);
    const need = 14 + body.reduce((t, b) => t + height(b, W, 9) + 1.5, 0);
    room(need);
    text(`${String(i + 1).padStart(2, '0')}  ${p.title}${i === 0 ? '  (recommended)' : ''}`, X, y, { w: 150, size: 11.5, bold: true, color: i === 0 ? PURPLE : INK });
    text(`${p.share}%`, X + W - 16, y, { w: 18, size: 11.5, bold: true, color: p.share < 30 ? BAND.low : PURPLE });
    bar(p.share, y + 2.5, p.share < 30 ? BAND.low : PURPLE);
    y += 9;
    for (const b of body) y = text(b, X, y, { size: 9, color: b.startsWith('Jobs:') ? MUTED : INK }) + 1.5;
    y += 4;
  });

  room(40);
  y = text('What to do now', X, y + 2, { size: 13, bold: true }) + 2;
  for (const a of r.stage.actions) { room(10); y = text(`-  ${a}`, X, y, { size: 9.5 }) + 1.5; }
  room(34);
  y = text('Your next 90 days', X, y + 5, { size: 13, bold: true }) + 2;
  for (const p of r.stage.plan) { room(10); y = text(`-  ${p}`, X, y, { size: 9.5 }) + 1.5; }
  if (r.industry) {
    const ind = r.industry, sign = (n) => `${n > 0 ? '+' : ''}${n}%`;
    room(50);
    y = text(`What employers in ${ind.name.toLowerCase()} expect by 2032`, X, y + 5, { size: 13, bold: true }) + 2;
    y = text(`${ind.churn.here}% of jobs set to change (global ${ind.churn.global}%)  ·  ${ind.skillDisruption.here}% of core skills change (global ${ind.skillDisruption.global}%)`, X, y, { size: 9.5, color: PURPLE }) + 2;
    for (const k of ind.keyRoles) { room(8); y = text(`-  ${k.role}: ${sign(k.net)}${k.global != null ? ` (global ${sign(k.global)})` : ''}`, X, y, { size: 9.5 }) + 1; }
    room(12);
    y = text(`Skills on the rise: ${ind.skillsOnTheRise.join(', ')}`, X, y + 1.5, { size: 9.5 }) + 1.5;
    y = text(`Source: World Economic Forum, Future of Jobs Report 2027, p. ${ind.page}. Employer expectations, not a forecast for one person.`, X, y, { size: 7.5, color: MUTED }) + 2;
  }
  room(30);
  y = text('In Sri Lanka', X, y + 5, { size: 13, bold: true }) + 2;
  y = text(r.lk, X, y, { size: 9.5 }) + 6;
  room(26);
  text('How the numbers work: AI shares come from observed use of Claude at work (Anthropic Economic Index, December 2026); robot shares from Anthropic, "What work can robots do?" (2026); jobs follow O*NET; industry outlook from the WEF Future of Jobs Report 2027 (December 2026). A percentage is work machines already do, not a forecast that a job will disappear. Advice is Paralox guidance, not a guarantee of work. Talk it through: paraloxmedia.com/contact', X, y, { size: 7.5, color: MUTED });
  foot();
  return doc;
}

/** Download the report. */
export function saveCareerReport(r) {
  const slug = clean(r.subject).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  createCareerReport(r).save(`paralox-jobs-2027-${slug || 'report'}.pdf`);
}
