// Keeps the player working offline. The ROM itself lives in the browser's own storage, not here.
const V = 'kong-hd-1', FILES = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png', ...['z80', 'i8035', 'machine', 'romset', 'atlas', 'hd', 'app'].map(f => `js/${f}.js`), ...['p0', 'p1', 'p2', 'env1', 'env2', 'env3', 'env4', 'kong'].map(f => `art/${f}.webp`)];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('kong-hd-') && n !== V).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => { // newest version when online, saved copy when not
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(k => k.put(e.request, c)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
