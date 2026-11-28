import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, LogIn, UserX, X } from 'lucide-react';
import {
  allowedStatusChanges,
  type Appointment,
  type AppointmentStatus,
} from '@platform/contracts';
import { formatMoney, formatTime } from '@platform/sdk';
import { Avatar, Badge, Button } from '@platform/ui';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';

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
}: {
  appointment: Appointment;
  highlight?: boolean;
}) => {
  const business = useBusiness();
  const { api } = useSignedIn();
  const queryClient = useQueryClient();
  const change = useMutation({
    mutationFn: (status: AppointmentStatus) => api.setStatus(appointment.id, status),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['appointments'] }),
  });
  const next = actions.filter((a) => allowedStatusChanges[appointment.status].includes(a.status));
  const status = statusLabel[appointment.status];
  const faded = appointment.status === 'cancelled' || appointment.status === 'no_show';

  return (
    <li
      className={`flex flex-wrap items-center gap-4 rounded-2xl p-4 transition ${
        highlight ? 'bg-brand-soft ring-1 ring-brand/40' : 'hover:bg-surface-muted'
      } ${faded ? 'opacity-60' : ''}`}
    >
      <div className="w-20 shrink-0">
        <p className="text-lg font-bold text-ink">
          {formatTime(appointment.startsAt, business.timezone, business.country)}
        </p>
        <p className="text-xs text-ink-faint">
          to {formatTime(appointment.endsAt, business.timezone, business.country)}
        </p>
      </div>
      <Avatar name={appointment.client.name} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold text-ink">{appointment.client.name}</p>
        <p className="truncate text-sm text-ink-muted">
          {appointment.service.name} · {appointment.staff.displayName} ·{' '}
          {formatMoney(appointment.priceMinor, appointment.currency)}
        </p>
        {appointment.notes ? (
          <p className="mt-1 truncate text-sm italic text-ink-faint">“{appointment.notes}”</p>
        ) : null}
      </div>
      <Badge tone={status.tone}>{status.label}</Badge>
      {next.length > 0 ? (
        <div className="flex gap-1">
          {next.map(({ status: target, label, icon: Icon, variant }) => (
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
          ))}
        </div>
      ) : null}
    </li>
  );
};
