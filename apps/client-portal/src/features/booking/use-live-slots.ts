import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTenant } from '../../app/tenant-context';

/**
 * Keeps the time grid honest: when anyone holds or books a slot, the server pushes an event
 * and we refetch availability, so the slot greys out here within about a second.
 * Reconnects with a growing delay if the connection drops.
 */
export const useLiveSlots = () => {
  const { api } = useTenant();
  const queryClient = useQueryClient();

  useEffect(() => {
    let socket: WebSocket | null = null;
    let retryMs = 1000;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const connect = () => {
      socket = new WebSocket(api.liveUrl());
      socket.onopen = () => {
        retryMs = 1000;
      };
      socket.onmessage = () => {
        void queryClient.invalidateQueries({ queryKey: ['availability'] });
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
  }, [api, queryClient]);
};
