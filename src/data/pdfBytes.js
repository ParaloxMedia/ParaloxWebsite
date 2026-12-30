// Shared by Paralox Hub (src/admin/Billing.jsx) and the server (functions/api/admin/billing/invoices/[id]/pdf.js).

/** True when the bytes are a PDF: "%PDF-" within the first 1 KB, as the PDF standard allows.
 *  The type the browser reports can't be trusted either way: phones, WhatsApp downloads and some
 *  Windows setups give a real PDF the type "" or "application/octet-stream". */
export function isPdfBytes(bytes) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const n = Math.min(1024, u.length);
  for (let i = 0; i + 4 < n; i++) {
    if (u[i] === 0x25 && u[i + 1] === 0x50 && u[i + 2] === 0x44 && u[i + 3] === 0x46 && u[i + 4] === 0x2d) return true; // %PDF-
  }
  return false;
}

/** The same check for a file picked in the browser (reads only its first 1 KB). */
export async function isPdfFile(file) {
  try { return isPdfBytes(await file.slice(0, 1024).arrayBuffer()); } catch { return false; }
}

/** Picker filter: the type and the extension, so a PDF the system doesn't label still shows. */
export const PDF_ACCEPT = 'application/pdf,.pdf';
