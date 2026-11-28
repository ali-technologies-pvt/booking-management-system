import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { amountDueNow, type Hold, type Slot } from '@platform/contracts';
import { ApiRequestError, formatMoney, todayIn, type BookingConfirmation } from '@platform/sdk';
import { EmptyState, Notice, Skeleton } from '@platform/ui';
import { useTenant } from '../../app/tenant-context';
import { formatDuration } from '../catalog/home-page';
import { manageLink, saveBooking } from '../../lib/saved-bookings';
import { Confirmation } from './confirmation';
import { DetailsForm, type DetailsValues } from './details-form';
import { ANYONE, DateStrip, SlotGrid, StaffPicker } from './slot-picker';
import { useLiveSlots } from './use-live-slots';

type Step =
  | { name: 'pick' }
  | { name: 'details'; hold: Hold }
  | { name: 'done'; booking: BookingConfirmation };

/**
 * The booking flow on one page: who and when, then details, then the confirmation.
 * A slot is held on the server as soon as it is tapped, so nobody else can take it while
 * the client types.
 */
export const BookingPage = () => {
  const { serviceId = '' } = useParams();
  const { api, tenant } = useTenant();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  useLiveSlots();

  const services = useQuery({ queryKey: ['services'], queryFn: api.services });
  const staff = useQuery({ queryKey: ['staff'], queryFn: api.staff });

  const [staffId, setStaffId] = useState(ANYONE);
  const [date, setDate] = useState(() => todayIn(tenant.timezone));
  const [step, setStep] = useState<Step>({ name: 'pick' });
  const [pending, setPending] = useState<string | null>(null);

  const hold = useMutation({
    mutationFn: (slot: Slot) =>
      api.hold({ serviceId, staffId: slot.staffId, startsAt: slot.startsAt }),
    onMutate: (slot) => setPending(slot.startsAt),
    onSettled: () => setPending(null),
    onSuccess: (result) => setStep({ name: 'details', hold: result }),
    onError: () => queryClient.invalidateQueries({ queryKey: ['availability'] }),
  });

  const book = useMutation({
    mutationFn: ({ held, values }: { held: Hold; values: DetailsValues }) =>
      api.book({
        holdId: held.holdId,
        staffId: held.staffId,
        client: {
          name: values.name,
          email: values.email,
          phone: values.phone,
          marketingConsent: values.marketingConsent,
        },
        notes: values.notes.trim() || null,
        paymentMethod: values.paymentMethod,
      }),
    onSuccess: async (booking) => {
      saveBooking(tenant.slug, { id: booking.id, key: booking.linkKey });
      if (booking.payment) {
        // Card booking: go straight to the secure payment page. If it cannot open, the manage
        // page has a "Pay now" button, so the client is never stuck.
        try {
          const { url } = await api.payBooking(booking.id, booking.linkKey);
          window.location.assign(url);
          return;
        } catch {
          void navigate(manageLink(booking), { replace: true });
          return;
        }
      }
      setStep({ name: 'done', booking });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
  });

  const service = services.data?.find((s) => s.id === serviceId);
  if (services.isPending || staff.isPending) return <Skeleton className="h-64" />;
  if (!service) {
    return (
      <EmptyState
        title="Service not found"
        body="It may no longer be offered."
        action={<Link to="/">See all services</Link>}
      />
    );
  }
  if (step.name === 'done') return <Confirmation booking={step.booking} />;

  const team = (staff.data ?? []).filter((person) => service.staffIds.includes(person.id));
  const staffName = (id: string) =>
    team.find((person) => person.id === id)?.displayName ?? 'our team';

  if (step.name === 'details') {
    return (
      <DetailsForm
        hold={step.hold}
        serviceName={service.name}
        staffName={staffName(step.hold.staffId)}
        dueNowMinor={amountDueNow(service)}
        submitting={book.isPending}
        error={book.error}
        onBack={() => {
          void api.releaseHold(step.hold.holdId, step.hold.staffId).catch(() => undefined);
          book.reset();
          setStep({ name: 'pick' });
        }}
        onSubmit={(values) => book.mutate({ held: step.hold, values })}
      />
    );
  }

  const holdError = hold.error instanceof ApiRequestError ? hold.error.message : null;

  return (
    <div className="flex flex-col gap-6">
      <div className="animate-rise">
        <Link
          to="/"
          className="mb-3 flex w-fit items-center gap-1 text-sm font-medium text-ink-muted hover:text-ink"
        >
          <ArrowLeft className="size-4" /> All services
        </Link>
        <h1 className="text-2xl font-bold tracking-tight text-ink">{service.name}</h1>
        <p className="mt-1 text-ink-muted">
          {formatDuration(service.durationMin)} ·{' '}
          {formatMoney(service.priceMinor, service.currency)}
        </p>
      </div>

      {team.length > 1 ? (
        <section className="flex flex-col gap-3">
          <h2 className="font-semibold text-ink">Who would you like to see?</h2>
          <StaffPicker staff={team} value={staffId} onChange={setStaffId} />
        </section>
      ) : null}

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold text-ink">Pick a day</h2>
        <DateStrip value={date} onChange={setDate} />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold text-ink">Pick a time</h2>
        {holdError ? <Notice>{holdError}</Notice> : null}
        <SlotGrid
          serviceId={service.id}
          staffId={staffId}
          date={date}
          busySlot={pending}
          onPick={(slot) => hold.mutate(slot)}
        />
      </section>
    </div>
  );
};
