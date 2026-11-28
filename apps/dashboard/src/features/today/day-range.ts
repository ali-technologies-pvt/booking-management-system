import { addDays, localToUtc } from '@platform/scheduling';

/** [from, to) covering one local day in the business's timezone, ready for the appointments API. */
export const dayRange = (date: string, timeZone: string) => ({
  from: new Date(localToUtc(date, 0, timeZone)).toISOString(),
  to: new Date(localToUtc(addDays(date, 1), 0, timeZone)).toISOString(),
});
