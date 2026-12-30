// Hub → Invoices → Upload invoices reads both of Paralox's PDF layouts in full: the invoice and the
// proforma invoice. The lines below are the reader's own text lines (pdfLines → joinRow) for each
// layout, with made-up clients, numbers and amounts only: no real client, invoice or bank details.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { parseInvoice, numberFromName, joinRow, matchClient, uploadBody } from '../src/admin/readInvoice.js';
import { cleanInvoice, publicInvoice, shapeInvoice } from '../functions/_lib/billing.js';
import { onRequestPost as createInvoice } from '../functions/api/admin/billing/invoices/index.js';

// Proforma layout: number, dates and quotation ref beside "Bill To", the client below them,
// lines with a description under each, a discount, and an advance due.
const PROFORMA = [
  'PROFORMA INVOICE', 'Paralox Media (Pvt) Ltd', 'ADVANCE DUE', '1 Example Lane, Colombo', 'hello@example.com | +94 00 000 0000', 'LKR 40,000.00', 'example.com',
  'Bill To', 'Proforma No. :\tPM/PI/2026/EXA-07', 'Invoice Date :\t29 Dec 2026', 'Quotation Ref. :\tPM/QT/2026/EXA-07', 'Terms :\t50% advance',
  'Example Academy', 'Sri Lanka',
  '#\tItem & Description\tQty\tRate\tAmount',
  '1\tWebsite design\t1.00\t120,000.00\t120,000.00', 'Five pages, mobile-first',
  '2\tCMS & hosting setup\t1.00\t60,000.00\t60,000.00', 'Admin panel and backups', 'Training for two staff',
  '3\tPhotos\t10.00\t2,000.00\t20,000.00',
  'Sub Total\t200,000.00', 'Sample sector discount\t(-) 120,000.00', 'Total\tLKR 80,000.00', 'Advance Due (50%)\tLKR 40,000.00',
  'Notes', 'The LKR 40,000 advance is payable before work starts.', 'This is a proforma invoice, not a tax invoice.',
  'Bank Details', 'Example Bank', 'Account 0000000000',
];

// Invoice layout as saved from a browser: no "# number" on the page (only in the file name), the
// client under the date rows, then the contact person and country.
const INVOICE = [
  'Paralox Media (Pvt) Ltd', 'BALANCE DUE', '1 Example Lane, Colombo', 'hello@example.com | +94 00 000 0000', 'example.com\tLKR 12,500.00',
  'Bill To\tInvoice Date :\t20 Dec 2026', 'Billing Period :\tDecember 2026', 'Terms :\tNet 30', 'Due Date :\t19 Jan 2027',
  'Sample Traders (Pvt) Ltd', 'Alex', 'Sri Lanka',
  '#\tItem & Description\tQty\tRate\tAmount',
  '1\tPoster design\t2.00\t5,000.00\t10,000.00', '2\tStory resize\t1.00\t2,500.00\t2,500.00',
  'Sub Total\t12,500.00', 'Total\tLKR 12,500.00', 'Balance Due\tLKR 12,500.00',
  'Notes', 'Thank you for your business.', 'Bank Details', 'Example Bank',
];

// Invoice layout from the Hub's own sheet: "# number", subtitle, PO, brand, details as lines.
const HUB = [
  'INVOICE', '# INV-000321', 'Monthly Retainer - December 2026', 'Paralox Media (Pvt) Ltd', 'BALANCE DUE', '1 Example Lane, Colombo', 'LKR 150,000.00',
  'Bill To\tInvoice Date :\t01 Dec 2026', 'Example Foods (Pvt) Ltd\tPO Number :\t4500000001', 'Jane Example', 'Billing Period :\tDecember 2026', '12 Sample Road', 'Terms :\tNet 7',
  'Colombo 03', 'Sri Lanka\tDue Date :\t08 Dec 2026', 'Client: Sample Brand',
  '#\tItem & Description\tQty\tRate\tAmount', '1\tSocial media retainer\t1.00\t150,000.00\t150,000.00', '- Content calendar', '- Monthly report',
  'Sub Total\t150,000.00', 'Total\tLKR 150,000.00', 'Balance Due\tLKR 150,000.00',
];

