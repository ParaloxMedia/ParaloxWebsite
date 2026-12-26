// A shared quotation as a printable sheet: /quote/<token>. Made in Paralox Hub → Quotations and
// sent by the team themselves. Rendered without the site menu, so Print / Save PDF gives a clean A4 page.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import QuoteDoc from '../components/QuoteDoc';

/** Scales the A4 sheet down to narrow screens instead of reflowing it. */
export function useFit(ready) {
  const frame = useRef(null);
  const [fit, setFit] = useState({ scale: 1, height: null });
  useLayoutEffect(() => {
    const el = frame.current;
    if (!el || !ready) return undefined;
    const sheet = el.firstElementChild;
    const measure = () => { const scale = Math.min(1, el.clientWidth / 794); setFit({ scale, height: sheet.offsetHeight * scale }); };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el); ro.observe(sheet);
    return () => ro.disconnect();
  }, [ready]);
  return { frame, fit };
}

export default function QuoteView({ token }) {
  const [state, setState] = useState({ status: 'loading' });
  const { frame, fit } = useFit(state.status === 'ok');

  useEffect(() => {
    fetch(`/api/quote/${token}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((data) => {
        setState({ status: 'ok', data });
        document.title = `Quotation ${data.quotation.number} | ${data.company?.legal || 'Paralox Media'}`;
      })
      .catch(() => setState({ status: 'missing' }));
  }, [token]);

  if (state.status !== 'ok') {
    return (
      <div className="iv-page">
        <p className="iv-msg">{state.status === 'loading' ? 'Loading the quotation…' : 'This quotation isn’t available. It may have been replaced; ask Paralox Media for your current link.'}</p>
      </div>
    );
  }
  const { data } = state;
  return (
    <div className="iv-page">
      <div className="iv-bar">
        <span className="grow" />
        <button type="button" onClick={() => window.print()}>Print / Save PDF</button>
      </div>
      <div className="iv-frame" ref={frame} style={{ height: fit.height ? `${fit.height}px` : undefined }}>
        <div className="iv-sheet-wrap" style={{ transform: `scale(${fit.scale})`, transformOrigin: 'top left', width: 794 }}>
          <QuoteDoc q={data.quotation} company={data.company} />
        </div>
      </div>
    </div>
  );
}
