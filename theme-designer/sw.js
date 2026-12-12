const CACHE_NAME = 'themecad-pwa-v11';
const ASSETS = [
  './',
  './index.html',
  './index.js',
  './ui-theme.themecad.js',
  './ui-tokens.css',
  './ui-themes.js',
  './ui-theme-switcher.js',
  './ui/logger.js',
  './theme.tcad',
  './preview.html',
  './preview.css',
  './onboarding.html',
  './onboarding.md',
  './language.html',
  './language.md',
  './pointcad-cli.html',
  './pointcad-cli.md',
  './pointcad-language.html',
  './pointcad-language.md',
  './themecad.mjs',
  './pointcad.mjs',
  './demo/index.html',
  './demo/truss.pcad',
  './samples/manifest.js',
  './samples/tetrahedron.pcad',
  './samples/octahedron.pcad',
  './samples/icosahedron.pcad',
  './samples/four-bar.pcad',
  './samples/tripod.pcad',
  './samples/cantilever.pcad',
  './samples/parallelogram-lift.pcad',
  './samples/guyed-mast.pcad',
  './samples/tensegrity-prism.pcad',
  './samples/geodesic-dome.pcad',
  './samples/strandbeest-leg.pcad',
  './samples/stewart-platform.pcad',
  './samples/delta-robot.pcad',
  './manifest.webmanifest',
  './favicon.svg',
  './favicon-32.png',
  './apple-touch-icon.png',
  './icon-192.png',
  './icon-512.png',
  './maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          ASSETS.map((url) =>
            cache.add(url).catch((err) => console.warn(`[sw] Failed to pre-cache "${url}":`, err))
          )
        )
      )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.location.origin)) return;
  event.respondWith(
    fetch(req)
      .then((resp) => {
        if (resp && resp.ok) {
          const copy = resp.clone();
          caches
            .open(CACHE_NAME)
            .then((c) => c.put(req, copy))
            .catch((err) => {
              console.warn('[sw] Cache put failed:', err);
            });
        }
        return resp;
      })
      .catch(async (err) => {
        const hit =
          (await caches.match(req)) ??
          (req.mode === 'navigate' ? await caches.match('./index.html') : null);
        if (hit) return hit;
        console.error('[sw] Network failed and no cached response for', req.url, err);
        return Response.error();
      })
  );
});