test('proforma: number, client, quotation ref, every line, discount and the advance due', () => {
  const f = parseInvoice(PROFORMA, 'Paralox Proforma Invoice - Example Academy.pdf');
  assert.equal(f.kind, 'proforma');
  assert.equal(f.number, 'PM/PI/2026/EXA-07');
  assert.equal(f.numberFrom, 'pdf');
  assert.equal(f.client, 'Example Academy'); // not "Proforma No. :"
  assert.equal(f.country, 'LKA');
  assert.equal(f.quoteRef, 'PM/QT/2026/EXA-07');
  assert.equal(f.issueDate, '2026-12-29');
  assert.equal(f.terms, '50% advance');
  assert.equal(f.amount, 40000); // what the client pays now, not the 80,000 total
  assert.equal(f.dueLabel, 'Advance Due (50%)');
  assert.equal(f.currency, 'LKR');
  assert.equal(f.subtotal, 200000);
  assert.equal(f.total, 80000);
  assert.deepEqual(f.discount, { label: 'Sample sector discount', amount: 120000 });
  assert.deepEqual(f.items, [
    { title: 'Website design', details: 'Five pages, mobile-first', qty: 1, rate: 120000, amount: 120000 },
    { title: 'CMS & hosting setup', details: 'Admin panel and backups\nTraining for two staff', qty: 1, rate: 60000, amount: 60000 },
    { title: 'Photos', details: '', qty: 10, rate: 2000, amount: 20000 },
  ]);
  assert.equal(f.note, 'The LKR 40,000 advance is payable before work starts.\nThis is a proforma invoice, not a tax invoice.');
  assert.equal(f.title, '');
});

test('invoice without a number on the page: number from the file name, client below the date rows', () => {
  const f = parseInvoice(INVOICE, 'Invoice INV-000204 _ Paralox Media (Pvt) Ltd.pdf');
  assert.equal(f.kind, 'invoice');
  assert.equal(f.number, 'INV-000204');
  assert.equal(f.numberFrom, 'file');
  assert.equal(f.client, 'Sample Traders (Pvt) Ltd'); // not "Billing Period :"
  assert.equal(f.contact, 'Alex');
  assert.equal(f.amount, 12500);
  assert.equal(f.dueLabel, 'Balance Due');
  assert.equal(f.period, 'December 2026');
  assert.equal(f.terms, 'Net 30');
  assert.equal(f.issueDate, '2026-12-20');
  assert.equal(f.dueDate, '2027-01-19');
  assert.equal(f.items.length, 2);
  assert.deepEqual(f.items[0], { title: 'Poster design', details: '', qty: 2, rate: 5000, amount: 10000 });
  assert.equal(f.note, 'Thank you for your business.');
  assert.equal(f.title, ''); // never "Paralox Media (Pvt) Ltd"
  const none = parseInvoice(INVOICE, 'scan.pdf');
  assert.equal(none.number, '');
  assert.equal(none.numberFrom, '');
});

test('the Hub’s own sheet: subtitle, PO, brand, contact, address and line details', () => {
  const f = parseInvoice(HUB, 'whatever.pdf');
  assert.equal(f.number, 'INV-000321');
  assert.equal(f.title, 'Monthly Retainer - December 2026');
  assert.equal(f.client, 'Example Foods (Pvt) Ltd');
  assert.equal(f.contact, 'Jane Example');
  assert.equal(f.address, '12 Sample Road, Colombo 03');
  assert.equal(f.po, '4500000001');
  assert.equal(f.brand, 'Sample Brand');
  assert.equal(f.items[0].details, '- Content calendar\n- Monthly report');
  assert.ok(matchClient([{ id: 'c1', company: 'Example Foods (Private) Limited', name: 'Jane' }], f.client));
});

