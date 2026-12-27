// The printable quotation (A4), in Paralox's invoice layout. Used on a shared quotation link
// (/quote/<token>) and in Paralox Hub's print view. No payment box, bank details or card charge:
// a quotation asks for nothing to be paid.
import '../styles/invoice.css';

const num = (v) => Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const date = (d) => (d ? new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
const STAMP = { accepted: 'ACCEPTED', declined: 'DECLINED', expired: 'EXPIRED', draft: 'DRAFT' };

export default function QuoteDoc({ q, company = {} }) {
  const items = q.items || [];
  const open = items.some((it) => it.rate === null || it.rate === undefined);
  const stamp = STAMP[q.status];
  return (
    <article className="iv-sheet">
      {stamp && <div className="iv-stamp" aria-label={stamp}>{stamp}</div>}
      <header className="iv-top">
        <div className="iv-brand">
          <img className="iv-icon" src="/brand/paralox-media-icon-512.png" alt="" />
          <img className="iv-word" src="/brand/paralox-media-wordmark.png" alt="Paralox Media" />
        </div>
        <div className="iv-title">
          <h1>QUOTATION</h1>
          <p className="iv-no"># {q.number}</p>
          {q.title && <p className="iv-sub">{q.title}</p>}
        </div>
      </header>

      <section className="iv-row">
        <div className="iv-from">
          <b>{company.legal || 'Paralox Media (Pvt) Ltd'}</b>
          {company.address && <p>{company.address}</p>}
          {(company.email || company.phone) && <p>{[company.email, company.phone].filter(Boolean).join('  |  ')}</p>}
          {company.web && <p>{company.web}</p>}
        </div>
        <div className="iv-due">
          <span>QUOTED TOTAL</span>
          <b>{q.currency} {num(q.amount)}</b>
        </div>
      </section>

      <section className="iv-row iv-meta">
        <div className="iv-bill">
          <span>Prepared For</span>
          <b>{q.company}</b>
          {q.contact && <p>{q.contact}</p>}
        </div>
        <dl className="iv-dates">
          {q.issueDate && <div><dt>Quotation Date :</dt><dd>{date(q.issueDate)}</dd></div>}
          {q.validUntil && <div><dt>Valid Until :</dt><dd>{date(q.validUntil)}</dd></div>}
        </dl>
      </section>

      <table className="iv-items">
        <thead><tr><th className="c-n">#</th><th className="c-d">Item &amp; Description</th><th className="c-q">Qty</th><th className="c-r">Rate</th><th className="c-a">Amount</th></tr></thead>
        <tbody>
          {items.map((it, i) => {
            const priced = it.rate !== null && it.rate !== undefined;
            return (
              <tr key={i}>
                <td className="c-n">{i + 1}</td>
                <td className="c-d"><b>{it.title}</b>{it.unit && <span>{it.unit}</span>}{it.details && <span>{it.details}</span>}</td>
                <td className="c-q">{num(it.qty)}</td>
                <td className="c-r">{priced ? num(it.rate) : 'To be confirmed'}</td>
                <td className="c-a">{priced ? num(it.qty * it.rate) : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <dl className="iv-totals">
        <div><dt>Sub Total</dt><dd>{num(q.amount)}</dd></div>
        <div className="strong"><dt>Total</dt><dd>{q.currency} {num(q.amount)}</dd></div>
      </dl>
      {open && <p className="iv-q-open">Lines marked “To be confirmed” are not included in the total.</p>}

      {q.terms && <section className="iv-notes"><h2>Terms and conditions</h2><p style={{ whiteSpace: 'pre-wrap' }}>{q.terms}</p></section>}
      <section className="iv-notes">
        <h2>Notes</h2>
        {q.note && <p>{q.note}</p>}
        <p>This is a quotation, not an invoice: nothing is payable until it is accepted and invoiced.{q.validUntil ? ` Prices are valid until ${date(q.validUntil)}.` : ''}</p>
      </section>
    </article>
  );
}
