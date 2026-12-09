import { goToCheckout } from '../../lib/checkout';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router';
import {
  ArrowLeft,
  CalendarClock,
  CalendarX2,
  Check,
  CreditCard,
  FileSignature,
  Info,
} from 'lucide-react';
import type { ClientBooking, Slot } from '@platform/contracts';
import { ApiRequestError, formatDay, formatMoney, formatTime, todayIn } from '@platform/sdk';
import { Button, Card, Dialog, EmptyState, Notice, Skeleton } from '@platform/ui';
import { AddToCalendar } from '../booking/add-to-calendar';
import { useTenant } from '../../app/tenant-context';
import { saveBooking } from '../../lib/saved-bookings';
import { DateStrip, SlotGrid } from '../booking/slot-picker';
import { BookingSummary, StatusBadge } from './booking-summary';
import { BookingFormsSection } from './booking-forms';

/** Pick another time with the same person. Only free times are shown. */
const RescheduleDialog = ({
  booking,
  open,
  onClose,
  onMoved,
}: {
  booking: ClientBooking;
  open: boolean;
  onClose: () => void;
  onMoved: (next: ClientBooking) => void;
}) => {
  const { api, tenant } = useTenant();
  const [date, setDate] = useState(() => todayIn(tenant.timezone));
  const move = useMutation({
    mutationFn: (slot: Slot) => api.rescheduleBooking(booking.id, booking.linkKey, slot.startsAt),
    onSuccess: onMoved,
  });

  return (
    <Dialog open={open} title="Choose a new time" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <p className="text-ink-muted">
          {booking.service.name} with {booking.staff.displayName}
        </p>
        {move.error instanceof ApiRequestError ? <Notice>{move.error.message}</Notice> : null}
        <DateStrip value={date} onChange={setDate} />
        <SlotGrid
          serviceId={booking.service.id}
          staffId={booking.staff.id}
          date={date}
          busySlot={move.isPending ? (move.variables?.startsAt ?? null) : null}
          onPick={(slot) => move.mutate(slot)}
        />
      </div>
    </Dialog>
  );
};

