const C = 'mygarage-v3.7.1';
const FILES = ['./', 'index.html', 'app.js', 'services.js', 'config.js', 'manifest.webmanifest', 'rf-icon-192.png', 'rf-icon-512.png', 'rf-maskable-512.png', 'logo.png', 'logo-tile.png', 'apple-touch-icon.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(FILES))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('mygarage-') && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return;
  // network first for app files so updates arrive; cache fallback offline
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(C).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window' }).then(l => l.length ? l[0].focus() : self.clients.openWindow('./'))); });
self.addEventListener('push', e => e.waitUntil(self.registration.showNotification('Robotik MyGarage', { body: 'Open MyGarage to check your reminders and workshop updates.', tag: 'mg-update', icon: 'rf-icon-192.png' })));
