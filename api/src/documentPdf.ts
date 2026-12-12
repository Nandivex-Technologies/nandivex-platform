import { existsSync } from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';

/* Draws a formal letter in the company's house style, matching its quotations: letterhead on every page, violet
   headings, a key-terms table and the Founder's signature.

   The quotations use Carlito, which the API image installs (font-carlito). Without it the built-in Helvetica is
   used. Neither can draw Hindi text. */

export interface Letter {
  reference: string;
  title: string;
  date: Date;
  body: string;
  /** PNG of the signature; the letter is drawn without it when the file is not installed. */
  signature: Buffer | null;
  /** Marks the pages as a preview, so one cannot pass for an issued letter. */
  preview?: boolean;
}

/** Every document is signed for the company by the Founder. */
const SIGNATORY = { name: 'Chandra Prakash Tiwari', title: 'Founder, NandiVex Technologies' };
const TAGLINE = 'Software shaped around the way you work.';
const CONTACT = ['www.nandivex.com', 'support@nandivex.com', 'WhatsApp: +91 74080 68618', 'India  |  MSME registered'];

const VIOLET = '#4b3a8c';
const INK = '#141414';
const MUTED = '#6b6b73';
const RULE = '#d6d3e8';
const TINT = '#f4f2fb';

// Joined letters such as "ti" and "ft" would come out wrong when the PDF is searched or copied.
const PLAIN = { features: { liga: false, clig: false, dlig: false } as unknown as PDFKit.Mixins.OpenTypeFeatures[] };

const LOGO = path.join(__dirname, '../assets/logo.png');
const CARLITO = '/usr/share/fonts/carlito';
const carlito = existsSync(`${CARLITO}/Carlito-Regular.ttf`);
const REGULAR = carlito ? `${CARLITO}/Carlito-Regular.ttf` : 'Helvetica';
const BOLD = carlito ? `${CARLITO}/Carlito-Bold.ttf` : 'Helvetica-Bold';

export const longDate = (d: Date) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });

const printable = (s: string) => {
  const clean = s.replace(/\r/g, '').replace(/\t/g, '  ');
  // Helvetica has no rupee sign.
  return carlito ? clean : clean.replace(/₹\s?/g, 'Rs. ');
};

/** A short line of its own, with no closing punctuation, is a section heading ("Compensation", "2. Duties"). */
const isHeading = (line: string, before: string, after: string) =>
  !before.trim() && Boolean(after.trim()) && line.length <= 60 && /^[A-Z0-9]/.test(line) && !/[.,;!?]$/.test(line) && !line.includes(':');

