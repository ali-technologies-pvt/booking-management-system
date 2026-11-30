import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, UserPlus } from 'lucide-react';
import { formatDay } from '@platform/sdk';
import { Avatar, Badge, Card, CountUp, EmptyState, PeopleArt, Skeleton } from '@platform/ui';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';
import { bookingLink } from '../../lib/config';

/** Clients who made an account on the booking page: how many, how active, and who. */
export const OnlineAccounts = () => {
  const { api } = useSignedIn();
  const business = useBusiness();
  const overview = useQuery({
    queryKey: ['customer-accounts'],
    queryFn: () => api.customerAccounts(),
  });

  if (overview.isPending) return <Skeleton className="h-64" />;
  const data = overview.data;
  if (!data || data.total === 0) {
    return (
      <Card>
        <EmptyState
          art={<PeopleArt />}
          title="No online accounts yet"
          body={`Clients can make a free account on your booking page to book faster and see their visits. Share ${bookingLink(business.slug)} to get started.`}
        />
      </Card>
    );
  }

  const stats = [
    { label: 'Accounts', value: data.total, note: 'Made on your booking page' },
    { label: 'Active', value: data.active, note: 'Signed in or booked in 30 days' },
    { label: 'Email confirmed', value: data.verified, note: 'Can get email updates' },
    { label: 'New this month', value: data.newThisMonth, note: 'Since the 1st' },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-card)] border border-line bg-line sm:grid-cols-4">
        {stats.map((stat, i) => (
          <div
            key={stat.label}
            className={i === 0 ? 'bg-brand p-5 text-on-brand' : 'bg-surface p-5'}
          >
            <p className={`text-sm ${i === 0 ? 'text-on-brand/80' : 'text-ink-muted'}`}>
              {stat.label}
            </p>
            <CountUp
              value={stat.value}
              className={`mt-1 block text-3xl font-bold ${i === 0 ? 'text-on-brand' : 'text-ink'}`}
            />
            <p className={`mt-1 text-xs ${i === 0 ? 'text-on-brand/70' : 'text-ink-faint'}`}>
              {stat.note}
            </p>
          </div>
        ))}
      </div>
      <Card className="overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line bg-surface-muted/60 text-xs text-ink-faint">
            <tr>
              <th className="px-5 py-3 font-semibold">Account</th>
              <th className="hidden px-3 py-3 font-semibold md:table-cell">Phone</th>
              <th className="px-3 py-3 text-right font-semibold">Bookings</th>
              <th className="hidden px-3 py-3 font-semibold sm:table-cell">Joined</th>
              <th className="hidden px-5 py-3 font-semibold lg:table-cell">Last signed in</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {data.accounts.map((a) => (
              <tr key={a.id} className="transition hover:bg-surface-muted/50">
                <td className="px-5 py-3">
                  <div className="flex items-center gap-3">
                    <Avatar name={a.name} />
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 truncate font-semibold text-ink">
                        {a.name}
                        {a.emailVerified ? (
                          <BadgeCheck
                            className="size-4 shrink-0 text-brand"
                            aria-label="Email confirmed"
                          />
                        ) : null}
                      </p>
                      <p className="truncate text-xs text-ink-faint">{a.email}</p>
                    </div>
                  </div>
                </td>
                <td className="hidden px-3 py-3 text-ink-muted md:table-cell">{a.phone}</td>
                <td className="num px-3 py-3 text-right font-semibold text-ink">
                  {a.bookings || <Badge>None yet</Badge>}
                </td>
                <td className="hidden px-3 py-3 text-ink-muted sm:table-cell">
                  {formatDay(a.createdAt, business.timezone, business.country)}
                </td>
                <td className="hidden px-5 py-3 text-ink-muted lg:table-cell">
                  {a.lastLoginAt
                    ? formatDay(a.lastLoginAt, business.timezone, business.country)
                    : 'Never'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <p className="flex items-center gap-2 text-xs text-ink-faint">
        <UserPlus className="size-3.5" /> Clients can make an account from Sign in on your booking
        page, or after they book.
      </p>
    </div>
  );
};
