import { fetchRequestHandler } from '@trpc/server/adapters/fetch'
import { sql } from 'drizzle-orm'
import { Hono, type Context } from 'hono'
import { createContext, everyHome, speaking, type Services } from './core/context'
import { readFile, saveFile } from './core/files'
import { limit } from './core/limit'
import { liveResponse } from './core/live'
import { BROKEN, Refusal } from './core/refuse'
import { appRouter } from './router'

export interface AppOptions {
  /** How the host works out the caller's address. */
  clientIp?: (c: Context) => string
}

/** The whole API as one web-standard fetch handler. Node serves it over HTTP; the demo calls it inside the browser. */
export function createApp(services: Services, options: AppOptions = {}): Hono {
  const app = new Hono()
  const ip = (c: Context) => options.clientIp?.(c) ?? ''

  // Cookies are SameSite=Lax. This closes the remaining gap: a write must come from our own pages.
  app.use('/api/*', async (c, next) => {
    const origin = c.req.header('origin')
    if (origin && c.req.method !== 'GET' && c.req.method !== 'HEAD') {
      const host = c.req.header('x-forwarded-host') ?? c.req.header('host') ?? new URL(c.req.url).host
      // A page that hides where it is from says "null".
      if (!URL.canParse(origin) || new URL(origin).host !== host) return c.json({ message: 'Blocked: this request came from another site.' }, 403)
    }
    await next()
    c.header('x-content-type-options', 'nosniff')
  })

  app.get('/api/health', async (c) => {
    try {
      await services.db.execute(sql`select 1`)
      return c.json({ ok: true })
    } catch (error) {
      console.error('health check: the database does not answer.', (error as Error).message)
      return c.json({ ok: false }, 503)
    }
  })

  app.all('/api/trpc/*', (c) =>
    fetchRequestHandler({
      endpoint: '/api/trpc',
      // Our own pages ask for twelve things at once. A thousand in one address would keep everybody else waiting.
      maxBatchSize: 20,
      req: c.req.raw,
      router: appRouter,
      createContext: ({ req, resHeaders }) =>
        createContext(services, req, resHeaders, ip(c)).catch((cause: unknown) => {
          // The database does not answer. Without a context nobody can tell later which language to say it in.
          const words = speaking(req.headers)(...BROKEN)
          throw new Refusal('INTERNAL_SERVER_ERROR', words, words, cause)
        }),
      onError: ({ error, path }) => {
        if (error.code === 'INTERNAL_SERVER_ERROR') console.error(`api ${path} failed`, error.cause ?? error)
      },
    }),
  )

  app.get('/api/live', async (c) => {
    const request = c.req.raw
    const listener = async () => {
      const ctx = await createContext(services, request)
      const { me } = ctx
      return me && { orgId: me.orgId, societyId: me.societyId, role: me.role, userId: me.userId, unitIds: me.unitIds, livesIn: (await everyHome(ctx)).map((h) => h.unitId), only: ctx.viaLink ? (ctx.member?.id ?? null) : null }
    }
    const who = await listener()
    return who ? liveResponse(services.bus, who, listener) : c.json({ message: 'Please sign in again.' }, 401)
  })

  app.post('/api/files', async (c) => {
    const ctx = await createContext(services, c.req.raw)
    if (ctx.user) {
      // Somebody the office has not confirmed may leave a picture of themselves, and needs no more than a few tries for that.
      const known = ctx.me?.role !== 'resident' || ctx.me.unitIds.length > 0
      try {
        limit(`files:${ctx.user.id}`, known ? 120 : 10, 3600, 'Too many uploads. Please wait a while.', 'बहुत सारी फ़ाइलें भेजी जा चुकी हैं। थोड़ी देर बाद भेजें।')
      } catch (error) {
        if (error instanceof Refusal) return c.json({ message: ctx.t(...error.words) }, 429)
        throw error
      }
    }
    return saveFile(ctx, c.req.raw)
  })
  app.get('/api/files/:id', async (c) => readFile(await createContext(services, c.req.raw), c.req.param('id')))

  app.all('/api/*', (c) => c.json({ message: 'No such address.' }, 404))
  app.onError((error, c) => {
    console.error('request failed', c.req.path, error)
    return c.json({ message: speaking(c.req.raw.headers)(...BROKEN) }, 500)
  })
  return app
}
