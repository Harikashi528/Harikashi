/* H-Track service worker — offline shell with network-first updates */
var CACHE = 'htrack-v2';
var ASSETS = [
  './', './index.html',
  './css/base.css', './css/layout.css', './css/components.css', './css/pages.css',
  './js/utils.js', './js/storage.js', './js/state.js', './js/ui.js', './js/charts.js',
  './js/tasks.js', './js/schedule.js', './js/goals.js', './js/timer.js', './js/stats.js',
  './js/home.js', './js/router.js', './js/app.js',
  './assets/icon.svg', './manifest.webmanifest'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(ASSETS.map(function (u) {
      return c.add(u).catch(function () { return null; });
    }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.map(function (k) { return k === CACHE ? null : caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

/* network-first: always fresh when online, cached copy when offline */
function networkFirst(request, fallbackPath) {
  return fetch(request).then(function (res) {
    if (res && res.status === 200 && res.type === 'basic') {
      var copy = res.clone();
      caches.open(CACHE).then(function (c) { c.put(request, copy); });
    }
    return res;
  }).catch(function () {
    return caches.match(request).then(function (hit) {
      return hit || (fallbackPath ? caches.match(fallbackPath) : undefined);
    }).then(function (hit) {
      return hit || Response.error();
    });
  });
}

self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  var url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;

  if (e.request.mode === 'navigate') {
    e.respondWith(networkFirst(e.request, './index.html'));
    return;
  }
  e.respondWith(networkFirst(e.request, null));
});
