const CACHE = 'operator-dng-v3.3.0'
const files = [
  './',
  './index.html',
  './manifest.json',
  './icon.svg',
  './v3/touch.png',
  './v3/style.css',
  './v3/app.js',
  './v3/parser.js',
  './v3/icons.js',
  './v3/voice.js',
  './v3/recognize.js',
  './v3/audio.js',
  './v3/mic.js',
]
const base = self.registration.scope
self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      await cache.addAll(files.map((path) => new Request(new URL(path, base), { cache: 'reload' })))
      await self.skipWaiting()
    })(),
  ),
)
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith('operator-dng-v') && key !== CACHE) await caches.delete(key)
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (event) => {
  const r = event.request
  if (r.method !== 'GET' || !r.url.startsWith(base)) return
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE)
      const cached = await cache.match(r, { ignoreSearch: true })
      if (cached) return cached
      if (r.mode === 'navigate') return (await cache.match('./index.html')) || fetch(r)
      return fetch(r)
    })(),
  )
})
