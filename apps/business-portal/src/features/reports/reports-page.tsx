import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { Report } from '@platform/contracts';
import { addDaysTo, formatMoney, formatShortDate, todayIn } from '@platform/sdk';
import {
  AreaChart,
  BarChart,
  Card,
  ChartArt,
  CountUp,
  Donut,
  EmptyState,
  Input,
  Notice,
  PageHeader,
  Panel,
  RankBars,
  Segmented,
  Skeleton,
} from '@platform/ui';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';
import { compactMoney, wholeMoney } from '../../lib/money';

type Preset = '7' | '30' | '90' | 'custom';

const PRESETS: { value: Preset; label: string }[] = [
  { value: '7', label: '7 days' },
  { value: '30', label: '30 days' },
  { value: '90', label: '90 days' },
  { value: 'custom', label: 'Custom' },
];

/** Long ranges are grouped by week so each bar or point stays readable. */
const series = (
  report: Report,
  pick: (d: Report['daily'][number]) => number,
  country: 'US' | 'GB' | 'PK',
) => {
  const group = report.daily.length > 62 ? 7 : 1;
  const out: { label: string; value: number; note: string }[] = [];
  for (let i = 0; i < report.daily.length; i += group) {
    const slice = report.daily.slice(i, i + group);
    const visits = slice.reduce((sum, d) => sum + d.bookings, 0);
    out.push({
      label: `${group === 1 ? '' : 'Week of '}${slice[0] ? formatShortDate(slice[0].date, country) : ''}`,
      value: slice.reduce((sum, d) => sum + pick(d), 0),
      note: `${visits} ${visits === 1 ? 'visit' : 'visits'}`,
    });
  }
  return out;
};

