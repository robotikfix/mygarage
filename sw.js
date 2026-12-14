/* Robotik MyGarage service worker — v4.0
   - Only successful same-origin responses are cached; failures are never stored.
   - Navigations fall back to the cached app shell; other files never get the HTML page as a substitute.
   - New versions install in the background and wait; the app shows "Update ready" and the user chooses when to reload. */
const V = '4.0';
const C = 'mygarage-v' + V;
const CORE = ['./', 'index.html', `security.js?v=${V}`, `services.js?v=${V}`, `app.js?v=${V}`, `cloud.js?v=${V}`, `config.js?v=${V}`, 'manifest.webmanifest',
  'rf-icon-192.png', 'rf-icon-512.png', 'rf-maskable-512.png', 'logo.png', 'logo-tile.png', 'apple-touch-icon.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(CORE))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('mygarage-') && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('message', e => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });
const good = r => r && r.ok && r.status === 200 && r.type === 'basic';
self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== 'GET' || u.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(r => { if (good(r)) { const c = r.clone(); caches.open(C).then(x => x.put('index.html', c)); } return r; })
      .catch(async () => (await caches.match('index.html')) || Response.error()));
    return;
  }
  e.respondWith((async () => {
    const hit = await caches.match(req);
    if (hit) return hit;                                  // versioned app files: cache first, replaced only by a new worker
    try { const r = await fetch(req); if (good(r) && (u.pathname.includes('/ocr/') || /\.(png|jpg|webp|svg)$/.test(u.pathname))) { const c = r.clone(); caches.open(C).then(x => x.put(req, c)); } return r; }
    catch (err) { return Response.error(); }
  })());
});
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window' }).then(l => l.length ? l[0].focus() : self.clients.openWindow('./'))); });
self.addEventListener('push', e => e.waitUntil(self.registration.showNotification('Robotik MyGarage', { body: 'Open MyGarage to check your reminders and workshop updates.', tag: 'mg-update', icon: 'rf-icon-192.png' })));
