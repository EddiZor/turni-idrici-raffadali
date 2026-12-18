/**
 * Turni Idrici Raffadali — Service Worker offline (cache-first asset + network-first HTML)
 *
 * Questo file viene usato sia:
 * - direttamente in modalità offline/demo (quando OneSignal non è ancora configurato),
 * - sia importato dentro OneSignalSDKWorker.js per ottenere un Service Worker unificato
 *   sullo scope "./" senza conflitti tra due worker distinti.
 */
(() => {
  'use strict';

  const CACHE_NAME = 'turni-idrici-raffadali-v18';

  const PRECACHE_ASSETS = [
    './',
    './index.html',
    './manifest.json',
    './css/style.css',
    './js/config.js',
    './js/i18n.js',
    './js/sheets.js',
    './js/mock-data.js',
    './js/search.js',
    './js/single-instance.js',
    './js/geolocation.js',
    './js/push.js',
    './js/app.js',
    './assets/qr-only.svg',
    './assets/icons/icon.svg',
    './assets/icons/icon-192.png',
    './assets/icons/icon-512.png'
  ];

  self.addEventListener('install', (event) => {
    event.waitUntil(
      caches
        .open(CACHE_NAME)
        .then((cache) => cache.addAll(PRECACHE_ASSETS))
        .then(() => self.skipWaiting())
    );
  });

  self.addEventListener('activate', (event) => {
    event.waitUntil(
      caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter((key) => key.startsWith('turni-idrici-raffadali-') && key !== CACHE_NAME)
              .map((key) => caches.delete(key))
          )
        )
        .then(() => self.clients.claim())
    );
  });

  self.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'SKIP_WAITING') {
      self.skipWaiting();
    }
  });

  self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const targetUrl =
      (event.notification && event.notification.data && event.notification.data.url) || './';

    event.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
        for (const client of clients) {
          if ('focus' in client) {
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
    );
  });

  self.addEventListener('fetch', (event) => {
    const { request } = event;

    // Intercetta solo richieste GET sullo stesso origin (lascia passare Apps Script, Nominatim e OneSignal)
    if (request.method !== 'GET') {
      return;
    }

    const requestUrl = new URL(request.url);
    if (requestUrl.origin !== self.location.origin) {
      return;
    }

    // Non mettere mai in cache version.json: il controllo aggiornamenti deve leggere sempre la rete
    if (requestUrl.pathname.endsWith('/version.json')) {
      return;
    }

    // Strategia network-first con fallback cache per HTML, CSS, JS, manifest e icone app
    // così gli aggiornamenti dell'app (incluse icone e manifest) arrivano subito al primo caricamento.
    const acceptHeader = request.headers.get('accept') || '';
    const isHtmlNavigation =
      request.mode === 'navigate' ||
      acceptHeader.includes('text/html') ||
      requestUrl.pathname.endsWith('/');
    const isAppAsset = /\.(js|css|json|svg|png)$/i.test(requestUrl.pathname);

    if (isHtmlNavigation || isAppAsset) {
      event.respondWith(
        fetch(request)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.ok && networkResponse.type === 'basic') {
              const copy = networkResponse.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return networkResponse;
          })
          .catch(async () => {
            const cached = await caches.match(request, { ignoreSearch: true });
            if (cached) {
              return cached;
            }
            if (isHtmlNavigation) {
              return caches.match('./index.html');
            }
            return new Response('Offline', { status: 503, statusText: 'Offline' });
          })
      );
      return;
    }

    // Strategia cache-first per icone e immagini statiche
    event.respondWith(
      caches.match(request, { ignoreSearch: true }).then((cachedAsset) => {
        if (cachedAsset) {
          return cachedAsset;
        }

        return fetch(request).then((networkResponse) => {
          if (networkResponse && networkResponse.ok && networkResponse.type === 'basic') {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return networkResponse;
        });
      })
    );
  });
})();
