import { goToCheckout } from '../../lib/checkout';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { ArrowLeft, ArrowRight, Plus, ShoppingBag, Sparkles, Zap } from 'lucide-react';
import { asBooked, type Slot } from '@platform/contracts';
import {
  ApiRequestError,
  formatMoney,
  formatTime,
  todayIn,
  type BookingConfirmation,
} from '@platform/sdk';
import { Button, Dialog, EmptyState, Notice, Skeleton } from '@platform/ui';
import { basket, useBasket, type BasketItem } from './basket';
import { useTenant } from '../../app/tenant-context';
import { formatDuration } from '../catalog/format';
import { PackageCards } from '../catalog/package-cards';
import { LocationPicker, taxNote } from '../catalog/locations';
import { manageLink, saveBooking } from '../../lib/saved-bookings';
import { Confirmation } from './confirmation';
import { Steps } from './steps';
import { DetailsForm, type DetailsValues } from './details-form';
import { ANYONE, DateStrip, SlotGrid, StaffPicker, nextFreeLabel } from './slot-picker';

type Step =
  | { name: 'pick' }
  | { name: 'details' }
  | { name: 'done'; bookings: [BookingConfirmation, ...BookingConfirmation[]] };

/** The calendar day of an instant in the business's time zone, as YYYY-MM-DD. */
const localDate = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));

/** Opens the booking flow fresh for each treatment; the visit's basket carries across. */
export const BookingPage = () => {
  const { serviceId = '' } = useParams();
  const [params] = useSearchParams();
  // Each package in a multi-package visit gets a fresh picker.
  return (
    <BookingFlow
      key={`${serviceId}:${params.get('queue') ?? ''}:${params.get('chain') ?? ''}`}
      serviceId={serviceId}
    />
  );
};

/**
 * The booking flow on one page: who and when, then details, then the confirmation.
 * A slot is held on the server as soon as it is tapped, so nobody else can take it while
 * the client types. Several treatments can go into one visit: each is held in turn, back to
 * back where possible, and all are confirmed together with one set of details.
 */
