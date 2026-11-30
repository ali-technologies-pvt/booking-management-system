import { goToCheckout } from '../../lib/checkout';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { ArrowLeft, ArrowRight, Sparkles, Zap } from 'lucide-react';
import { asBooked, type Hold, type Slot } from '@platform/contracts';
import {
  ApiRequestError,
  formatMoney,
  formatTime,
  todayIn,
  type BookingConfirmation,
} from '@platform/sdk';
import { Button, EmptyState, Notice, Skeleton } from '@platform/ui';
import { useTenant } from '../../app/tenant-context';
import { formatDuration } from '../catalog/format';
import { PackageCards } from '../catalog/package-cards';
import { manageLink, saveBooking } from '../../lib/saved-bookings';
import { Confirmation } from './confirmation';
import { Steps } from './steps';
import { DetailsForm, type DetailsValues } from './details-form';
import { ANYONE, DateStrip, SlotGrid, StaffPicker, nextFreeLabel } from './slot-picker';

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

  const services = useQuery({ queryKey: ['services'], queryFn: api.services });
  const staff = useQuery({ queryKey: ['staff'], queryFn: api.staff });

  const [params, setParams] = useSearchParams();
  // "Book with" links from the team section open with that person already chosen.
  const [staffId, setStaffId] = useState(() => params.get('staff') ?? ANYONE);
  // The day the client tapped, or null to follow the first day that has a free time.
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const [step, setStep] = useState<Step>({ name: 'pick' });
  const [pending, setPending] = useState<string | null>(null);

  const service = services.data?.find((s) => s.id === serviceId);
  const activePackages = service?.packages.filter((p) => p.active) ?? [];
  const chosenPackage =
    activePackages.find((p) => p.id === params.get('package')) ??
    (activePackages.length === 1 ? activePackages[0] : undefined);
  const packageId = chosenPackage?.id;
  const priced = service ? asBooked(service, packageId) !== null : false;

  // Free times per day, so the strip can mark days and we can jump to the next free time.
  const days = useQuery({
    queryKey: ['availability', 'days', serviceId, packageId ?? '', staffId],
    queryFn: () =>
      api.availabilityDays(serviceId, staffId === ANYONE ? undefined : staffId, packageId),
    enabled: priced,
  });
  const freeByDay = days.data ? new Map(days.data.days.map((d) => [d.date, d.free])) : undefined;
  const nextFree = days.data?.nextFree;

  const today = todayIn(tenant.timezone);
  const date =
    pickedDate ??
    ((freeByDay?.get(today) ?? 0) === 0 && days.data?.nextFree ? days.data.nextFree.date : today);
  const pickDay = (day: string) => setPickedDate(day);
  const choosePackage = (id: string) => {
    setParams({ package: id }, { replace: true });
    hold.reset();
  };

  const hold = useMutation({
    mutationFn: (slot: Pick<Slot, 'staffId' | 'startsAt'>) =>
      api.hold({ serviceId, packageId, staffId: slot.staffId, startsAt: slot.startsAt }),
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
        packageId: packageId ?? null,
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
  // Without a chosen package the service cannot be priced yet; show it at its starting price.
  const booked = asBooked(service, packageId)?.service;
  const shown = booked ?? service;

  const team = (staff.data ?? []).filter((person) => service.staffIds.includes(person.id));
  const staffName = (id: string) =>
    team.find((person) => person.id === id)?.displayName ?? 'our team';

  if (step.name === 'details') {
    return (
      <DetailsForm
        hold={step.hold}
        service={shown}
        packageId={packageId}
        packageName={chosenPackage?.name}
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
  const priceMinor = booked
    ? shown.priceMinor
    : Math.min(...activePackages.map((p) => p.priceMinor));
  const nextLabel = nextFree
    ? nextFreeLabel(nextFree.startsAt, tenant.timezone, tenant.country)
    : null;
  const bookNext = () =>
    nextFree ? hold.mutate({ staffId: nextFree.staffId, startsAt: nextFree.startsAt }) : undefined;

  return (
    <div className="grid gap-8 pb-28 lg:grid-cols-[minmax(0,1fr)_300px] lg:pb-0 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex min-w-0 flex-col gap-8">
        <div>
          <Link
            to={`/services/${service.id}`}
            className="mb-4 flex w-fit items-center gap-1 text-sm font-medium text-ink-muted hover:text-ink"
          >
            <ArrowLeft className="size-4" /> About this treatment
          </Link>
          <Steps current={1} />
          <h1 className="mt-5 text-[2rem] leading-tight font-bold text-ink sm:text-[2.5rem]">
            {service.name}
          </h1>
          {service.description ? (
            <p className="mt-2 max-w-xl text-ink-muted">{service.description}</p>
          ) : null}
        </div>

        {activePackages.length > 1 ? (
          <section className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold text-ink">Choose your package</h2>
            <PackageCards service={service} value={packageId ?? null} onChange={choosePackage} />
          </section>
        ) : null}

        {team.length > 1 ? (
          <section className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold text-ink">Who would you like to see?</h2>
            <StaffPicker
              staff={team}
              value={staffId}
              onChange={(id) => {
                setStaffId(id);
                setPickedDate(null);
              }}
            />
          </section>
        ) : null}

        {nextFree && nextLabel ? (
          <button
            type="button"
            onClick={bookNext}
            disabled={pending !== null}
            className="group flex items-center gap-4 rounded-[var(--radius-card)] bg-navy p-4 text-left text-white transition hover:bg-navy-deep disabled:opacity-70 sm:p-5"
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-sky text-navy">
              <Zap className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm text-sky">Next free time</span>
              <span className="block truncate font-display text-lg font-semibold">{nextLabel}</span>
              {staffId === ANYONE && team.length > 1 ? (
                <span className="block truncate text-sm text-white/70">
                  With {staffName(nextFree.staffId)}
                </span>
              ) : null}
            </span>
            <span className="hidden items-center gap-1.5 rounded-full bg-white px-4 py-2 text-sm font-semibold text-navy transition group-hover:gap-2.5 sm:flex">
              Book it <ArrowRight className="size-4" />
            </span>
            <ArrowRight className="size-5 text-sky sm:hidden" />
          </button>
        ) : null}

        <section className="flex flex-col gap-3">
          <div className="flex items-end justify-between gap-3">
            <h2 className="text-lg font-semibold text-ink">Pick a day</h2>
            {freeByDay ? (
              <p className="flex items-center gap-3 text-xs text-ink-faint">
                <span className="flex items-center gap-1.5">
                  <span className="h-1.5 w-5 rounded-full bg-brand" /> Plenty
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-1.5 w-3 rounded-full bg-slate" /> A few left
                </span>
              </p>
            ) : null}
          </div>
          <DateStrip value={date} onChange={pickDay} freeByDay={freeByDay} />
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold text-ink">Pick a time</h2>
          {holdError ? <Notice>{holdError}</Notice> : null}
          {!booked ? (
            <p className="rounded-[var(--radius-card)] border-2 border-dashed border-line px-5 py-8 text-center text-ink-muted">
              Choose a package above to see free times.
            </p>
          ) : (
            <SlotGrid
              serviceId={service.id}
              packageId={packageId}
              staffId={staffId}
              date={date}
              busySlot={pending}
              onPick={(slot) => hold.mutate(slot)}
              nextFree={days.isSuccess ? nextFree : undefined}
              onJump={pickDay}
            />
          )}
        </section>
      </div>

      <aside className="hidden lg:sticky lg:top-24 lg:block lg:self-start">
        <div className="overflow-hidden rounded-[var(--radius-card)] bg-navy text-white">
          <div className="p-6">
            <p className="text-sm text-sky">Your booking</p>
            <p className="mt-1 font-display text-xl font-semibold">{service.name}</p>
            {chosenPackage ? <p className="text-sm text-white/75">{chosenPackage.name}</p> : null}
            <dl className="mt-5 flex flex-col gap-3 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-white/65">Length</dt>
                <dd className="font-medium">
                  {booked ? formatDuration(shown.durationMin) : 'Depends on package'}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="shrink-0 text-white/65">With</dt>
                <dd className="truncate font-medium">{chosenStaff}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-white/65">Day</dt>
                <dd className="font-medium">{longDay(date)}</dd>
              </div>
            </dl>
          </div>
          <div className="flex items-end justify-between border-t border-white/12 bg-white/[0.04] px-6 py-4">
            <span className="text-sm text-white/65">{booked ? 'Price' : 'From'}</span>
            <span className="num text-2xl font-bold">
              {formatMoney(priceMinor, service.currency)}
            </span>
          </div>
        </div>
        <p className="mt-3 flex gap-2 px-1 text-xs text-ink-faint">
          <Sparkles className="size-3.5 shrink-0 text-brand" />
          Tap a time and we hold it for you for 10 minutes while you add your details.
        </p>
      </aside>

      {/* On phones the summary rides along the bottom, with the fastest way to book. It is
          portalled to the body so the page's entrance animation cannot pin it in place. */}
      {createPortal(
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden">
          <div className="mx-auto flex max-w-2xl items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-ink">
                {service.name}
                {chosenPackage ? `, ${chosenPackage.name}` : ''}
              </p>
              <p className="truncate text-xs text-ink-muted">
                {booked ? '' : 'From '}
                <span className="num font-semibold text-ink">
                  {formatMoney(priceMinor, service.currency)}
                </span>
                {booked ? `, ${formatDuration(shown.durationMin)}` : ''}
              </p>
            </div>
            {nextFree ? (
              <Button onClick={bookNext} loading={pending === nextFree.startsAt}>
                Book {formatTime(nextFree.startsAt, tenant.timezone, tenant.country)}
                {nextFree.date === todayIn(tenant.timezone) ? ' today' : ''}
              </Button>
            ) : (
              <span className="text-xs text-ink-faint">Pick a time above</span>
            )}
          </div>
        </div>,
        document.body,
      )}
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
