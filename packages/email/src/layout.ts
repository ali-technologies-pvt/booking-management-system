/**
 * The shared look of every email: table layout and inline styles, because that is what
 * Gmail, Outlook and Apple Mail all render the same way. Solid brand colours, no images
 * needed (a logo is used when the business has one).
 */

export const palette = {
  blue: '#1f5a48',
  sky: '#d8bf8f',
  navy: '#1b1a1f',
  slate: '#8b8174',
  white: '#FFFFFF',
  page: '#f6f2ea',
  line: '#D6E3F2',
  ink: '#151A4D',
};

const fontStack = "'Instrument Sans', 'Segoe UI', Helvetica, Arial, sans-serif";
const displayStack = "'Bricolage Grotesque', 'Segoe UI', Helvetica, Arial, sans-serif";

/** Escapes text placed into HTML. Every value that comes from a person goes through this. */
export const esc = (value: string | number | null | undefined): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/** Only http(s) links go into an href. */
export const safeUrl = (url: string | null | undefined): string | null =>
  url && /^https?:\/\//i.test(url) ? esc(url) : null;

const hex = /^#[0-9a-f]{6}$/i;
export const brandColor = (color: string | null | undefined): string =>
  color && hex.test(color) ? color : palette.blue;

export interface Brand {
  name: string;
  color?: string | null;
  logoUrl?: string | null;
}

export const button = (label: string, url: string | null, color: string, solid = true) => {
  const href = safeUrl(url);
  if (!href) return '';
  const style = solid
    ? `background:${color};color:${palette.white};border:2px solid ${color};`
    : `background:${palette.white};color:${color};border:2px solid ${color};`;
  return `<a href="${href}" target="_blank" style="${style}display:inline-block;padding:13px 22px;border-radius:12px;font-family:${fontStack};font-size:15px;font-weight:700;line-height:20px;text-decoration:none;margin:0 8px 10px 0;">${esc(label)}</a>`;
};

export const paragraph = (html: string, extra = '') =>
  `<p style="margin:0 0 14px;font-family:${fontStack};font-size:15px;line-height:23px;color:${palette.ink};${extra}">${html}</p>`;

export const small = (html: string) =>
  `<p style="margin:0 0 8px;font-family:${fontStack};font-size:13px;line-height:20px;color:${palette.slate};">${html}</p>`;

/** A label and value row, e.g. "Where" and the address. */
export const detailRows = (rows: { label: string; html: string }[]) =>
  rows.length === 0
    ? ''
    : `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:4px 0 18px;">${rows
        .map(
          (row, i) =>
            `<tr><td style="padding:12px 0;${i > 0 ? `border-top:1px solid ${palette.line};` : ''}width:96px;vertical-align:top;font-family:${fontStack};font-size:13px;font-weight:600;color:${palette.slate};">${esc(row.label)}</td><td style="padding:12px 0;${i > 0 ? `border-top:1px solid ${palette.line};` : ''}vertical-align:top;font-family:${fontStack};font-size:15px;line-height:22px;color:${palette.ink};">${row.html}</td></tr>`,
        )
        .join('')}</table>`;

const header = (brand: Brand, color: string) => {
  const logo = safeUrl(brand.logoUrl);
  const mark = logo
    ? `<img src="${logo}" width="40" height="40" alt="" style="display:block;width:40px;height:40px;border-radius:10px;object-fit:cover;">`
    : `<div style="width:40px;height:40px;border-radius:10px;background:${color};color:${palette.white};font-family:${displayStack};font-size:20px;font-weight:700;line-height:40px;text-align:center;">${esc(brand.name.trim().charAt(0).toUpperCase() || 'B')}</div>`;
  return `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="vertical-align:middle;">${mark}</td><td style="vertical-align:middle;padding-left:12px;font-family:${displayStack};font-size:18px;font-weight:700;color:${palette.navy};">${esc(brand.name)}</td></tr></table>`;
};

/** A bold navy panel with a heading, used at the top of each email. */
export const hero = (
  opts: { title: string; lead?: string; inner?: string; tone?: 'navy' | 'brand' },
  color: string,
) => {
  const bg = opts.tone === 'brand' ? color : palette.navy;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${bg};border-radius:18px;"><tr><td style="padding:26px 26px ${opts.inner ? '22px' : '26px'};">
<h1 style="margin:0;font-family:${displayStack};font-size:26px;line-height:32px;font-weight:700;color:${palette.white};">${esc(opts.title)}</h1>
${opts.lead ? `<p style="margin:6px 0 0;font-family:${fontStack};font-size:15px;line-height:22px;color:${opts.tone === 'brand' ? palette.white : palette.sky};">${esc(opts.lead)}</p>` : ''}
${opts.inner ?? ''}
</td></tr></table>`;
};

/** The date tile and time block shown inside the hero. */
export const dateBlock = (
  parts: {
    month: string;
    day: string;
    weekday: string;
    time: string;
    title: string;
    subtitle: string;
  },
  color: string,
) => `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:22px;"><tr>
<td style="width:84px;vertical-align:middle;"><table role="presentation" width="84" cellpadding="0" cellspacing="0" style="background:${palette.white};border-radius:14px;"><tr><td style="padding:10px 0;text-align:center;">
<div style="font-family:${fontStack};font-size:13px;font-weight:700;color:${color};">${esc(parts.month)}</div>
<div style="font-family:${displayStack};font-size:34px;line-height:38px;font-weight:700;color:${palette.navy};">${esc(parts.day)}</div>
<div style="font-family:${fontStack};font-size:11px;font-weight:600;color:${palette.slate};">${esc(parts.weekday)}</div>
</td></tr></table></td>
<td style="vertical-align:middle;padding-left:18px;">
<div style="font-family:${displayStack};font-size:28px;line-height:32px;font-weight:700;color:${palette.white};">${esc(parts.time)}</div>
<div style="font-family:${fontStack};font-size:16px;line-height:22px;font-weight:600;color:${palette.white};margin-top:4px;">${esc(parts.title)}</div>
<div style="font-family:${fontStack};font-size:14px;line-height:20px;color:${palette.sky};">${esc(parts.subtitle)}</div>
</td></tr></table>`;

/** The whole email document. `preheader` is the grey preview line in the inbox list. */
export const emailDocument = (opts: {
  brand: Brand;
  preheader: string;
  body: string;
  footer: string;
}) => {
  const color = brandColor(opts.brand.color);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">
<title>${esc(opts.brand.name)}</title>
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;700&family=Instrument+Sans:wght@400;600;700&display=swap" rel="stylesheet">
</head>
<body style="margin:0;padding:0;background:${palette.page};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${palette.page};">${esc(opts.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${palette.page};"><tr><td align="center" style="padding:28px 14px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;">
<tr><td style="padding:0 6px 18px;">${header(opts.brand, color)}</td></tr>
<tr><td style="background:${palette.white};border-radius:22px;padding:14px;">
${opts.body}
</td></tr>
<tr><td style="padding:20px 10px 0;text-align:center;font-family:${fontStack};font-size:12px;line-height:19px;color:${palette.slate};">${opts.footer}</td></tr>
</table>
</td></tr></table>
</body></html>`;
};

/** Padding for content that sits under the hero, inside the white card. */
export const section = (html: string) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="padding:22px 12px 8px;">${html}</td></tr></table>`;
