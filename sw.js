/**
 * Service Worker pro Pokladnu Kino Retro Zábřeh (GitHub Pages + Offline PWA)
 *
 * - Aplikační soubory (index.html, manifest, ikony): Network-First s offline zálohou v cache
 *   (když upravíš ceny na GitHubu, tablet dostane novou verzi hned po obnovení; bez Wi-Fi běží z cache).
 * - Knihovna xlsx-js-style@1.2.0: Cache-First s CORS režimem (zachová SRI integrity kontrolu i offline).
 * - Požadavky na Google Apps Script (POST i GET): nikdy nezachytává, jdou vždy přímo na síť.
 */

var CACHE_NAME = 'kino-retro-pokladna-v2';
var APP_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];
var XLSX_URL = 'https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.bundle.js';

self.addEventListener('install', function(event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function(cache) {
      return cache.addAll(APP_ASSETS).then(function() {
        // Explicitní CORS fetch pro CDN knihovnu, aby v prohlížeči prošla kontrola integrity (SRI) i offline
        return fetch(new Request(XLSX_URL, { mode: 'cors', credentials: 'omit' }))
          .then(function(resp) {
            if (resp && resp.ok) {
              return cache.put(XLSX_URL, resp.clone());
            }
          })
          .catch(function() {
            // Pokud se instaluje při výpadku sítě, XLSX se uloží později
          });
      });
    }).then(function() {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function(event) {
  event.waitUntil(
    caches.keys().then(function(keys) {
      return Promise.all(
        keys.map(function(key) {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    }).then(function() {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function(event) {
  if (event.request.method !== 'GET') {
    return;
  }

  var url;
  try {
    url = new URL(event.request.url);
  } catch (e) {
    return;
  }

  // Google Apps Script nikdy necachovat
  if (
    url.hostname.indexOf('script.google.com') !== -1 ||
    url.hostname.indexOf('googleusercontent.com') !== -1
  ) {
    return;
  }

  // Verze-zamčená knihovna XLSX: Cache-First
  if (event.request.url === XLSX_URL) {
    event.respondWith(
      caches.match(XLSX_URL).then(function(cached) {
        if (cached) return cached;
        return fetch(new Request(XLSX_URL, { mode: 'cors', credentials: 'omit' })).then(function(resp) {
          if (resp && resp.ok) {
            var copy = resp.clone();
            caches.open(CACHE_NAME).then(function(cache) {
              cache.put(XLSX_URL, copy);
            });
          }
          return resp;
        });
      })
    );
    return;
  }

  // Soubory aplikace ze stejného originu (GitHub Pages): Network-First, offline fallback z cache
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(event.request)
        .then(function(resp) {
          if (resp && resp.ok) {
            var copy = resp.clone();
            caches.open(CACHE_NAME).then(function(cache) {
              cache.put(event.request, copy);
            });
          }
          return resp;
        })
        .catch(function() {
          return caches.match(event.request).then(function(cached) {
            if (cached) return cached;
            if (event.request.mode === 'navigate') {
              return caches.match('./index.html');
            }
          });
        })
    );
  }
});
