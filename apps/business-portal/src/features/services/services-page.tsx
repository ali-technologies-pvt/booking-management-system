import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { Clock, EyeOff, Images, Layers, Pencil, Plus, Scissors, Wallet } from 'lucide-react';
import { fromPrice, type Service } from '@platform/contracts';
import { formatMoney } from '@platform/sdk';
import { Button, Card, Dialog, EmptyState, Notice, PageHeader, Skeleton } from '@platform/ui';
import { useSignedIn } from '../../app/session';
import { mediaUrl } from '../../lib/config';
import { ServiceForm } from './service-form';

const ALL = '__all';

type Editing = { mode: 'new' } | { mode: 'edit'; service: Service } | null;

/** Everything clients can book, grouped by category. */
export const ServicesPage = () => {
  const { api } = useSignedIn();
  const [params, setParams] = useSearchParams();
  const welcome = params.get('welcome') === '1';
  const [editing, setEditing] = useState<Editing>(null);
  const services = useQuery({ queryKey: ['services'], queryFn: () => api.services() });
  const staff = useQuery({ queryKey: ['staff', 'every-branch'], queryFn: () => api.staff(true) });

  const [category, setCategory] = useState(ALL);

  const groups = new Map<string, Service[]>();
  for (const service of services.data ?? []) {
    const key = service.category ?? 'Other';
    groups.set(key, [...(groups.get(key) ?? []), service]);
  }
  // Ordered by category, so "All" still reads in groups; a stale filter falls back to All.
  const active = groups.has(category) ? category : ALL;
  const shown = active === ALL ? [...groups.values()].flat() : (groups.get(active) ?? []);

  return (
    <>
      <PageHeader
        title="Services"
        subtitle="What clients can book, how long it takes and what it costs."
        actions={
          <div className="flex items-center gap-2">
            <Link to="/promotions" className="text-sm font-medium text-brand-ink lg:hidden">
              Promo codes
            </Link>
            <Button icon={<Plus className="size-4" />} onClick={() => setEditing({ mode: 'new' })}>
              Add service
            </Button>
          </div>
        }
      />

      {welcome ? (
        <div className="mb-6">
          <Notice tone="good">
            Your business is ready. Add your first service and a team member, then share your
            booking link.{' '}
            <button className="underline" onClick={() => setParams({})}>
              Got it
            </button>
          </Notice>
        </div>
      ) : null}

      {services.isPending ? (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-64" />
          ))}
        </div>
      ) : services.isError ? (
        <Card>
          <EmptyState title="Services did not load" body="Please refresh the page in a moment." />
        </Card>
      ) : groups.size === 0 ? (
        <Card>
          <EmptyState
            icon={<Scissors />}
            title="No services yet"
            body="Add the treatments you offer. Clients will see them on your booking page."
            action={
              <Button onClick={() => setEditing({ mode: 'new' })}>Add your first service</Button>
            }
          />
        </Card>
      ) : (
        <>
          {groups.size > 1 ? (
            <nav
              aria-label="Categories"
              className="-mx-4 mb-5 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0"
            >
              {[
                [ALL, services.data.length] as const,
                ...[...groups].map(([c, i]) => [c, i.length] as const),
              ].map(([key, count]) => {
                const on = key === active;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setCategory(key)}
                    className={`flex shrink-0 items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${
                      on
                        ? 'bg-brand text-on-brand'
                        : 'bg-surface text-ink ring-1 ring-line hover:ring-ink-faint'
                    }`}
                  >
                    {key === ALL ? 'All services' : key}
                    <span
                      className={`num rounded-full px-1.5 text-xs ${on ? 'bg-white/20' : 'bg-surface-muted text-ink-faint'}`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </nav>
          ) : null}
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
            {shown.map((service, i) => (
              <ServiceTile
                key={service.id}
                service={service}
                index={i}
                showCategory={active === ALL && groups.size > 1}
                onEdit={() => setEditing({ mode: 'edit', service })}
              />
            ))}
          </div>
        </>
      )}

      <Dialog
        open={editing !== null}
        title={editing?.mode === 'edit' ? 'Edit service' : 'New service'}
        onClose={() => setEditing(null)}
      >
        {editing ? (
          <ServiceForm
            key={editing.mode === 'edit' ? editing.service.id : 'new'}
            service={editing.mode === 'edit' ? editing.service : undefined}
            staff={staff.data ?? []}
            onDone={() => setEditing(null)}
          />
        ) : null}
      </Dialog>
    </>
  );
};

