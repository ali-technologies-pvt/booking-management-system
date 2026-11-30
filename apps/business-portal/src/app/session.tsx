import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Session } from '@platform/contracts';
import { createBusinessApi, type BusinessApi } from '@platform/sdk';
import { config } from '../lib/config';

const STORAGE_KEY = 'business:session';

/**
 * A platform admin signing in as this business opens the portal with the session in the
 * address fragment (never sent to a server). Store it and wipe it from the address bar.
 */
const HANDOFF = '#support-session=';
const takeHandoff = () => {
  if (typeof window === 'undefined' || !window.location.hash.startsWith(HANDOFF)) return;
  try {
    const session = JSON.parse(
      decodeURIComponent(window.location.hash.slice(HANDOFF.length)),
    ) as Session;
    if (session.accessToken && Date.parse(session.expiresAt) > Date.now()) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    }
  } catch {
    // A broken link: ignore it and show the sign-in page.
  }
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
};
takeHandoff();

/**
 * A flag cookie (no token in it) that tells the gateway this browser has a signed-in business,
 * so the home address opens the portal instead of the public Seralia website.
 */
export const PORTAL_COOKIE = 'seralia_portal';
const markSignedIn = (session: Session | null) => {
  if (typeof document === 'undefined') return;
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = session
    ? `${PORTAL_COOKIE}=1; Path=/; Max-Age=${60 * 60 * 24 * 30}; SameSite=Lax${secure}`
    : `${PORTAL_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
};

const load = (): Session | null => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      markSignedIn(null);
      return null;
    }
    const session = JSON.parse(raw) as Session;
    const valid = Date.parse(session.expiresAt) > Date.now();
    markSignedIn(valid ? session : null);
    return valid ? session : null;
  } catch {
    return null;
  }
};

const save = (session: Session | null) => {
  markSignedIn(session);
  try {
    if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage blocked (private mode): the session lives until the tab closes.
  }
};

interface SessionValue {
  session: Session | null;
  api: BusinessApi;
  signIn: (session: Session) => void;
  signOut: () => void;
}

const SessionContext = createContext<SessionValue | null>(null);

/** Holds the signed-in staff member and an API client that sends their token. */
export const SessionProvider = ({ children }: { children: ReactNode }) => {
  const [session, setSession] = useState<Session | null>(load);
  const queryClient = useQueryClient();

  // Drop every cached answer so the next person on this device never sees the last one's data.
  const signOut = useCallback(() => {
    save(null);
    setSession(null);
    queryClient.clear();
  }, [queryClient]);

  const signIn = useCallback((next: Session) => {
    save(next);
    setSession(next);
  }, []);

  const api = useMemo(
    () =>
      createBusinessApi({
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

/** For pages behind sign-in: the session is guaranteed to exist. */
export const useSignedIn = () => {
  const { session, ...rest } = useSession();
  if (!session) throw new Error('useSignedIn used on a public page');
  return { session, ...rest };
};
