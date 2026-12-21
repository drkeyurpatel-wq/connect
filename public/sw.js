// Health1 Connect service worker. It makes the app installable and lets the Rounds screen open with no network.
// Only two things are kept on the phone: the app's own code files, and the last copy of the Rounds screen.
// No other screen is kept, so patient data from the rest of the app never sits in this cache.
const STATIC = 'h1-static-v1';
const PAGES = 'h1-pages-v1';
const KEEP = [STATIC, PAGES];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(STATIC).then((c) => c.addAll(['/offline.html', '/icon-192.png'])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => !KEEP.includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'keep-code' && Array.isArray(data.urls)) {
    event.waitUntil(caches.open(STATIC).then((c) => Promise.all(data.urls.filter((u) => typeof u === 'string' && u.startsWith(self.location.origin + '/_next/static/')).map((u) => c.match(u).then((hit) => hit || fetch(u).then((r) => (r.ok ? c.put(u, r) : undefined)).catch(() => undefined))))));
  }
  if (data.type === 'forget-pages') event.waitUntil(caches.delete(PAGES));
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/_next/static/') || /^\/icon-\d+\.png$/.test(url.pathname)) {
    event.respondWith(caches.open(STATIC).then((c) => c.match(request).then((hit) => hit || fetch(request).then((r) => { if (r.ok) c.put(request, r.clone()); return r; }))));
    return;
  }
  if (request.mode !== 'navigate') return;
  if (url.pathname === '/rounds') {
    event.respondWith(fetch(request).then((r) => {
      if (r.ok && !r.redirected) { const copy = r.clone(); caches.open(PAGES).then((c) => c.put('/rounds', copy)); }
      return r;
    }).catch(() => caches.open(PAGES).then((c) => c.match('/rounds')).then((hit) => hit || caches.match('/offline.html'))));
    return;
  }
  event.respondWith(fetch(request).catch(() => caches.match('/offline.html')));
});
