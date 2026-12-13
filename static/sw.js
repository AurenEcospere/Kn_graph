/* Cache the app shell and read-only archive for use without the local server. */
const SHELL = 'maladevi-shell-v1';
const DATA = 'maladevi-archive-v1';
const ASSETS = ['/', '/style.css', '/app.js', '/graph-model.js', '/graph-history.js', '/graph-layout.js', '/reader.js', '/archive-client.js', '/archive-retrieval.js', '/favicon.svg'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(SHELL).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => { event.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname === '/api/health' || event.request.headers.has('Range')) return;
  if (url.pathname.startsWith('/api/') && !['/api/export', '/api/inventory'].includes(url.pathname)) return;
  const data = url.pathname === '/api/export' || url.pathname === '/api/inventory';
  event.respondWith((async () => {
    const cache = await caches.open(data ? DATA : SHELL);
    try {
      const response = await fetch(event.request);
      if (response.ok) try { await cache.put(event.request, response.clone()); } catch {}
      return response;
    } catch (error) {
      const saved = await cache.match(event.request, { ignoreSearch: !data });
      if (!saved) throw error;
      const headers = new Headers(saved.headers); headers.set('X-Maladevi-Offline', '1');
      return new Response(saved.body, { status: saved.status, statusText: saved.statusText, headers });
    }
  })());
});
