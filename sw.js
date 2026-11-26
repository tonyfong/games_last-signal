/* 《最後的訊號》Service Worker — 離線快取 */
const CACHE = 'last-signal-v6';
const ASSETS = [
  './',
  './index.html',
  './css/style.css',
  './js/sprites.js',
  './js/data.js',
  './js/story.js',
  './js/rover.js',
  './js/game.js',
  './js/ui.js',
  './js/main.js',
  './manifest.webmanifest',
  './icon.svg',
  './icon-maskable.svg'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request).then((hit) => {
      const network = fetch(e.request)
        .then((res) => {
          if (res && res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(e.request, copy));
          }
          return res;
        })
        .catch(() => hit || caches.match('./index.html'));
      /* stale-while-revalidate：先給快取，背景更新，下次開啟就是新版 */
      return hit || network;
    })
  );
});
