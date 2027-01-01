/*
 * Two jobs: ring the phone when someone is at the gate, and open the app when the signal is poor.
 * Data is never cached here. What people see is either live or clearly marked as old by the app itself.
 */
const SHELL = 'shell-v1'
/** Every release brings files with new names. Beyond this many, the oldest go. */
const KEEP = 400
/** How long the network may take to bring the page itself. A phone that thinks it has a line would otherwise wait for minutes. */
const PATIENCE = 3000

let counted = 0
async function keep(request, response) {
  const cache = await caches.open(SHELL)
  await cache.put(request, response)
  // Files come by the hundred, and counting takes longer than keeping.
  if (Date.now() - counted < 60_000) return
  counted = Date.now()
  const kept = (await cache.keys()).filter((k) => new URL(k.url).pathname.startsWith('/assets/'))
  await Promise.all(kept.slice(0, Math.max(0, kept.length - KEEP)).map((k) => cache.delete(k)))
}

self.addEventListener('install', (event) => {
  // Nothing that is asked of the server passes through here. A browser that can be told so need not wake this file up for it, which after half a
  // minute of quiet would hold up every tap at the gate.
  event.addRoutes?.({ condition: { urlPattern: '/api/*' }, source: 'network' }).catch(() => {})
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(['/', '/icon-192.png'])).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL).map((k) => caches.delete(k))))
      // Asks for the page while this file is still being started, which takes a cheap phone a while.
      .then(() => self.registration.navigationPreload?.enable())
      .then(() => self.clients.claim()),
  )
})

/** The page from the network, kept for the next time without a signal. Only the app's own page: an icon opened by itself is not one. */
async function freshPage(event) {
  const res = (await event.preloadResponse) ?? (await fetch(event.request))
  // The server is being restarted. The app says that better than a proxy does.
  if (res.status >= 500) return (await caches.match('/')) ?? res
  if (res.ok && res.headers.get('content-type')?.startsWith('text/html')) {
    const copy = res.clone()
    event.waitUntil(caches.open(SHELL).then((c) => c.put('/', copy)))
  }
  return res
}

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
    const fresh = freshPage(event)
    // It may still come when nobody waits for it any more, and is there the next time.
    event.waitUntil(fresh.catch(() => {}))
    const late = new Promise((done) => setTimeout(done, PATIENCE)).then(() => caches.match('/')).then((kept) => kept ?? fresh)
    event.respondWith(Promise.race([fresh.catch(() => caches.match('/')), late]))
  }
})

/** For a question that came without words for its buttons. The server sends them, in the language of whoever reads it and different for a child. */
const ANSWERS = { approve: { button: 'Let in', said: 'Let in' }, deny: { button: 'No', said: 'Not allowed in' }, sent: 'The guard has your answer.', lost: 'Your answer did not go through', look: 'There was no connection. Open the app to answer.' }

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
        data: { link: m.link || '/', ...m.data, answers: m.answers, lang: m.lang },
        actions: gate ? ['approve', 'deny'].map((action) => ({ action, title: (m.answers ?? ANSWERS)[action].button })) : [],
      })
    })(),
  )
})

/** A phone that has just been woken may need a moment for its line. The number of the tap makes one answer of all the tries. */
async function answer(visitId, answer, lang) {
  const tap = crypto.randomUUID().replaceAll('-', '')
  for (let left = 2; ; left--) {
    const res = await fetch('/api/trpc/gate.decide', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json', 'x-lang': lang, 'x-tap': tap },
      body: JSON.stringify({ json: { visitId, answer } }),
    }).catch(() => null)
    if (res || !left) return res
    await new Promise((done) => setTimeout(done, 1500))
  }
}

self.addEventListener('notificationclick', (event) => {
  const { action, notification } = event
  const { link, visitId, answers = ANSWERS, lang = 'en' } = notification.data ?? {}
  const say = (title, body, more) => self.registration.showNotification(title, { body, tag: notification.tag, icon: '/icon-192.png', badge: '/badge.png', data: { link }, ...more })
  notification.close()
  event.waitUntil(
    (async () => {
      if (visitId && (action === 'approve' || action === 'deny')) {
        const res = await answer(visitId, action, lang)
        if (res?.ok) return say(answers[action].said, answers.sent, { silent: true })
        // Someone else answered first, the sign-in has ended, or there is no line. It is said here as well as in the app: behind a locked
        // screen nobody sees that open, and the question is gone as if it had been answered.
        const why = await res?.json().then((r) => r.error.json.message).catch(() => null)
        await say(answers.lost ?? ANSWERS.lost, why ?? answers.look ?? ANSWERS.look, { renotify: true })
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
