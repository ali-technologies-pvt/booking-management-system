import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarOff, Clock, KeyRound, Pencil, Plus, Users } from 'lucide-react';
import { can, type Staff } from '@platform/contracts';
import { minutesToClock } from '@platform/sdk';
import {
  Avatar,
  PhotoPicker,
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  PageHeader,
  Skeleton,
} from '@platform/ui';
import { useSignedIn } from '../../app/session';
import { useBranches } from '../../app/branches';
import { BranchTag } from '../../components/branch-switcher';
import { mediaUrl } from '../../lib/config';
import { HoursEditor } from './hours-editor';
import { StaffForm } from './staff-form';
import { TimeOffForm } from './time-off-form';
import { AddLoginForm, TeamLogins } from './team-logins';

type Panel =
  { kind: 'new' } | { kind: 'edit' | 'hours' | 'timeOff' | 'login'; staff: Staff } | null;

const shortDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** The working week as seven small columns: the filled part is when they work (06:00 to 24:00). */
const WeekStrip = ({ staff }: { staff: Staff }) => {
  const from = 6 * 60;
  const span = 24 * 60 - from;
  return (
    <div className="grid grid-cols-7 gap-1.5" aria-hidden>
      {DAYS.map((label, i) => {
        const weekday = (i + 1) % 7;
        const blocks = staff.workingHours.filter((h) => h.weekday === weekday);
        return (
          <div key={i} className="flex flex-col items-center gap-1">
            <div className="relative h-14 w-full overflow-hidden rounded-md bg-surface">
              {blocks.map((h) => (
                <span
                  key={h.startMin}
                  className="absolute inset-x-0 origin-top rounded-[3px] bg-brand animate-grow-y"
                  style={{
                    top: `${(Math.max(0, h.startMin - from) / span) * 100}%`,
                    height: `${((Math.min(24 * 60, h.endMin) - Math.max(from, h.startMin)) / span) * 100}%`,
                    animationDelay: `${i * 40}ms`,
                  }}
                />
              ))}
            </div>
            <span
              className={`text-[11px] font-semibold ${blocks.length ? 'text-ink' : 'text-ink-faint'}`}
            >
              {label}
            </span>
          </div>
        );
      })}
    </div>
  );
};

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
    ? `${dayText}, ${minutesToClock(first.startMin)} to ${minutesToClock(first.endMin)}`
    : dayText;
};

const titles: Record<NonNullable<Panel>['kind'], string> = {
  new: 'New team member',
  edit: 'Edit team member',
  hours: 'Working hours',
  timeOff: 'Time off',
  login: 'Give a login',
};

export const TeamPage = () => {
  const { api, session } = useSignedIn();
  const managesLogins = can(session.user.role, 'manageLogins');
  const canManage = can(session.user.role, 'manageStaff');
  const logins = useQuery({
    queryKey: ['team-logins'],
    queryFn: api.teamLogins,
    enabled: managesLogins,
  });
  const [panel, setPanel] = useState<Panel>(null);
  const { multi, nameOf } = useBranches();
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
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {(staff.data ?? []).map((member) => (
            <Card
              key={member.id}
              className={`flex flex-col gap-4 p-5 ${member.active ? '' : 'opacity-60'}`}
            >
              <div className="flex items-center gap-3">
                {canManage ? (
                  <StaffPhoto member={member} />
                ) : (
                  <Avatar
                    name={member.displayName}
                    src={member.photo ? mediaUrl(member.photo) : null}
                    size="lg"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-lg font-semibold text-ink">
                    {member.displayName}
                  </p>
                  <p className="truncate text-sm text-ink-muted">{member.title ?? 'Team member'}</p>
                  {multi ? <BranchTag name={nameOf(member.branchId)} className="mt-1" /> : null}
                </div>
                {!member.active ? <Badge>Not booking</Badge> : null}
              </div>
              <div className="rounded-xl bg-surface-muted p-3">
                <WeekStrip staff={member} />
                <p className="mt-2 text-xs text-ink-muted">{summariseHours(member)}</p>
              </div>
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
              {managesLogins
                ? (() => {
                    const login = logins.data?.find((l) => l.staffId === member.id);
                    return login ? (
                      <p className="flex items-center gap-2 border-t border-line pt-3 text-xs text-ink-muted">
                        <KeyRound className="size-3.5 text-brand" />
                        Signs in as {login.email}
                      </p>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setPanel({ kind: 'login', staff: member })}
                        className="flex items-center gap-2 border-t border-line pt-3 text-left text-xs font-semibold text-brand-ink hover:underline"
                      >
                        <KeyRound className="size-3.5" />
                        Give a login to see their own visits
                      </button>
                    );
                  })()
                : null}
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
        {panel?.kind === 'login' ? (
          <AddLoginForm
            key={panel.staff.id}
            staff={staff.data ?? []}
            logins={logins.data ?? []}
            forStaff={panel.staff}
            onDone={close}
          />
        ) : null}
        {panel?.kind === 'timeOff' ? (
          <TimeOffForm key={panel.staff.id} staff={panel.staff} onDone={close} />
        ) : null}
      </Dialog>

      {managesLogins && staff.data ? <TeamLogins staff={staff.data} /> : null}
    </>
  );
};

/** A team member's photo with a camera button. Clients see it as soon as it is saved. */
const StaffPhoto = ({ member }: { member: Staff }) => {
  const { api } = useSignedIn();
  const queryClient = useQueryClient();
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['staff'] });
    void queryClient.invalidateQueries({ queryKey: ['me'] });
  };
  return (
    <PhotoPicker
      bare
      size="lg"
      name={member.displayName}
      src={member.photo ? mediaUrl(member.photo) : null}
      label={`Change ${member.displayName}'s photo`}
      onPick={async (file) => {
        await api.uploadStaffPhoto(member.id, file);
        refresh();
      }}
    />
  );
};
