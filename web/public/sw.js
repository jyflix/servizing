/*
 * Two jobs: ring the phone when someone is at the gate, and open the app when the signal is poor.
 * Data is never cached here. What people see is either live or clearly marked as old by the app itself.
 */
const SHELL = 'shell-v1'
/** Every release brings files with new names. Beyond this many, the oldest go. */
const KEEP = 400

async function keep(request, response) {
  const cache = await caches.open(SHELL)
  await cache.put(request, response)
  const kept = (await cache.keys()).filter((k) => new URL(k.url).pathname.startsWith('/assets/'))
  await Promise.all(kept.slice(0, Math.max(0, kept.length - KEEP)).map((k) => cache.delete(k)))
}

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(['/', '/icon-192.png'])).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return
  // Built files carry a hash in their name, so a cached copy is always the right one.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ??
          fetch(request).then((res) => {
            if (res.ok) event.waitUntil(keep(request, res.clone()))
            return res
          }),
      ),
    )
    return
  }
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const copy = res.clone()
          event.waitUntil(caches.open(SHELL).then((c) => c.put('/', copy)))
          return res
        })
        .catch(() => caches.match('/')),
    )
  }
})

self.addEventListener('push', (event) => {
  const m = event.data?.json() ?? { title: 'Chowk', body: '' }
  const gate = m.kind === 'visit_ring'
  event.waitUntil(
    (async () => {
      // Someone already looking at the app gets the full-screen ring there. iPhones insist on a notification every time, so it is shown anyway.
      await self.registration.showNotification(m.title, {
        body: m.body,
        tag: m.tag ?? m.kind,
        renotify: Boolean(m.tag),
        icon: '/icon-192.png',
        badge: '/badge.png',
        requireInteraction: gate || m.kind === 'sos',
        vibrate: gate || m.kind === 'sos' ? [300, 120, 300, 120, 300] : undefined,
        data: { link: m.link || '/', ...m.data },
        actions: gate ? [{ action: 'approve', title: 'Let in' }, { action: 'deny', title: 'No' }] : [],
      })
    })(),
  )
})

self.addEventListener('notificationclick', (event) => {
  const { action, notification } = event
  const { link, visitId } = notification.data ?? {}
  notification.close()
  event.waitUntil(
    (async () => {
      if (visitId && (action === 'approve' || action === 'deny')) {
        const res = await fetch('/api/trpc/gate.decide', {
          method: 'POST',
          credentials: 'include',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ json: { visitId, answer: action } }),
        }).catch(() => null)
        if (res?.ok) return self.registration.showNotification(action === 'approve' ? 'Let in' : 'Not allowed in', { body: 'The guard has your answer.', tag: notification.tag, icon: '/icon-192.png', badge: '/badge.png', silent: true })
        // Someone else answered first, or the sign-in has ended: open the app and show what happened.
      }
      const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const target = new URL(link || '/', location.origin).href
      for (const c of open) {
        if ('focus' in c) {
          await c.focus()
          if ('navigate' in c) await c.navigate(target).catch(() => {})
          return
        }
      }
      return self.clients.openWindow(target)
    })(),
  )
})
