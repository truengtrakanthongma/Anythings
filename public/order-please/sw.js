// Network first, so updates show at once; the saved copy is used when offline.
const CACHE = 'order-please-v1'
self.addEventListener('install', (e) => {
  self.skipWaiting()
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', 'icon.png', 'manifest.webmanifest'])))
})
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone()
        e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy)))
        return res
      })
      .catch(() => caches.match(e.request).then((hit) => hit || Response.error())),
  )
})
