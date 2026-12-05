/* オフラインでも開けるようにするための仕組み。
   アプリを更新したら CACHE の番号を上げる（例：v2.0.1）。 */
const CACHE = 'ruidai-v2.3.1';
const FONT_CACHE = 'ruidai-fonts-v1';
const ASSETS = ['./', './index.html', './style.css', './app.js', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png',
  './icons/symbol-96.png', './icons/symbol-256.png'];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== FONT_CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

/* まず手元の保存分で表示し、裏で新しい版を取りにいく（次回の起動で反映） */
function staleWhileRevalidate(e, cacheName, opts) {
  const req = e.request;
  return caches.open(cacheName).then(async cache => {
    const hit = await cache.match(req, opts);
    const net = fetch(req).then(res => {
      if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
      return res;
    }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    const res = await net;
    if (res) return res;
    if (req.mode === 'navigate') return (await cache.match('./index.html')) || Response.error();
    return Response.error();
  });
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) e.respondWith(staleWhileRevalidate(e, CACHE, { ignoreSearch: true }));
  else if (FONT_HOSTS.includes(url.hostname)) e.respondWith(staleWhileRevalidate(e, FONT_CACHE));
});
