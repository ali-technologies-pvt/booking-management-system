import { useSyncExternalStore } from 'react';
import type { CustomerSession } from '@platform/contracts';

/**
 * The signed-in client, per business, kept on this device. If storage is blocked the client
 * is simply signed out after a reload; booking still works.
 */
const key = (tenant: string) => `client:account:${tenant}`;
const listeners = new Set<() => void>();
const cache = new Map<string, CustomerSession | null>();

const read = (tenant: string): CustomerSession | null => {
  if (cache.has(tenant)) return cache.get(tenant) ?? null;
  let value: CustomerSession | null = null;
  try {
    const raw = localStorage.getItem(key(tenant));
    const parsed = raw ? (JSON.parse(raw) as CustomerSession) : null;
    value = parsed && Date.parse(parsed.expiresAt) > Date.now() ? parsed : null;
  } catch {
    value = null;
  }
  cache.set(tenant, value);
  return value;
};

export const loadCustomerSession = read;

export const saveCustomerSession = (tenant: string, session: CustomerSession | null) => {
  cache.set(tenant, session);
  try {
    if (session) localStorage.setItem(key(tenant), JSON.stringify(session));
    else localStorage.removeItem(key(tenant));
  } catch {
    // Private mode: the session lasts until the page is closed.
  }
  listeners.forEach((l) => l());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useCustomerSession = (tenant: string) =>
  useSyncExternalStore(
    subscribe,
    () => read(tenant),
    () => null,
  );
