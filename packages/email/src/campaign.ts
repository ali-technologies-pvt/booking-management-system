import type { Country } from './booking';
import {
  brandColor,
  button,
  emailDocument,
  esc,
  hero,
  palette,
  paragraph,
  safeUrl,
  section,
  small,
  type Brand,
} from './layout';
import type { RenderedEmail } from './booking';

const locale: Record<Country, string> = { US: 'en-US', GB: 'en-GB', PK: 'en-PK' };

/** "20% off" or "Rs 500 off" / "£10 off". */
export const offerText = (
  promo: { discountType: 'percent' | 'fixed'; value: number },
  currency: string,
  country: Country,
): string => {
  if (promo.discountType === 'percent') return `${promo.value}% off`;
  const amount = new Intl.NumberFormat(locale[country], {
    style: 'currency',
    currency,
    maximumFractionDigits: promo.value % 100 === 0 ? 0 : 2,
  }).format(promo.value / 100);
  return `${amount} off`;
};

/** "Use by Sunday 31 December", in the business's time zone. */
export const untilText = (endsAtMs: number, timeZone: string, country: Country): string =>
  `Use by ${new Intl.DateTimeFormat(locale[country], {
    timeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date(endsAtMs))}`;

export interface CampaignEmailData {
  brand: Brand;
  subject: string;
  message: string;
  /** First name, or null for a preview without a client. */
  clientName?: string | null;
  promo?: { code: string; offer: string; until?: string | null } | null;
  bookUrl?: string | null;
  unsubscribeUrl?: string | null;
  address?: string | null;
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/** Paragraphs from the business's text: blank lines split them, single breaks stay. */
const paragraphs = (message: string) =>
  message
    .trim()
    .split(/\n\s*\n/)
    .map((block) => paragraph(esc(block.trim()).replace(/\n/g, '<br>')))
    .join('');

const promoBox = (promo: NonNullable<CampaignEmailData['promo']>, color: string) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 20px;border:2px dashed ${color};border-radius:16px;"><tr><td style="padding:18px 20px;text-align:center;">
<div style="font-family:'Instrument Sans','Segoe UI',Helvetica,Arial,sans-serif;font-size:14px;font-weight:600;color:${palette.slate};">${esc(promo.offer)} with code</div>
<div style="font-family:'Bricolage Grotesque','Segoe UI',Helvetica,Arial,sans-serif;font-size:30px;line-height:38px;font-weight:700;letter-spacing:2px;color:${palette.navy};margin-top:4px;">${esc(promo.code)}</div>
${promo.until ? `<div style="font-family:'Instrument Sans','Segoe UI',Helvetica,Arial,sans-serif;font-size:13px;color:${palette.slate};margin-top:4px;">${esc(promo.until)}</div>` : ''}
</td></tr></table>`;

/** An offer or announcement from the business to one client. */
export const campaignEmail = (d: CampaignEmailData): RenderedEmail => {
  const color = brandColor(d.brand.color);
  const hello = d.clientName ? `Hi ${firstName(d.clientName)},` : null;
  const unsubscribe = safeUrl(d.unsubscribeUrl);
  const body = [
    hero({ title: d.subject, lead: d.promo ? d.promo.offer : d.brand.name, tone: 'brand' }, color),
    section(
      [
        hello ? paragraph(esc(hello)) : '',
        paragraphs(d.message),
        d.promo ? promoBox(d.promo, color) : '',
        `<div style="margin:4px 0 10px;">${button('Book now', d.bookUrl ?? null, color)}</div>`,
        d.promo ? small('Type the code on the booking page before you confirm.') : '',
      ].join(''),
    ),
  ].join('');
  const footer = [
    d.address ? esc(d.address) : null,
    `You get offers from ${esc(d.brand.name)} because you said yes when you booked.`,
    unsubscribe
      ? `<a href="${unsubscribe}" style="color:${palette.slate};text-decoration:underline;">Stop these emails</a>`
      : null,
  ]
    .filter(Boolean)
    .join('<br>');
  const text = [
    hello,
    hello ? '' : null,
    d.message.trim(),
    '',
    d.promo
      ? `${d.promo.offer} with code ${d.promo.code}.${d.promo.until ? ` ${d.promo.until}.` : ''}`
      : null,
    d.bookUrl ? `Book now: ${d.bookUrl}` : null,
    '',
    d.unsubscribeUrl ? `Stop these emails: ${d.unsubscribeUrl}` : null,
  ]
    .filter((line): line is string => line !== null)
    .join('\n');
  return {
    subject: d.subject,
    html: emailDocument({
      brand: d.brand,
      preheader: d.promo ? `${d.promo.offer} with code ${d.promo.code}` : d.message.slice(0, 120),
      body,
      footer,
    }),
    text,
    attachments: [],
  };
};

/** The same offer as one SMS: short, with the link and how to stop. */
export const campaignSms = (d: {
  businessName: string;
  subject: string;
  promo?: { code: string; offer: string } | null;
  bookUrl?: string | null;
}): string =>
  [
    `${d.businessName}: ${d.subject}`,
    d.promo ? `${d.promo.offer} with code ${d.promo.code}.` : null,
    d.bookUrl ? `Book: ${d.bookUrl}` : null,
    'Reply STOP to opt out.',
  ]
    .filter(Boolean)
    .join(' ');