export function renderLetter(l: Letter): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margins: { top: 100, left: 57, right: 57, bottom: 70 }, bufferPages: true, info: { Title: `${l.title} ${l.reference}`, Author: 'NandiVex Technologies' } });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const left = doc.page.margins.left;
    const width = doc.page.width - left - doc.page.margins.right;
    const limit = () => doc.page.height - doc.page.margins.bottom;
    const rule = (y: number, colour = RULE, weight = 0.8) => doc.moveTo(left, y).lineTo(left + width, y).lineWidth(weight).strokeColor(colour).stroke();
    const room = (height: number) => { if (doc.y + height > limit()) doc.addPage(); };

    // --- Reference and date ---
    const top = 108;
    doc.font(BOLD).fontSize(10.5).fillColor(INK).text('Ref: ', left, top, { ...PLAIN, continued: true }).font(REGULAR).text(l.reference, PLAIN);
    doc.font(REGULAR).text(`Date: ${longDate(l.date)}`, left, top, { ...PLAIN, width, align: 'right', lineBreak: false });
    doc.y = top + 28;

    // --- The letter ---
    const BODY = { ...PLAIN, width, lineGap: 2 };
    const heightOf = (text: string, options: object, font = REGULAR, size = 11) => doc.font(font).fontSize(size).heightOfString(text, options);

    /** "Label: value" rows, drawn as one table that stays on a page. */
    const table = (rows: [string, string][]) => {
      const labelWidth = 128;
      const pad = 8;
      const valueOptions = { ...PLAIN, width: width - labelWidth - pad * 2, lineGap: 1.5 };
      const heights = rows.map(([, value]) => heightOf(value, valueOptions, REGULAR, 10.5) + pad * 2 - 2);
      room(heights.reduce((sum, h) => sum + h, 0) + 8);
      let y = doc.y + 2;
      rows.forEach(([label, value], i) => {
        const h = heights[i];
        doc.rect(left, y, labelWidth, h).fill(TINT);
        doc.rect(left, y, width, h).lineWidth(0.6).strokeColor(RULE).stroke();
        doc.moveTo(left + labelWidth, y).lineTo(left + labelWidth, y + h).stroke();
        doc.font(BOLD).fontSize(10.5).fillColor(VIOLET).text(label, left + pad, y + pad, { ...PLAIN, width: labelWidth - pad * 2 });
        doc.font(REGULAR).fillColor(INK).text(value, left + labelWidth + pad, y + pad, valueOptions);
        y += h;
      });
      doc.x = left;
      doc.y = y + 4;
    };

    const lines = printable(l.body).split('\n');
    const pair = (line = '') => /^([A-Z][^:]{1,27}):\s+(\S.*)$/.exec(line.trim());
    for (let i = 0; i < lines.length; i += 1) {
      const raw = lines[i];
      const line = raw.trim();
      if (!line) {
        doc.moveDown(0.55);
      } else if (pair(line) && pair(lines[i + 1]) && pair(lines[i + 2])) {
        // The table runs to the next blank line; a line without a label continues the value above it.
        const rows: [string, string][] = [];
        for (; i < lines.length && lines[i].trim(); i += 1) {
          const found = pair(lines[i]);
          if (found) rows.push([found[1], found[2]]);
          else rows[rows.length - 1][1] += `\n${lines[i].trim()}`;
        }
        i -= 1;
        table(rows);
      } else if (line.startsWith('Subject:')) {
        room(60);
        doc.font(BOLD).fontSize(12).fillColor(VIOLET).text(line, left, doc.y, BODY);
      } else if (line.startsWith('•')) {
        const item = line.slice(1).trim();
        const options = { ...BODY, width: width - 22 };
        // The last point of a list is not left alone on the next page.
        const next = lines[i + 1]?.trim() ?? '';
        const lastIsNext = next.startsWith('•') && !(lines[i + 2]?.trim() ?? '').startsWith('•');
        room(heightOf(item, options) + (lastIsNext ? heightOf(next.slice(1).trim(), options) : 0));
        const y = doc.y;
        doc.font(REGULAR).fontSize(11).fillColor(VIOLET).text('•', left + 8, y, { ...PLAIN, lineBreak: false });
        doc.fillColor(INK).text(item, left + 22, y, options);
      } else if (isHeading(line, lines[i - 1] ?? '', lines[i + 1] ?? '')) {
        // A heading is never left alone at the foot of a page.
        let first = 0;
        for (let n = i + 1; n <= i + 2 && lines[n]?.trim().startsWith('•'); n += 1) first += heightOf(lines[n].trim().slice(1).trim(), { ...BODY, width: width - 22 });
        room(first ? first + 28 : 90);
        doc.font(BOLD).fontSize(12).fillColor(VIOLET).text(line, left, doc.y, { ...PLAIN, width });
        doc.y += 3;
      } else {
        // Short paragraphs move to the next page whole.
        const height = heightOf(raw, BODY);
        if (height < 140) room(height);
        const bold = lines[i - 1]?.trim() === 'To,';
        doc.font(bold ? BOLD : REGULAR).fontSize(11).fillColor(INK).text(raw, left, doc.y, BODY);
      }
    }

    // --- Signature, kept together on one page ---
    const blockHeight = 122;
    if (doc.y + blockHeight > limit()) doc.addPage();
    else doc.moveDown(0.9);
    const blockTop = doc.y;
    doc.font(REGULAR).fontSize(11).fillColor(INK).text('Yours sincerely,', left, blockTop, PLAIN);
    doc.font(BOLD).fillColor(VIOLET).text('For NandiVex Technologies', left, blockTop + 16, PLAIN);
    if (l.signature) doc.image(l.signature, left, blockTop + 34, { fit: [112, 52] });
    doc.font(BOLD).fontSize(11).fillColor(INK).text(SIGNATORY.name, left, blockTop + 90, PLAIN);
    doc.font(REGULAR).fontSize(10).fillColor(MUTED).text(SIGNATORY.title, left, blockTop + 105, PLAIN);

    // --- Letterhead on every page ---
    const pages = doc.bufferedPageRange();
    for (let i = 0; i < pages.count; i += 1) {
      doc.switchToPage(i);
      // Nothing here may start a new page, so the bottom margin is lifted while it is drawn.
      const bottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      if (existsSync(LOGO)) doc.image(LOGO, left, 24, { ...PLAIN, width: 140 });
      doc.font(REGULAR).fontSize(8.5).fillColor(MUTED).text(TAGLINE, left + 40, 64, { ...PLAIN, lineBreak: false });
      CONTACT.forEach((text, n) => doc.text(text, left, 27 + n * 11.5, { ...PLAIN, width, align: 'right', lineBreak: false }));
      rule(86, VIOLET, 1.5);
      if (l.preview) {
        const middle = doc.page.height / 2;
        doc.save().rotate(-45, { origin: [doc.page.width / 2, middle] }).fillOpacity(0.08);
        doc.font(BOLD).fontSize(96).fillColor(VIOLET).text('PREVIEW', 0, middle - 48, { ...PLAIN, width: doc.page.width, align: 'center', lineBreak: false });
        doc.restore();
      }
      doc.page.margins.bottom = bottom;
    }
    doc.end();
  });
}
