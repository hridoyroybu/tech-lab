// Tech Lab — Push Notification Service Worker
// Handles incoming push events and notification clicks.

self.addEventListener('push', (event) => {
  let data = { title: 'Tech Lab', body: 'You have a new notification.', url: '/' };

  if (event.data) {
    try { data = { ...data, ...event.data.json() }; } catch { /* ignore */ }
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      // Always send in-app message so open tabs show the banner
      clients.forEach((client) =>
        client.postMessage({ type: 'push-received', title: data.title, body: data.body })
      );

      // Chrome suppresses OS notification popups when the site tab is focused.
      // Only show the OS notification when no window is currently focused —
      // i.e. the user is in another app or the tab is in the background.
      const anyFocused = clients.some((c) => c.focused);

      if (!anyFocused) {
        return self.registration.showNotification(data.title, {
          body: data.body,
          icon: '/favicon.svg',
          badge: '/favicon.svg',
          tag: 'tech-lab-' + Date.now(), // unique tag — never silently replaced
          data: { url: data.url },
        });
      }
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // Focus an existing window if one is open
      for (const client of clientList) {
        if (client.url && 'focus' in client) return client.focus();
      }
      // Otherwise open a new window
      if (clients.openWindow) return clients.openWindow(event.notification.data?.url ?? '/');
    })
  );
});
