const CACHE_NAME = 'echostem-v5';
const VOICE_CACHE_NAME = 'echostem-voice-v1';
const APP_SHELL = ['/', '/index.html', '/manifest.webmanifest', '/icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(APP_SHELL).catch(() => {});
      try {
        const res = await fetch('/precache-manifest.json', { cache: 'no-store' });
        if (res.ok) {
          const assets = await res.json();
          if (Array.isArray(assets) && assets.length > 0) {
            await cache.addAll(assets).catch(() => {});
          }
        }
      } catch {
        // Dev mode has no precache-manifest.json
      }
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME && k !== VOICE_CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET') return;

  // Always network-first for API calls, HTML navigations, and dev module requests
  const isApi = url.pathname.startsWith('/api/');
  const isHtml = event.request.mode === 'navigate' || (event.request.headers.get('accept') || '').includes('text/html');
  const isDevAsset = url.pathname.startsWith('/src/') || url.pathname.startsWith('/@');

  if (isDevAsset) return;

  if (isApi || isHtml) {
    event.respondWith(
      fetch(event.request)
        .then((res) => {
          if (res.ok) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(event.request, clone));
          }
          return res;
        })
        .catch(async () => {
          const hit = await caches.match(event.request);
          if (hit) return hit;
          if (isHtml) return caches.match('/index.html');
          return Response.error();
        })
    );
    return;
  }

  // Cache-first runtime caching for static assets, lazy SRE chunk, and SRE mathmaps
  const isRuntimeCacheable =
    url.pathname.startsWith('/assets/') || url.pathname.startsWith('/sre-mathmaps/');
  event.respondWith(
    caches.match(event.request).then(
      (cached) =>
        cached ||
        fetch(event.request).then((res) => {
          if (res.ok && (isRuntimeCacheable || !isApi)) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(event.request, clone));
          }
          return res;
        })
    )
  );
});