/** One service as a compact tile: photo, name, time, price, packages and deposit, with Edit. */
const ServiceTile = ({
  service,
  index,
  showCategory,
  onEdit,
}: {
  service: Service;
  index: number;
  showCategory: boolean;
  onEdit: () => void;
}) => {
  const image = service.images[0];
  const packages = service.packages.filter((p) => p.active).length;
  return (
    <button
      type="button"
      onClick={onEdit}
      aria-label={`Edit ${service.name}`}
      style={{ animationDelay: `${Math.min(index, 11) * 40}ms` }}
      className={`group flex min-w-0 animate-rise flex-col overflow-hidden rounded-2xl bg-surface text-left ring-1 ring-line transition-[box-shadow,transform] hover:-translate-y-0.5 hover:shadow-[var(--shadow-lift)] hover:ring-brand ${service.active ? '' : 'opacity-70'}`}
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-panel">
        {image ? (
          <img
            src={mediaUrl(image.path)}
            alt={image.alt ?? service.name}
            loading="lazy"
            className="size-full object-cover transition duration-500 group-hover:scale-[1.04]"
          />
        ) : (
          <span className="grid size-full place-items-center font-display text-5xl font-bold text-white/20">
            {service.name.charAt(0)}
          </span>
        )}
        <span className="absolute top-2 right-2 grid size-8 place-items-center rounded-full bg-surface text-ink shadow-[var(--shadow-card)] transition group-hover:bg-brand group-hover:text-on-brand">
          <Pencil className="size-3.5" />
        </span>
        <span className="absolute bottom-2 left-2 flex flex-wrap gap-1">
          {!service.active ? (
            <span className="flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-[11px] font-semibold text-ink shadow-[var(--shadow-card)]">
              <EyeOff className="size-3" /> Hidden
            </span>
          ) : null}
          {service.depositType !== 'none' ? (
            <span className="flex items-center gap-1 rounded-full bg-brand px-2 py-0.5 text-[11px] font-semibold text-on-brand">
              <Wallet className="size-3" /> Deposit
            </span>
          ) : null}
          {service.images.length > 1 ? (
            <span className="flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-[11px] font-semibold text-ink shadow-[var(--shadow-card)]">
              <Images className="size-3" /> {service.images.length}
            </span>
          ) : null}
        </span>
      </div>
      <div className="flex flex-1 flex-col p-3 sm:p-4">
        {showCategory && service.category ? (
          <p className="truncate text-[11px] font-semibold text-brand-ink">{service.category}</p>
        ) : null}
        <p className="line-clamp-2 font-display text-[15px] leading-snug font-semibold text-ink sm:text-base">
          {service.name}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
          <span className="flex items-center gap-1">
            <Clock className="size-3.5 text-brand" />
            <span className="num font-semibold text-ink">{service.durationMin}</span> min
          </span>
          {packages ? (
            <span className="flex items-center gap-1 font-medium text-brand-ink">
              <Layers className="size-3.5" /> {packages} package{packages === 1 ? '' : 's'}
            </span>
          ) : null}
        </div>
        <p className="num mt-auto pt-3 text-lg font-bold text-ink sm:text-xl">
          {packages ? <span className="mr-1 text-xs font-medium text-ink-faint">from</span> : null}
          {formatMoney(fromPrice(service), service.currency)}
        </p>
      </div>
    </button>
  );
};
