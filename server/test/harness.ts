import { PGlite } from '@electric-sql/pglite'
import { newId } from '@shared/ids'
import type { LiveEvent } from '@shared/live'
import type { Role } from '@shared/roles'
import { defaultSettings, type SocietySettings } from '@shared/settings'
import { setClockTo } from '@shared/time'
import { Bus } from '../core/bus'
import { createContext, type Services } from '../core/context'
import { resetLimits } from '../core/limit'
import { basePlatform, type Platform } from '../core/platform'
import { startSession } from '../core/session'
import { createCaller } from '../core/trpc'
import { migrate, schema, wrapPglite, type Db } from '../db/client'
import { appRouter } from '../router'

const callerFor = createCaller(appRouter)
export type Caller = ReturnType<typeof callerFor>

export interface TestUnit {
  id: string
  label: string
}

/** What somebody is in one society. */
interface Hat {
  unitIds?: string[]
  post?: string
  committee?: boolean
  skills?: string[]
  status?: 'active' | 'pending'
  relation?: 'owner' | 'tenant' | 'family'
  livesHere?: boolean
  orgId?: string
}

const freshDb = async (): Promise<Db> => {
  const db = wrapPglite(await PGlite.create())
  await migrate(db)
  return db
}
let shared: Promise<Db> | undefined
/** Across worlds, so two organisations in the shared database never reuse a phone number. */
let seq = 0

/**
 * A builder with its own societies and people. Worlds in one test file share a database: each is a separate
 * organisation, so any leak between tenants shows up as a failing test. Ask for `fresh` only to test an empty installation.
 */
export class World {
  db!: Db
  bus = new Bus()
  events: LiveEvent[] = []
  pushes: { endpoint: string; title: string; urgent: boolean }[] = []
  clock = new Date('2026-12-30T05:00:00Z') // 10:30 am IST
  platform: Platform = basePlatform({
    now: () => new Date(this.clock),
    sendPush: async (t, p, o) => {
      this.pushes.push({ endpoint: t.endpoint, title: p.title, urgent: o.urgent })
      return 'sent'
    },
  })
  orgId = ''

  static async create(opts: { fresh?: boolean } = {}): Promise<World> {
    const w = new World()
    w.db = await (opts.fresh ? freshDb() : (shared ??= freshDb()))
    w.bus.subscribe((e) => w.events.push(e))
    // Dates in words name the year when it is not this one. Here this one is the world's, whatever the calendar on the wall says.
    setClockTo(() => w.clock.getTime())
    resetLimits()
    if (opts.fresh) return w
    w.orgId = newId('org')
    await w.db.insert(schema.orgs).values({ id: w.orgId, name: 'Vriksha Homes' })
    return w
  }

  get services(): Services {
    return { db: this.db, bus: this.bus, platform: this.platform }
  }

  /** Moves the clock everything on the server reads. */
  later(ms: number): void {
    this.clock = new Date(this.clock.getTime() + ms)
  }

  async society(code = 'GUL', tune?: (s: SocietySettings) => void, orgId = this.orgId): Promise<{ id: string; units: TestUnit[]; towerId: string }> {
    const settings = defaultSettings()
    settings.billing.upiId = 'gulmohar@example'
    settings.billing.payee = 'Gulmohar Greens'
    settings.billing.prefix = code
    tune?.(settings)
    const id = newId('soc')
    await this.db.insert(schema.societies).values({ id, orgId, code, name: `${code} Greens`, city: 'Jaipur', settings, status: 'live' })
    const towerId = newId('twr')
    await this.db.insert(schema.towers).values({ id: towerId, societyId: id, name: 'A', floors: 3, perFloor: 2 })
    const units: TestUnit[] = []
    for (let floor = 1; floor <= 3; floor++)
      for (let place = 1; place <= 2; place++) {
        const unit = { id: newId('unt'), label: `A-${floor}0${place}` }
        units.push(unit)
        await this.db.insert(schema.units).values({ ...unit, societyId: id, towerId, floor, place, number: `${floor}0${place}`, areaSqft: 1000, occupancy: 'owner' })
      }
    return { id, units, towerId }
  }

  /** A signed-in person with one hat. Returns an API caller for them. */
  async person(role: Role, societyId: string | null, over: Hat & { name?: string } = {}): Promise<{ api: Caller; userId: string; membershipId: string; token: string; name: string; phone: string }> {
    const n = ++seq
    const userId = newId('usr')
    const name = over.name ?? `${role[0]!.toUpperCase()}${role.slice(1)} ${n}`
    const phone = `9${String(800000000 + n)}`
    await this.db.insert(schema.users).values({ id: userId, name, phone })
    const membershipId = await this.hat({ userId, name, phone }, role, societyId, over)
    const token = await startSession({ ...(await this.anon()), userAgent: 'test' }, userId, membershipId)
    return { api: await this.as(token), userId, membershipId, token, name, phone }
  }
  /** Another role for the same person. Their app stays on the one it is on. */
  async hat(who: { userId: string; name: string; phone: string }, role: Role, societyId: string | null, over: Hat = {}): Promise<string> {
    const id = newId('mem')
    await this.db.insert(schema.memberships).values({ id, userId: who.userId, orgId: over.orgId ?? this.orgId, societyId, role, post: over.post ?? '', committee: over.committee ?? false, skills: over.skills ?? [] })
    for (const unitId of over.unitIds ?? [])
      await this.db.insert(schema.residents).values({ id: newId('res'), societyId: societyId!, unitId, userId: who.userId, name: who.name, phone: who.phone, relation: over.relation ?? 'owner', livesHere: over.livesHere ?? true, primary: true, status: over.status ?? 'active', createdAt: this.clock })
    return id
  }

  private anon(headers: Record<string, string> = {}) {
    return createContext(this.services, new Request('http://test/', { headers }))
  }
  /** A caller that rebuilds its context on every call, as a real request would. */
  async as(token: string | null, societyId?: string, lang: 'en' | 'hi' = 'en'): Promise<Caller> {
    const headers: Record<string, string> = lang === 'hi' ? { 'x-lang': 'hi' } : {}
    if (token) headers.authorization = `Bearer ${token}`
    if (societyId) headers['x-society'] = societyId
    return callerFor(() => this.anon(headers))
  }
}

export const message = async (p: Promise<unknown>): Promise<string> => {
  try {
    await p
  } catch (e) {
    return (e as Error).message
  }
  throw new Error('expected this to be refused')
}
