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

const currentSubscription = async () => {
  const registration = await navigator.serviceWorker.ready;
  return registration.pushManager.getSubscription();
};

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
    queryFn: async () => (await currentSubscription()) !== null,
    enabled: supported(),
  });

  const change = useMutation({
    mutationFn: async (turnOn: boolean) => {
      if (turnOn) {
        const publicKey = config.data?.publicKey;
        if (!publicKey) return;
        if ((await Notification.requestPermission()) !== 'granted') return;
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.subscribe({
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

  if (!supported() || !config.data?.publicKey) return null;
  const on = device.data === true;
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
