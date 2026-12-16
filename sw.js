const CACHE_NAME = 'daily-log-v2';
const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon.svg',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Bypass service worker cache for live connectivity probe
  if (url.searchParams.has('_probe')) {
    event.respondWith(fetch(event.request));
    return;
  }

  // Navigation requests: Stale-While-Revalidate for instant offline/weak-signal startup
  if (event.request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = (await cache.match('./index.html'))
        || (await cache.match(event.request, { ignoreSearch: true }))
        || (await cache.match('./'));

      const networkUpdate = fetch('./index.html', { cache: 'no-cache' })
        .then((res) => {
          if (res && res.ok) {
            cache.put('./index.html', res.clone());
          }
          return res;
        })
        .catch(() => null);

      if (cached) {
        event.waitUntil(networkUpdate);
        return cached;
      }

      const fresh = await networkUpdate;
      if (fresh) return fresh;
      return new Response('Offline', { status: 503, statusText: 'Offline' });
    })());
    return;
  }

  // Other same-origin assets: Cache-First with background revalidation
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(event.request, { ignoreSearch: true });

    const networkUpdate = fetch(event.request)
      .then((res) => {
        if (res && res.ok) {
          cache.put(event.request, res.clone());
        }
        return res;
      })
      .catch(() => null);

    if (cached) {
      event.waitUntil(networkUpdate);
      return cached;
    }

    const fresh = await networkUpdate;
    if (fresh) return fresh;
    return new Response('Offline', { status: 503, statusText: 'Offline' });
  })());
});
