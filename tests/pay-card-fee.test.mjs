// The pay page: the invoice list shows the invoice amount only; the digital service charge is
// added and shown on the card step, before the client presses Pay. Synthetic invoice only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { cardTotal } from '../functions/_lib/billing.js';

test('card charge appears only on the card step, with the total before Pay', async () => {
  const { build } = await import('esbuild'); // ships with Vite
  const dir = mkdtempSync(join(tmpdir(), 'pay-'));
  try {
    const outfile = join(dir, 'pay.cjs');
    await build({
      stdin: { contents: "export { Invoice, CardPay } from './src/pages/Pay.jsx'; export { renderToStaticMarkup } from 'react-dom/server'; export { createElement } from 'react';", resolveDir: new URL('..', import.meta.url).pathname, loader: 'js' },
      bundle: true, format: 'cjs', platform: 'node', outfile, jsx: 'automatic', loader: { '.js': 'jsx', '.css': 'empty', '.png': 'empty', '.jpg': 'empty', '.svg': 'empty', '.webp': 'empty', '.jpeg': 'empty', '.gif': 'empty', '.avif': 'empty', '.mp4': 'empty', '.woff2': 'empty' }, define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'silent',
    });
    const m = createRequire(import.meta.url)(outfile);
    const html = (C, props) => m.renderToStaticMarkup(m.createElement(C, props));
    const t = cardTotal(100000, 3.3);
    assert.equal(t.total, 103300);
    const inv = { id: 'inv1', number: 'PM-0001', title: 'Synthetic work', currency: 'LKR', amount: 100000, status: 'due', card: true, cardFee: t.fee, cardTotal: t.total };
    const data = { feePercent: 3.3, client: { name: 'Test Client', email: 'client@example.test', phone: '0700000000', address: '1 Test Road', city: 'Colombo', country: 'LKA' }, bank: '' };

    const list = html(m.Invoice, { inv, token: 'tok', data, open: null, setOpen() {}, reload() {} });
    assert.match(list, /Pay by card/);
    assert.match(list, /100,000/);
    assert.doesNotMatch(list, /103,300|service charge|3\.3%/i, 'the invoice list shows no card charge');

    const card = html(m.CardPay, { token: 'tok', inv, client: data.client, feePercent: 3.3, onDone() {} });
    assert.match(card, /Digital service charge</, "the charge is shown on the card step");
    assert.doesNotMatch(card, /3\.3\s*%/, "no percentage shown");
    assert.match(card, /3,300/);
    assert.match(card, /Total by card/);
    assert.match(card, /Pay LKR[^<]*103,300/, 'the Pay button shows the full card total');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