test('numbers in file names, and words split by a ligature', () => {
  assert.equal(numberFromName('Invoice INV-000158 _ Paralox Media (Pvt) Ltd.pdf'), 'INV-000158');
  assert.equal(numberFromName('Invoice-INV-000158-Some-Client-Website.pdf'), 'INV-000158');
  assert.equal(numberFromName('Paralox Proforma Invoice - Example Academy (1).pdf'), '');
  // "Brand film edit" printed with an "fi" ligature: the pieces touch, so no space between them.
  assert.equal(joinRow([{ x: 0, w: 30, s: 'Brand' }, { x: 33, w: 6, s: 'fi' }, { x: 39, w: 8, s: 'lm' }, { x: 50, w: 20, s: 'edit' }, { x: 200, w: 20, s: '1.00' }]), 'Brand film edit\t1.00');
});

test('server keeps the amount due for a PDF-read invoice; a Hub-made invoice still adds up its lines', () => {
  const items = [{ title: 'Website design', details: 'Five pages', qty: 1, rate: 120000 }, { title: 'Photos', qty: 10, rate: 2000 }];
  const pdf = cleanInvoice({ number: 'PM/PI/2026/EXA-07', amount: 40000, fromPdf: true, items, kind: 'proforma', quoteRef: 'PM/QT/2026/EXA-07', dueLabel: 'Advance Due (50%)', subtotal: 140000, total: 80000, discount: { label: 'Sample discount', amount: 60000 }, note: 'Advance first.' });
  assert.equal(pdf.error, undefined);
  assert.equal(pdf.fields.amount, 40000);
  assert.equal(pdf.fields.doc.fromPdf, true);
  assert.equal(pdf.fields.doc.kind, 'proforma');
  assert.equal(pdf.fields.doc.items[0].details, 'Five pages');
  assert.deepEqual(pdf.fields.doc.discount, { label: 'Sample discount', amount: 60000 });
  assert.equal(pdf.fields.doc.note, 'Advance first.');
  assert.equal(cleanInvoice({ number: 'X-1', fromPdf: true, items }).error.status, 400); // an amount is still needed
  const hub = cleanInvoice({ number: 'INV-1', amount: 5, items });
  assert.equal(hub.fields.amount, 140000);
  assert.equal(hub.fields.doc.fromPdf, undefined);
});

function makeD1() {
  const db = new DatabaseSync(':memory:');
  for (const f of readdirSync(new URL('../migrations', import.meta.url)).filter((x) => x.endsWith('.sql')).sort()) db.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
  });
  db.prepare('INSERT INTO billing_clients (id, token, created_at, updated_at, name) VALUES (?, ?, ?, ?, ?)').run('c1', 'tok', 'x', 'x', 'Example Academy');
  return { db, prepare: (sql) => stmt(sql), batch: async (l) => { for (const s of l) await s.run(); } };
}

test('an uploaded proforma is saved with its lines for the team; its client still sees only the PDF', async () => {
  const f = parseInvoice(PROFORMA, 'p.pdf');
  const body = uploadBody({ detected: f, number: f.number, title: '', currency: 'LKR', amount: String(f.amount), issueDate: f.issueDate, dueDate: '', po: '', brand: '', period: '', terms: f.terms }, 'c1');
  assert.equal(body.fromPdf, true);
  assert.equal(body.amount, 40000);
  const env = { DB: makeD1() };
  const res = await createInvoice({ request: new Request('http://localhost/x', { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }), env, data: { admin: { email: 'tester@example.com' } } });
  assert.equal(res.status, 201, await res.clone().text());
  const row = env.DB.db.prepare('SELECT * FROM invoices').get();
  assert.equal(row.amount, 40000);
  const team = shapeInvoice(row);
  assert.equal(team.doc.items.length, 3);
  assert.equal(team.doc.items[1].details, 'Admin panel and backups\nTraining for two staff');
  assert.equal(team.doc.quoteRef, 'PM/QT/2026/EXA-07');
  assert.equal(publicInvoice(row, {}, false).doc, null); // the client's link shows the PDF, not a redrawn sheet
});

test('the upload screen fills in what was read and numbers an invoice that has none', () => {
  const src = readFileSync(new URL('../src/admin/Billing.jsx', import.meta.url), 'utf8');
  assert.match(src, /parseInvoice\(await pdfLines\(file\), file\.name\)/);
  assert.match(src, /nextNumber\(\[\.\.\.\(d\?\.invoices \|\| \[\]\)/);
  assert.match(src, /createInvoice\(uploadBody\(x, clientId\)\)/);
});
