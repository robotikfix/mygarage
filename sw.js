/* Robotik MyGarage service worker — v5.7.0
   - Only successful same-origin responses are cached; failures are never stored.
   - Navigations fall back to the cached app shell; other files never get the HTML page as a substitute.
   - New versions install in the background and wait; the app shows "Update ready" and the user chooses when to reload.
   - v4.1 separates three kinds of pages:
       app (MyGarage)              cache-first, versioned, offline app shell
       public (portal, privacy)    network-first, own cache, offline copy
       private (admin, provider)   network-only, never stored on the device, no app-shell substitute
     API calls (other origins) are never touched. */
const V = '5.7.0';
const C = 'mygarage-v' + V;
const CORE = ['./', 'index.html', `security.js?v=${V}`, `services.js?v=${V}`, `datefield.js?v=${V}`, `app.js?v=${V}`, `cloud.js?v=${V}`, `search.js?v=${V}`, `warnlights.js?v=${V}`, `ai-core.js?v=${V}`, `ai.js?v=${V}`, `vpics.js?v=${V}`, `fuelsnap.js?v=${V}`, `move.js?v=${V}`, `support.js?v=${V}`, `config.js?v=${V}`, 'manifest.webmanifest',
  'rf-icon-192.png', 'rf-icon-512.png', 'rf-maskable-512.png', 'logo.png', 'logo-tile.png', 'apple-touch-icon.png', 'fonts/inter-400.woff2', 'fonts/inter-500.woff2', 'fonts/inter-600.woff2', 'fonts/inter-700.woff2'];
const PUB = 'mygarage-public-v' + V;
const PUBLIC = ['portal.html', 'privacy.html', 'cookies.html', 'web/web.css', 'web/web.js', 'web/portal.js'];
const PRIVATE = /\/(admin|provider|reset)\.html$|\/web\/(admin|provider|reset)\.js$/;   // reset.html carries a one-time key, so it is never stored
const isPublic = p => PUBLIC.some(f => p.endsWith('/' + f));
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(CORE))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('mygarage-') && x !== C && x !== PUB).map(x => caches.delete(x))))
  .then(() => caches.open(C)).then(c => c.keys()).then(ks => Promise.all(ks.filter(r => PRIVATE.test(new URL(r.url).pathname)).map(r => caches.open(C).then(c => c.delete(r))))).then(() => self.clients.claim())));
self.addEventListener('message', e => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });
const good = r => r && r.ok && r.status === 200 && r.type === 'basic';
const OFFLINE_PRIVATE = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline</title><body style="font:16px system-ui;padding:24px"><h2>You are offline</h2><p>The Robotik Fix staff and provider dashboards are never stored on this device. Connect to the internet and reload.</p></body>';
self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== 'GET' || u.origin !== self.location.origin) return;
  if (PRIVATE.test(u.pathname)) {                                  // private: always from the network, never cached
    e.respondWith(fetch(req, { cache: 'no-store' }).catch(() => req.mode === 'navigate' ? new Response(OFFLINE_PRIVATE, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }) : Response.error()));
    return;
  }
  if (isPublic(u.pathname)) {                                      // public: fresh when online, last copy when offline
    e.respondWith(fetch(req).then(r => { if (good(r)) { const c = r.clone(); caches.open(PUB).then(x => x.put(req, c)); } return r; })
      .catch(async () => (await caches.match(req, { cacheName: PUB, ignoreSearch: true })) || Response.error()));
    return;
  }
  if (req.mode === 'navigate') {                                   // the app
    e.respondWith(fetch(req).then(r => { if (good(r)) { const c = r.clone(); caches.open(C).then(x => x.put('index.html', c)); } return r; })
      .catch(async () => (await caches.match('index.html', { cacheName: C })) || Response.error()));
    return;
  }
  e.respondWith((async () => {
    const hit = await caches.match(req, { cacheName: C });
    if (hit) return hit;                                  // versioned app files: cache first, replaced only by a new worker
    try { const r = await fetch(req); if (good(r) && (u.pathname.includes('/ocr/') || /\.(png|jpg|webp|svg)$/.test(u.pathname))) { const c = r.clone(); caches.open(C).then(x => x.put(req, c)); } return r; }
    catch (err) { return Response.error(); }
  })());
});
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window' }).then(l => l.length ? l[0].focus() : self.clients.openWindow('./'))); });
self.addEventListener('push', e => e.waitUntil(self.registration.showNotification('Robotik MyGarage', { body: 'Open MyGarage to check your reminders and workshop updates.', tag: 'mg-update', icon: 'rf-icon-192.png' })));
