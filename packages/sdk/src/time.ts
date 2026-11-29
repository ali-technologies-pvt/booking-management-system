import type { Country } from '@platform/contracts';

const localeByCountry: Record<Country, string> = { US: 'en-US', GB: 'en-GB', PK: 'en-GB' };

/** "11:00 AM" (US, PK) or "11:00" (UK), always in the business's own timezone. */
export const formatTime = (iso: string, timeZone: string, country: Country): string =>
  new Intl.DateTimeFormat(localeByCountry[country], {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
    hour12: country !== 'GB',
  }).format(new Date(iso));

/** "Tuesday, 1 December" style, localised per country. */
export const formatDay = (iso: string, timeZone: string, country: Country): string =>
  new Intl.DateTimeFormat(localeByCountry[country], {
    timeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date(iso));

/** A calendar day (YYYY-MM-DD) as "31 Oct" (UK, PK) or "Oct 31" (US). */
export const formatShortDate = (date: string, country: Country): string =>
  new Intl.DateTimeFormat(localeByCountry[country], {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  }).format(new Date(`${date}T00:00:00Z`));

/** Today's date (YYYY-MM-DD) as the clock on the clinic's wall shows it. */
export const todayIn = (timeZone: string, now = new Date()): string =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);

export const addDaysTo = (date: string, days: number): string => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + days)).toISOString().slice(0, 10);
};

/** Minutes after midnight to "09:30". */
export const minutesToClock = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** "09:30" to minutes after midnight. */
export const clockToMinutes = (clock: string): number => {
  const [h, m] = clock.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

/** A friendly greeting for the Business Portal header. */
export const greeting = (timeZone: string, now = new Date()): string => {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', { timeZone, hour: 'numeric', hour12: false }).format(now),
  );
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
};
