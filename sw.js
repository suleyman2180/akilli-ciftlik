// OVA Akıllı Çiftlik 3.0 — Kontrollü Statik Kabuk Service Worker
// Oturumlu / özel API yanıtlarını ASLA önbelleğe almaz; yalnızca statik kabuk dosyalarını hızlandırır.
const SHELL_CACHE = 'ova-shell-v10';
const SHELL_FILES = [
  './',
  './index.html',
  './style.css?v=20261227',
  './assets/css/extended.css?v=20261227',
  './assets/css/design-system.css?v=20261227',
  './assets/css/agenda.css?v=20261227',
  './assets/ova.svg',
  './assets/js/icons.js?v=20261227',
  './assets/js/api.js?v=ova3',
  './assets/js/components.js?v=ova3',
  './assets/js/ui.js?v=ova3',
  './assets/js/map.js?v=ova3',
  './assets/js/visuals.js?v=ova3',
  './assets/js/parcel.js?v=ova3',
  './assets/js/modules.js?v=ova3',
  './assets/js/agenda.js?v=ova3',
  './assets/js/finance-period.js?v=ova3',
  './app.js?v=ova3',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then(cache => cache.addAll(SHELL_FILES))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('ova-shell-') && k !== SHELL_CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (!SHELL_FILES.some(path => new URL(path, self.registration.scope).href === url.href)) return;
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && res.type === 'basic') {
          const clone = res.clone();
          caches.open(SHELL_CACHE).then((cache) => cache.put(req, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});
