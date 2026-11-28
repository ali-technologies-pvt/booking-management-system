import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarOff, Clock, Pencil, Plus, Users } from 'lucide-react';
import type { Staff } from '@platform/contracts';
import { minutesToClock } from '@platform/sdk';
import { Avatar, Badge, Button, Card, EmptyState, PageHeader, Skeleton } from '@platform/ui';
import { useSignedIn } from '../../app/session';
import { Dialog } from '../../components/dialog';
import { HoursEditor } from './hours-editor';
import { StaffForm } from './staff-form';
import { TimeOffForm } from './time-off-form';

type Panel = { kind: 'new' } | { kind: 'edit' | 'hours' | 'timeOff'; staff: Staff } | null;

const shortDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "Mon to Fri, 09:00 to 17:00" style summary of a weekly pattern. */
const summariseHours = (staff: Staff): string => {
  if (staff.workingHours.length === 0) return 'No working hours yet';
  const days = [...new Set(staff.workingHours.map((h) => h.weekday))].sort(
    (a, b) => ((a + 6) % 7) - ((b + 6) % 7),
  );
  const first = staff.workingHours[0];
  const sameEveryDay = staff.workingHours.every(
    (h) => h.startMin === first?.startMin && h.endMin === first.endMin,
  );
  const dayText = days.map((d) => shortDays[d]).join(', ');
  return sameEveryDay && first
    ? `${dayText} · ${minutesToClock(first.startMin)} to ${minutesToClock(first.endMin)}`
    : dayText;
};

const titles: Record<NonNullable<Panel>['kind'], string> = {
  new: 'New team member',
  edit: 'Edit team member',
  hours: 'Working hours',
  timeOff: 'Time off',
};

export const TeamPage = () => {
  const { api } = useSignedIn();
  const [panel, setPanel] = useState<Panel>(null);
  const staff = useQuery({ queryKey: ['staff'], queryFn: () => api.staff() });
  const close = () => setPanel(null);

  return (
    <>
      <PageHeader
        title="Team"
        subtitle="Who takes bookings and when they work."
        actions={
          <Button icon={<Plus className="size-4" />} onClick={() => setPanel({ kind: 'new' })}>
            Add team member
          </Button>
        }
      />

      {staff.isPending ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-36" />
          ))}
        </div>
      ) : (staff.data ?? []).length === 0 ? (
        <Card>
          <EmptyState
            icon={<Users />}
            title="No team members yet"
            body="Add yourself and anyone else who sees clients. Each person gets their own calendar."
            action={<Button onClick={() => setPanel({ kind: 'new' })}>Add a team member</Button>}
          />
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {(staff.data ?? []).map((member) => (
            <Card
              key={member.id}
              className={`flex flex-col gap-4 p-5 ${member.active ? '' : 'opacity-60'}`}
            >
              <div className="flex items-center gap-3">
                <Avatar name={member.displayName} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-ink">{member.displayName}</p>
                  <p className="truncate text-sm text-ink-muted">{member.title ?? 'Team member'}</p>
                </div>
                {!member.active ? <Badge>Not booking</Badge> : null}
              </div>
              <p className="flex items-center gap-2 text-sm text-ink-muted">
                <Clock className="size-3.5 shrink-0" /> {summariseHours(member)}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<Clock className="size-3.5" />}
                  onClick={() => setPanel({ kind: 'hours', staff: member })}
                >
                  Hours
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<CalendarOff className="size-3.5" />}
                  onClick={() => setPanel({ kind: 'timeOff', staff: member })}
                >
                  Time off
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Pencil className="size-3.5" />}
                  onClick={() => setPanel({ kind: 'edit', staff: member })}
                >
                  Edit
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={panel !== null} title={panel ? titles[panel.kind] : ''} onClose={close}>
        {panel?.kind === 'new' ? <StaffForm onDone={close} /> : null}
        {panel?.kind === 'edit' ? (
          <StaffForm key={panel.staff.id} staff={panel.staff} onDone={close} />
        ) : null}
        {panel?.kind === 'hours' ? (
          <HoursEditor key={panel.staff.id} staff={panel.staff} onDone={close} />
        ) : null}
        {panel?.kind === 'timeOff' ? (
          <TimeOffForm key={panel.staff.id} staff={panel.staff} onDone={close} />
        ) : null}
      </Dialog>
    </>
  );
};
