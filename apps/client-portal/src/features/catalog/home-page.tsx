import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { BadgeCheck, Clock, CreditCard, Zap } from 'lucide-react';
import type { Service } from '@platform/contracts';
import { formatMoney } from '@platform/sdk';
import { CalendarArt, Card, EmptyState, Skeleton } from '@platform/ui';
import { useTenant } from '../../app/tenant-context';

const groupByCategory = (services: Service[]) => {
  const groups = new Map<string, Service[]>();
  for (const service of services) {
    const key = service.category ?? 'Treatments';
    groups.set(key, [...(groups.get(key) ?? []), service]);
  }
  return [...groups.entries()];
};

export const formatDuration = (minutes: number) =>
  minutes < 60
    ? `${minutes} min`
    : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;

const anchor = (category: string) => `c-${category.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

/** The Client Portal home: the business up top, then its treatments, each one tap from booking. */
export const HomePage = () => {
  const { api, tenant } = useTenant();
  const services = useQuery({ queryKey: ['services'], queryFn: api.services });
  const groups = services.data ? groupByCategory(services.data) : [];

  const promises = [
    { icon: Zap, text: 'Book in under a minute' },
    { icon: BadgeCheck, text: 'Instant confirmation' },
    {
      icon: CreditCard,
      text: tenant.onlinePayments ? 'Pay online or at the clinic' : 'Pay at the clinic',
    },
  ];

  return (
    <div className="flex flex-col gap-10">
      <section className="overflow-hidden rounded-[var(--radius-panel)] bg-brand-strong text-white">
        <div className="px-6 pt-10 pb-8 sm:px-10 sm:pt-14">
          <p className="text-sm font-medium text-white/75">Book an appointment at</p>
          <h1 className="mt-2 max-w-2xl text-[2.5rem] leading-[1] font-bold sm:text-[3.5rem]">
            {tenant.name}
          </h1>
          <p className="mt-4 max-w-lg text-[17px] text-white/85">
            {tenant.branding.tagline ?? 'Pick a treatment and a time that suits you.'}
          </p>
        </div>
        <ul className="grid gap-px bg-white/15 sm:grid-cols-3">
          {promises.map(({ icon: Icon, text }) => (
            <li
              key={text}
              className="flex items-center gap-3 bg-brand-strong px-6 py-4 text-sm font-medium sm:px-10"
            >
              <Icon className="size-4 shrink-0 text-brand-accent" /> {text}
            </li>
          ))}
        </ul>
      </section>

      {services.isPending ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-40" />
          ))}
        </div>
      ) : services.isError ? (
        <EmptyState title="Services did not load" body="Please refresh the page in a moment." />
      ) : services.data.length === 0 ? (
        <EmptyState
          art={<CalendarArt />}
          title="No services yet"
          body="This business has not published its services. Please check back soon."
        />
      ) : (
        <>
          {groups.length > 1 ? (
            <nav
              aria-label="Treatment types"
              className="sticky top-16 z-[5] -mx-4 -my-4 flex gap-2 overflow-x-auto bg-canvas px-4 py-3 sm:-mx-6 sm:px-6"
            >
              {groups.map(([category, items]) => (
                <a
                  key={category}
                  href={`#${anchor(category)}`}
                  className="flex shrink-0 items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors hover:border-ink-faint"
                >
                  {category}
                  <span className="num text-xs text-ink-faint">{items.length}</span>
                </a>
              ))}
            </nav>
          ) : null}

          {groups.map(([category, items]) => (
            <section
              key={category}
              id={anchor(category)}
              className="flex scroll-mt-32 flex-col gap-4"
            >
              <h2 className="text-2xl font-bold text-ink">{category}</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                {items.map((service) => (
                  <Link key={service.id} to={`/book/${service.id}`} className="group">
                    <Card className="flex h-full flex-col p-6 transition-[border-color,box-shadow,transform] group-hover:-translate-y-0.5 group-hover:border-brand group-hover:shadow-[var(--shadow-lift)]">
                      <h3 className="font-display text-xl font-semibold text-ink">
                        {service.name}
                      </h3>
                      <p className="mt-2 line-clamp-2 flex-1 text-sm text-ink-muted">
                        {service.description ?? ' '}
                      </p>
                      <div className="mt-5 flex items-center justify-between gap-3">
                        <div>
                          <p className="num text-2xl font-bold text-ink">
                            {formatMoney(service.priceMinor, service.currency)}
                          </p>
                          <p className="mt-0.5 flex items-center gap-1.5 text-sm text-ink-faint">
                            <Clock className="size-3.5" /> {formatDuration(service.durationMin)}
                          </p>
                        </div>
                        <span className="rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white transition-colors group-hover:bg-brand-strong">
                          Book
                        </span>
                      </div>
                    </Card>
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </>
      )}
    </div>
  );
};