const BookingFlow = ({ serviceId }: { serviceId: string }) => {
  const { api, tenant, branch } = useTenant();
  const items = useBasket();
  const [adding, setAdding] = useState(false);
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
  // With treatments already in the visit, open on that day and point at the time right after.
  const last = items.at(-1);
  const visitDay = last ? localDate(last.hold.startsAt, tenant.timezone) : null;
  const date =
    pickedDate ??
    visitDay ??
    ((freeByDay?.get(today) ?? 0) === 0 && days.data?.nextFree ? days.data.nextFree.date : today);
  const rightAfter = last && visitDay === date ? last.hold.endsAt : null;
  // Packages still to place after this one, when several were ticked on the service page.
  const queue = (params.get('queue') ?? '').split(',').filter(Boolean);
  const chain = params.get('chain') === '1';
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
    onSuccess: (result) => {
      const picked = services.data?.find((s) => s.id === serviceId);
      const asPicked = picked ? (asBooked(picked, packageId)?.service ?? picked) : null;
      if (!asPicked) return;
      basket.add({
        hold: result,
        service: asPicked,
        packageId,
        packageName: chosenPackage?.name,
        staffName:
          staff.data?.find((person) => person.id === result.staffId)?.displayName ?? 'our team',
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
      const [nextPackage, ...rest] = queue;
      if (nextPackage) {
        void navigate(
          `/book/${serviceId}?package=${nextPackage}${rest.length ? `&queue=${rest.join(',')}` : ''}&chain=1`,
        );
        return;
      }
      setStep({ name: 'details' });
    },
    onError: () => queryClient.invalidateQueries({ queryKey: ['availability'] }),
  });

  // For the next package of a multi-package visit, take the time straight after the last one
  // when it is free, so the client does not have to pick it.
  const autoTried = useRef(false);
  const afterLast = useQuery({
    queryKey: ['availability', serviceId, packageId ?? '', staffId, date],
    queryFn: () =>
      api.availability(serviceId, date, staffId === ANYONE ? undefined : staffId, packageId),
    enabled: chain && rightAfter !== null && priced,
  });
  useEffect(() => {
    if (!chain || autoTried.current || !rightAfter || !afterLast.data) return;
    autoTried.current = true;
    const slot = afterLast.data.slots.find((s) => s.startsAt === rightAfter);
    if (slot) hold.mutate(slot);
  }, [chain, rightAfter, afterLast.data, hold]);

  // Books every treatment in the visit, one after another. Each one booked leaves the basket
  // straight away, so a retry after a failure never books the same treatment twice.
  const book = useMutation({
    mutationFn: async ({ visit, values }: { visit: BasketItem[]; values: DetailsValues }) => {
      const single = visit.length === 1;
      const done: BookingConfirmation[] = [];
      for (const item of visit) {
        const booking = await api.book({
          holdId: item.hold.holdId,
          staffId: item.hold.staffId,
          packageId: item.packageId ?? null,
          client: {
            name: values.name,
            email: values.email,
            phone: values.phone,
            marketingConsent: values.marketingConsent,
          },
          notes: values.notes.trim() || null,
          paymentMethod: single ? values.paymentMethod : 'pay_at_clinic',
          promoCode: single ? values.promoCode : null,
        });
        saveBooking(tenant.slug, { id: booking.id, key: booking.linkKey });
        basket.remove(item.hold.holdId);
        done.push(booking);
      }
      return done;
    },
    onSuccess: async (bookings) => {
      const [booking] = bookings;
      if (bookings.length === 1 && booking?.payment) {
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
      if (booking) setStep({ name: 'done', bookings: [booking, ...bookings.slice(1)] });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
  });

  if (services.isPending || staff.isPending) return <Skeleton className="h-64" />;
  if (!service) {
    return (
      <EmptyState
        title="Service not found"
        body={
          branch
            ? `It is not offered at ${branch.name}. Pick another location or treatment.`
            : 'It may no longer be offered.'
        }
        action={
          <div className="flex flex-col items-center gap-3">
            <LocationPicker />
            <Link to="/">See all services</Link>
          </div>
        }
      />
    );
  }
  if (step.name === 'done') return <Confirmation bookings={step.bookings} />;
  // Without a chosen package the service cannot be priced yet; show it at its starting price.
  const booked = asBooked(service, packageId)?.service;
  const shown = booked ?? service;

  const team = (staff.data ?? []).filter((person) => service.staffIds.includes(person.id));
  const staffName = (id: string) =>
    team.find((person) => person.id === id)?.displayName ?? 'our team';

  const release = (item: BasketItem) => {
    void api.releaseHold(item.hold.holdId, item.hold.staffId).catch(() => undefined);
    basket.remove(item.hold.holdId);
  };
  const chooser = (
    <AddTreatment
      open={adding}
      onClose={() => setAdding(false)}
      onPick={(id) => {
        setAdding(false);
        if (id === serviceId) setStep({ name: 'pick' });
        else void navigate(`/book/${id}`);
      }}
    />
  );

  const [firstItem, ...rest] = items;
  if (step.name === 'details' && firstItem) {
    return (
      <>
        <DetailsForm
          items={[firstItem, ...rest]}
          submitting={book.isPending}
          error={book.error}
          onBack={() => {
            // With one treatment, going back gives its time up; with several, they stay held.
            if (rest.length === 0) release(firstItem);
            book.reset();
            setStep({ name: 'pick' });
          }}
          onAddMore={() => setAdding(true)}
          onRemove={(holdId) => {
            const item = items.find((i) => i.hold.holdId === holdId);
            if (item) release(item);
          }}
          onSubmit={(values) => book.mutate({ visit: items, values })}
        />
        {chooser}
      </>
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
          {/* One visit stays at one location, so the choice locks once a time is held. */}
          {items.length === 0 ? <LocationPicker className="mt-5" /> : null}
          {taxNote(branch) ? (
            <p className="mt-2 text-xs text-ink-faint">{taxNote(branch)}.</p>
          ) : null}
        </div>

        {items.length > 0 ? (
          <section className="flex flex-col gap-3 rounded-[var(--radius-card)] bg-brand-soft p-4 ring-1 ring-brand/25 sm:flex-row sm:items-center sm:p-5">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand text-on-brand">
              <ShoppingBag className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-ink">
                Already in your visit: {items.length}{' '}
                {items.length === 1 ? 'treatment' : 'treatments'}
              </p>
              <p className="line-clamp-2 text-sm text-ink-muted">
                {items
                  .map(
                    (i) =>
                      `${i.service.name} at ${formatTime(i.hold.startsAt, tenant.timezone, tenant.country)}`,
                  )
                  .join(', ')}
                . Pick a time for {service.name}
                {chosenPackage ? `, ${chosenPackage.name}` : ''} to add it.
              </p>
            </div>
            <Button
              variant="secondary"
              onClick={() => setStep({ name: 'details' })}
              icon={<ArrowRight className="size-4" />}
            >
              Skip, continue
            </Button>
          </section>
        ) : null}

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

        {nextFree && nextLabel && items.length === 0 ? (
          <button
            type="button"
            onClick={bookNext}
            disabled={pending !== null}
            className="group flex items-center gap-4 rounded-[var(--radius-card)] bg-panel p-4 text-left text-ink transition hover:bg-surface-muted disabled:opacity-70 sm:p-5"
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-accent text-on-accent">
              <Zap className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm text-brand-ink">Next free time</span>
              <span className="block truncate font-display text-lg font-semibold">{nextLabel}</span>
              {staffId === ANYONE && team.length > 1 ? (
                <span className="block truncate text-sm text-ink-muted">
                  With {staffName(nextFree.staffId)}
                </span>
              ) : null}
            </span>
            <span className="hidden items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-sm font-semibold text-on-brand transition group-hover:gap-2.5 sm:flex">
              Book it <ArrowRight className="size-4" />
            </span>
            <ArrowRight className="size-5 text-brand-ink sm:hidden" />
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
              taken={items.map((i) => i.hold)}
              rightAfter={rightAfter}
            />
          )}
        </section>
      </div>

      <aside className="hidden lg:sticky lg:top-24 lg:block lg:self-start">
        <div className="overflow-hidden rounded-[var(--radius-card)] bg-panel text-ink">
          <div className="p-6">
            <p className="text-sm text-brand-ink">Your booking</p>
            <p className="mt-1 font-display text-xl font-semibold">{service.name}</p>
            {chosenPackage ? <p className="text-sm text-ink-muted">{chosenPackage.name}</p> : null}
            <dl className="mt-5 flex flex-col gap-3 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-ink-muted">Length</dt>
                <dd className="font-medium">
                  {booked ? formatDuration(shown.durationMin) : 'Depends on package'}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="shrink-0 text-ink-muted">With</dt>
                <dd className="truncate font-medium">{chosenStaff}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-ink-muted">Day</dt>
                <dd className="font-medium">{longDay(date)}</dd>
              </div>
            </dl>
          </div>
          <div className="flex items-end justify-between border-t border-line/70 bg-surface/60 px-6 py-4">
            <span className="text-sm text-ink-muted">{booked ? 'Price' : 'From'}</span>
            <span className="num text-2xl font-bold">
              {formatMoney(priceMinor, service.currency)}
            </span>
          </div>
        </div>
        <p className="mt-3 flex gap-2 px-1 text-xs text-ink-faint">
          <Sparkles className="size-3.5 shrink-0 text-brand" />
          Tap a time and we hold it for you for 10 minutes while you add your details.
        </p>
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line py-3 text-sm font-semibold text-brand-ink transition hover:border-brand hover:bg-brand-soft"
        >
          <Plus className="size-4" /> Book more than one treatment?
        </button>
      </aside>
      {chooser}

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
            {items.length > 0 ? (
              <Button onClick={() => setStep({ name: 'details' })}>
                Continue ({items.length})
              </Button>
            ) : nextFree ? (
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

/** Lists the other treatments so the client can add one to the same visit. */
const AddTreatment = ({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (serviceId: string) => void;
}) => {
  const { api } = useTenant();
  const services = useQuery({ queryKey: ['services'], queryFn: api.services });
  const list = (services.data ?? []).filter((s) => s.active);
  return (
    <Dialog open={open} onClose={onClose} title="Add a treatment to your visit">
      <p className="-mt-1 mb-4 text-sm text-ink-muted">
        Pick one and choose its time. We suggest the time straight after your last treatment.
      </p>
      <ul className="scrollbar-thin flex max-h-[60dvh] flex-col gap-2 overflow-y-auto">
        {list.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => onPick(s.id)}
              className="flex w-full items-center gap-3 rounded-2xl bg-surface p-3 text-left ring-1 ring-line transition hover:ring-brand"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-ink">{s.name}</span>
                <span className="block text-sm text-ink-muted">
                  {formatDuration(s.durationMin)}
                  {s.packages.some((p) => p.active) ? ', several options' : ''}
                </span>
              </span>
              <span className="num shrink-0 font-semibold text-ink">
                {s.packages.some((p) => p.active) ? 'From ' : ''}
                {formatMoney(
                  s.packages.some((p) => p.active)
                    ? Math.min(...s.packages.filter((p) => p.active).map((p) => p.priceMinor))
                    : s.priceMinor,
                  s.currency,
                )}
              </span>
              <Plus className="size-4 shrink-0 text-brand" />
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
};
