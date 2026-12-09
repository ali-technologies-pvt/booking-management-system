import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, BellOff } from 'lucide-react';
import { useSignedIn } from '../../app/session';

const supported = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** The browser wants the key as bytes, but we keep it as text. */
const keyBytes = (text: string) => {
  const padded = text
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(text.length / 4) * 4, '=');
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
};

/**
 * The portal's service worker, or undefined when none gets installed (e.g. in local dev, where
 * waiting on `serviceWorker.ready` would hang and leave the bell stuck).
 */
const registration = async (): Promise<ServiceWorkerRegistration | undefined> =>
  (await navigator.serviceWorker.getRegistration()) ??
  Promise.race([
    navigator.serviceWorker.ready,
    new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 5000)),
  ]);

const currentSubscription = async () =>
  (await registration())?.pushManager.getSubscription() ?? null;

/**
 * A bell in the portal frame: turns notifications about new and cancelled online bookings on or
 * off for this phone or computer. Hidden when the browser cannot do it or the platform has no keys.
 */
export const NotificationsToggle = () => {
  const { api } = useSignedIn();
  const queryClient = useQueryClient();
  const config = useQuery({ queryKey: ['push-config'], queryFn: () => api.pushConfig() });
  const device = useQuery({
    queryKey: ['push-device'],
    queryFn: async () => {
      const worker = await registration();
      if (!worker) return 'unavailable' as const;
      return (await worker.pushManager.getSubscription()) ? ('on' as const) : ('off' as const);
    },
    enabled: supported(),
  });

  const change = useMutation({
    mutationFn: async (turnOn: boolean) => {
      if (turnOn) {
        const publicKey = config.data?.publicKey;
        if (!publicKey) return;
        if ((await Notification.requestPermission()) !== 'granted') return;
        const worker = await registration();
        if (!worker) return;
        const subscription = await worker.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes(publicKey),
        });
        const json = subscription.toJSON();
        if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) return;
        await api.pushSubscribe({
          endpoint: json.endpoint,
          keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
        });
      } else {
        const subscription = await currentSubscription();
        if (!subscription) return;
        await api.pushUnsubscribe(subscription.endpoint);
        await subscription.unsubscribe();
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['push-device'] }),
  });

  if (!supported() || !config.data?.publicKey || device.data === 'unavailable') return null;
  const on = device.data === 'on';
  const blocked = Notification.permission === 'denied';
  const label = blocked
    ? 'Notifications are blocked in your browser settings'
    : on
      ? 'Turn off booking notifications on this device'
      : 'Get notified about new bookings on this device';

  return (
    <button
      onClick={() => change.mutate(!on)}
      disabled={blocked || change.isPending || device.isPending}
      className="grid size-9 place-items-center rounded-xl text-ink-faint hover:bg-surface-muted hover:text-ink disabled:opacity-50"
      title={label}
      aria-label={label}
      aria-pressed={on}
    >
      {on ? <Bell className="size-4 text-brand-ink" /> : <BellOff className="size-4" />}
    </button>
  );
};
