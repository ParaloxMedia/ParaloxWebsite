// One invoice from a client's payment link, as a printable sheet: /pay/<token>/invoice/<id>.
// Rendered without the site menu and footer, so Print / Save as PDF gives a clean A4 page.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import InvoiceDoc from '../components/InvoiceDoc';

export default function PayInvoice({ token, invoiceId }) {
  const [state, setState] = useState({ status: 'loading' });
  const frame = useRef(null);
  const [fit, setFit] = useState({ scale: 1, height: null });

  useEffect(() => {
    fetch(`/api/pay/${token}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((data) => {
        const inv = data.invoices.find((i) => i.id === invoiceId);
        setState(inv ? { status: 'ok', data, inv } : { status: 'missing' });
        if (inv) document.title = `Invoice ${inv.number} | ${data.company?.legal || 'Paralox'}`;
      })
      .catch(() => setState({ status: 'missing' }));
  }, [token, invoiceId]);

  // Phones: scale the A4 sheet down to the screen width instead of reflowing it.
  useLayoutEffect(() => {
    const el = frame.current;
    if (!el || state.status !== 'ok') return undefined;
    const sheet = el.firstElementChild;
    const measure = () => {
      const scale = Math.min(1, el.clientWidth / 794);
      setFit({ scale, height: sheet.offsetHeight * scale });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el); ro.observe(sheet);
    return () => ro.disconnect();
  }, [state.status]);

  const back = `/pay/${token}`;
  if (state.status !== 'ok') {
    return (
      <div className="iv-page">
        <div className="iv-bar"><a href={back}>← Your invoices</a></div>
        <p className="iv-msg">{state.status === 'loading' ? 'Loading the invoice…' : 'This invoice isn’t available. It may have been replaced; ask Paralox for your current link.'}</p>
      </div>
    );
  }
  const { data, inv } = state;
  const due = inv.status === 'due' || inv.status === 'checking';
  return (
    <div className="iv-page">
      <div className="iv-bar">
        <a href={back}>← <span className="hide-sm">Your invoices</span></a>
        <span className="grow" />
        <button type="button" onClick={() => window.print()}>Print / Save PDF</button>
        {due && <a className="primary" href={`${back}?pay=${inv.id}`}>Pay now</a>}
      </div>
      <div className="iv-frame" ref={frame} style={{ height: fit.height ? `${fit.height}px` : undefined }}>
        <div className="iv-sheet-wrap" style={{ transform: `scale(${fit.scale})`, transformOrigin: 'top left', width: 794 }}>
          <InvoiceDoc inv={inv} client={data.client} company={data.company || {}} bank={data.bank} fallbackNote={data.note} />
        </div>
      </div>
    </div>
  );
}
