import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { PublicBranch, PublicTenant } from '@platform/contracts';
import type { PublicApi } from '@platform/sdk';
import { applyBrand, Button, EmptyState, Skeleton } from '@platform/ui';
import { CalendarX2, WifiOff } from 'lucide-react';
import { config } from '../lib/config';

/** The public calls, already narrowed to the picked location. */
export type ClientApi = Omit<PublicApi, 'services' | 'staff'> & {
  services: () => ReturnType<PublicApi['services']>;
  staff: () => ReturnType<PublicApi['staff']>;
};

interface TenantValue {
  /** Already narrowed to the picked location: services, team and free times are that branch's. */
  api: ClientApi;
  /** The business, with the picked location's own clock and currency. */
  tenant: PublicTenant;
  /** Open locations, main one first. Empty or one entry means there is nothing to choose. */
  branches: PublicBranch[];
  /** The location the visitor is booking at, or null when the business has only one. */
  branch: PublicBranch | null;
  pickBranch: (id: string) => void;
}

const storeKey = (slug: string) => `client:branch:${slug}`;
const readStored = (slug: string): string | null => {
  try {
    return localStorage.getItem(storeKey(slug));
  } catch {
    return null;
  }
};
const writeStored = (slug: string, id: string) => {
  try {
    localStorage.setItem(storeKey(slug), id);
  } catch {
    // Private windows can refuse storage; the pick still holds for this visit.
  }
};
/** Lists that change with the location. */
const byBranch = new Set(['services', 'staff', 'availability']);

const TenantContext = createContext<TenantValue | null>(null);

/** Loads the business once, applies its colours, and shares it with every page. */
export const TenantProvider = ({ api, children }: { api: PublicApi; children: ReactNode }) => {
  const query = useQuery({ queryKey: ['tenant'], queryFn: api.tenant, staleTime: 5 * 60_000 });
  const list = useQuery({
    queryKey: ['branches'],
    queryFn: api.branches,
    staleTime: 5 * 60_000,
    retry: 1,
  });
  const queryClient = useQueryClient();
  // A "?branch=" link (from a campaign or the branch's own QR code) wins over the last pick.
  const [picked, setPicked] = useState<string | null>(() =>
    new URLSearchParams(window.location.search).get('branch'),
  );
  const branches = useMemo(() => list.data ?? [], [list.data]);
  const slug = query.data?.slug ?? '';
  const branch = useMemo(() => {
    if (branches.length < 2) return null;
    const wanted = picked ?? (slug ? readStored(slug) : null);
    return (
      branches.find((b) => b.id === wanted) ??
      branches.find((b) => b.isDefault) ??
      branches[0] ??
      null
    );
  }, [branches, picked, slug]);

  // Query functions read the branch through a ref, so a refetch never uses an old location.
  const branchRef = useRef<string | undefined>(undefined);
  // Set before any list below starts loading (layout effects run before query subscriptions).
  useLayoutEffect(() => {
    branchRef.current = branch?.id;
  }, [branch]);
  const scoped = useMemo<ClientApi>(
    () => ({
      ...api,
      services: () => api.services(branchRef.current),
      staff: () => api.staff(branchRef.current),
      availability: (serviceId, date, staffId, packageId) =>
        api.availability(serviceId, date, staffId, packageId, branchRef.current),
      availabilityDays: (serviceId, staffId, packageId) =>
        api.availabilityDays(serviceId, staffId, packageId, branchRef.current),
    }),
    [api],
  );
  const pickBranch = useCallback(
    (id: string) => {
      if (slug) writeStored(slug, id);
      branchRef.current = id;
      setPicked(id);
      void queryClient.resetQueries({ predicate: (q) => byBranch.has(String(q.queryKey[0])) });
    },
    [queryClient, slug],
  );
  const tenant = useMemo(
    () =>
      query.data && branch
        ? { ...query.data, timezone: branch.timezone, currency: branch.currency }
        : query.data,
    [query.data, branch],
  );

  useEffect(() => {
    if (!query.data) return;
    applyBrand(query.data.branding);
    document.title = `Book at ${query.data.name}`;
    // Install as this business's own app, opening straight on its booking page.
    const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    const own = `${config.apiUrl.replace(/\/+$/, '')}/v1/public/manifest?tenant=${encodeURIComponent(query.data.slug)}`;
    if (link) link.href = own;
    else {
      const added = document.createElement('link');
      added.rel = 'manifest';
      added.href = own;
      document.head.appendChild(added);
    }
  }, [query.data]);

  if (query.isPending || list.isPending) {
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
    <TenantContext.Provider
      value={{ api: scoped, tenant: tenant ?? query.data, branches, branch, pickBranch }}
    >
      {children}
    </TenantContext.Provider>
  );
};

export const useTenant = (): TenantValue => {
  const value = useContext(TenantContext);
  if (!value) throw new Error('useTenant must be used inside TenantProvider');
  return value;
};
