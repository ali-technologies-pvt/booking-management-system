import { useBranches } from '../../app/branches';
import { BranchTag } from '../../components/branch-switcher';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, LogIn, UserX, X } from 'lucide-react';
import {
  allowedStatusChanges,
  can,
  type Appointment,
  type FormsSummary,
  type AppointmentStatus,
} from '@platform/contracts';
import { formatMoney, formatTime } from '@platform/sdk';
import { Avatar, Badge, Button } from '@platform/ui';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';
import { FormsPill } from '../forms/form-link';

export const statusLabel: Record<
  AppointmentStatus,
  { label: string; tone: 'neutral' | 'brand' | 'good' | 'warn' | 'bad' }
> = {
  pending_payment: { label: 'Awaiting payment', tone: 'warn' },
  confirmed: { label: 'Confirmed', tone: 'brand' },
  checked_in: { label: 'Checked in', tone: 'good' },
  completed: { label: 'Completed', tone: 'neutral' },
  cancelled: { label: 'Cancelled', tone: 'bad' },
  no_show: { label: 'No-show', tone: 'bad' },
};

const actions: {
  status: AppointmentStatus;
  label: string;
  icon: typeof Check;
  variant: 'primary' | 'secondary' | 'ghost';
}[] = [
  { status: 'checked_in', label: 'Check in', icon: LogIn, variant: 'primary' },
  { status: 'completed', label: 'Done', icon: Check, variant: 'primary' },
  { status: 'confirmed', label: 'Confirm', icon: Check, variant: 'primary' },
  { status: 'no_show', label: 'No-show', icon: UserX, variant: 'ghost' },
  { status: 'cancelled', label: 'Cancel', icon: X, variant: 'ghost' },
];

/** One booking with only the next steps that make sense for it. */
export const AppointmentRow = ({
  appointment,
  highlight = false,
  forms,
}: {
  appointment: Appointment;
  highlight?: boolean;
  /** Consent and medical forms for this visit, when known. */
  forms?: FormsSummary;
}) => {
  const branches = useBranches();
  const business = useBusiness();
  const { api, session } = useSignedIn();
  const queryClient = useQueryClient();
  // Practitioners run their own visits: check in, done, no-show. Reception does the rest.
  const runsDesk = can(session.user.role, 'manageBookings');
  const change = useMutation({
    mutationFn: (status: AppointmentStatus) => api.setStatus(appointment.id, status),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['appointments'] }),
  });
  const next = actions.filter(
    (a) =>
      allowedStatusChanges[appointment.status].includes(a.status) &&
      (runsDesk || a.status === 'checked_in' || a.status === 'completed' || a.status === 'no_show'),
  );
  const status = statusLabel[appointment.status];
  const faded = appointment.status === 'cancelled' || appointment.status === 'no_show';

  return (
    <li
      className={`relative flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl px-3 py-3 transition-colors ${
        highlight ? 'bg-brand-soft' : 'hover:bg-surface-muted'
      } ${faded ? 'opacity-55' : ''}`}
    >
      {highlight ? (
        <span aria-hidden className="absolute inset-y-3 left-0 w-1 rounded-full bg-brand" />
      ) : null}
      <div className="w-16 shrink-0">
        <p className="num text-lg leading-tight font-bold text-ink">
          {formatTime(appointment.startsAt, business.timezone, business.country)}
        </p>
        <p className="num text-xs text-ink-faint">
          {formatTime(appointment.endsAt, business.timezone, business.country)}
        </p>
      </div>
      <Avatar name={appointment.client.name} />
      <div className="min-w-0 flex-1 basis-48">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
          <p className="truncate font-semibold text-ink">{appointment.client.name}</p>
          <Badge tone={status.tone}>{status.label}</Badge>
          <FormsPill status={forms} />
          {branches.multi && !branches.current ? (
            <BranchTag name={appointment.branch?.name ?? null} />
          ) : null}
        </div>
        <p className="mt-0.5 flex flex-wrap gap-x-3 text-sm text-ink-muted">
          <span>
            {appointment.service.name}
            {appointment.service.packageName ? `, ${appointment.service.packageName}` : null}
          </span>
          <span className="text-ink-faint">with {appointment.staff.displayName}</span>
          <span className="num font-semibold text-ink">
            {formatMoney(appointment.priceMinor, appointment.currency)}
          </span>
        </p>
        {appointment.notes ? (
          <p className="mt-1 truncate text-sm italic text-ink-faint">“{appointment.notes}”</p>
        ) : null}
      </div>
      {next.length > 0 ? (
        <div className="ml-auto flex gap-1">
          {next.map(({ status: target, label, icon: Icon, variant }) =>
            variant === 'ghost' ? (
              <Button
                key={target}
                size="sm"
                variant="ghost"
                className="w-8 px-0"
                title={label}
                aria-label={label}
                loading={change.isPending && change.variables === target}
                disabled={change.isPending}
                onClick={() => change.mutate(target)}
                icon={<Icon className="size-4" />}
              />
            ) : (
              <Button
                key={target}
                size="sm"
                variant={variant}
                loading={change.isPending && change.variables === target}
                disabled={change.isPending}
                onClick={() => change.mutate(target)}
                icon={<Icon className="size-3.5" />}
              >
                {label}
              </Button>
            ),
          )}
        </div>
      ) : null}
    </li>
  );
};
