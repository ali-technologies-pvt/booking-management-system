import type { PublicProfile, PublicTenant } from '@platform/contracts';
import { clock, weekdayName } from './format';

/** Weekday and minute of the day right now in the business's timezone. */
export const nowAt = (timeZone: string) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    hour: 'numeric',
    minute: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  return { weekday, minute: Number(get('hour')) * 60 + Number(get('minute')) };
};

export const openStatus = (hours: PublicProfile['hours'], tenant: PublicTenant) => {
  if (hours.length === 0) return null;
  const now = nowAt(tenant.timezone);
  const today = hours.find((h) => h.weekday === now.weekday);
  if (today && now.minute >= today.startMin && now.minute < today.endMin) {
    return { open: true, text: `Open now, until ${clock(today.endMin, tenant.country)}` };
  }
  if (today && now.minute < today.startMin) {
    return { open: false, text: `Opens today at ${clock(today.startMin, tenant.country)}` };
  }
  for (let i = 1; i <= 7; i += 1) {
    const next = hours.find((h) => h.weekday === (now.weekday + i) % 7);
    if (next) {
      const day = i === 1 ? 'tomorrow' : weekdayName(next.weekday);
      return { open: false, text: `Opens ${day} at ${clock(next.startMin, tenant.country)}` };
    }
  }
  return null;
};

export const whatsappLink = (number: string, text?: string) =>
  `https://wa.me/${number.replace(/[^0-9]/g, '')}${text ? `?text=${encodeURIComponent(text)}` : ''}`;

export const instagramLink = (handle: string) =>
  handle.startsWith('http') ? handle : `https://instagram.com/${handle.replace(/^@/, '')}`;

/** The business's own map link, or a map search for its address. */
export const mapLink = (profile: PublicProfile['profile']) =>
  profile.mapUrl ??
  (profile.address
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(profile.address)}`
    : null);

/** A keyless Google Maps embed of the address. */
export const mapEmbed = (address: string) =>
  `https://maps.google.com/maps?q=${encodeURIComponent(address)}&z=15&output=embed`;
