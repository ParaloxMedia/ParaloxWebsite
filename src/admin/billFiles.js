// Which files Expenses takes as bills, and how photos are prepared in the browser.
// iPhone photos are often HEIC. Some browsers give them no file type at all, so the name counts too.
// Where the browser can decode HEIC (Safari can; Chrome and Firefox can't), it is turned into a JPEG
// so the bill shows everywhere. Otherwise the original HEIC is uploaded: the Hub keeps it, the free
// Gemini reader reads it, and it opens as a download where the browser can't show it.

const HEIC_NAME = /\.(heic|heif)$/i;
export const BILL_ACCEPT = 'image/*,.heic,.heif,image/heic,image/heif,application/pdf';

export const isHeic = (f) => /^image\/hei[cf]/i.test(f?.type || '') || HEIC_NAME.test(f?.name || '');
/** A PDF or a photo (including HEIC with no type). */
export const isBillFile = (f) => /^(image\/|application\/pdf$)/.test(f?.type || '') || HEIC_NAME.test(f?.name || '');
/** Can an <img> show this stored type in any browser? HEIC/HEIF can't be relied on. */
export const canShow = (type = '') => type.startsWith('image/') && !/hei[cf]/i.test(type);

/**
 * Phone photos of bills, made smaller (JPEG, at most 2000 px) so they upload fast and stay readable.
 * HEIC is converted whenever the browser can decode it, whatever its size.
 * `decode` and `encode` can be swapped in tests; the defaults use the browser.
 */
export async function shrinkPhoto(file, { decode = (f) => createImageBitmap(f), encode = canvasJpeg } = {}) {
  const heic = isHeic(file);
  if (!heic && (!/^image\//.test(file.type) || file.size < 900 * 1024)) return file;
  const bmp = await Promise.resolve().then(() => decode(file)).catch(() => null);
  if (!bmp) return file; // e.g. HEIC in Chrome: upload the original
  const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const blob = await encode(bmp, Math.round(bmp.width * scale), Math.round(bmp.height * scale)).catch(() => null);
  bmp.close?.();
  if (!blob || !blob.size) return file;
  if (!heic && blob.size >= file.size) return file;
  return new File([blob], `${file.name.replace(/\.\w+$/, '')}.jpg`, { type: 'image/jpeg' });
}

function canvasJpeg(bmp, width, height) {
  const c = Object.assign(document.createElement('canvas'), { width, height });
  c.getContext('2d').drawImage(bmp, 0, 0, width, height);
  return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82));
}
