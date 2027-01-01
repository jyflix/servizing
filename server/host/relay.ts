import { sql } from 'drizzle-orm'
import pg from 'pg'
import { newId } from '@shared/ids'
import { AREAS, type LiveEvent } from '@shared/live'
import type { Bus } from '../core/bus'
import { schema, type Db } from '../db/client'

const CHANNEL = 'live'
/** Postgres refuses a notification of 8000 bytes. */
const MAX_BYTES = 7_500
const PULSE_MS = 30_000
const FIRST_WAIT_MS = 1_000
const LONGEST_WAIT_MS = 30_000

/**
 * One event as notifications small enough to send. A long one goes without its details, and the screens fetch them. One
 * addressed to a crowd, such as a notice to every flat, is sent to part of the crowd at a time.
 */
export function pack(from: string, event: LiveEvent): string[] {
  const text = JSON.stringify({ from, event })
  if (Buffer.byteLength(text) <= MAX_BYTES) return [text]
  // Without details it only has the screens fetch again, and what each of them may see is decided there.
  if (event.data) return pack(from, { ...event, to: event.to && { ...event.to, hats: undefined }, data: undefined })
  const { roles, userIds = [], unitIds = [], livingThere } = event.to ?? {}
  if (userIds.length + unitIds.length < 2) return []
  const u = Math.ceil(userIds.length / 2)
  const f = Math.floor(unitIds.length / 2)
  return [
    ...pack(from, { ...event, to: { roles, userIds: userIds.slice(0, u), unitIds: unitIds.slice(0, f), livingThere } }),
    ...pack(from, { ...event, to: { userIds: userIds.slice(u), unitIds: unitIds.slice(f), livingThere } }),
  ]
}

/** Shares live events between several servers on one database, so it does not matter which of them a phone is connected to. */
export async function startRelay(bus: Bus, db: Db, url: string): Promise<() => Promise<void>> {
  const me = newId('ins')
  let listener: pg.Client | undefined
  let pulse: NodeJS.Timeout | undefined
  let retry: NodeJS.Timeout | undefined
  let wait = FIRST_WAIT_MS
  let missed = false
  let stopped = false
  // One at a time, so that "the ring stopped" can never overtake "the phone is ringing".
  let sending: Promise<unknown> = Promise.resolve()

  bus.relay = (event) => {
    for (const text of pack(me, event)) {
      sending = sending
        .then(() => db.execute(sql`select pg_notify(${CHANNEL}, ${text})`))
        .catch((error: Error) => console.error('live event not shared with the other servers:', error.message))
    }
  }

  const receive = (text = '') => {
    try {
      const { from, event } = JSON.parse(text) as { from: string; event: LiveEvent }
      if (from !== me) bus.deliver(event)
    } catch (error) {
      console.error('unreadable live event from another server', error)
    }
  }

  async function listen(): Promise<void> {
    const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 10_000, query_timeout: 10_000, keepAlive: true })
    let lost = false
    const reconnect = (error?: Error) => {
      if (lost || stopped) return
      lost = missed = true
      clearInterval(pulse)
      client.end().catch(() => {})
      console.error(`live events from other servers are paused (${error?.message ?? 'connection closed'}); trying again in ${wait / 1000} s`)
      retry = setTimeout(() => void listen(), wait)
      wait = Math.min(wait * 2, LONGEST_WAIT_MS)
    }
    client.on('error', reconnect)
    client.on('end', () => reconnect())
    client.on('notification', (n) => receive(n.payload))
    try {
      await client.connect()
      await client.query(`listen ${CHANNEL}`)
      if (missed) await catchUp()
    } catch (error) {
      reconnect(error as Error)
    }
    if (lost) return
    if (stopped) return void client.end()
    listener = client
    missed = false
    wait = FIRST_WAIT_MS
    // A connection that a firewall quietly dropped looks alive until somebody speaks.
    pulse = setInterval(() => client.query('select 1').catch(reconnect), PULSE_MS)
  }

  /** Whatever was sent while we were away is gone, so every screen on this server fetches everything again. */
  async function catchUp() {
    const orgs = await db.select({ id: schema.orgs.id }).from(schema.orgs)
    for (const org of orgs) bus.deliver({ type: 'refresh', orgId: org.id, societyId: null, touch: [...AREAS] })
  }

  await listen()
  return async () => {
    stopped = true
    bus.relay = undefined
    clearTimeout(retry)
    clearInterval(pulse)
    await sending
    await listener?.end()
  }
}
