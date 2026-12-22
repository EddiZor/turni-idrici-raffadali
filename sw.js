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

  const CACHE_NAME = 'turni-idrici-raffadali-v21';

  function isIOSWorker() {
    const ua = (self.navigator && self.navigator.userAgent) || '';
    return /iPad|iPhone|iPod/i.test(ua);
  }

  async function setWorkerAppBadge(count) {
    if (!self.navigator || typeof self.navigator.setAppBadge !== 'function') {
      return;
    }
    try {
      const numericCount = Number.isFinite(count) && count > 0 ? Math.floor(count) : 1;
      if (isIOSWorker()) {
        // Su iOS/iPadOS Safari richiede un intero > 0 per mostrare il badge rosso sull'icona Home
        await self.navigator.setAppBadge(numericCount);
      } else {
        // Stato "flag" (pallino) per browser/OS che supportano la Badging API
        await self.navigator.setAppBadge();
      }
    } catch {
      // Non bloccante sui browser che non supportano la Badging API
    }
  }

  async function clearWorkerAppBadge() {
    if (!self.navigator || typeof self.navigator.clearAppBadge !== 'function') {
      return;
    }
    try {
      await self.navigator.clearAppBadge();
    } catch {
      // Non bloccante
    }
  }

  async function syncWorkerAppBadgeFromNotifications() {
    try {
      const notifications = await self.registration.getNotifications();
      if (notifications && notifications.length > 0) {
        await setWorkerAppBadge(notifications.length);
      } else {
        await clearWorkerAppBadge();
      }
    } catch {
      // Non bloccante
    }
  }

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
    './assets/icons/apple-touch-icon-180.png',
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
    if (!event.data || !event.data.type) {
      return;
    }

    if (event.data.type === 'SKIP_WAITING') {
      self.skipWaiting();
    } else if (event.data.type === 'SET_APP_BADGE') {
      event.waitUntil(setWorkerAppBadge(event.data.count));
    } else if (event.data.type === 'CLEAR_APP_BADGE') {
      event.waitUntil(
        (async () => {
          if (event.data.closeNotifications) {
            try {
              const active = await self.registration.getNotifications();
              for (const n of active) {
                n.close();
              }
            } catch {
              // Non bloccante
            }
          }
          await clearWorkerAppBadge();
        })()
      );
    } else if (event.data.type === 'SYNC_APP_BADGE') {
      event.waitUntil(syncWorkerAppBadgeFromNotifications());
    }
  });

  // Quando arriva una push (es. via OneSignal), imposta il badge/pallino sull'icona app
  self.addEventListener('push', (event) => {
    event.waitUntil(
      (async () => {
        let count = 1;
        try {
          const existing = await self.registration.getNotifications();
          count = Math.max(1, (existing ? existing.length : 0) + 1);
        } catch {
          count = 1;
        }
        await setWorkerAppBadge(count);
      })()
    );
  });

  // Se l'utente elimina una notifica dalla tendina, riallinea o rimuove il badge
  self.addEventListener('notificationclose', (event) => {
    event.waitUntil(syncWorkerAppBadgeFromNotifications());
  });

  self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const targetUrl =
      (event.notification && event.notification.data && event.notification.data.url) || './';

    event.waitUntil(
      (async () => {
        try {
          const remaining = await self.registration.getNotifications();
          for (const n of remaining) {
            n.close();
          }
        } catch {
          // Non bloccante
        }
        await clearWorkerAppBadge();

        const clients = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: true
        });
        for (const client of clients) {
          if ('focus' in client) {
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })()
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
