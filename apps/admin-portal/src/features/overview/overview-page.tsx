import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import {
  AlarmClock,
  ArrowRight,
  Building2,
  CalendarCheck,
  CalendarRange,
  Globe2,
  LifeBuoy,
  MessageCircle,
  Sparkles,
  TrendingUp,
  TriangleAlert,
  Users,
  Wallet,
} from 'lucide-react';
import type { Country } from '@platform/contracts';
import {
  Avatar,
  BarChart,
  CountUp,
  Donut,
  EmptyState,
  GlassBackdrop,
  GlassPanel,
  IconChip,
  PageHeader,
  RingGauge,
  Skeleton,
} from '@platform/ui';
import { currencies, money } from '../../lib/money';
import { useSignedIn } from '../../app/session';
import { countryNames, formatCount, formatDate } from '../../lib/format';
import { StatusBadge } from '../tenants/status-badge';

/** Platform-wide numbers at a glance, plus the newest businesses. */
export const OverviewPage = () => {
  const { api, session } = useSignedIn();
  const stats = useQuery({ queryKey: ['platform', 'stats'], queryFn: () => api.stats() });
  const tenants = useQuery({ queryKey: ['platform', 'tenants', {}], queryFn: () => api.tenants() });

  const billing = useQuery({ queryKey: ['platform', 'billing'], queryFn: () => api.billing() });
  const growth = useQuery({ queryKey: ['platform', 'growth'], queryFn: () => api.growth() });
  const openTickets = useQuery({
    queryKey: ['platform', 'tickets', 'open'],
    queryFn: () => api.tickets({ status: 'open' }),
  });
  const messaging = useQuery({
    queryKey: ['platform', 'messaging-queue'],
    queryFn: () => api.messagingQueue(),
  });
  const waiting = messaging.data ?? [];
  const attention = [
    {
      to: waiting[0] ? `/businesses/${waiting[0].tenantId}?tab=messaging` : '/businesses',
      icon: MessageCircle,
      count: waiting.length,
      label:
        waiting.length === 1
          ? `business wants messaging set up (${waiting[0]?.tenantName ?? ''})`
          : 'businesses want messaging set up',
    },
    {
      to: '/support',
      icon: LifeBuoy,
      count: openTickets.data?.length ?? 0,
      label: 'support requests need a reply',
    },
    {
      to: '/billing',
      icon: AlarmClock,
      count: billing.data?.trialsEndingSoon ?? 0,
      label: 'trials end this week',
    },
    {
      to: '/billing',
      icon: TriangleAlert,
      count: billing.data?.overdue ?? 0,
      label: 'businesses are due for renewal',
    },
  ];

  const firstName = session.admin.name.split(' ')[0] ?? session.admin.name;
  const countries = Object.entries(stats.data?.tenantsByCountry ?? {}) as [Country, number][];
  const newest = [...(tenants.data ?? [])]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 5);

  return (
    <div className="relative isolate">
      <GlassBackdrop />
      <PageHeader title={`Welcome, ${firstName}`} subtitle="Every business on the platform." />

      {stats.data ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[
            {
              label: 'Businesses',
              icon: Building2,
              value: stats.data.tenants.total,
              note: `${formatCount(stats.data.tenants.active)} active, ${formatCount(stats.data.tenants.suspended)} suspended`,
              ring: stats.data.tenants.total
                ? stats.data.tenants.active / stats.data.tenants.total
                : 0,
            },
            {
              label: 'Visits today',
              icon: CalendarCheck,
              value: stats.data.bookings.today,
              note: `${formatCount(stats.data.bookings.upcoming)} still to come`,
            },
            {
              label: 'Visits, last 30 days',
              icon: CalendarRange,
              value: stats.data.bookings.last30Days,
              note: `${formatCount(stats.data.tenants.newLast30Days)} new businesses joined`,
            },
            {
              label: 'Clients',
              icon: Users,
              value: stats.data.clients,
              note: 'Across all businesses',
            },
          ].map((tile, i) => (
            <div
              key={tile.label}
              className={`relative flex animate-rise flex-col overflow-hidden rounded-[1.5rem] p-5 sm:p-6 ${
                i === 0
                  ? 'bg-brand text-on-brand shadow-[0_24px_50px_-28px_var(--brand,#1f5a48)]'
                  : 'glass text-ink'
              }`}
              style={{ animationDelay: `${i * 80}ms` }}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <IconChip icon={tile.icon} tone={i === 0 ? 'onBrand' : 'brand'} />
                  <p
                    className={`text-sm font-medium ${i === 0 ? 'text-on-brand/85' : 'text-ink-muted'}`}
                  >
                    {tile.label}
                  </p>
                </div>
                {tile.ring !== undefined ? (
                  <RingGauge
                    value={tile.ring}
                    size={44}
                    stroke={10}
                    colour="var(--on-brand, #ffffff)"
                    track="color-mix(in oklab, var(--on-brand, #ffffff) 22%, transparent)"
                    label="Share of businesses that are active"
                  >
                    <span className="num text-[10px] font-bold">
                      {Math.round(tile.ring * 100)}%
                    </span>
                  </RingGauge>
                ) : null}
              </div>
              <CountUp
                value={tile.value}
                className="num mt-5 block text-[2.5rem] leading-none font-bold"
              />
              <p className={`mt-3 text-xs ${i === 0 ? 'text-on-brand/80' : 'text-ink-faint'}`}>
                {tile.note}
              </p>
            </div>
          ))}
        </div>
      ) : (
        <Skeleton className="h-36" />
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <GlassPanel
          title="New businesses"
          icon={TrendingUp}
          subtitle="Joined per month, last six months"
        >
          {growth.data ? (
            <BarChart
              ariaLabel="New businesses per month"
              data={growth.data.map((g) => ({
                label: new Intl.DateTimeFormat(undefined, { month: 'short' }).format(
                  new Date(`${g.month}-01T00:00:00Z`),
                ),
                value: g.n,
              }))}
              emphasis={growth.data.length - 1}
              height={200}
              tickEvery={1}
            />
          ) : (
            <Skeleton className="h-52" />
          )}
        </GlassPanel>
        <div className="flex flex-col gap-6">
          <Link
            to="/billing"
            className="glass block rounded-[1.5rem] p-6 text-ink transition-transform hover:-translate-y-0.5"
          >
            <p className="flex items-center justify-between gap-3 text-sm font-medium text-ink-muted">
              <span className="flex items-center gap-3">
                <IconChip icon={Wallet} tone="accent" /> Monthly revenue
              </span>
              <ArrowRight className="size-4" />
            </p>
            <div className="mt-3 flex flex-col gap-1">
              {currencies.map((c) => (
                <p key={c} className="num text-2xl font-bold">
                  {money(billing.data?.mrr[c] ?? 0, c)}
                  <span className="ml-2 font-sans text-xs font-medium tracking-normal text-ink-muted">
                    {c}
                  </span>
                </p>
              ))}
            </div>
          </Link>
          <div className="glass divide-y divide-line/70 overflow-hidden rounded-[1.5rem]">
            {attention.map(({ to, icon: Icon, count, label }) => (
              <Link
                key={label}
                to={to}
                className="flex items-center gap-3 px-5 py-3.5 transition hover:bg-surface/60"
              >
                <IconChip icon={Icon} size="sm" tone={count ? 'solid' : 'neutral'} />
                <span className="num text-xl font-bold text-ink">{count}</span>
                <span className="text-sm text-ink-muted">{label}</span>
              </Link>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <GlassPanel title="Businesses by country" icon={Globe2}>
          {countries.every(([, count]) => count === 0) ? (
            <p className="text-sm text-ink-muted">No businesses yet.</p>
          ) : (
            <Donut
              ariaLabel="Businesses by country"
              data={countries.map(([country, count]) => ({
                label: countryNames[country],
                value: count,
              }))}
              centre={<CountUp value={stats.data?.tenants.total ?? 0} />}
              centreLabel="businesses"
            />
          )}
        </GlassPanel>

        <GlassPanel
          title="Newest businesses"
          icon={Sparkles}
          action={
            <Link
              to="/businesses"
              className="flex items-center gap-1 text-sm font-medium text-brand-ink"
            >
              See all <ArrowRight className="size-4" />
            </Link>
          }
        >
          {!tenants.data ? (
            <Skeleton className="h-40" />
          ) : newest.length === 0 ? (
            <EmptyState
              title="No businesses yet"
              body="Businesses appear here as soon as they sign up."
            />
          ) : (
            <ul className="divide-y divide-line">
              {newest.map((tenant) => (
                <li key={tenant.id}>
                  <Link
                    to={`/businesses/${tenant.id}`}
                    className="flex items-center gap-3 rounded-xl px-2 py-3 hover:bg-surface/60"
                  >
                    <Avatar name={tenant.name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-ink">{tenant.name}</p>
                      <p className="truncate text-sm text-ink-muted">
                        {countryNames[tenant.country]}, joined {formatDate(tenant.createdAt)}
                      </p>
                    </div>
                    <StatusBadge status={tenant.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </GlassPanel>
      </div>
    </div>
  );
};
