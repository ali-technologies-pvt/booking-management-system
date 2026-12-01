// Loaded by the generated service worker (see vite.config.ts). Shows team notifications.
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    // Not JSON: show a generic message.
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'Business Portal', {
      body: data.body || '',
      icon: '/icon.svg',
      badge: '/icon.svg',
      data: { url: data.url || '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/', self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((client) => 'focus' in client);
      if (open) {
        // navigate() only works on pages this worker controls; focusing is enough otherwise.
        return open
          .focus()
          .then((client) => client.navigate(target))
          .catch(() => undefined);
      }
      return self.clients.openWindow(target);
    }),
  );
});
