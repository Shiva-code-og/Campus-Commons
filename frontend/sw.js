// Campus Commons service worker. BUILD is replaced at build time so each deploy gets a fresh cache.
const BUILD = '__BUILD__'
const CACHE = 'campus-shell-' + BUILD
const SHELL = ['/', '/styles.css', '/client.js', '/collaboration-client.js', '/opportunities-client.js', '/growth-client.js',
  '/campuses-client.js', '/pilot-client.js', '/git-lab-client.js', '/learn-client.js', '/git-view.js', '/git-words.js', '/icons.js', '/rush-client.js', '/landing.js', '/motion.js', '/resume.js', '/favicon.svg', '/manifest.webmanifest', '/vendor/gsap.js',
  '/vendor/socket.io.js', '/vendor/inter-latin.woff2', '/vendor/manrope-latin.woff2', '/icons/icon-192.png']

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()))
})
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('campus-shell-') && key !== CACHE).map(key => caches.delete(key))))
    .then(() => self.clients.claim()))
})

self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)
  // Only same-origin GETs for the app shell. API data, sign-in pages, images and uploads always go to the network.
  if (request.method !== 'GET' || url.origin !== self.location.origin || /^\/(api|account|healthz|operations)\b/.test(url.pathname)) return
  if (request.mode === 'navigate') {
    // Pages: network first so deploys show immediately; fall back to the cached shell when offline.
    event.respondWith(fetch(request).catch(() => caches.match('/')))
    return
  }
  // Static files: serve from cache instantly, refresh in the background.
  event.respondWith(caches.open(CACHE).then(async cache => {
    const cached = await cache.match(request)
    const network = fetch(request).then(response => { if (response.ok) cache.put(request, response.clone()); return response }).catch(() => cached)
    return cached || network
  }))
})

self.addEventListener('push', event => {
  let data = {}
  try { data = event.data?.json() || {} } catch {}
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windows => {
    // The app is open and on screen: the in-app badge already shows it, so don't buzz the phone.
    if (windows.some(client => client.visibilityState === 'visible' && client.focused)) return
    return self.registration.showNotification(data.title || 'Campus Commons', {
      body: data.body || 'You have new activity.', tag: data.tag || undefined, renotify: Boolean(data.tag),
      icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', data: { url: data.url || '/' },
    })
  }))
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const target = new URL(event.notification.data?.url || '/', self.location.origin).href
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windows => {
    const open = windows.find(client => new URL(client.url).origin === self.location.origin)
    if (open) return open.focus().then(client => client.navigate(target))
    return self.clients.openWindow(target)
  }))
})
