import { existsSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { isIPv6 } from 'node:net'
import { join } from 'node:path'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { compress } from 'hono/compress'
import { secureHeaders } from 'hono/secure-headers'
import { MAX_FILE_BYTES } from '../core/files'

const MB = 1024 * 1024
type Node = { Bindings: { incoming: IncomingMessage; outgoing: ServerResponse } }

/**
 * The address tries are counted by. With IPv6 every home and every phone has billions of addresses, which all begin with the
 * same four groups, so those stand for the caller.
 */
export function oneCaller(address: string): string {
  if (!isIPv6(address)) return address
  const [head = '', tail] = address.split('%')[0]!.split('::')
  const groups = (part: string) => part.split(':').filter(Boolean)
  const [first, last] = [groups(head), groups(tail ?? '')]
  const all = tail === undefined ? first : [...first, ...Array<string>(Math.max(0, 8 - first.length - last.length)).fill('0'), ...last]
  return `${all.slice(0, 4).map((g) => g.toLowerCase().replace(/^0+(?=.)/, '')).join(':')}::/64`
}

/**
 * Works out the caller's address. Behind our own proxies, only what those proxies wrote at the end of `x-forwarded-for` is
 * believed: anything before that can be made up by the caller.
 */
export function callerAddress(proxies: number): (c: Context) => string {
  let warned = false
  return (c) => {
    const direct = (c.env as Node['Bindings']).incoming.socket.remoteAddress ?? ''
    const chain = (c.req.header('x-forwarded-for') ?? '').split(',').map((s) => s.trim()).filter(Boolean)
    if (!proxies && chain.length && !warned) {
      warned = true
      console.warn('Requests are arriving through a proxy, so everyone looks like the same caller and could be locked out of signing in together. Set TRUST_PROXY to the number of proxies in front of the server.')
    }
    const told = proxies ? (chain.at(-proxies) ?? chain[0]) : undefined
    return oneCaller((told ?? direct).replace(/^::ffff:/, ''))
  }
}

const headers = (https: boolean) =>
  secureHeaders({
    contentSecurityPolicy: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'wasm-unsafe-eval'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'blob:', 'data:'],
      mediaSrc: ["'self'", 'blob:', 'data:'],
      connectSrc: ["'self'"],
      fontSrc: ["'self'"],
      // Papers open inside the page.
      frameSrc: ["'self'", 'blob:'],
      workerSrc: ["'self'", 'blob:'],
      frameAncestors: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
    },
    // The guard scans codes with the camera, and staff share their location when they punch in. Nothing else is needed.
    permissionsPolicy: { camera: ['self'], geolocation: ['self'], microphone: [], payment: [], usb: [] },
    referrerPolicy: 'same-origin',
    strictTransportSecurity: https ? 'max-age=31536000' : false,
    // Uploaded files come with a stricter policy of their own.
    overwrite: false,
  })

const tooBig = (message: string) => (c: Context) => c.json({ message }, 413)

/** How long a browser may keep a file. Names in /assets change with their contents, so those never go stale. */
const keepFor = (path: string) =>
  path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : /\.(png|jpg|webp|svg|ico|woff2|mp3|ogg)$/.test(path) ? 'public, max-age=86400' : 'no-cache'

/**
 * What the outside world talks to: the API and the built web app on one address. `streams` collects the live connections
 * that are open, because they never end by themselves and would hold up a restart.
 */
export function createWeb(api: Hono, options: { dir: string; https: boolean; streams: Set<ServerResponse> }): Hono<Node> {
  const { dir, https, streams } = options
  const web = new Hono<Node>()
  web.use(headers(https))
  // Leaves event streams alone: they are not text to a compressor, and a held-back ring is a missed visitor.
  web.use(compress())

  web.use('/api/*', async (c, next) => {
    await next()
    if (!c.res.headers.has('cache-control')) c.header('cache-control', 'no-store')
  })
  web.use('/api/live', async (c, next) => {
    const { outgoing } = c.env
    streams.add(outgoing)
    outgoing.once('close', () => streams.delete(outgoing))
    await next()
  })
  web.use('/api/files', bodyLimit({ maxSize: MAX_FILE_BYTES, onError: tooBig('That file is too big. The limit is 4 MB.') }))
  web.use('/api/trpc/*', bodyLimit({ maxSize: 2 * MB, onError: tooBig('That is too much to send in one go.') }))
  web.all('/api/*', (c) => api.fetch(c.req.raw, c.env))

  if (!existsSync(join(dir, 'index.html'))) {
    web.get('/', (c) => c.text('The server is running, but the web app has not been built. Use "npm run dev" while working on it, or run "npm run build" first.\n', 503))
    return web
  }
  web.get('*', serveStatic({ root: dir, precompressed: true, onFound: (_, c) => c.header('cache-control', keepFor(c.req.path)) }))
  // Every other address is a screen inside the app. A missing file stays missing: a web page in its place would only confuse the browser.
  const page = serveStatic({ path: join(dir, 'index.html'), precompressed: true, onFound: (_, c) => c.header('cache-control', 'no-cache') })
  web.get('*', (c, next) => (/\.\w+$/.test(c.req.path) || c.req.path.startsWith('/assets/') ? next() : page(c, next)))
  return web
}
