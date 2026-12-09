// Service worker : met tout en cache à la 1re visite -> fonctionne ensuite sans internet.
// VERSION est réécrite par tools/build-sw.js : un nouveau numéro = le téléphone télécharge la mise à jour.
const VERSION = 'e047647737';
const CACHE = 'duels-' + VERSION;
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const r = await fetch('precache.json', { cache: 'no-store' });
    const { files } = await r.json();
    const c = await caches.open(CACHE);
    await c.addAll(files.map(f => new Request(f, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    return (await c.match(e.request, { ignoreSearch: true })) || fetch(e.request);
  })());
});
