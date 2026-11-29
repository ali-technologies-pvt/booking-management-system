import { goToCheckout } from '../../lib/checkout';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import type { Hold, Slot } from '@platform/contracts';
import { ApiRequestError, formatMoney, todayIn, type BookingConfirmation } from '@platform/sdk';
import { EmptyState, Notice, Skeleton } from '@platform/ui';
import { useTenant } from '../../app/tenant-context';
import { formatDuration } from '../catalog/home-page';
import { manageLink, saveBooking } from '../../lib/saved-bookings';
import { Confirmation } from './confirmation';
import { Steps } from './steps';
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
        promoCode: values.promoCode,
      }),
    onSuccess: async (booking) => {
      saveBooking(tenant.slug, { id: booking.id, key: booking.linkKey });
      if (booking.payment) {
        // Card booking: go straight to the secure payment page. If it cannot open, the manage
        // page has a "Pay now" button, so the client is never stuck.
        try {
          goToCheckout(await api.payBooking(booking.id, booking.linkKey));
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
        service={service}
        staffName={staffName(step.hold.staffId)}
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

  const chosenStaff = staffId === ANYONE ? 'Anyone available' : staffName(staffId);

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex min-w-0 flex-col gap-8">
        <div>
          <Link
            to="/"
            className="mb-4 flex w-fit items-center gap-1 text-sm font-medium text-ink-muted hover:text-ink"
          >
            <ArrowLeft className="size-4" /> All treatments
          </Link>
          <Steps current={1} />
          <h1 className="mt-5 text-[2rem] leading-tight font-bold text-ink sm:text-[2.5rem]">
            {service.name}
          </h1>
          {service.description ? (
            <p className="mt-2 max-w-xl text-ink-muted">{service.description}</p>
          ) : null}
        </div>

        {team.length > 1 ? (
          <section className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold text-ink">Who would you like to see?</h2>
            <StaffPicker staff={team} value={staffId} onChange={setStaffId} />
          </section>
        ) : null}

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold text-ink">Pick a day</h2>
          <DateStrip value={date} onChange={setDate} />
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold text-ink">Pick a time</h2>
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

      <aside className="lg:sticky lg:top-24 lg:self-start">
        <div className="overflow-hidden rounded-[var(--radius-card)] bg-navy text-white">
          <div className="p-6">
            <p className="text-sm text-sky">Your booking</p>
            <p className="mt-1 font-display text-xl font-semibold">{service.name}</p>
            <dl className="mt-5 flex flex-col gap-3 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-white/65">Length</dt>
                <dd className="font-medium">{formatDuration(service.durationMin)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-white/65">With</dt>
                <dd className="truncate font-medium">{chosenStaff}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-white/65">Day</dt>
                <dd className="font-medium">{longDay(date)}</dd>
              </div>
            </dl>
          </div>
          <div className="flex items-end justify-between border-t border-white/12 bg-white/[0.04] px-6 py-4">
            <span className="text-sm text-white/65">Price</span>
            <span className="num text-2xl font-bold">
              {formatMoney(service.priceMinor, service.currency)}
            </span>
          </div>
        </div>
        <p className="mt-3 px-1 text-xs text-ink-faint">
          Tap a time to hold it for you while you add your details.
        </p>
      </aside>
    </div>
  );
};

const longDay = (date: string) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(new Date(`${date}T00:00:00Z`));
