import { BOARD, drawItem, loadPictures, resolve } from './whiteboard.js';

/** One page as a picture, on white paper. */
export async function renderPage(items) {
  await loadPictures(items);
  const sheet = () => Object.assign(document.createElement('canvas'), { width: BOARD.width, height: BOARD.height });
  // Drawn on a clear layer first, so that the eraser rubs out ink and not the white paper.
  const layer = sheet();
  const byId = new Map(items.map((item) => [item.id, item]));
  for (const item of items) drawItem(layer.getContext('2d'), resolve(item, byId));
  const out = sheet();
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(layer, 0, 0);
  return out;
}

export function saveFile(href, name) {
  const link = document.createElement('a');
  link.href = href;
  link.download = name;
  link.click();
}

/** A PDF with one full picture on each page. `sheets` are canvases of the board's size. */
export function toPdf(sheets) {
  const [w, h] = [800, 450];
  const parts = [];
  const offsets = [];
  let length = 0;
  const push = (part) => {
    const bytes = typeof part === 'string' ? new TextEncoder().encode(part) : part;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (number, ...body) => {
    offsets[number] = length;
    push(`${number} 0 obj\n`);
    body.forEach(push);
    push('\nendobj\n');
  };
  push('%PDF-1.4\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, `<< /Type /Pages /Count ${sheets.length} /Kids [${sheets.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`);
  sheets.forEach((sheet, i) => {
    const at = 3 + i * 3;
    const jpeg = Uint8Array.from(atob(sheet.toDataURL('image/jpeg', 0.92).split(',')[1]), (c) => c.charCodeAt(0));
    const draw = `q ${w} 0 0 ${h} 0 0 cm /I Do Q`;
    object(at, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /I ${at + 2} 0 R >> >> /Contents ${at + 1} 0 R >>`);
    object(at + 1, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
    object(at + 2, `<< /Type /XObject /Subtype /Image /Width ${sheet.width} /Height ${sheet.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`, jpeg, '\nendstream');
  });
  const start = length;
  push(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (const offset of offsets.slice(1)) push(`${String(offset).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`);
  return new Blob(parts, { type: 'application/pdf' });
}

/** Every page that has something on it, as one PDF. `pages` is a list of item lists. */
export async function savePdf(pages, name) {
  const used = pages.filter((items) => items.some((item) => item.type !== 'paper'));
  const sheets = [];
  for (const items of used.length ? used : [[]]) sheets.push(await renderPage(items));
  const url = URL.createObjectURL(toPdf(sheets));
  saveFile(url, name);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
