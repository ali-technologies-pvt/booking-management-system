import { useEffect, useRef } from 'react';

/** What a live connection reports: a server event, or "you may have missed something". */
export type LiveSignal = { type: 'resync' } | { type: string; [key: string]: unknown };

/**
 * Keeps a WebSocket to the live updates channel open and calls `onSignal` for each event.
 *
 * Phones and proxies drop quiet connections without telling anyone, so this:
 * - pings every 25 seconds, and reconnects when no answer comes back,
 * - reconnects with a growing delay after a drop,
 * - reconnects straight away when the tab or app comes back to the front,
 * - sends a `resync` signal after every reconnect, because events sent while the
 *   connection was down are gone and the screen must refetch to catch up.
 */
export const useLiveChannel = (url: string | null, onSignal: (signal: LiveSignal) => void) => {
  const handler = useRef(onSignal);
  handler.current = onSignal;

  useEffect(() => {
    if (!url) return;
    let socket: WebSocket | null = null;
    let stopped = false;
    let retryMs = 1000;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    let lastPong = Date.now();
    let connectedBefore = false;

    const open = () => {
      clearTimeout(retry);
      clearInterval(heartbeat);
      socket?.close();
      const current = new WebSocket(url);
      socket = current;
      current.onopen = () => {
        retryMs = 1000;
        lastPong = Date.now();
        if (connectedBefore) handler.current({ type: 'resync' });
        connectedBefore = true;
        heartbeat = setInterval(() => {
          if (Date.now() - lastPong > 60_000) {
            current.close();
            return;
          }
          if (current.readyState === WebSocket.OPEN) current.send('ping');
        }, 25_000);
      };
      current.onmessage = (message) => {
        lastPong = Date.now();
        if (message.data === 'pong') return;
        try {
          handler.current(JSON.parse(String(message.data)) as LiveSignal);
        } catch {
          handler.current({ type: 'resync' });
        }
      };
      current.onclose = () => {
        clearInterval(heartbeat);
        if (stopped || socket !== current) return;
        // Anything could have changed while we were away.
        connectedBefore = true;
        retry = setTimeout(open, retryMs);
        retryMs = Math.min(retryMs * 2, 30_000);
      };
    };

    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (!socket || socket.readyState !== WebSocket.OPEN) {
        retryMs = 1000;
        open();
      } else {
        // Timers sleep while a phone screen is off; catch up on anything missed.
        handler.current({ type: 'resync' });
      }
    };
    const onOnline = () => {
      retryMs = 1000;
      open();
    };

    open();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    return () => {
      stopped = true;
      clearTimeout(retry);
      clearInterval(heartbeat);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      socket?.close();
    };
  }, [url]);
};
