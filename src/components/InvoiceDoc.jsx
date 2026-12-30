// The printable invoice (A4), in Paralox's invoice layout. Shown on a client's payment link
// at /pay/<token>/invoice/<id>; "Print / Save as PDF" prints only this sheet.
import '../styles/invoice.css';

const COUNTRIES = { LKA: 'Sri Lanka', ARE: 'United Arab Emirates', AUS: 'Australia', CAN: 'Canada', GBR: 'United Kingdom', IND: 'India', MDV: 'Maldives', QAT: 'Qatar', SAU: 'Saudi Arabia', SGP: 'Singapore', USA: 'United States' };
const num = (v) => Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const date = (d) => (d ? new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '');

/** "Label: value" lines become a two-column table; other lines stay as they are. */
const bankRows = (text = '') => text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
  const m = l.match(/^([^:]{1,40}):\s*(.+)$/);
  return m ? [m[1].trim(), m[2].trim()] : [null, l];
});

export default function InvoiceDoc({ inv, client, company = {}, bank = '', fallbackNote = '' }) {
  const doc = inv.doc || { items: [{ title: inv.title || 'Services', details: '', qty: 1, rate: inv.amount }] };
  const paid = inv.status === 'paid';
  const balance = paid ? 0 : inv.amount;
  const note = doc.note || fallbackNote;
  // Lines, less any discount, make the total; an advance already received (paid on the proforma)
  // comes off it, leaving what this invoice asks for (inv.amount).
  const subtotal = doc.discount || doc.advance ? doc.items.reduce((t, it) => t + it.qty * it.rate, 0) : inv.amount;
  const total = subtotal - (doc.discount?.amount || 0);
  const rows = bankRows(bank);
  const billTo = [client.company && client.company !== client.name ? client.name : '', client.address, client.city, COUNTRIES[client.country] || client.country].filter(Boolean);
  return (
    <article className="iv-sheet">
      {paid && <div className="iv-stamp" aria-label="Paid">PAID</div>}
      <header className="iv-top">
        <div className="iv-brand">
          <img className="iv-icon" src="/brand/paralox-media-icon-512.png" alt="" />
          <img className="iv-word" src="/brand/paralox-media-wordmark.png" alt="Paralox Media" />
        </div>
        <div className="iv-title">
          <h1>INVOICE</h1>
          <p className="iv-no"># {inv.number}</p>
          {inv.title && <p className="iv-sub">{inv.title}</p>}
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
          <span>{paid ? 'PAID IN FULL' : 'BALANCE DUE'}</span>
          <b>{inv.currency} {num(paid ? inv.paidAmount ?? inv.amount : balance)}</b>
        </div>
      </section>

      <section className="iv-row iv-meta">
        <div className="iv-bill">
          <span>Bill To</span>
          {client.logo && <img className="iv-client-logo" src={client.logo} alt="" />}
          <b>{client.company || client.name}</b>
          {billTo.map((l) => <p key={l}>{l}</p>)}
          {inv.brand && <p className="iv-brand-line"><span>Client:</span> {inv.brand}</p>}
        </div>
        <dl className="iv-dates">
          {inv.issueDate && <div><dt>Invoice Date :</dt><dd>{date(inv.issueDate)}</dd></div>}
          {inv.po && <div><dt>PO Number :</dt><dd>{inv.po}</dd></div>}
          {doc.quoteRef && <div><dt>Quotation Ref. :</dt><dd>{doc.quoteRef}</dd></div>}
          {doc.advance?.ref && <div><dt>Proforma Ref. :</dt><dd>{doc.advance.ref}</dd></div>}
          {doc.period && <div><dt>Billing Period :</dt><dd>{doc.period}</dd></div>}
          {doc.terms && <div><dt>Terms :</dt><dd>{doc.terms}</dd></div>}
          {inv.dueDate && <div><dt>Due Date :</dt><dd>{date(inv.dueDate)}</dd></div>}
        </dl>
      </section>

      <table className="iv-items">
        <thead><tr><th className="c-n">#</th><th className="c-d">Item &amp; Description</th><th className="c-q">Qty</th><th className="c-r">Rate</th><th className="c-a">Amount</th></tr></thead>
        <tbody>
          {doc.items.map((it, i) => (
            <tr key={i}>
              <td className="c-n">{i + 1}</td>
              <td className="c-d"><b>{it.title}</b>{it.details && <span>{it.details}</span>}</td>
              <td className="c-q">{num(it.qty)}</td>
              <td className="c-r">{num(it.rate)}</td>
              <td className="c-a">{num(it.qty * it.rate)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="iv-totals">
        <div><dt>Sub Total</dt><dd>{num(subtotal)}</dd></div>
        {doc.discount && <div><dt>{doc.discount.label}</dt><dd>(-) {num(doc.discount.amount)}</dd></div>}
        <div className="strong"><dt>Total</dt><dd>{inv.currency} {num(total)}</dd></div>
        {doc.advance && <div><dt>Less: advance received{doc.advance.ref || doc.advance.paidAt ? <small>{[doc.advance.ref && `Proforma ${doc.advance.ref}`, doc.advance.paidAt && `paid ${date(doc.advance.paidAt)}`].filter(Boolean).join(', ')}</small> : null}</dt><dd>(-) {num(doc.advance.amount)}</dd></div>}
        {paid && <div><dt>Payment Received</dt><dd>({inv.currency} {num(inv.amount)})</dd></div>}
        <div className="due"><dt>Balance Due</dt><dd>{inv.currency} {num(balance)}</dd></div>
      </dl>

      {doc.conditions && <section className="iv-notes"><h2>Terms and conditions</h2><p>{doc.conditions}</p></section>}
      {note && (
        <section className="iv-notes">
          <h2>Notes</h2>
          <p>{note}</p>
        </section>
      )}

      {rows.length > 0 && (
        <section className="iv-bank">
          <h2>Bank Details</h2>
          <dl>{rows.map(([k, v], i) => <div key={i} className={k ? '' : 'plain'}>{k && <dt>{k}</dt>}<dd>{v}</dd></div>)}</dl>
        </section>
      )}
    </article>
  );
}
