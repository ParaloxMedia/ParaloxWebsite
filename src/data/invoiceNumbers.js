// Shared by Paralox Hub (src/admin/Billing.jsx) and the server (functions/_lib/billing.js).

/** The next number after the highest one used, keeping its prefix and zero padding: INV-000157 → INV-000158. */
export function nextNumber(invoices) {
  let best = null;
  for (const i of invoices) {
    const m = String(i.number).match(/^(.*?)(\d+)$/);
    if (m && (!best || Number(m[2]) > Number(best[2]))) best = m;
  }
  return best ? `${best[1]}${String(Number(best[2]) + 1).padStart(best[2].length, '0')}` : 'INV-000001';
}
