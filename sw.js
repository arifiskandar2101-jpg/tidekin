// TIDEKIN service worker: offline app shell + cache of viewed map tiles.
// Bump VERSION (and js/version.js) on every release so clients pick up new files.
const VERSION = '1.3.0';
const SHELL_CACHE = 'tidekin-shell-' + VERSION;
const TILE_CACHE = 'tidekin-tiles';
// The fish cut-out tool (~17 MB) is not precached: it's stored here the first time it's used.
const ML_CACHE = 'tidekin-ml';
const MAX_TILES = 2000;

const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'vendor/leaflet/leaflet.js',
  'vendor/leaflet/leaflet.css',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/maskable-512.png',
  'icons/apple-touch-icon.png',
  'js/app.js',
  'js/backup.js',
  'js/config.js',
  'js/db.js',
  'js/geo.js',
  'js/i18n.js',
  'js/identify.js',
  'js/mapkit.js',
  'js/moon.js',
  'js/options.js',
  'js/photos.js',
  'js/progress.js',
  'js/pwa.js',
  'js/settings.js',
  'js/species.js',
  'js/store.js',
  'js/ui.js',
  'js/version.js',
  'js/weather.js',
  'js/locales/en.js',
  'js/locales/ms.js',
  'js/locales/zh.js',
  'js/cutout.js',
  'js/components/conditions.js',
  'js/components/cutout-editor.js',
  'js/components/fish-panel.js',
  'js/components/location-field.js',
  'js/views/aquarium.js',
  'js/views/catch-detail.js',
  'js/views/catch-form.js',
  'js/views/home.js',
  'js/views/journal.js',
  'js/views/map.js',
  'js/views/progress.js',
  'js/views/settings.js',
  'js/views/spots.js',
  'js/views/trip-detail.js',
  'js/views/trip-form.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL.map((p) => new Request(p, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('tidekin-shell-') && k !== SHELL_CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

let trimming = false;
async function trimTiles() {
  if (trimming) return;
  trimming = true;
  try {
    const cache = await caches.open(TILE_CACHE);
    const keys = await cache.keys();
    const extra = keys.length - MAX_TILES;
    for (let i = 0; i < extra; i++) await cache.delete(keys[i]);
  } finally {
    trimming = false;
  }
}

async function tile(request) {
  const cache = await caches.open(TILE_CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  try {
    const res = await fetch(request);
    // Only keep real (CORS) tiles; opaque responses waste storage quota.
    if (res.ok && res.type !== 'opaque') {
      cache.put(request, res.clone()).then(trimTiles).catch(() => {});
    }
    return res;
  } catch {
    return new Response('', { status: 504, statusText: 'offline' });
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.hostname === 'tile.openstreetmap.org') {
    event.respondWith(tile(req));
    return;
  }
  if (url.origin !== self.location.origin) return; // weather/ID services: network only

  if (url.pathname.includes('/vendor/mediapipe/')) {
    event.respondWith((async () => {
      const cache = await caches.open(ML_CACHE);
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone()).catch(() => {});
      return res;
    })());
    return;
  }

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      return (await cache.match('index.html')) || fetch(req);
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(SHELL_CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try {
      return await fetch(req);
    } catch {
      return new Response('', { status: 504, statusText: 'offline' });
    }
  })());
});
