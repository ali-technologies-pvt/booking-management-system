import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, BadgeCheck, CalendarCheck, Clock, CreditCard, Zap } from 'lucide-react';
import { fromPrice } from '@platform/contracts';
import { formatMoney } from '@platform/sdk';
import { Button, EmptyState, Skeleton } from '@platform/ui';
import { useTenant } from '../../app/tenant-context';
import { nextFreeLabel } from '../booking/slot-picker';
import { useNextFree } from './engage';
import { durationRange } from './format';
import { PackageCards } from './package-cards';
import { PhotoGallery } from './photo-gallery';

/** One treatment in full: photos, what it is, its packages, and a clear way to book. */
export const ServicePage = () => {
  const { serviceId = '' } = useParams();
  const { api, tenant } = useTenant();
  const navigate = useNavigate();
  const services = useQuery({ queryKey: ['services'], queryFn: api.services });
  const [chosen, setChosen] = useState<string | null>(null);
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
  const selected =
    packages.find((p) => p.id === chosen) ?? (packages.length === 1 ? packages[0] : null) ?? null;
  const needsChoice = packages.length > 0 && !selected;
  const book = () =>
    navigate(selected ? `/book/${service.id}?package=${selected.id}` : `/book/${service.id}`);

  const facts = [
    { icon: Clock, text: durationRange(service) },
    { icon: CalendarCheck, text: 'Instant confirmation' },
    {
      icon: CreditCard,
      text: tenant.onlinePayments ? 'Pay online or at the clinic' : 'Pay at the clinic',
    },
  ];

  return (
    <div className="flex flex-col gap-8 pb-20 lg:pb-0">
      <Link
        to="/"
        className="flex w-fit items-center gap-1 text-sm font-medium text-ink-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" /> All treatments
      </Link>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-start">
        {service.images.length ? (
          <PhotoGallery photos={service.images} title={service.name} />
        ) : (
          <div className="grid aspect-[4/3] place-items-center rounded-[var(--radius-panel)] bg-navy p-8 sm:aspect-[16/10]">
            <p className="text-center font-display text-4xl font-bold text-white sm:text-5xl">
              {service.name}
            </p>
          </div>
        )}

        <div className="flex flex-col gap-6">
          <div>
            {service.category ? (
              <p className="text-sm font-semibold text-brand-ink">{service.category}</p>
            ) : null}
            <h1 className="mt-1 text-[2rem] leading-tight font-bold text-ink sm:text-[2.75rem]">
              {service.name}
            </h1>
            <p className="mt-3 flex items-baseline gap-2">
              {packages.length ? <span className="text-sm text-ink-faint">From</span> : null}
              <span className="num text-3xl font-bold text-ink">
                {formatMoney(fromPrice(service), service.currency)}
              </span>
            </p>
          </div>

          {next.data ? (
            <button
              type="button"
              onClick={() => void book()}
              disabled={needsChoice}
              className="flex w-fit animate-pop items-center gap-2 rounded-full bg-brand-accent px-4 py-2 text-sm font-semibold text-on-accent transition enabled:hover:bg-navy enabled:hover:text-white"
            >
              <Zap className="size-4" />
              Next free{' '}
              {nextFreeLabel(next.data.startsAt, tenant.timezone, tenant.country).replace(
                /^(Today|Tomorrow)/,
                (m) => m.toLowerCase(),
              )}
            </button>
          ) : null}

          <ul className="flex flex-wrap gap-2">
            {facts.map(({ icon: Icon, text }) => (
              <li
                key={text}
                className="flex items-center gap-1.5 rounded-full bg-surface-muted px-3 py-1.5 text-sm font-medium text-ink"
              >
                <Icon className="size-4 text-brand" /> {text}
              </li>
            ))}
          </ul>

          {service.description ? (
            <p className="whitespace-pre-line text-[16px] leading-relaxed text-ink-muted">
              {service.description}
            </p>
          ) : null}

          {packages.length ? (
            <section className="flex flex-col gap-3">
              <h2 className="text-lg font-semibold text-ink">Choose your package</h2>
              <PackageCards service={service} value={chosen} onChange={setChosen} />
            </section>
          ) : null}

          <div className="fixed inset-x-0 bottom-[var(--nav-h)] z-20 border-t border-line bg-surface p-3 lg:static lg:border-0 lg:bg-transparent lg:p-0">
            <Button size="lg" className="w-full" disabled={needsChoice} onClick={() => void book()}>
              {needsChoice
                ? 'Choose a package to continue'
                : `Book${selected ? ` ${selected.name}` : ''} for ${formatMoney(
                    selected?.priceMinor ?? service.priceMinor,
                    service.currency,
                  )}`}
            </Button>
          </div>
          <p className="-mt-3 hidden items-center gap-1.5 text-xs text-ink-faint lg:flex">
            <BadgeCheck className="size-3.5" /> You pick the time next. Nothing is charged yet.
          </p>
        </div>
      </div>
    </div>
  );
};
