/* Opens the app instantly from cache, then refreshes the cache in the background.
   After you upload a change, it appears the second time you open the app. */
const APP = 'overload-app-3', PICS = 'overload-pictures';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'exercises.js', 'figure.js', 'nutrition.js', 'manifest.json',
  'vendor/chart.umd.min.js', 'fonts/archivo.woff2', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(APP).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  // Only touch this app's caches: other sites on the same github.io address share the storage.
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('overload-app-') && k !== APP).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    if (!url.href.startsWith(self.registration.scope)) return;
    const key = req.mode === 'navigate' ? new URL('./', self.registration.scope).href : req;
    e.respondWith(caches.open(APP).then(async c => {
      const hit = await c.match(key, { ignoreSearch: true });
      const net = fetch(req.mode === 'navigate' ? key : req, { cache: 'no-cache' }).then(r => { if (r.ok) return c.put(key, r.clone()).then(() => r); return r; });
      if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
      return net;
    }));
  } else if (req.destination === 'image') {
    // Pictures you link to are kept for offline use once seen.
    e.respondWith(caches.open(PICS).then(async c => {
      const hit = await c.match(req); if (hit) return hit;
      const r = await fetch(req); if (r.ok || r.type === 'opaque') c.put(req, r.clone()); return r;
    }));
  }
});
