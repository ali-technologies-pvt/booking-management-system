import { useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLiveChannel } from '@platform/ui';
import { useTenant } from '../../app/tenant-context';

/**
 * Keeps every screen of the booking site honest. When anyone holds, books, cancels or moves
 * a visit, or the business changes its hours, the server pushes an event and we refetch free
 * times and the client's own bookings, so changes show within about a second. After a
 * dropped connection or a phone waking up, everything is refetched to catch up.
 */
export const useLiveSlots = () => {
  const { api } = useTenant();
  const queryClient = useQueryClient();
  const url = useMemo(() => api.liveUrl(), [api]);

  useLiveChannel(url, (signal) => {
    void queryClient.invalidateQueries({ queryKey: ['availability'] });
    if (signal.type !== 'slot.held' && signal.type !== 'slot.released') {
      void queryClient.invalidateQueries({ queryKey: ['my-booking'] });
      void queryClient.invalidateQueries({ queryKey: ['account', 'bookings'] });
      if (signal.type === 'schedule.changed' || signal.type === 'resync') {
        void queryClient.invalidateQueries({ queryKey: ['profile'] });
        void queryClient.invalidateQueries({ queryKey: ['staff'] });
      }
    }
  });
};
