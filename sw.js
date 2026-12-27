/* Rally Roadbook service worker */
var VER = '2.23.0';
var SHELL = ['./', 'index.html', 'app.css', 'app.js', 'core.js', 'i18n.js', 'symbols.js', 'translate.js', 'overview.js', 'photos.js', 'export-xlsx.js', 'book-pdf.js', 'move.js', 'vendor/exceljs/exceljs.min.js', 'manifest.webmanifest',
  'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css',
  'vendor/leaflet/images/layers.png', 'vendor/leaflet/images/layers-2x.png', 'vendor/leaflet/images/marker-icon.png', 'vendor/leaflet/images/marker-icon-2x.png', 'vendor/leaflet/images/marker-shadow.png',
  'fonts/barlow-condensed-latin-500-normal.woff2', 'fonts/barlow-condensed-latin-700-normal.woff2', 'fonts/barlow-condensed-latin-800-normal.woff2',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'];
var TILES = 'rb-tiles', TILE_MAX = 6000; // one tile cache for all versions, so maps saved for offline survive app updates

self.addEventListener('install', function (e) {
  // cache: 'reload' skips the browser's own HTTP cache (GitHub Pages keeps files 10 min), otherwise a new
  // version could be stored with the old app files and the update would show the old version number
  e.waitUntil(caches.open(VER).then(function (c) { return c.addAll(SHELL.map(function (u) { return new Request(u, { cache: 'reload' }); })); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    // delete only this app's own old versions (named like 2.10.1) and its share cache: the nav app
    // (roadbook-nav) lives on the same origin and its caches ('rbn-…') must survive our updates
    return Promise.all(ks.filter(function (k) { return k !== VER && (/^\d+\.\d+\.\d+$/.test(k) || k === 'rb-share'); }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('message', function (e) { 
  if (e.data === 'skip') self.skipWaiting();
  if (e.data === 'claim') self.clients.claim();
});

function isTile(url) { return /tile\.openstreetmap\.org|server\.arcgisonline\.com/.test(url.hostname); }
var trimming = false;
function trimTiles() {
  if (trimming) return; trimming = true;
  caches.open(TILES).then(function (c) {
    return c.keys().then(function (ks) {
      var extra = ks.length - TILE_MAX;
      return Promise.all(ks.slice(0, Math.max(0, extra)).map(function (k) { return c.delete(k); }));
    });
  }).then(function () { trimming = false; }, function () { trimming = false; });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  // a file shared to the app from another app (LINE, Files, Drive …): keep it for the page, then open the app
  if (req.method === 'POST' && /\/share-target\/?$/.test(new URL(req.url).pathname)) {
    e.respondWith(req.formData().then(function (fd) {
      var files = fd.getAll('file').filter(function (f) { return f && f.size; });
      return caches.open('rb-share').then(function (c) {
        return Promise.all(files.map(function (f, i) {
          return c.put('./share-in/' + i, new Response(f, { headers: { 'x-name': encodeURIComponent(f.name || ('shared-' + i)), 'content-type': f.type || 'application/octet-stream' } }));
        }));
      });
    }).catch(function () {}).then(function () { return Response.redirect('./index.html?shared=1', 303); }));
    return;
  }
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (isTile(url)) {
    // Map tiles: use cached copy first (works offline in areas viewed before), refresh from network otherwise
    e.respondWith(caches.open(TILES).then(function (c) {
      return c.match(req).then(function (hit) {
        if (hit) return hit;
        return fetch(req).then(function (res) {
          if (res.ok && res.type !== 'opaque') { c.put(req, res.clone()); if (Math.random() < 0.02) trimTiles(); }
          return res;
        });
      });
    }));
    return;
  }
  if (url.origin === location.origin) {
    // App files: cache first, then network
    e.respondWith(caches.match(req, { ignoreSearch: true }).then(function (hit) {
      return hit || fetch(req).then(function (res) {
        if (res.ok) { var copy = res.clone(); caches.open(VER).then(function (c) { c.put(req, copy); }); }
        return res;
      }).catch(function () { return req.mode === 'navigate' ? caches.match('index.html') : Response.error(); });
    }));
  }
});
