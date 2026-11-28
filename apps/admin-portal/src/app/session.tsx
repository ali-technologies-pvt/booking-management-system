import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { PlatformSession } from '@platform/contracts';
import { createPlatformApi, type PlatformApi } from '@platform/sdk';
import { config } from '../lib/config';

const STORAGE_KEY = 'platform:session';

const load = (): PlatformSession | null => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as PlatformSession;
    return Date.parse(session.expiresAt) > Date.now() ? session : null;
  } catch {
    return null;
  }
};

const save = (session: PlatformSession | null) => {
  try {
    if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage blocked: the session lasts until the tab closes.
  }
};

interface SessionValue {
  session: PlatformSession | null;
  api: PlatformApi;
  signIn: (session: PlatformSession) => void;
  signOut: () => void;
}

const SessionContext = createContext<SessionValue | null>(null);

/** Holds the signed-in platform admin and an API client that sends their token. */
export const SessionProvider = ({ children }: { children: ReactNode }) => {
  const [session, setSession] = useState<PlatformSession | null>(load);
  const queryClient = useQueryClient();

  const signOut = useCallback(() => {
    save(null);
    setSession(null);
    queryClient.clear();
  }, [queryClient]);

  const signIn = useCallback((next: PlatformSession) => {
    save(next);
    setSession(next);
  }, []);

  const api = useMemo(
    () =>
      createPlatformApi({
        baseUrl: config.apiUrl,
        getToken: () => load()?.accessToken ?? null,
        onUnauthenticated: signOut,
      }),
    [signOut],
  );

  const value = useMemo(() => ({ session, api, signIn, signOut }), [session, api, signIn, signOut]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
};

export const useSession = (): SessionValue => {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
};

export const useSignedIn = () => {
  const { session, ...rest } = useSession();
  if (!session) throw new Error('useSignedIn used on a public page');
  return { session, ...rest };
};
