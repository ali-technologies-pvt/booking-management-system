import type { Service, Staff } from '@platform/contracts';
import type { BookingRules, SlotRequest } from '@platform/realtime';
import { localDateAt } from '@platform/scheduling';
import type { Env } from '../../env';

/** The CalendarDO that owns one staff member's calendar. One name, one object, worldwide. */
export const calendarFor = (env: Env, tenantId: string, staffId: string) =>
  env.CALENDAR.get(env.CALENDAR.idFromName(`${tenantId}:${staffId}`));

/** Bundles everything the calendar needs to judge one start time. */
export const buildSlotRequest = (input: {
  tenantId: string;
  service: Service;
  staff: Staff;
  startsAt: number;
  timeZone: string;
  minNoticeMin: number;
}): SlotRequest => {
  const rules: BookingRules = {
    date: localDateAt(input.startsAt, input.timeZone),
    timeZone: input.timeZone,
    weeklyHours: input.staff.workingHours,
    service: {
      durationMin: input.service.durationMin,
      bufferBeforeMin: input.service.bufferBeforeMin,
      bufferAfterMin: input.service.bufferAfterMin,
    },
    minNoticeMin: input.minNoticeMin,
  };
  return {
    tenantId: input.tenantId,
    staffId: input.staff.id,
    serviceId: input.service.id,
    startsAt: input.startsAt,
    rules,
  };
};
