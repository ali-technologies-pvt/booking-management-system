import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from 'pdf-lib';
import type { Prescription, PrescriptionDesign } from '@platform/contracts';

/** Everything printed on a prescription besides the medicines. */
export interface PrescriptionSheet {
  clinic: { name: string; address: string | null; phone: string | null; email: string | null };
  brandColor: string;
  patient: { name: string; phone: string };
  prescription: Prescription;
  /** The date shown, already formatted for the clinic's country. */
  dateLabel: string;
  followUpLabel: string | null;
  design: PrescriptionDesign;
  /** The clinic's uploaded letterhead, when it has one. */
  letterhead: { bytes: ArrayBuffer; type: string } | null;
}

const MM = 72 / 25.4;
const A4 = { width: 595.28, height: 841.89 };

export const hexToRgb = (hex: string): RGB => {
  const n = Number.parseInt(hex.replace('#', ''), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

/** Characters the standard PDF fonts can draw (Latin-1); anything else prints as "?". */
const unsupported = new RegExp(
  `[^${String.fromCharCode(0x20)}-${String.fromCharCode(0x7e)}${String.fromCharCode(0xa0)}-${String.fromCharCode(0xff)}\n]`,
  'g',
);
const smart: [RegExp, string][] = [
  [new RegExp(`[${String.fromCharCode(0x2018, 0x2019)}]`, 'g'), "'"],
  [new RegExp(`[${String.fromCharCode(0x201c, 0x201d)}]`, 'g'), '"'],
  [new RegExp(`[${String.fromCharCode(0x2013, 0x2014)}]`, 'g'), '-'],
];
export const safe = (text: string) =>
  smart.reduce((t, [pattern, plain]) => t.replace(pattern, plain), text).replace(unsupported, '?');

export const wrap = (text: string, font: PDFFont, size: number, width: number): string[] => {
  const lines: string[] = [];
  for (const paragraph of safe(text).split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= width || !line) line = next;
      else {
        lines.push(line);
        line = word;
      }
    }
    lines.push(line);
  }
  return lines;
};

const ink = rgb(0.106, 0.102, 0.122);
const muted = rgb(0.42, 0.4, 0.38);
const rule = rgb(0.86, 0.83, 0.78);

/**
 * Builds the prescription as a one-page A4 PDF: on the clinic's own letterhead when they
 * uploaded one (inside the margins they set), otherwise on a clean built-in template.
 */
