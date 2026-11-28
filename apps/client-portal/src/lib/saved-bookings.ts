/**
 * Bookings made or opened on this device, so "My bookings" works without an account.
 * Only the booking id and its private link key are kept, per business. If storage is
 * blocked, the list is simply empty and the links in messages still work.
 */
export interface SavedBooking {
  id: string;
  key: string;
}

const storageKey = (tenant: string) => `client:bookings:${tenant}`;
const LIMIT = 50;

export const loadSavedBookings = (tenant: string): SavedBooking[] => {
  try {
    const raw = localStorage.getItem(storageKey(tenant));
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list)
      ? list.filter(
          (item): item is SavedBooking =>
            typeof item?.id === 'string' && typeof item?.key === 'string',
        )
      : [];
  } catch {
    return [];
  }
};

const store = (tenant: string, list: SavedBooking[]) => {
  try {
    localStorage.setItem(storageKey(tenant), JSON.stringify(list.slice(0, LIMIT)));
  } catch {
    // Storage blocked or full: nothing to do, the links in messages still work.
  }
};

export const saveBooking = (tenant: string, booking: SavedBooking) => {
  const rest = loadSavedBookings(tenant).filter((b) => b.id !== booking.id);
  store(tenant, [{ id: booking.id, key: booking.key }, ...rest]);
};

export const forgetBooking = (tenant: string, id: string) => {
  store(
    tenant,
    loadSavedBookings(tenant).filter((b) => b.id !== id),
  );
};

export const manageLink = (booking: { id: string; linkKey: string }) =>
  `/bookings/${booking.id}/${booking.linkKey}`;
