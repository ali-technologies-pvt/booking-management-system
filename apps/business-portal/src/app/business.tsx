import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Branding, Country, Currency, TenantSettings } from '@platform/contracts';
import { applyBrand, Skeleton } from '@platform/ui';
import { useSignedIn } from './session';

export interface Business {
  id: string;
  slug: string;
  name: string;
  country: Country;
  currency: Currency;
  timezone: string;
  branding: Branding;
  booking: TenantSettings;
}

const BusinessContext = createContext<Business | null>(null);

/**
 * Loads the signed-in business (profile, branding, rules) once and applies its colours.
 * Also keeps a live connection so the calendar updates the moment anything changes.
 */
export const BusinessProvider = ({ children }: { children: ReactNode }) => {
  const { api, session } = useSignedIn();
  const queryClient = useQueryClient();

  const profile = useQuery({
    queryKey: ['business'],
    queryFn: async (): Promise<Business> => {
      const { profile: p, branding, booking } = await api.settings();
      return { ...p, branding, booking };
    },
    staleTime: 5 * 60_000,
  });

  useEffect(() => {
    if (profile.data) applyBrand(profile.data.branding);
  }, [profile.data]);

  useEffect(() => {
    let socket: WebSocket | null = null;
    let stopped = false;
    let retryMs = 1000;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const connect = () => {
      socket = new WebSocket(api.liveUrl(session.accessToken));
      socket.onopen = () => {
        retryMs = 1000;
      };
      socket.onmessage = () => {
        void queryClient.invalidateQueries({ queryKey: ['appointments'] });
      };
      socket.onclose = () => {
        if (stopped) return;
        timer = setTimeout(connect, retryMs);
        retryMs = Math.min(retryMs * 2, 30_000);
      };
    };
    connect();
    return () => {
      stopped = true;
      clearTimeout(timer);
      socket?.close();
    };
  }, [api, session.accessToken, queryClient]);

  if (!profile.data) {
    return (
      <div className="flex flex-col gap-4 p-8">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-32" />
      </div>
    );
  }
  return <BusinessContext.Provider value={profile.data}>{children}</BusinessContext.Provider>;
};

export const useBusiness = (): Business => {
  const value = useContext(BusinessContext);
  if (!value) throw new Error('useBusiness must be used inside BusinessProvider');
  return value;
};