export const buildPrescriptionPdf = async (sheet: PrescriptionSheet): Promise<Uint8Array> => {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Prescription - ${safe(sheet.patient.name)}`);
  pdf.setCreator(safe(sheet.clinic.name));
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const italic = await pdf.embedFont(StandardFonts.HelveticaOblique);
  const brand = hexToRgb(sheet.brandColor);
  const { design } = sheet;

  let page: PDFPage;
  let top: number;
  const side = design.marginSideMm * MM;
  let bottom = design.marginBottomMm * MM;

  if (sheet.letterhead) {
    if (sheet.letterhead.type === 'application/pdf') {
      const [embedded] = await pdf.embedPdf(sheet.letterhead.bytes, [0]);
      if (!embedded) throw new Error('The letterhead PDF has no pages');
      page = pdf.addPage([embedded.width, embedded.height]);
      page.drawPage(embedded, { x: 0, y: 0, width: embedded.width, height: embedded.height });
    } else {
      page = pdf.addPage([A4.width, A4.height]);
      const image =
        sheet.letterhead.type === 'image/png'
          ? await pdf.embedPng(sheet.letterhead.bytes)
          : await pdf.embedJpg(sheet.letterhead.bytes);
      page.drawImage(image, { x: 0, y: 0, width: A4.width, height: A4.height });
    }
    top = page.getHeight() - design.marginTopMm * MM;
  } else {
    page = pdf.addPage([A4.width, A4.height]);
    bottom = 22 * MM;
    // Built-in header: a solid brand band, the clinic's name and how to reach it.
    page.drawRectangle({ x: 0, y: A4.height - 10, width: A4.width, height: 10, color: brand });
    let y = A4.height - 52;
    page.drawText(safe(sheet.clinic.name), { x: side, y, size: 22, font: bold, color: ink });
    const contact = [sheet.clinic.address, sheet.clinic.phone, sheet.clinic.email]
      .filter(Boolean)
      .join('   |   ');
    if (contact) {
      y -= 18;
      for (const line of wrap(contact, regular, 9, A4.width - side * 2)) {
        page.drawText(line, { x: side, y, size: 9, font: regular, color: muted });
        y -= 12;
      }
    }
    y -= 6;
    page.drawLine({
      start: { x: side, y },
      end: { x: A4.width - side, y },
      thickness: 1.2,
      color: brand,
    });
    top = y - 22;
  }

  const width = page.getWidth() - side * 2;
  const right = page.getWidth() - side;
  let y = top;
  const rx = sheet.prescription;

  // Doctor on the left, date on the right.
  page.drawText(safe(rx.prescriberName), { x: side, y, size: 12, font: bold, color: ink });
  const date = safe(sheet.dateLabel);
  page.drawText(date, {
    x: right - regular.widthOfTextAtSize(date, 10),
    y,
    size: 10,
    font: regular,
    color: muted,
  });
  const doctorLines = [rx.prescriberTitle, design.doctorLine].filter(Boolean) as string[];
  for (const line of doctorLines) {
    y -= 13;
    page.drawText(safe(line), { x: side, y, size: 9.5, font: regular, color: muted });
  }

  // Patient box.
  y -= 24;
  const boxHeight = 34;
  page.drawRectangle({
    x: side,
    y: y - boxHeight + 12,
    width,
    height: boxHeight,
    color: rgb(0.97, 0.955, 0.93),
    borderColor: rule,
    borderWidth: 0.8,
  });
  page.drawText('PATIENT', { x: side + 12, y: y - 2, size: 7.5, font: bold, color: muted });
  page.drawText(safe(sheet.patient.name), {
    x: side + 12,
    y: y - 15,
    size: 11.5,
    font: bold,
    color: ink,
  });
  const phone = safe(sheet.patient.phone);
  page.drawText('PHONE', {
    x: right - 12 - Math.max(regular.widthOfTextAtSize(phone, 10.5), 60),
    y: y - 2,
    size: 7.5,
    font: bold,
    color: muted,
  });
  page.drawText(phone, {
    x: right - 12 - Math.max(regular.widthOfTextAtSize(phone, 10.5), 60),
    y: y - 15,
    size: 10.5,
    font: regular,
    color: ink,
  });
  y -= boxHeight + 18;

  // Rx and the medicines.
  page.drawText('Rx', { x: side, y, size: 24, font: bold, color: brand });
  y -= 26;
  rx.items.forEach((item, index) => {
    if (y < bottom + 90) return;
    const n = `${index + 1}.`;
    page.drawText(n, { x: side, y, size: 11.5, font: bold, color: brand });
    for (const line of wrap(item.medicine, bold, 11.5, width - 22)) {
      page.drawText(line, { x: side + 22, y, size: 11.5, font: bold, color: ink });
      y -= 15;
    }
    const how = [item.dose, item.frequency, item.duration].filter((s) => s.trim()).join('  -  ');
    if (how) {
      for (const line of wrap(how, regular, 10, width - 22)) {
        page.drawText(line, { x: side + 22, y, size: 10, font: regular, color: ink });
        y -= 13;
      }
    }
    if (item.notes.trim()) {
      for (const line of wrap(item.notes, italic, 9.5, width - 22)) {
        page.drawText(line, { x: side + 22, y, size: 9.5, font: italic, color: muted });
        y -= 12.5;
      }
    }
    y -= 9;
  });

  if (rx.advice) {
    y -= 6;
    page.drawText('ADVICE', { x: side, y, size: 8, font: bold, color: muted });
    y -= 14;
    for (const line of wrap(rx.advice, regular, 10, width)) {
      if (y < bottom + 60) break;
      page.drawText(line, { x: side, y, size: 10, font: regular, color: ink });
      y -= 13.5;
    }
  }
  if (sheet.followUpLabel) {
    y -= 10;
    const text = `Follow-up: ${safe(sheet.followUpLabel)}`;
    const w = bold.widthOfTextAtSize(text, 10) + 20;
    page.drawRectangle({ x: side, y: y - 6, width: w, height: 20, color: brand, opacity: 0.12 });
    page.drawText(text, { x: side + 10, y, size: 10, font: bold, color: ink });
  }

  // Signature, and the footer on the built-in template.
  const signY = bottom + 30;
  page.drawLine({
    start: { x: right - 160, y: signY },
    end: { x: right, y: signY },
    thickness: 0.8,
    color: ink,
  });
  page.drawText('Signature', {
    x: right - 160,
    y: signY - 12,
    size: 8.5,
    font: regular,
    color: muted,
  });
  if (!sheet.letterhead) {
    page.drawLine({
      start: { x: side, y: bottom },
      end: { x: right, y: bottom },
      thickness: 0.6,
      color: rule,
    });
  }
  const footer = design.footer ?? (sheet.letterhead ? null : `Issued by ${sheet.clinic.name}`);
  if (footer) {
    const lines = wrap(footer, regular, 8, width);
    let fy = bottom - 12;
    for (const line of lines.slice(0, 2)) {
      page.drawText(line, {
        x: side + (width - regular.widthOfTextAtSize(line, 8)) / 2,
        y: fy,
        size: 8,
        font: regular,
        color: muted,
      });
      fy -= 10;
    }
  }

  return pdf.save();
};

/** Opens the PDF in a new tab, where it can be printed or saved. */
export const openPdf = (bytes: Uint8Array, popup: Window | null) => {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
  if (popup) popup.location.href = url;
  else window.open(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
};
