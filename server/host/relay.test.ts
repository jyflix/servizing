import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { LiveEvent } from '@shared/live'
import { Bus } from '../core/bus'
import { migrate, schema } from '../db/client'
import { openDatabase, type Database } from './database'
import { pack, startRelay } from './relay'
import { freshPostgres, TEST_DATABASE_URL } from './testdb'

const event = (over: Partial<LiveEvent> = {}): LiveEvent => ({ type: 'ring', orgId: 'org_1', societyId: 'soc_1', touch: ['gate'], ...over })
const people = (n: number) => Array.from({ length: n }, (_, i) => `usr_${String(i).padStart(18, '0')}`)
const opened = (texts: string[]) => texts.map((t) => (JSON.parse(t) as { from: string; event: LiveEvent }).event)

describe('packing an event for the other servers', () => {
  it('sends an ordinary one whole', () => {
    const e = event({ to: { unitIds: ['unt_1'], roles: ['guard'] }, data: { visitId: 'vis_1' } })
    expect(pack('ins_a', e).map((t) => JSON.parse(t))).toEqual([{ from: 'ins_a', event: e }])
  })
  it('leaves the details out of one over 7500 bytes, counted in bytes and not letters', () => {
    const e = event({ data: { note: 'मदद '.repeat(800) } }) // 3,200 letters, 8,000 bytes
    expect(JSON.stringify(e).length).toBeLessThan(7500)
    expect(opened(pack('ins_a', e))).toEqual([{ type: 'ring', orgId: 'org_1', societyId: 'soc_1', touch: ['gate'] }])
  })
  it('says which role a message is for as long as it says what is in it', () => {
    const to = { userIds: people(60), hats: people(60).map((p) => p.replace('usr', 'mem')) }
    expect(opened(pack('ins_a', event({ type: 'notify', to, data: { title: 'A note' } })))[0]!.to).toEqual(to)
    const long = opened(pack('ins_a', event({ type: 'notify', to, data: { title: 'A note'.repeat(800) } })))
    expect(long).toEqual([event({ type: 'notify', to: { userIds: to.userIds } })])
  })
  it('sends one for a crowd in parts, reaching everyone once', () => {
    const [userIds, unitIds] = [people(1000), people(400).map((p) => p.replace('usr', 'unt'))]
    const texts = pack('ins_a', event({ type: 'notify', to: { roles: ['admin'], userIds, unitIds, livingThere: true }, data: { title: 'Water off tomorrow' } }))
    expect(texts.length).toBeGreaterThan(4)
    for (const t of texts) expect(Buffer.byteLength(t)).toBeLessThanOrEqual(7500)
    const parts = opened(texts)
    expect(parts.flatMap((e) => e.to!.userIds!).sort()).toEqual(userIds)
    expect(parts.flatMap((e) => e.to!.unitIds!).sort()).toEqual(unitIds)
    expect(parts.filter((e) => e.to!.roles)).toHaveLength(1)
    // Losing this on the way would tell an owner who has let the flat about its gate.
    expect(parts.every((e) => e.to!.livingThere)).toBe(true)
  })
})

describe.skipIf(!TEST_DATABASE_URL)('two servers on one Postgres', () => {
  let pgdb: Awaited<ReturnType<typeof freshPostgres>>
  let database: Database
  const servers: { bus: Bus; heard: LiveEvent[]; stop: () => Promise<void> }[] = []

  beforeAll(async () => {
    pgdb = await freshPostgres()
    database = await openDatabase({ databaseUrl: pgdb.url, dataDir: '' })
    await migrate(database.db)
    await database.db.insert(schema.orgs).values([{ id: 'org_1', name: 'One' }, { id: 'org_2', name: 'Two' }])
    for (let i = 0; i < 2; i++) {
      const bus = new Bus()
      const heard: LiveEvent[] = []
      bus.subscribe((e) => heard.push(e))
      servers.push({ bus, heard, stop: await startRelay(bus, database.db, pgdb.url) })
    }
  })
  afterAll(async () => {
    for (const s of servers) await s.stop()
    await database.close()
    await pgdb.drop()
  })

  it('passes each event on once, in order, and never back to where it came from', async () => {
    const [a, b] = servers as [(typeof servers)[0], (typeof servers)[0]]
    const sent = Array.from({ length: 40 }, (_, i) => event({ type: i % 2 ? 'ring_end' : 'ring', data: { n: i } }))
    for (const e of sent) a.bus.publish(e)
    await vi.waitFor(() => expect(b.heard).toHaveLength(40), { timeout: 5000 })
    expect(b.heard).toEqual(sent)
    expect(a.heard).toEqual(sent)
    b.bus.publish(event({ data: { note: 'x'.repeat(9000) } }))
    await vi.waitFor(() => expect(a.heard).toHaveLength(41), { timeout: 5000 })
    expect(a.heard[40]).toEqual(event())
  })

  it('comes back after the connection is cut, and has every screen fetch again', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    const [a, b] = servers as [(typeof servers)[0], (typeof servers)[0]]
    a.heard.length = b.heard.length = 0
    const { rowCount } = await pgdb.admin.query(`select pg_terminate_backend(pid) from pg_stat_activity where datname = '${new URL(pgdb.url).pathname.slice(1)}' and query = 'listen live'`)
    expect(rowCount).toBe(2)
    await vi.waitFor(() => expect(b.heard).toHaveLength(2), { timeout: 5000 })
    expect(b.heard.map((e) => [e.type, e.orgId, e.societyId])).toEqual([['refresh', 'org_1', null], ['refresh', 'org_2', null]])
    expect(b.heard[0]!.touch).toContain('gate')
    await vi.waitFor(() => expect(a.heard).toHaveLength(2), { timeout: 5000 })
    a.bus.publish(event())
    await vi.waitFor(() => expect(b.heard).toHaveLength(3), { timeout: 5000 })
    expect(quiet.mock.calls.flat().join('\n')).toContain('live events from other servers are paused')
    quiet.mockRestore()
  })
})
