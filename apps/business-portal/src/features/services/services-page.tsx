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
              <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-ink">
                {category}
                <span className="num rounded-full bg-surface-muted px-2 py-0.5 text-xs text-ink-faint">
                  {items.length}
                </span>
              </h2>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {items.map((service) => (
                  <Card
                    key={service.id}
                    className={`group flex flex-col p-5 transition-[border-color,box-shadow] hover:border-ink-faint/50 hover:shadow-[var(--shadow-lift)] ${service.active ? '' : 'opacity-60'}`}
                  >
                    <div className="flex items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-[15px] font-semibold text-ink">
                            {service.name}
                          </p>
                          {!service.active ? <Badge>Hidden</Badge> : null}
                        </div>
                        <p className="mt-1 line-clamp-2 min-h-10 text-sm text-ink-faint">
                          {service.description ?? 'No description yet.'}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="w-8 px-0"
                        aria-label={`Edit ${service.name}`}
                        icon={<Pencil className="size-3.5" />}
                        onClick={() => setEditing({ mode: 'edit', service })}
                      />
                    </div>
                    <div className="mt-4 flex items-end justify-between gap-3 border-t border-line pt-4">
                      <div className="flex items-center gap-2 text-sm text-ink-muted">
                        <Clock className="size-4 text-brand" />
                        <span className="num font-semibold text-ink">
                          {service.durationMin}
                        </span>{' '}
                        min
                        {service.depositType !== 'none' ? (
                          <Badge tone="brand">Deposit</Badge>
                        ) : null}
                      </div>
                      <p className="num text-xl font-bold text-ink">
                        {formatMoney(service.priceMinor, service.currency)}
                      </p>
                    </div>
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
