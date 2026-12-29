// v.0.4.0 2026-12-29 | Shows reminders when the app is closed. It keeps no pages, so you always see the newest version.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => e.waitUntil((async () => {
  let n = { title: 'Your assistant', text: 'There is something for you.', page: 'today' };
  try { const r = await fetch('/api/nudge', { credentials: 'same-origin' }); if (r.ok) n = await r.json(); } catch { /* shows the general text */ }
  await self.registration.showNotification(n.title, { body: n.text, icon: '/icon-180.png', badge: '/icon-180.png', tag: 'assistant', renotify: true, data: { page: n.page } });
})()));
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const url = `/#/${e.notification.data?.page || 'today'}`, open = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true }))[0];
    if (open) { await open.focus(); return open.navigate ? open.navigate(url).catch(() => {}) : undefined; }
    return self.clients.openWindow(url);
  })());
});
