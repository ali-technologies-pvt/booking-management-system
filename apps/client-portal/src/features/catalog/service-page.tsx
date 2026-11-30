import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CalendarCheck,
  Clock,
  CreditCard,
  Zap,
} from 'lucide-react';
import { fromPrice } from '@platform/contracts';
import { formatMoney } from '@platform/sdk';
import { Button, EmptyState, Skeleton } from '@platform/ui';
import { useTenant } from '../../app/tenant-context';
import { nextFreeLabel } from '../booking/slot-picker';
import { useNextFree } from './engage';
import { durationRange, formatDuration } from './format';
import { PackagePicker } from './package-cards';
import { PhotoGallery } from './photo-gallery';

/** One treatment in full: photos, what it is, its packages, and a clear way to book. */
export const ServicePage = () => {
  const { serviceId = '' } = useParams();
  const { api, tenant } = useTenant();
  const navigate = useNavigate();
  const services = useQuery({ queryKey: ['services'], queryFn: api.services });
  const [chosen, setChosen] = useState<string[]>([]);
  const next = useNextFree(serviceId, Boolean(serviceId));

  if (services.isPending) {
    return (
      <div className="grid gap-8 lg:grid-cols-2">
        <Skeleton className="aspect-[4/3]" />
        <Skeleton className="h-80" />
      </div>
    );
  }
  const service = services.data?.find((s) => s.id === serviceId);
  if (!service) {
    return (
      <EmptyState
        title="Treatment not found"
        body="It may no longer be offered."
        action={<Link to="/">See all treatments</Link>}
      />
    );
  }

  const packages = service.packages.filter((p) => p.active);
  const picked = packages.filter((p) => chosen.includes(p.id));
  const selected = picked.length ? picked : packages.length === 1 ? packages : [];
  const needsChoice = packages.length > 0 && selected.length === 0;
  const totalMinor = selected.length
    ? selected.reduce((sum, p) => sum + p.priceMinor, 0)
    : service.priceMinor;
  const totalMin = selected.length
    ? selected.reduce((sum, p) => sum + p.durationMin, 0)
    : service.durationMin;
  // Several packages are booked one after another: the first is picked now, the rest are
  // offered straight after it in the same visit.
  const book = () => {
    const [first, ...rest] = selected;
    if (!first) return navigate(`/book/${service.id}`);
    const queue = rest.length ? `&queue=${rest.map((p) => p.id).join(',')}` : '';
    return navigate(`/book/${service.id}?package=${first.id}${queue}`);
  };
  const bookLabel = needsChoice
    ? 'Choose a package'
    : selected.length > 1
      ? `Book ${selected.length} packages`
      : 'Book now';

  const facts = [
    { icon: Clock, text: durationRange(service) },
    { icon: CalendarCheck, text: 'Instant confirmation' },
    {
      icon: CreditCard,
      text: tenant.onlinePayments ? 'Pay online or at the clinic' : 'Pay at the clinic',
    },
  ];

  const summary = (
    <div className="flex items-center gap-4">
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-medium text-ink-muted">
          {needsChoice
            ? 'Tick one or more packages'
            : selected.length > 1
              ? `${selected.length} packages, back to back`
              : (selected[0]?.name ?? service.name)}
        </p>
        <p className="flex items-baseline gap-2">
          <span className="num font-display text-2xl font-bold text-ink">
            {needsChoice
              ? `${formatMoney(fromPrice(service), service.currency)}+`
              : formatMoney(totalMinor, service.currency)}
          </span>
          {needsChoice ? null : (
            <span className="text-sm text-ink-faint">{formatDuration(totalMin)}</span>
          )}
        </p>
      </div>
      <Button
        size="lg"
        disabled={needsChoice}
        onClick={() => void book()}
        icon={<ArrowRight className="size-4" />}
      >
        {bookLabel}
      </Button>
    </div>
  );

  return (
    <div className="flex flex-col gap-6 pb-28 lg:pb-0">
      <Link
        to="/"
        className="flex w-fit items-center gap-1 text-sm font-medium text-ink-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" /> All treatments
      </Link>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-start xl:gap-12">
        {/* The treatment itself; stays in view on large screens while the packages scroll. */}
        <div className="flex flex-col gap-6 lg:sticky lg:top-24">
          {service.images.length ? (
            <PhotoGallery photos={service.images} title={service.name} />
          ) : (
            <div className="relative grid aspect-[16/10] place-items-center overflow-hidden rounded-[var(--radius-panel)] bg-brand p-8">
              <span
                aria-hidden
                className="absolute -right-10 -bottom-16 size-64 rounded-full bg-on-brand/10"
              />
              <p className="relative text-center font-display text-4xl font-bold text-on-brand">
                {service.name}
              </p>
            </div>
          )}
          <div>
            {service.category ? (
              <p className="text-sm font-semibold tracking-wide text-brand-ink uppercase">
                {service.category}
              </p>
            ) : null}
            <h1 className="mt-1 text-[2rem] leading-[1.05] font-bold text-ink sm:text-[2.6rem]">
              {service.name}
            </h1>
            <p className="mt-2 flex items-baseline gap-2">
              {packages.length > 1 ? <span className="text-sm text-ink-faint">From</span> : null}
              <span className="num text-2xl font-bold text-ink">
                {formatMoney(fromPrice(service), service.currency)}
              </span>
            </p>
          </div>
          <ul className="flex flex-wrap gap-2">
            {facts.map(({ icon: Icon, text }) => (
              <li
                key={text}
                className="flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-sm font-medium text-ink ring-1 ring-line"
              >
                <Icon className="size-4 text-brand" /> {text}
              </li>
            ))}
          </ul>
          {service.description ? (
            <p className="text-[15px] leading-relaxed whitespace-pre-line text-ink-muted">
              {service.description}
            </p>
          ) : null}
        </div>

        <div className="flex flex-col gap-5">
          {next.data ? (
            <div className="flex items-center gap-3 rounded-2xl bg-brand-accent/25 px-4 py-3 text-sm text-ink ring-1 ring-brand-accent/50">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-accent text-on-accent">
                <Zap className="size-4" />
              </span>
              <span>
                Next free{' '}
                <strong className="font-semibold">
                  {nextFreeLabel(next.data.startsAt, tenant.timezone, tenant.country).replace(
                    /^(Today|Tomorrow)/,
                    (m) => m.toLowerCase(),
                  )}
                </strong>
              </span>
            </div>
          ) : null}

          {packages.length > 1 ? (
            <section className="flex flex-col gap-3">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-ink">Choose your packages</h2>
                  <p className="text-sm text-ink-muted">
                    Tick one, or several to have them in the same visit.
                  </p>
                </div>
                {chosen.length ? (
                  <button
                    type="button"
                    onClick={() => setChosen([])}
                    className="shrink-0 text-sm font-semibold text-brand-ink hover:underline"
                  >
                    Clear
                  </button>
                ) : null}
              </div>
              <PackagePicker service={service} value={chosen} onChange={setChosen} />
            </section>
          ) : null}

          {/* Desktop: the total and the button sit under the list, and stay in view. */}
          <div className="sticky bottom-4 hidden rounded-[var(--radius-card)] bg-surface p-5 shadow-[var(--shadow-lift)] ring-1 ring-line lg:block">
            {summary}
            <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-faint">
              <BadgeCheck className="size-3.5" /> You pick the time next. Nothing is charged yet.
            </p>
          </div>
        </div>
      </div>

      {/* Phones: the total rides above the tab bar. */}
      <div className="fixed inset-x-0 bottom-[var(--nav-h)] z-20 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur lg:hidden">
        {summary}
      </div>
    </div>
  );
};
