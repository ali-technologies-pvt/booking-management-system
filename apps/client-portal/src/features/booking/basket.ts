import { useSyncExternalStore } from 'react';
import type { Hold, Service } from '@platform/contracts';

/** One treatment the client has already held a time for, waiting to be booked with the rest. */
export interface BasketItem {
  hold: Hold;
  /** The service as booked, with the package's price and length already applied. */
  service: Service;
  packageId?: string;
  packageName?: string;
  staffName: string;
}

/**
 * The treatments for one visit. Each item holds its own time on the server, so the basket
 * lives only in this tab (session storage) and empties itself once every hold has run out.
 */
const KEY = 'booking:basket';
type Listener = () => void;
const listeners = new Set<Listener>();

const read = (): BasketItem[] => {
  try {
    const raw = sessionStorage.getItem(KEY);
    const items = raw ? (JSON.parse(raw) as BasketItem[]) : [];
    return items.filter((item) => Date.parse(item.hold.expiresAt) > Date.now());
  } catch {
    return [];
  }
};

let current: BasketItem[] = read();

const write = (items: BasketItem[]) => {
  current = items;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    // Private mode: the basket still works for this page view.
  }
  listeners.forEach((listener) => listener());
};

export const basket = {
  items: () => current,
  add: (item: BasketItem) =>
    write(
      [...current.filter((i) => i.hold.holdId !== item.hold.holdId), item].sort((a, b) =>
        a.hold.startsAt.localeCompare(b.hold.startsAt),
      ),
    ),
  remove: (holdId: string) => write(current.filter((i) => i.hold.holdId !== holdId)),
  clear: () => write([]),
};

const subscribe = (listener: Listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useBasket = () => useSyncExternalStore(subscribe, basket.items, basket.items);
