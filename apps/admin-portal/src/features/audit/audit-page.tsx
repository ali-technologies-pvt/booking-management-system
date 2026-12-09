import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { ScrollText } from 'lucide-react';
import { Card, EmptyState, PageHeader, Segmented, Skeleton } from '@platform/ui';
import { useSignedIn } from '../../app/session';
import { actionLabel, formatDateTime } from '../../lib/format';

type Filter = 'platform.' | 'user.login' | 'tenant.' | '';

/** Who did what, when, from where. Newest first, the last 100 entries per filter. */
export const AuditPage = () => {
  const { api } = useSignedIn();
  const [filter, setFilter] = useState<Filter>('platform.');
  const entries = useQuery({
    queryKey: ['platform', 'audit', filter],
    queryFn: () => api.audit(filter ? { action: filter } : {}),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title="Audit log"
        subtitle="Every change made from Super Admin is recorded here and cannot be edited."
        actions={
          <Segmented
            label="Show"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'platform.', label: 'Platform team' },
              { value: 'user.login', label: 'Staff sign-ins' },
              { value: 'tenant.', label: 'Sign-ups' },
              { value: '', label: 'Everything' },
            ]}
          />
        }
      />
      <Card className="overflow-hidden">
        {!entries.data ? (
          <Skeleton className="m-4 h-72" />
        ) : entries.data.length === 0 ? (
          <EmptyState
            icon={<ScrollText className="size-5" />}
            title="Nothing recorded yet"
            body="Entries appear as soon as something happens."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-surface-muted text-ink-muted">
                <tr>
                  <th className="px-5 py-3 font-medium">When</th>
                  <th className="px-5 py-3 font-medium">What</th>
                  <th className="px-5 py-3 font-medium">Business</th>
                  <th className="px-5 py-3 font-medium">Who</th>
                  <th className="px-5 py-3 font-medium">From</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {entries.data.map((e) => (
                  <tr key={e.id} className="align-top hover:bg-surface-muted">
                    <td className="px-5 py-3 whitespace-nowrap text-ink-muted">
                      {formatDateTime(e.at)}
                    </td>
                    <td className="px-5 py-3">
                      <p className="font-semibold text-ink">{actionLabel(e.action)}</p>
                      {e.note ? <p className="text-ink-muted">{e.note}</p> : null}
                    </td>
                    <td className="px-5 py-3">
                      {e.tenantId && e.tenantName ? (
                        <Link
                          to={`/businesses/${e.tenantId}`}
                          className="font-medium text-brand-ink"
                        >
                          {e.tenantName}
                        </Link>
                      ) : (
                        <span className="text-ink-faint">
                          {e.tenantId ? 'Deleted' : 'Platform'}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-ink">{e.actorName ?? 'System'}</td>
                    <td className="px-5 py-3 text-ink-faint">{e.ip ?? 'Unknown'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
};
