// BillQT PWA Service Worker
// The build writes its id and every file of the app here (vite.config.js), so the whole app is saved on the first
// visit and opens with no internet. A new build has a new id: the old saved copy is dropped.
const BUILD_ID = 'dev';
const BUILD_ASSETS = [];
const CACHE_NAME = 'billqt-cache-v5-' + BUILD_ID;
const IMAGE_CACHE = 'billqt-images-v1'; // item pictures (kept across builds)
const PRECACHE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/logo.png',
  '/logo-white.png',
  '/favicon.svg',
  '/favicon.png',
  '/icon-192.png',
  ...BUILD_ASSETS
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      // one by one: a file that cannot be fetched does not stop the others
      return Promise.all(PRECACHE_ASSETS.map((url) => cache.add(url).catch(() => {})));
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME && key !== IMAGE_CACHE).map((key) => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Item pictures stored on Supabase: kept, so the item list shows them with no internet too
  if (event.request.method === 'GET' && url.hostname.includes('supabase') && url.pathname.includes('/storage/v1/object/public/')) {
    event.respondWith(
      caches.open(IMAGE_CACHE).then((cache) => cache.match(event.request).then((hit) => {
        const fresh = fetch(event.request).then((res) => {
          if (res && (res.ok || res.type === 'opaque')) cache.put(event.request, res.clone());
          return res;
        }).catch(() => hit);
        return hit || fresh;
      }))
    );
    return;
  }

  // Never cache API or Supabase requests - always fetch live from network
  if (url.pathname.startsWith('/api') || url.hostname.includes('supabase') || url.hostname.includes('slipzo-api') || url.hostname.includes('billqt-api') || url.hostname === 'api.billqt.com') {
    return;
  }

  // Google Analytics: straight to the network, never through the saved copies
  if (/(^|\.)(googletagmanager|google-analytics|analytics\.google)\.com$/.test(url.hostname)) {
    return;
  }

  // Never cache the development server's source files (a worker left over from a production build on the same
  // address would otherwise keep serving old copies of pages while they are being edited)
  if (url.pathname.startsWith('/src/') || url.pathname.startsWith('/@') || url.pathname.startsWith('/node_modules/') || /[?&]t=\d/.test(url.search)) {
    return;
  }

  // Page navigations are network-first so a new deploy's index.html (and its chunk names) is picked up right away;
  // the cached copy is only used when offline
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200) {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', responseToCache));
        }
        return networkResponse;
      }).catch(() => caches.match('/index.html'))
    );
    return;
  }

  const isAssetResponseValid = (request, response) => {
    if (!response || response.status !== 200 || response.type !== 'basic') {
      return false;
    }
    const contentType = response.headers.get('content-type') || '';
    const isScriptOrStyle = /\.(js|mjs|css)(\?|$)/i.test(new URL(request.url).pathname);
    if (isScriptOrStyle && contentType.includes('text/html')) {
      return false;
    }
    return true;
  };

  // Handle static assets
  if (event.request.method === 'GET') {
    event.respondWith(
      caches.match(event.request).then((cachedResponse) => {
        if (cachedResponse) {
          // Return cached and update in background
          fetch(event.request).then((networkResponse) => {
            if (isAssetResponseValid(event.request, networkResponse)) {
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, networkResponse));
            }
          }).catch(() => {});
          return cachedResponse;
        }

        return fetch(event.request).then((networkResponse) => {
          if (!isAssetResponseValid(event.request, networkResponse)) {
            return networkResponse;
          }
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache);
          });
          return networkResponse;
        });
      })
    );
  }
});
