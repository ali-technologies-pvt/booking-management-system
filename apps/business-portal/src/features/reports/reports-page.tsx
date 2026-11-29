import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3 } from 'lucide-react';
import type { Country, Report } from '@platform/contracts';
import { addDaysTo, formatMoney, formatShortDate, todayIn } from '@platform/sdk';
import { Button, Card, EmptyState, Field, Input, Notice, PageHeader, Skeleton } from '@platform/ui';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';

const PRESETS = [
  { label: 'Last 7 days', days: 7 },
  { label: 'Last 30 days', days: 30 },
  { label: 'Last 90 days', days: 90 },
];

const Tile = ({ label, value, hint }: { label: string; value: string; hint?: string }) => (
  <Card className="p-5">
    <p className="text-sm text-ink-muted">{label}</p>
    <p className="mt-1 text-2xl font-bold tracking-tight text-ink">{value}</p>
    {hint ? <p className="mt-1 text-xs text-ink-faint">{hint}</p> : null}
  </Card>
);

/** One bar per day. Very long ranges are grouped by week so the bars stay readable. */
const DailyBars = ({ report, country }: { report: Report; country: Country }) => {
  const group = report.daily.length > 62 ? 7 : 1;
  const bars: { label: string; bookings: number }[] = [];
  for (let i = 0; i < report.daily.length; i += group) {
    const slice = report.daily.slice(i, i + group);
    bars.push({
      label: slice[0] ? formatShortDate(slice[0].date, country) : '',
      bookings: slice.reduce((sum, day) => sum + day.bookings, 0),
    });
  }
  const max = Math.max(1, ...bars.map((bar) => bar.bookings));
  return (
    <div>
      <div
        className="flex h-40 items-end gap-px"
        role="img"
        aria-label={`Bookings per ${group === 1 ? 'day' : 'week'}`}
      >
        {bars.map((bar) => (
          <div
            key={bar.label}
            title={`${group === 1 ? '' : 'Week of '}${bar.label}: ${bar.bookings} ${bar.bookings === 1 ? 'booking' : 'bookings'}`}
            className="min-w-px flex-1 rounded-t bg-gradient-brand"
            style={{ height: `${Math.max(bar.bookings > 0 ? 4 : 1, (bar.bookings / max) * 100)}%` }}
          />
        ))}
      </div>
      <div className="mt-2 flex justify-between text-xs text-ink-faint">
        <span>{formatShortDate(report.from, country)}</span>
        <span>{formatShortDate(report.to, country)}</span>
      </div>
    </div>
  );
};

const Ranking = ({
  title,
  rows,
  currency,
}: {
  title: string;
  rows: { key: string; name: string; bookings: number; revenueMinor: number }[];
  currency: Report['currency'];
}) => (
  <Card className="p-5">
    <h2 className="mb-3 font-semibold text-ink">{title}</h2>
    {rows.length === 0 ? (
      <p className="text-sm text-ink-faint">Nothing in this period.</p>
    ) : (
      <ul className="divide-y divide-line">
        {rows.map((row) => (
          <li key={row.key} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span className="min-w-0 truncate text-ink">{row.name}</span>
            <span className="shrink-0 text-ink-muted">
              {row.bookings} · {formatMoney(row.revenueMinor, currency as 'USD' | 'GBP' | 'PKR')}
            </span>
          </li>
        ))}
      </ul>
    )}
  </Card>
);

/** How the business is doing: visits, money, busiest services and people. */
export const ReportsPage = () => {
  const { api } = useSignedIn();
  const business = useBusiness();
  const [today] = useState(() => todayIn(business.timezone));
  const [range, setRange] = useState({ from: addDaysTo(today, -29), to: today });
  const valid = range.from !== '' && range.to !== '' && range.from <= range.to;
  const report = useQuery({
    queryKey: ['report', range.from, range.to],
    queryFn: () => api.report(range.from, range.to),
    enabled: valid,
  });
  const data = report.data;
  const money = (minor: number) => formatMoney(minor, business.currency);
  const percent = (value: number | null) => (value === null ? '–' : `${value}%`);

  return (
    <>
      <PageHeader title="Reports" subtitle="Visits and money for the days you pick." />

      <Card className="mb-6 flex flex-wrap items-end gap-3 p-4">
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((preset) => (
            <Button
              key={preset.days}
              size="sm"
              variant="secondary"
              onClick={() => setRange({ from: addDaysTo(today, -(preset.days - 1)), to: today })}
            >
              {preset.label}
            </Button>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap gap-3">
          <Field label="From">
            {(p) => (
              <Input
                {...p}
                type="date"
                value={range.from}
                max={range.to || undefined}
                onChange={(e) => setRange({ ...range, from: e.target.value })}
              />
            )}
          </Field>
          <Field label="To">
            {(p) => (
              <Input
                {...p}
                type="date"
                value={range.to}
                min={range.from || undefined}
                onChange={(e) => setRange({ ...range, to: e.target.value })}
              />
            )}
          </Field>
        </div>
      </Card>

      {!valid ? (
        <Notice>Pick a start day that is not after the end day.</Notice>
      ) : report.isError ? (
        <Notice>We could not load the report. Pick a range of up to a year and try again.</Notice>
      ) : report.isPending || !data ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : data.totals.bookings === 0 && data.totals.cancelled === 0 && data.totals.noShows === 0 ? (
        <Card>
          <EmptyState
            icon={<BarChart3 />}
            title="No bookings in this period"
            body="Pick other days, or share your booking link to get your first bookings."
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Tile
              label="Bookings"
              value={String(data.totals.bookings)}
              hint={`${data.totals.completed} completed`}
            />
            <Tile
              label="Money from visits done"
              value={money(data.totals.earnedMinor)}
              hint={`${money(data.totals.upcomingMinor)} still to come`}
            />
            <Tile
              label="Missed visits"
              value={percent(data.totals.noShowRate)}
              hint={`${data.totals.noShows} missed, ${data.totals.cancelled} cancelled`}
            />
            <Tile
              label="Booked online"
              value={percent(data.totals.onlineShare)}
              hint={`${data.totals.newClients} new clients`}
            />
          </div>

          <Card className="p-5">
            <div className="mb-4 flex items-baseline justify-between">
              <h2 className="font-semibold text-ink">Bookings over time</h2>
              <p className="text-xs text-ink-faint">
                {formatShortDate(data.from, business.country)} to{' '}
                {formatShortDate(data.to, business.country)}
              </p>
            </div>
            <DailyBars report={data} country={business.country} />
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Ranking
              title="Services"
              currency={data.currency}
              rows={data.services.map((s) => ({ ...s, key: s.serviceId }))}
            />
            <Ranking
              title="Team"
              currency={data.currency}
              rows={data.team.map((s) => ({ ...s, key: s.staffId }))}
            />
          </div>

          {data.promos.length > 0 ? (
            <Card className="p-5">
              <h2 className="mb-3 font-semibold text-ink">Promo codes</h2>
              <ul className="divide-y divide-line">
                {data.promos.map((promo) => (
                  <li key={promo.code} className="flex justify-between py-2 text-sm">
                    <span className="font-semibold tracking-wide text-ink">{promo.code}</span>
                    <span className="text-ink-muted">
                      used {promo.uses} {promo.uses === 1 ? 'time' : 'times'} ·{' '}
                      {money(promo.discountMinor)} off
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>
      )}
    </>
  );
};
