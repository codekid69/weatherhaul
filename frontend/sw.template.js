/*
 * Keeps the app usable without a signal.
 *
 * - The app itself is stored on install. `SHELL` is filled in by the build.
 * - Map tiles, fonts and road data never change for a given address, so a stored copy is used first.
 * - Plans, places and alerts must be fresh, so the network is tried first and a stored copy is the
 *   fallback.
 */
const VERSION = '__VERSION__'
const SHELL = __SHELL__
const APP = `app-${VERSION}`
const TILES = 'tiles-v1'
const DATA = 'data-v1'
const MOST_TILES = 4000
const MOST_DATA = 60

// Servers vary answers by origin and encoding. Neither changes what is stored here.
const MATCH = { ignoreVary: true }

const TILE_HOSTS = ['tiles.openfreemap.org', 'basemap.nationalmap.gov']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(APP)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => name.startsWith('app-') && name !== APP)
            .map((n) => caches.delete(n)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)

  if (TILE_HOSTS.includes(url.hostname)) {
    // The map style names the current tile set, so it has to be fresh. The tiles never change.
    const isTile = /\.(pbf|png|jpe?g|json)$|\/tile\//.test(url.pathname)
    const strategy = isTile ? storedFirst : networkFirst
    event.respondWith(strategy(request, TILES, MOST_TILES))
  } else if (url.origin !== location.origin) return
  else if (url.pathname === '/api/road-ahead')
    event.respondWith(storedFirst(request, DATA, MOST_DATA))
  else if (url.pathname.startsWith('/api/'))
    event.respondWith(networkFirst(request, DATA, MOST_DATA))
  else if (request.mode === 'navigate') event.respondWith(networkFirst(request, APP, 0, '/'))
  else event.respondWith(caches.match(request, MATCH).then((stored) => stored ?? fetch(request)))
})

async function storedFirst(request, name, most) {
  const cache = await caches.open(name)
  const stored = await cache.match(request, MATCH)
  if (stored) return stored
  const response = await fetch(request)
  if (response.ok) void keep(cache, request, response.clone(), most)
  return response
}

/** `as` stores and finds every page address as one entry: the trip is in the query string. */
async function networkFirst(request, name, most, as) {
  const cache = await caches.open(name)
  try {
    const response = await fetch(request)
    if (response.ok) void keep(cache, as ?? request, response.clone(), most)
    return response
  } catch (error) {
    const stored = await cache.match(as ?? request, MATCH)
    if (stored) return stored
    throw error
  }
}

async function keep(cache, key, response, most) {
  try {
    await cache.put(key, response)
    if (!most || Math.random() > 0.02) return // counting is slow, so only now and then
    const keys = await cache.keys()
    await Promise.all(
      keys.slice(0, Math.max(0, keys.length - most)).map((old) => cache.delete(old)),
    )
  } catch {
    // Storage is full. The app still works, it just remembers less.
  }
}
