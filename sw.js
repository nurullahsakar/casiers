// Service worker : l'appli fonctionne sans réseau (atelier, sous-sol…).
// À chaque mise en ligne d'une nouvelle version, incrémenter VERSION.

const VERSION = 'casiers-v4';
const FONTS = 'casiers-fonts';

const SHELL = [
  './',
  'index.html',
  'gabarit.html',
  'manifest.webmanifest',
  'css/app.css',
  'icons/icon.svg',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'js/app.js',
  'js/backup.js',
  'js/components.js',
  'js/db.js',
  'js/demo.js',
  'js/photo.js',
  'js/repo.js',
  'js/router.js',
  'js/ui.js',
  'js/core/csv.js',
  'js/core/inventory-csv.js',
  'js/core/legacy-layout.js',
  'js/core/search.js',
  'js/core/shelves.js',
  'js/core/stock.js',
  'js/core/text.js',
  'js/views/casiers.js',
  'js/views/history.js',
  'js/views/home.js',
  'js/views/identify.js',
  'js/views/labels.js',
  'js/views/machines.js',
  'js/views/more.js',
  'js/views/orders.js',
  'js/views/part-form.js',
  'js/views/part.js',
  'js/views/parts.js',
  'js/views/sectors.js',
  'js/views/shelf-settings.js',
  'js/views/shelves.js',
  'js/views/stock-sheets.js',
  'js/views/suppliers.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== VERSION && k !== FONTS).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Polices Google : servies depuis le cache, mises à jour en arrière-plan.
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(
      caches.open(FONTS).then(async (cache) => {
        const cached = await cache.match(req);
        const fresh = fetch(req).then((res) => {
          if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
          return res;
        }).catch(() => cached);
        return cached || fresh;
      })
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  // Fichiers de l'appli : réseau d'abord (toujours la dernière version),
  // cache si le réseau est absent ou trop lent (atelier, sous-sol).
  event.respondWith(networkFirst(req));
});

async function networkFirst(req) {
  const cache = await caches.open(VERSION);
  try {
    const res = await Promise.race([
      fetch(req),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000)),
    ]);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    const cached = await cache.match(req, { ignoreSearch: true });
    if (cached) return cached;
    if (req.mode === 'navigate') return (await cache.match('index.html')) || Response.error();
    return Response.error();
  }
}