/** One booking, opened from its private link: see it, move it, or cancel it. */
export const ManageBookingPage = () => {
  const { id = '', key = '' } = useParams();
  const { api, tenant, branch, branches, pickBranch } = useTenant();
  const queryClient = useQueryClient();
  const [moving, setMoving] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // Read once per visit; the page does not need a ticking clock.
  const [nowMs] = useState(() => Date.now());

  const [params] = useSearchParams();
  const justPaid = params.get('paid') === '1';
  const paymentFailed = params.get('payment') === 'failed';

  const query = useQuery({
    queryKey: ['my-booking', id],
    queryFn: () => api.myBooking(id, key),
    // Right after paying, the gateway may tell us a moment later. Keep checking until it has.
    refetchInterval: (q) => (justPaid && q.state.data?.status === 'pending_payment' ? 2000 : false),
    retry: (count, error) =>
      !(error instanceof ApiRequestError && error.status === 404) && count < 1,
  });
  const booking = query.data;

  // Show times in the clock of the location this visit is at, and move it within that location.
  const visitBranch = booking?.branch?.id;
  useEffect(() => {
    if (
      visitBranch &&
      branch &&
      visitBranch !== branch.id &&
      branches.some((b) => b.id === visitBranch)
    )
      pickBranch(visitBranch);
  }, [visitBranch, branch, branches, pickBranch]);

  // Opening the link on a new device adds the booking to that device's My bookings.
  useEffect(() => {
    if (booking) saveBooking(tenant.slug, { id: booking.id, key: booking.linkKey });
  }, [booking, tenant.slug]);

  const update = (next: ClientBooking, message: string) => {
    queryClient.setQueryData(['my-booking', id], next);
    void queryClient.invalidateQueries({ queryKey: ['availability'] });
    setMoving(false);
    setConfirmingCancel(false);
    setNotice(message);
  };

  const pay = useMutation({
    mutationFn: () => api.payBooking(id, key),
    onSuccess: goToCheckout,
  });

  const cancel = useMutation({
    mutationFn: () => api.cancelBooking(id, key),
    onSuccess: (next) => update(next, 'Your booking has been cancelled.'),
  });

  if (query.isPending) return <Skeleton className="h-64" />;
  if (!booking) {
    return (
      <EmptyState
        icon={<CalendarX2 className="size-5" />}
        title="We could not open this booking"
        body={
          query.error instanceof ApiRequestError && query.error.status === 404
            ? 'This link is not valid any more. Please use the link in your latest message.'
            : 'Please check your connection and try again.'
        }
        action={
          <Link to="/bookings" className="font-medium text-brand-ink">
            Go to My bookings
          </Link>
        }
      />
    );
  }

  const until = formatDay(booking.changeableUntil, tenant.timezone, tenant.country);
  const untilTime = formatTime(booking.changeableUntil, tenant.timezone, tenant.country);
  const past = Date.parse(booking.endsAt) < nowMs;

  return (
    <div className="animate-rise">
      <Link
        to="/bookings"
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" /> My bookings
      </Link>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-ink">Your booking</h1>
        <StatusBadge status={booking.status} />
      </div>

      {notice ? (
        <div className="mb-4">
          <Notice tone="good">
            <span className="flex items-center gap-2">
              <Check className="size-4" /> {notice}
            </span>
          </Notice>
        </div>
      ) : null}
      {cancel.error instanceof ApiRequestError && !confirmingCancel ? (
        <div className="mb-4">
          <Notice>{cancel.error.message}</Notice>
        </div>
      ) : null}

      {booking.status === 'pending_payment' && booking.payment ? (
        <div className="mb-4">
          {justPaid ? (
            <Notice tone="good">
              Thank you! We are confirming your payment. This page updates by itself.
            </Notice>
          ) : (
            <Card className="flex flex-col gap-3 p-5">
              <p className="font-semibold text-ink">
                Pay {formatMoney(booking.payment.dueMinor, booking.currency)} to confirm your
                booking
              </p>
              <p className="text-sm text-ink-muted">
                Your time is kept for a short while. Payment is on a secure page and we never see
                your card details.
              </p>
              {paymentFailed && !pay.isPending ? (
                <Notice>The payment did not go through. You can try again.</Notice>
              ) : null}
              {pay.error instanceof ApiRequestError ? <Notice>{pay.error.message}</Notice> : null}
              <Button
                icon={<CreditCard className="size-4" />}
                loading={pay.isPending}
                onClick={() => pay.mutate()}
              >
                Pay now
              </Button>
            </Card>
          )}
        </div>
      ) : null}

      <Card className="p-6">
        <BookingSummary booking={booking} />
        {booking.payment?.paid ? (
          <p className="mt-4 flex items-center gap-2 text-sm font-medium text-good">
            <Check className="size-4" /> Paid online:{' '}
            {formatMoney(booking.payment.dueMinor, booking.currency)}
          </p>
        ) : null}
      </Card>

      {booking.forms.required > booking.forms.done && !past ? (
        <a
          href="#forms"
          className="mt-4 flex items-center gap-3 rounded-[var(--radius-card)] bg-brand p-4 text-on-brand transition hover:bg-brand-strong"
        >
          <FileSignature className="size-5 shrink-0" />
          <span className="min-w-0 flex-1 text-sm font-semibold">
            {booking.forms.required - booking.forms.done === 1
              ? 'One form to complete before your visit'
              : `${booking.forms.required - booking.forms.done} forms to complete before your visit`}
          </span>
          <span className="text-sm font-bold underline underline-offset-4">Start</span>
        </a>
      ) : null}

      <BookingFormsSection booking={booking} />

      {booking.status === 'confirmed' || booking.status === 'pending_payment' ? (
        <div className="mt-4">
          <AddToCalendar booking={booking} />
        </div>
      ) : null}

      {booking.canChange ? (
        <>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button icon={<CalendarClock className="size-4" />} onClick={() => setMoving(true)}>
              Change time
            </Button>
            <Button variant="secondary" onClick={() => setConfirmingCancel(true)}>
              Cancel booking
            </Button>
          </div>
          <p className="mt-3 flex items-start gap-2 text-sm text-ink-faint">
            <Info className="mt-0.5 size-4 shrink-0" />
            You can change or cancel until {until}, {untilTime}.
          </p>
        </>
      ) : booking.status === 'confirmed' || booking.status === 'pending_payment' ? (
        <div className="mt-4">
          <Notice tone="warn">
            {past
              ? 'This visit has passed.'
              : `Changes online closed on ${until}, ${untilTime}. To change it now, please call ${tenant.name}.`}
          </Notice>
        </div>
      ) : null}

      <RescheduleDialog
        booking={booking}
        open={moving}
        onClose={() => setMoving(false)}
        onMoved={(next) => update(next, 'Done! Your booking has moved to the new time.')}
      />

      <Dialog
        open={confirmingCancel}
        title="Cancel this booking?"
        onClose={() => setConfirmingCancel(false)}
      >
        <div className="flex flex-col gap-4">
          <p className="text-ink-muted">
            {booking.service.name} on {formatDay(booking.startsAt, tenant.timezone, tenant.country)}
            , {formatTime(booking.startsAt, tenant.timezone, tenant.country)}. The time will be
            given to someone else.
            {booking.payment?.paid
              ? ` You paid online, and ${tenant.name} will handle your refund.`
              : ''}
          </p>
          {cancel.error instanceof ApiRequestError ? <Notice>{cancel.error.message}</Notice> : null}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmingCancel(false)}>
              Keep it
            </Button>
            <Button variant="danger" loading={cancel.isPending} onClick={() => cancel.mutate()}>
              Yes, cancel
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
};
