import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { ArrowRight, CalendarCheck2, Clock } from 'lucide-react';
import type { Service } from '@platform/contracts';
import { formatMoney } from '@platform/sdk';
import { Card, EmptyState, Skeleton } from '@platform/ui';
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

/** The Client Portal home: the business's services, grouped, each one tap from booking. */
export const HomePage = () => {
  const { api, tenant } = useTenant();
  const services = useQuery({ queryKey: ['services'], queryFn: api.services });

  return (
    <div className="flex flex-col gap-8">
      <section className="relative overflow-hidden rounded-[var(--radius-card)] bg-gradient-deep px-6 py-10 text-white shadow-lift animate-rise sm:px-10">
        <div
          aria-hidden
          className="absolute -right-16 -top-16 size-56 rounded-full bg-sky opacity-30 blur-3xl"
        />
        <p className="relative flex items-center gap-2 text-sm font-medium text-white/80">
          <CalendarCheck2 className="size-4" /> Book an appointment
        </p>
        <h1 className="relative mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">
          {tenant.name}
        </h1>
        <p className="relative mt-2 max-w-md text-white/85">
          {tenant.branding.tagline ??
            'Pick a treatment and a time that suits you. It takes less than a minute.'}
        </p>
      </section>

      {services.isPending ? (
        <div className="flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : services.isError ? (
        <EmptyState title="Services did not load" body="Please refresh the page in a moment." />
      ) : services.data.length === 0 ? (
        <EmptyState
          title="No services yet"
          body="This business has not published its services. Please check back soon."
        />
      ) : (
        groupByCategory(services.data).map(([category, items]) => (
          <section key={category} className="flex flex-col gap-3">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-ink-faint">
              {category}
            </h2>
            {items.map((service, index) => (
              <Link
                key={service.id}
                to={`/book/${service.id}`}
                className="group animate-rise"
                style={{ animationDelay: `${index * 40}ms` }}
              >
                <Card className="flex items-center gap-4 p-5 transition group-hover:-translate-y-0.5 group-hover:shadow-lift">
                  <div className="min-w-0 flex-1">
                    <h3 className="font-semibold text-ink">{service.name}</h3>
                    {service.description ? (
                      <p className="mt-1 line-clamp-2 text-sm text-ink-muted">
                        {service.description}
                      </p>
                    ) : null}
                    <p className="mt-2 flex items-center gap-3 text-sm text-ink-muted">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3.5" /> {formatDuration(service.durationMin)}
                      </span>
                      <span className="font-semibold text-ink">
                        {formatMoney(service.priceMinor, service.currency)}
                      </span>
                    </p>
                  </div>
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft text-brand-ink transition group-hover:bg-brand group-hover:text-white">
                    <ArrowRight className="size-4" />
                  </span>
                </Card>
              </Link>
            ))}
          </section>
        ))
      )}
    </div>
  );
};
