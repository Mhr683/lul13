// Loaded into the app's own service worker (sw.js, vite.config.ts workbox.importScripts). Shows the messages the store sends
// while it is closed (server/pushMessages.ts), and opens the right page when a notification is tapped (also those of
// src/services/sellerAlerts.ts and the customer's bell). Never register this file on its own: a second service
// worker on the same site replaces sw.js and the app reloads itself over and over.
self.addEventListener('push', (event) => {
  let m = {};
  try {
    m = event.data ? event.data.json() : {};
  } catch {
    /* not one of ours: the general text below */
  }
  const seller = String(m.url || '').startsWith('/seller');
  event.waitUntil(
    self.registration.showNotification(String(m.title || 'News from the store'), {
      body: String(m.body || ''),
      icon: seller ? '/seller-192x192.png' : '/pwa-192x192.png',
      badge: seller ? '/seller-192x192.png' : '/pwa-192x192.png',
      tag: String(m.tag || 'store'),
      data: { url: String(m.url || '/'), tab: m.tab, page: true },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  // Only pages of this site
  let target = new URL('/', self.location.origin);
  try {
    const u = new URL(data.url || '/', self.location.origin);
    if (u.origin === self.location.origin) target = u;
  } catch {
    /* the front page */
  }
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const windows = list.filter((c) => 'focus' in c);
      // Seller Center shows the tab by itself; another page is opened beside what is open, so nothing typed is lost
      const open = data.tab
        ? windows.find((c) => new URL(c.url).pathname.startsWith('/seller')) || (data.page ? null : windows[0])
        : data.page
          ? windows.find((c) => c.url.split('#')[0] === target.href)
          : windows[0];
      if (!open) return self.clients.openWindow(target.href);
      open.postMessage({ type: 'seller-alert-open', tab: data.tab });
      return open.focus();
    })
  );
});
