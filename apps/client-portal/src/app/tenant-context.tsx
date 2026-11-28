import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { PublicTenant } from '@platform/contracts';
import type { PublicApi } from '@platform/sdk';
import { applyBrand, Button, EmptyState, Skeleton } from '@platform/ui';
import { CalendarX2, WifiOff } from 'lucide-react';

interface TenantValue {
  api: PublicApi;
  tenant: PublicTenant;
}

const TenantContext = createContext<TenantValue | null>(null);

/** Loads the business once, applies its colours, and shares it with every page. */
export const TenantProvider = ({ api, children }: { api: PublicApi; children: ReactNode }) => {
  const query = useQuery({ queryKey: ['tenant'], queryFn: api.tenant, staleTime: 5 * 60_000 });

  useEffect(() => {
    if (!query.data) return;
    applyBrand(query.data.branding);
    document.title = `Book at ${query.data.name}`;
  }, [query.data]);

  if (query.isPending) {
    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-4 p-6">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-40" />
        <Skeleton className="h-24" />
      </div>
    );
  }

  if (query.isError) {
    const offline = !navigator.onLine;
    return (
      <EmptyState
        icon={offline ? <WifiOff /> : <CalendarX2 />}
        title={offline ? 'You are offline' : 'We could not find this business'}
        body={
          offline ? 'Reconnect to see available times.' : 'Please check the link you were given.'
        }
        action={offline ? <Button onClick={() => query.refetch()}>Try again</Button> : undefined}
      />
    );
  }

  return (
    <TenantContext.Provider value={{ api, tenant: query.data }}>{children}</TenantContext.Provider>
  );
};

export const useTenant = (): TenantValue => {
  const value = useContext(TenantContext);
  if (!value) throw new Error('useTenant must be used inside TenantProvider');
  return value;
};
