import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import type { Staff, WorkingHours } from '@platform/contracts';
import { ApiRequestError, clockToMinutes, minutesToClock } from '@platform/sdk';
import { Button, Input, Notice } from '@platform/ui';
import { useSignedIn } from '../../app/session';

/** Monday first, the way most people read a week. Values follow Date#getDay. */
const weekdays = [
  { day: 1, label: 'Monday' },
  { day: 2, label: 'Tuesday' },
  { day: 3, label: 'Wednesday' },
  { day: 4, label: 'Thursday' },
  { day: 5, label: 'Friday' },
  { day: 6, label: 'Saturday' },
  { day: 0, label: 'Sunday' },
];

interface Block {
  start: string;
  end: string;
}

const toBlocks = (hours: WorkingHours[]): Record<number, Block[]> => {
  const result: Record<number, Block[]> = {};
  for (const h of [...hours].sort((a, b) => a.startMin - b.startMin)) {
    (result[h.weekday] ??= []).push({
      start: minutesToClock(h.startMin),
      end: minutesToClock(h.endMin),
    });
  }
  return result;
};

/**
 * One row per weekday. A day can have two blocks so a lunch break is easy to show
 * (for example 10:00 to 13:00 and 14:00 to 19:00).
 */
export const HoursEditor = ({ staff, onDone }: { staff: Staff; onDone: () => void }) => {
  const { api } = useSignedIn();
  const queryClient = useQueryClient();
  const [blocks, setBlocks] = useState(() => toBlocks(staff.workingHours));
  const [localError, setLocalError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (hours: WorkingHours[]) => api.setHours(staff.id, hours),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['staff'] });
      onDone();
    },
  });

  const update = (day: number, next: Block[]) => setBlocks({ ...blocks, [day]: next });

  const submit = () => {
    const hours: WorkingHours[] = [];
    for (const { day, label } of weekdays) {
      for (const block of blocks[day] ?? []) {
        const startMin = clockToMinutes(block.start);
        const endMin = clockToMinutes(block.end);
        if (endMin <= startMin)
          return setLocalError(`${label}: the end time must be after the start time`);
        hours.push({ weekday: day, startMin, endMin });
      }
    }
    setLocalError(null);
    save.mutate(hours);
  };

  return (
    <div className="flex flex-col gap-4">
      {localError ? <Notice>{localError}</Notice> : null}
      {save.error instanceof ApiRequestError ? <Notice>{save.error.message}</Notice> : null}
      <ul className="flex flex-col divide-y divide-line/70">
        {weekdays.map(({ day, label }) => {
          const dayBlocks = blocks[day] ?? [];
          const working = dayBlocks.length > 0;
          return (
            <li key={day} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start">
              <label className="flex w-36 shrink-0 items-center gap-3 pt-2 text-sm font-medium text-ink">
                <input
                  type="checkbox"
                  className="size-4 accent-brand"
                  checked={working}
                  onChange={(e) =>
                    update(day, e.target.checked ? [{ start: '09:00', end: '17:00' }] : [])
                  }
                />
                {label}
              </label>
              {working ? (
                <div className="flex flex-1 flex-col gap-2">
                  {dayBlocks.map((block, index) => (
                    <div key={index} className="flex items-center gap-2">
                      <Input
                        type="time"
                        aria-label={`${label} start`}
                        value={block.start}
                        onChange={(e) =>
                          update(
                            day,
                            dayBlocks.map((b, i) =>
                              i === index ? { ...b, start: e.target.value } : b,
                            ),
                          )
                        }
                      />
                      <span className="text-ink-faint">to</span>
                      <Input
                        type="time"
                        aria-label={`${label} end`}
                        value={block.end}
                        onChange={(e) =>
                          update(
                            day,
                            dayBlocks.map((b, i) =>
                              i === index ? { ...b, end: e.target.value } : b,
                            ),
                          )
                        }
                      />
                      {index > 0 ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label="Remove block"
                          icon={<Trash2 className="size-3.5" />}
                          onClick={() =>
                            update(
                              day,
                              dayBlocks.filter((_, i) => i !== index),
                            )
                          }
                        />
                      ) : dayBlocks.length < 2 ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label="Add a second block"
                          title="Add a break"
                          icon={<Plus className="size-3.5" />}
                          onClick={() =>
                            update(day, [...dayBlocks, { start: block.end, end: '19:00' }])
                          }
                        />
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="pt-2 text-sm text-ink-faint">Day off</p>
              )}
            </li>
          );
        })}
      </ul>
      <Button size="lg" loading={save.isPending} onClick={submit}>
        Save hours
      </Button>
    </div>
  );
};
