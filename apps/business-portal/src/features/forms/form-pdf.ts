import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import {
  answerText,
  displayOnlyFieldTypes,
  formKindLabel,
  type FormSubmission,
} from '@platform/contracts';
import { hexToRgb, safe, wrap } from '../patients/prescription-pdf';

export interface FormSheet {
  clinic: { name: string; address: string | null; phone: string | null; email: string | null };
  brandColor: string;
  form: FormSubmission;
  /** Already formatted for the clinic's country and timezone. */
  signedLabel: string;
  visitLabel: string | null;
  voidedLabel: string | null;
}

const A4 = { width: 595.28, height: 841.89 };
const MARGIN = 48;
const ink = rgb(0.106, 0.102, 0.122);
const muted = rgb(0.42, 0.4, 0.38);
const rule = rgb(0.86, 0.83, 0.78);
const soft = rgb(0.965, 0.949, 0.918);
const bad = rgb(0.72, 0.16, 0.16);

const dataUrlBytes = (dataUrl: string) => {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
};

/**
 * A signed form as a PDF for the patient file: the exact wording the client read, every answer,
 * their signature, and the proof of signing (time, address, device, fingerprint) on every page.
 */
export const buildFormPdf = async (sheet: FormSheet): Promise<Uint8Array> => {
  const { form } = sheet;
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${form.title} - ${form.client.name}`);
  pdf.setSubject(`${formKindLabel[form.kind]}, version ${form.version}`);
  pdf.setProducer('Seralia');
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const italic = await pdf.embedFont(StandardFonts.HelveticaOblique);
  const brand = hexToRgb(sheet.brandColor);
  const width = A4.width - MARGIN * 2;
  const bottom = 70;

  let page: PDFPage = pdf.addPage([A4.width, A4.height]);
  let y = A4.height - MARGIN;

  const newPage = () => {
    page = pdf.addPage([A4.width, A4.height]);
    y = A4.height - MARGIN;
  };
  const room = (needed: number) => {
    if (y - needed < bottom) newPage();
  };
  const lines = (text: string, font: PDFFont, size: number, color = ink, indent = 0, gap = 3) => {
    for (const line of wrap(text, font, size, width - indent)) {
      room(size + gap);
      page.drawText(line, { x: MARGIN + indent, y: y - size, size, font, color });
      y -= size + gap;
    }
  };

  // Header band in the clinic's colour.
  page.drawRectangle({ x: 0, y: A4.height - 6, width: A4.width, height: 6, color: brand });
  page.drawText(safe(sheet.clinic.name), {
    x: MARGIN,
    y: y - 16,
    size: 16,
    font: bold,
    color: ink,
  });
  y -= 22;
  const contact = [sheet.clinic.address, sheet.clinic.phone, sheet.clinic.email]
    .filter(Boolean)
    .join('  |  ');
  if (contact) lines(contact, regular, 8.5, muted);
  y -= 14;
  page.drawText(safe(formKindLabel[form.kind].toUpperCase()), {
    x: MARGIN,
    y: y - 9,
    size: 9,
    font: bold,
    color: brand,
  });
  y -= 14;
  lines(form.title, bold, 20, ink, 0, 6);
  y -= 6;

  // Who, when, which visit.
  const facts: [string, string][] = [
    ['Patient', `${form.client.name}, ${form.client.phone}`],
    ['Signed', `${sheet.signedLabel} by ${form.signerName}`],
    ['Visit', sheet.visitLabel ?? 'Not linked to a visit'],
    ['Form version', `Version ${form.version}`],
  ];
  const boxTop = y;
  const rowH = 16;
  page.drawRectangle({
    x: MARGIN,
    y: boxTop - facts.length * rowH - 14,
    width,
    height: facts.length * rowH + 14,
    color: soft,
  });
  y -= 10;
  for (const [label, value] of facts) {
    page.drawText(safe(label), { x: MARGIN + 12, y: y - 9, size: 8.5, font: bold, color: muted });
    page.drawText(safe(value).slice(0, 95), {
      x: MARGIN + 100,
      y: y - 9,
      size: 9.5,
      font: regular,
      color: ink,
    });
    y -= rowH;
  }
  y -= 16;

  if (sheet.voidedLabel) {
    room(30);
    page.drawRectangle({
      x: MARGIN,
      y: y - 24,
      width,
      height: 24,
      borderColor: bad,
      borderWidth: 1.2,
    });
    page.drawText(safe(`VOIDED ${sheet.voidedLabel}`).slice(0, 110), {
      x: MARGIN + 10,
      y: y - 16,
      size: 9.5,
      font: bold,
      color: bad,
    });
    y -= 36;
  }

  // The wording the client read.
  if (form.content.intro.trim()) {
    for (const raw of form.content.intro.split('\n')) {
      const line = raw.trim();
      if (!line) {
        y -= 5;
        continue;
      }
      const heading = line.length <= 60 && line === line.toUpperCase() && /[A-Z]/.test(line);
      if (heading) {
        y -= 4;
        lines(line, bold, 9, brand);
      } else if (line.startsWith('- ')) {
        lines(`-  ${line.slice(2)}`, regular, 9.5, ink, 8);
      } else {
        lines(line, regular, 9.5, ink);
      }
    }
    y -= 10;
  }

  // Questions and answers.
  const asked = form.content.fields.filter((f) => !displayOnlyFieldTypes.includes(f.type));
  if (asked.length) {
    room(30);
    page.drawLine({
      start: { x: MARGIN, y },
      end: { x: MARGIN + width, y },
      thickness: 0.8,
      color: rule,
    });
    y -= 16;
    lines('ANSWERS', bold, 9, brand);
    y -= 4;
  }
  let n = 0;
  for (const field of form.content.fields) {
    if (field.type === 'heading') {
      y -= 6;
      lines(field.label, bold, 11);
      continue;
    }
    if (field.type === 'paragraph') {
      lines(field.label, italic, 9, muted);
      continue;
    }
    n += 1;
    const answer = form.answers[field.id];
    room(34);
    lines(`${n}. ${field.label}`, bold, 9.5, ink, 0, 2);
    lines(answerText(field, answer), regular, 10, ink, 14);
    if (answer?.details) lines(`Details: ${answer.details}`, italic, 9.5, muted, 14);
    y -= 6;
  }

  // Signature.
  if (form.signature) {
    room(120);
    y -= 8;
    lines('SIGNATURE', bold, 9, brand);
    const image = await pdf.embedPng(dataUrlBytes(form.signature));
    const scale = Math.min(220 / image.width, 80 / image.height);
    const w = image.width * scale;
    const h = image.height * scale;
    page.drawImage(image, { x: MARGIN, y: y - h - 4, width: w, height: h });
    y -= h + 10;
    page.drawLine({
      start: { x: MARGIN, y },
      end: { x: MARGIN + 240, y },
      thickness: 0.8,
      color: rule,
    });
    y -= 12;
    lines(`${form.signerName}, ${sheet.signedLabel}`, regular, 9, muted);
  } else {
    y -= 6;
    lines(
      `Submitted by ${form.signerName}, ${sheet.signedLabel}. No signature was asked for.`,
      italic,
      9,
      muted,
    );
  }

  // Proof on every page.
  const pages = pdf.getPages();
  const proof = `Fingerprint ${form.evidence.fingerprint.slice(0, 32)}  |  IP ${form.evidence.ip ?? 'not recorded'}  |  Submission ${form.id}`;
  pages.forEach((p, i) => {
    p.drawLine({
      start: { x: MARGIN, y: 46 },
      end: { x: A4.width - MARGIN, y: 46 },
      thickness: 0.6,
      color: rule,
    });
    p.drawText(safe(proof), { x: MARGIN, y: 32, size: 7, font: regular, color: muted });
    const label = `Page ${i + 1} of ${pages.length}`;
    p.drawText(label, {
      x: A4.width - MARGIN - regular.widthOfTextAtSize(label, 7.5),
      y: 20,
      size: 7.5,
      font: regular,
      color: muted,
    });
    p.drawText(safe(`${form.title}, ${form.client.name}`).slice(0, 90), {
      x: MARGIN,
      y: 20,
      size: 7.5,
      font: regular,
      color: muted,
    });
  });

  return pdf.save();
};
