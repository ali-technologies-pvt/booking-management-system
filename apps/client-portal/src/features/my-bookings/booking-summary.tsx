import type { AppointmentStatus, ClientBooking } from '@platform/contracts';
import { formatDay, formatMoney, formatTime } from '@platform/sdk';
import { Badge } from '@platform/ui';
import { useTenant } from '../../app/tenant-context';

const statusText: Record<
  AppointmentStatus,
  { label: string; tone: 'good' | 'warn' | 'bad' | 'neutral' | 'brand' }
> = {
  confirmed: { label: 'Confirmed', tone: 'good' },
  pending_payment: { label: 'Awaiting payment', tone: 'warn' },
  checked_in: { label: 'Checked in', tone: 'brand' },
  completed: { label: 'Completed', tone: 'neutral' },
  cancelled: { label: 'Cancelled', tone: 'bad' },
  no_show: { label: 'Missed', tone: 'bad' },
};

export const StatusBadge = ({ status }: { status: AppointmentStatus }) => (
  <Badge tone={statusText[status].tone}>{statusText[status].label}</Badge>
);

/** Treatment, person, time and price for one booking, in the business's own time zone. */
export const BookingSummary = ({ booking }: { booking: ClientBooking }) => {
  const { tenant } = useTenant();
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-sm">
      <dt className="text-ink-muted">Treatment</dt>
      <dd className="font-semibold text-ink">{booking.service.name}</dd>
      <dt className="text-ink-muted">With</dt>
      <dd className="font-semibold text-ink">{booking.staff.displayName}</dd>
      <dt className="text-ink-muted">When</dt>
      <dd className="font-semibold text-ink">
        {formatDay(booking.startsAt, tenant.timezone, tenant.country)},{' '}
        {formatTime(booking.startsAt, tenant.timezone, tenant.country)}
      </dd>
      <dt className="text-ink-muted">Price</dt>
      <dd className="font-semibold text-ink">
        {formatMoney(booking.priceMinor, booking.currency)}
        {booking.discountMinor > 0
          ? ` (${formatMoney(booking.discountMinor, booking.currency)} promo discount)`
          : ''}
        {booking.paymentMethod === 'pay_at_clinic' ? ', paid at the clinic' : ''}
        {booking.payment && booking.payment.dueMinor < booking.priceMinor
          ? ` (${formatMoney(booking.payment.dueMinor, booking.currency)} deposit online)`
          : ''}
      </dd>
    </dl>
  );
};
