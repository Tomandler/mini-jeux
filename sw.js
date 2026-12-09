// Service worker : met tout en cache à la 1re visite -> fonctionne ensuite sans internet.
let VERSION = 'dev';
const cacheName = () => 'duels-' + VERSION;
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const r = await fetch('precache.json', { cache: 'no-store' });
    const { version, files } = await r.json();
    VERSION = version;
    const c = await caches.open(cacheName());
    await c.addAll(files);
    self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const r = await fetch('precache.json', { cache: 'no-store' }).catch(() => null);
    if (r) VERSION = (await r.json()).version;
    for (const k of await caches.keys()) if (k !== cacheName()) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request)));
});
