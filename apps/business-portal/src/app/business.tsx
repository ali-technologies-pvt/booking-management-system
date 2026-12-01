import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Branding, Country, Currency, TenantSettings } from '@platform/contracts';
import { applyBrand, Preloader, useLiveChannel } from '@platform/ui';
import { useSignedIn } from './session';

export interface Business {
  id: string;
  slug: string;
  name: string;
  country: Country;
  currency: Currency;
  /** The business's own currency (service prices), even while one branch is picked. */
  homeCurrency: Currency;
  timezone: string;
  branding: Branding;
  booking: TenantSettings;
}

export const BusinessContext = createContext<Business | null>(null);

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
      return { ...p, homeCurrency: p.currency, branding, booking };
    },
    staleTime: 5 * 60_000,
  });

  useEffect(() => {
    if (profile.data) applyBrand(profile.data.branding);
  }, [profile.data]);

  // Live updates: a booking made, moved or cancelled anywhere shows here within a second.
  const liveUrl = useMemo(() => api.liveUrl(session.accessToken), [api, session.accessToken]);
  useLiveChannel(liveUrl, (signal) => {
    for (const key of ['appointments', 'report', 'clients', 'client', 'availability', 'patient']) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
    if (signal.type === 'schedule.changed' || signal.type === 'resync') {
      void queryClient.invalidateQueries({ queryKey: ['staff'] });
    }
  });

  if (!profile.data) return <Preloader label="Opening your dashboard" />;
  return <BusinessContext.Provider value={profile.data}>{children}</BusinessContext.Provider>;
};

export const useBusiness = (): Business => {
  const value = useContext(BusinessContext);
  if (!value) throw new Error('useBusiness must be used inside BusinessProvider');
  return value;
};
