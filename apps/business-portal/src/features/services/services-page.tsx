import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { Clock, Pencil, Plus, Scissors } from 'lucide-react';
import type { Service } from '@platform/contracts';
import { formatMoney } from '@platform/sdk';
import {
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  Notice,
  PageHeader,
  Skeleton,
} from '@platform/ui';
import { useSignedIn } from '../../app/session';
import { ServiceForm } from './service-form';

type Editing = { mode: 'new' } | { mode: 'edit'; service: Service } | null;

/** Everything clients can book, grouped by category. */
export const ServicesPage = () => {
  const { api } = useSignedIn();
  const [params, setParams] = useSearchParams();
  const welcome = params.get('welcome') === '1';
  const [editing, setEditing] = useState<Editing>(null);
  const services = useQuery({ queryKey: ['services'], queryFn: () => api.services() });
  const staff = useQuery({ queryKey: ['staff'], queryFn: () => api.staff() });

  const groups = new Map<string, Service[]>();
  for (const service of services.data ?? []) {
    const key = service.category ?? 'Other';
    groups.set(key, [...(groups.get(key) ?? []), service]);
  }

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
        <div className="grid gap-3 sm:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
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
        <div className="flex flex-col gap-8">
          {[...groups].map(([category, items]) => (
            <section key={category}>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-faint">
                {category}
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {items.map((service) => (
                  <Card
                    key={service.id}
                    className={`flex items-start gap-4 p-5 ${service.active ? '' : 'opacity-60'}`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate font-semibold text-ink">{service.name}</p>
                        {!service.active ? <Badge>Hidden</Badge> : null}
                      </div>
                      <p className="mt-1 flex items-center gap-1.5 text-sm text-ink-muted">
                        <Clock className="size-3.5" /> {service.durationMin} min ·{' '}
                        {formatMoney(service.priceMinor, service.currency)}
                        {service.depositType !== 'none' ? ' · deposit' : ''}
                      </p>
                      {service.description ? (
                        <p className="mt-2 line-clamp-2 text-sm text-ink-faint">
                          {service.description}
                        </p>
                      ) : null}
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Edit ${service.name}`}
                      icon={<Pencil className="size-3.5" />}
                      onClick={() => setEditing({ mode: 'edit', service })}
                    />
                  </Card>
                ))}
              </div>
            </section>
          ))}
        </div>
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
