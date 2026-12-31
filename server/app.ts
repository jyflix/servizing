import { fetchRequestHandler } from '@trpc/server/adapters/fetch'
import { sql } from 'drizzle-orm'
import { Hono, type Context } from 'hono'
import { createContext, type Services } from './core/context'
import { readFile, saveFile } from './core/files'
import { limit } from './core/limit'
import { liveResponse } from './core/live'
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
      if (new URL(origin).host !== host) return c.json({ message: 'Blocked: this request came from another site.' }, 403)
    }
    await next()
    c.header('x-content-type-options', 'nosniff')
  })

  app.get('/api/health', async (c) => {
    await services.db.execute(sql`select 1`)
    return c.json({ ok: true })
  })

  app.all('/api/trpc/*', (c) =>
    fetchRequestHandler({
      endpoint: '/api/trpc',
      req: c.req.raw,
      router: appRouter,
      createContext: ({ req, resHeaders }) => createContext(services, req, resHeaders, ip(c)),
      onError: ({ error, path }) => {
        if (error.code === 'INTERNAL_SERVER_ERROR') console.error(`api ${path} failed`, error.cause ?? error)
      },
    }),
  )

  app.get('/api/live', async (c) => {
    const ctx = await createContext(services, c.req.raw)
    if (!ctx.me) return c.json({ message: 'Please sign in again.' }, 401)
    const { orgId, societyId, role, userId, unitIds } = ctx.me
    return liveResponse(services.bus, { orgId, societyId, role, userId, unitIds })
  })

  app.post('/api/files', async (c) => {
    const ctx = await createContext(services, c.req.raw)
    if (ctx.user) {
      try {
        limit(`files:${ctx.user.id}`, 120, 3600)
      } catch {
        return c.json({ message: 'Too many uploads. Please wait a while.' }, 429)
      }
    }
    return saveFile(ctx, c.req.raw)
  })
  app.get('/api/files/:id', async (c) => readFile(await createContext(services, c.req.raw), c.req.param('id')))

  app.all('/api/*', (c) => c.json({ message: 'No such address.' }, 404))
  app.onError((error, c) => {
    console.error('request failed', c.req.path, error)
    return c.json({ message: 'Something went wrong on our side. Please try again.' }, 500)
  })
  return app
}