/** How the business is doing: visits, money, busiest treatments and people. */
export const ReportsPage = () => {
  const { api } = useSignedIn();
  const business = useBusiness();
  const [today] = useState(() => todayIn(business.timezone));
  const [preset, setPreset] = useState<Preset>('30');
  const [range, setRange] = useState({ from: addDaysTo(today, -29), to: today });
  const [measure, setMeasure] = useState<'money' | 'visits'>('money');
  const valid = range.from !== '' && range.to !== '' && range.from <= range.to;
  const report = useQuery({
    queryKey: ['report', range.from, range.to],
    queryFn: () => api.report(range.from, range.to),
    enabled: valid,
  });
  const data = report.data;
  const money = (minor: number) => wholeMoney(minor, business.currency);

  const choose = (value: Preset) => {
    setPreset(value);
    if (value !== 'custom') setRange({ from: addDaysTo(today, -(Number(value) - 1)), to: today });
  };

  return (
    <>
      <PageHeader
        title="Reports"
        subtitle={
          data
            ? `${formatShortDate(data.from, business.country)} to ${formatShortDate(data.to, business.country)}`
            : 'Visits and money for the days you pick.'
        }
        actions={<Segmented label="Period" value={preset} onChange={choose} options={PRESETS} />}
      />

      {preset === 'custom' ? (
        <div className="mb-6 flex flex-wrap items-center gap-3 animate-fade">
          <Input
            type="date"
            aria-label="From"
            className="w-auto"
            value={range.from}
            max={range.to || undefined}
            onChange={(e) => setRange({ ...range, from: e.target.value })}
          />
          <span className="text-sm text-ink-faint">to</span>
          <Input
            type="date"
            aria-label="To"
            className="w-auto"
            value={range.to}
            min={range.from || undefined}
            onChange={(e) => setRange({ ...range, to: e.target.value })}
          />
        </div>
      ) : null}

      {!valid ? (
        <Notice>Pick a start day that is not after the end day.</Notice>
      ) : report.isError ? (
        <Notice>We could not load the report. Pick a range of up to a year and try again.</Notice>
      ) : report.isPending || !data ? (
        <div className="flex flex-col gap-6">
          <Skeleton className="h-32" />
          <Skeleton className="h-80" />
        </div>
      ) : data.totals.bookings === 0 && data.totals.cancelled === 0 && data.totals.noShows === 0 ? (
        <Card>
          <EmptyState
            art={<ChartArt />}
            title="No bookings in this period"
            body="Pick other days, or share your booking link to get your first bookings."
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-card)] border border-line bg-line lg:grid-cols-4">
            {[
              {
                label: 'Takings',
                value: <CountUp value={data.totals.earnedMinor} format={money} />,
                note: `${money(data.totals.upcomingMinor)} still to come`,
              },
              {
                label: 'Visits',
                value: <CountUp value={data.totals.bookings} />,
                note: `${data.totals.completed} done`,
              },
              {
                label: 'Missed visits',
                value:
                  data.totals.noShowRate === null ? (
                    '–'
                  ) : (
                    <CountUp value={data.totals.noShowRate} format={(n) => `${Math.round(n)}%`} />
                  ),
                note: `${data.totals.noShows} missed, ${data.totals.cancelled} cancelled`,
              },
              {
                label: 'Booked online',
                value:
                  data.totals.onlineShare === null ? (
                    '–'
                  ) : (
                    <CountUp value={data.totals.onlineShare} format={(n) => `${Math.round(n)}%`} />
                  ),
                note: `${data.totals.newClients} new clients`,
              },
            ].map((tile, i) => (
              <div
                key={tile.label}
                className={`p-5 sm:p-6 ${i === 0 ? 'bg-brand text-on-brand' : 'bg-surface text-ink'}`}
              >
                <p className={`text-sm ${i === 0 ? 'text-on-brand/80' : 'text-ink-muted'}`}>
                  {tile.label}
                </p>
                <p className="mt-1 font-display text-[2rem] leading-none font-bold sm:text-[2.5rem]">
                  {tile.value}
                </p>
                <p className={`mt-2 text-xs ${i === 0 ? 'text-on-brand/75' : 'text-ink-faint'}`}>
                  {tile.note}
                </p>
              </div>
            ))}
          </div>

          <Panel
            title={measure === 'money' ? 'Takings over time' : 'Visits over time'}
            subtitle={
              data.daily.length > 62 ? 'Grouped by week' : 'Per day, from visits that took place'
            }
            action={
              <Segmented
                label="Measure"
                value={measure}
                onChange={setMeasure}
                options={[
                  { value: 'money', label: 'Takings' },
                  { value: 'visits', label: 'Visits' },
                ]}
              />
            }
          >
            {measure === 'money' ? (
              <AreaChart
                key={`${data.from}-money`}
                ariaLabel="Takings over time"
                data={series(data, (d) => d.revenueMinor, business.country)}
                format={(n) => formatMoney(Math.round(n), business.currency)}
                height={260}
              />
            ) : (
              <BarChart
                key={`${data.from}-visits`}
                ariaLabel="Visits over time"
                data={series(data, (d) => d.bookings, business.country)}
                format={(n) => String(Math.round(n))}
                height={260}
              />
            )}
          </Panel>

          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="Treatments" subtitle="Share of takings">
              {data.services.length === 0 ? (
                <p className="text-sm text-ink-faint">Nothing in this period.</p>
              ) : (
                <Donut
                  ariaLabel="Takings by treatment"
                  data={data.services.map((s) => ({ label: s.name, value: s.revenueMinor }))}
                  format={(n) => compactMoney(n, business.currency)}
                  centre={<CountUp value={data.services.length} />}
                  centreLabel="treatments"
                />
              )}
            </Panel>
            <Panel title="Team" subtitle="Takings per person">
              {data.team.length === 0 ? (
                <p className="text-sm text-ink-faint">Nothing in this period.</p>
              ) : (
                <RankBars
                  format={money}
                  rows={data.team.map((t) => ({
                    key: t.staffId,
                    label: t.name,
                    value: t.revenueMinor,
                    detail: `${t.bookings} ${t.bookings === 1 ? 'visit' : 'visits'}`,
                  }))}
                />
              )}
            </Panel>
          </div>

          {data.promos.length > 0 ? (
            <Panel title="Promo codes" subtitle="What each code was used for">
              <RankBars
                format={(n) => `${n} ${n === 1 ? 'use' : 'uses'}`}
                rows={data.promos.map((p) => ({
                  key: p.code,
                  label: <span className="font-semibold tracking-wide">{p.code}</span>,
                  value: p.uses,
                  detail: `${money(p.discountMinor)} off`,
                }))}
              />
            </Panel>
          ) : null}
        </div>
      )}
    </>
  );
};
