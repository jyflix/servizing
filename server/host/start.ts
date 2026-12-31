import type { Server, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createAdaptorServer } from '@hono/node-server'
import { brand } from '@shared/brand'
import { createApp } from '../app'
import { Bus } from '../core/bus'
import type { Services } from '../core/context'
import { runDueJobs } from '../core/jobs'
import { basePlatform } from '../core/platform'
import { migrate } from '../db/client'
import { allJobs } from '../jobs'
import { Problem, type Config } from './config'
import { openDatabase } from './database'
import { firstStart } from './first'
import { createPush, keptVapidKeys } from './push'
import { startRelay } from './relay'
import { createSms } from './sms'
import { callerAddress, createWeb } from './web'

const JOBS_EVERY_MS = 5_000
/** Longer than load balancers keep an idle connection, so they never send a request down one we have just closed. */
const KEEP_ALIVE_MS = 75_000
/** How long requests that are under way may take to finish when the server is told to stop. */
const GRACE_MS = 4_000

export interface Running {
  port: number
  services: Services
  stop: () => Promise<void>
}

/** Brings everything up in order: data first, then the API and the web app, then the work that happens by itself. */
export async function start(config: Config, webDir: string): Promise<Running> {
  const database = await openDatabase(config)
  const cleanUp: (() => Promise<unknown>)[] = [database.close]
  const stop = async () => {
    for (const step of cleanUp.splice(0).toReversed()) await step().catch((error: unknown) => console.error('could not stop cleanly', error))
  }

  try {
    const { db } = database
    const { changes, setupKey } = await database.alone(async () => ({ changes: await migrate(db), setupKey: await firstStart(db, config) }))
    const keys = config.vapid ?? (await keptVapidKeys(db))
    const services: Services = {
      db,
      bus: new Bus(),
      platform: basePlatform({
        demo: config.demo,
        revealCodes: config.development && !config.sms,
        secureCookies: config.https,
        pushKey: keys.publicKey,
        sendPush: createPush(keys, config.vapidSubject),
        sendSms: config.sms ? createSms(config.sms) : undefined,
        setupKey,
      }),
    }
    if (config.databaseUrl) cleanUp.push(await startRelay(services.bus, db, config.databaseUrl))

    const streams = new Set<ServerResponse>()
    const web = createWeb(createApp(services, { clientIp: callerAddress(config.trustProxy) }), { dir: webDir, https: config.https, streams })
    const server = createAdaptorServer({ fetch: web.fetch }) as Server
    await listen(server, config.port)
    cleanUp.push(() => close(server, streams))
    cleanUp.push(repeat(JOBS_EVERY_MS, () => runDueJobs(services, allJobs)))

    const { port } = server.address() as AddressInfo
    announce(config, port, database.about, changes, setupKey)
    return { port, services, stop }
  } catch (error) {
    await stop()
    throw error
  }
}

/** Does the work again and again with a pause in between, so a slow round is never overtaken by the next. Returns what stops it. */
export function repeat(pauseMs: number, work: () => Promise<unknown>): () => Promise<void> {
  let stopped = false
  let timer: NodeJS.Timeout | undefined
  let failing = ''
  let round: Promise<void>
  const go = async () => {
    try {
      await work()
      failing = ''
    } catch (error) {
      // While the database is away every round fails the same way. Once in the log is enough.
      const { message } = error as Error
      if (message !== failing) console.error('background jobs failed', error)
      failing = message
    }
    if (!stopped) timer = setTimeout(() => (round = go()), pauseMs)
  }
  round = go()
  return async () => {
    stopped = true
    clearTimeout(timer)
    await round
  }
}

async function listen(server: Server, port: number): Promise<void> {
  server.keepAliveTimeout = KEEP_ALIVE_MS
  server.headersTimeout = KEEP_ALIVE_MS + 5_000
  await new Promise<void>((done, fail) => {
    server.once('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'EADDRINUSE') fail(new Problem(`Port ${port} is already taken. Stop the other program, or set PORT to another number.`))
      else if (error.code === 'EACCES') fail(new Problem(`This user may not open port ${port}. Use a port above 1024, such as 8787.`))
      else fail(error)
    })
    server.listen(port, done)
  })
}

/** Takes no new callers and lets requests under way finish. Live connections are cut: phones open a new one by themselves. */
const close = (server: Server, streams: Set<ServerResponse>) =>
  new Promise<void>((done) => {
    const force = setTimeout(() => server.closeAllConnections(), GRACE_MS)
    server.close(() => {
      clearTimeout(force)
      done()
    })
    for (const stream of streams) stream.destroy()
  })

function announce(config: Config, port: number, data: string, changes: number, setupKey?: string) {
  const address = config.appUrl ?? `http://localhost:${port}`
  const lines = [
    `${brand.name} is running at ${address}`,
    `  Data     ${data}${changes ? ` (${changes} ${changes === 1 ? 'change' : 'changes'} applied)` : ''}`,
    `  Codes    ${config.sms ? `sent by SMS through ${config.sms.provider}` : config.demo || config.development ? 'shown on screen' : 'no SMS provider set, so people sign in with a PIN or a joining link'}`,
  ]
  if (config.demo) lines.push('  Demo     anyone can sign in as anyone. Never put real people in it.')
  console.log(lines.join('\n'))
  if (!setupKey) return
  const rule = '─'.repeat(60)
  const key = config.setupKey ? 'the SETUP_KEY you chose' : `this setup key:\n\n      ${setupKey}`
  console.log(`\n${rule}\n  First start. Open ${address} and enter ${key}\n\n  It makes the first head office account, and then stops working.\n${rule}\n`)
}
