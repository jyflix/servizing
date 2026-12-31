import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { atTime, DAY, HOUR, MINUTE } from '@shared/time'
import { schema } from '../db/client'
import { gateJobs } from '../modules/gate.jobs'
import { World } from '../test/harness'
import { runDueJobs, type Job } from './jobs'

describe('background jobs', () => {
  it('runs interval jobs when due, once across instances, and survives a failure', async () => {
    const w = await World.create({ fresh: true })
    let n = 0
    const jobs: Job[] = [{ name: 'boom', every: { seconds: 60 }, run: async () => { throw new Error('expected in this test') } }, { name: 'tick', every: { seconds: 60 }, run: async () => void n++ }]
    const quiet = console.error
    console.error = () => {}
    await Promise.all([runDueJobs(w.services, jobs), runDueJobs(w.services, jobs)])
    expect(n).toBe(1)
    w.later(30_000)
    await runDueJobs(w.services, jobs)
    expect(n).toBe(1)
    w.later(31_000)
    await runDueJobs(w.services, jobs)
    expect(n).toBe(2)
    console.error = quiet
  })
  it('runs daily jobs once a day, after their time', async () => {
    const w = await World.create({ fresh: true })
    let n = 0
    const jobs: Job[] = [{ name: 'daily', every: { dailyAt: '11:00' }, run: async () => void n++ }]
    await runDueJobs(w.services, jobs) // 10:30 am
    expect(n).toBe(0)
    w.later(HOUR)
    await runDueJobs(w.services, jobs)
    await runDueJobs(w.services, jobs)
    expect(n).toBe(1)
    w.later(DAY)
    await runDueJobs(w.services, jobs)
    expect(n).toBe(2)
  })
  it('tries a day’s work again when it failed, but not at once', async () => {
    const w = await World.create({ fresh: true })
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    let n = 0
    const jobs: Job[] = [{ name: 'fragile', every: { dailyAt: '10:00' }, run: async () => { if (n++ < 2) throw new Error('Connection terminated unexpectedly') } }]
    expect(await runDueJobs(w.services, jobs)).toEqual([])
    w.later(14 * MINUTE)
    await runDueJobs(w.services, jobs)
    expect(n).toBe(1)
    w.later(MINUTE)
    expect(await runDueJobs(w.services, jobs)).toEqual([])
    w.later(15 * MINUTE)
    expect(await runDueJobs(w.services, jobs)).toEqual(['fragile'])
    // Done is done, for today.
    w.later(HOUR)
    expect(await runDueJobs(w.services, jobs)).toEqual([])
    w.later(DAY)
    expect(await runDueJobs(w.services, jobs)).toEqual(['fragile'])
    expect(n).toBe(4)
    quiet.mockRestore()
  })
  it('finishes what a server that was stopped halfway had begun', async () => {
    const w = await World.create({ fresh: true })
    let began = 0
    const stuck: Job[] = [{ name: 'long', every: { dailyAt: '10:00' }, run: () => (began++, new Promise(() => {})) }]
    void runDueJobs(w.services, stuck)
    await vi.waitFor(() => expect(began).toBe(1))
    const jobs: Job[] = [{ ...stuck[0]!, run: async () => void began++ }]
    expect(await runDueJobs(w.services, jobs)).toEqual([])
    w.later(15 * MINUTE)
    expect(await runDueJobs(w.services, jobs)).toEqual(['long'])
    expect(began).toBe(2)
  })
})

describe('the gate’s own housekeeping', () => {
  let w: World
  let soc: Awaited<ReturnType<World['society']>>
  let quiet: { mockRestore: () => void }
  const flat = (i = 0) => soc.units[i]!.id
  const run = (name: string) => gateJobs.find((j) => j.name === name)!.run(w.services)
  beforeEach(async () => {
    quiet = vi.spyOn(console, 'error')
    w = await World.create()
    soc = await w.society('GUL', (s) => (s.retention = { visitorPhotoDays: 30, visitorLogDays: 60 }))
  })
  afterEach(() => {
    expect(console.error).not.toHaveBeenCalled()
    quiet.mockRestore()
  })

  it('forgets everything about a visitor when the society says so, and nothing sooner', async () => {
    const guard = await w.person('guard', soc.id, { name: 'Suresh' })
    const meera = await w.person('resident', soc.id, { name: 'Meera', unitIds: [flat()] })
    const [rohit] = await guard.api.gate.askFlat({ unitIds: [flat()], kind: 'guest', name: 'Rohit Sharma', phone: '9811100099', vehicleNo: 'RJ14CK4821', note: 'Her brother' })
    await guard.api.gate.override({ visitId: rohit!.id, reason: 'Known to me' })
    await meera.api.gate.flag({ visitId: rohit!.id, note: 'I know no Rohit' })
    // Somebody who would not say his name still left a number.
    const [shy] = await guard.api.gate.askFlat({ unitIds: [flat()], kind: 'guest', name: 'Visitor', phone: '9811100077' })
    await guard.api.gate.recordCall({ visitId: shy!.id, answer: 'deny' })
    // Nor was this one, but the flat knew who he was.
    const [bold] = await guard.api.gate.askFlat({ unitIds: [flat()], kind: 'guest', name: 'Visitor' })
    await guard.api.gate.override({ visitId: bold!.id, reason: 'Said he was family' })
    await meera.api.gate.flag({ visitId: bold!.id, note: 'It was Rohit again' })
    const { id: passId } = await meera.api.gate.createPass({ unitId: flat(), kind: 'guest', name: 'Rohit Sharma', phone: '9811100099', validFrom: w.clock, validTo: new Date(w.clock.getTime() + 6 * HOUR), vehicleNo: 'RJ14CK4821', note: 'Her brother' })
    await guard.api.gate.admitPass({ passId })
    const kept = async () =>
      JSON.stringify([
        await w.db.select().from(schema.visits).where(eq(schema.visits.societyId, soc.id)),
        await w.db.select().from(schema.passes).where(eq(schema.passes.societyId, soc.id)),
        await w.db.select().from(schema.auditLog).where(eq(schema.auditLog.societyId, soc.id)),
        await w.db.select().from(schema.notifications).where(eq(schema.notifications.societyId, soc.id)),
      ])
    w.later(59 * DAY)
    await run('privacy.purge')
    expect((await kept()).match(/Rohit/g)!.length).toBeGreaterThan(5)
    w.later(2 * DAY)
    await run('privacy.purge')
    expect(await kept()).not.toMatch(/Rohit|98111000|RJ14CK4821|brother/)
    // What the guard decided, and how often people came, is still there.
    const said = await w.db.select({ summary: schema.auditLog.summary }).from(schema.auditLog).where(eq(schema.auditLog.societyId, soc.id)).orderBy(schema.auditLog.createdAt, schema.auditLog.id)
    expect(said.map((a) => a.summary)).toEqual([
      'Suresh let a visitor in to A-101 without an answer: Known to me', 'A-101 says the visit by a visitor was not theirs', 'Suresh phoned A-101 about Visitor: not allowed',
      'Suresh let a visitor in to A-101 without an answer: Said he was family', 'A-101 says the visit by a visitor was not theirs',
    ])
    const hq = await w.person('hq', null)
    const { items } = await (await w.as(hq.token, soc.id)).gate.log({})
    expect(items.map((v) => [v.name, v.phone, v.status])).toEqual([['Visitor', null, 'inside'], ['Visitor', null, 'approved'], ['Visitor', null, 'denied'], ['Visitor', null, 'approved']])
  })

  it('reminds the family a parcel came for, not their landlord and not the next family', async () => {
    const guard = await w.person('guard', soc.id)
    const meera = await w.person('resident', soc.id, { unitIds: [flat()], relation: 'tenant' })
    const landlord = await w.person('resident', soc.id, { unitIds: [flat()] })
    const { residents, notifications } = schema
    await w.db.update(residents).set({ livesHere: false }).where(eq(residents.userId, landlord.userId))
    await guard.api.gate.keepParcel({ unitId: flat(), courier: 'Amazon' })
    const inbox = async (p: typeof meera) => (await w.db.select().from(notifications).where(eq(notifications.userId, p.userId))).length
    w.clock = atTime('2026-12-31', '18:00')
    await run('gate.parcels')
    expect([await inbox(meera), await inbox(landlord)]).toEqual([2, 0])
    // Meera leaves without it. Whoever moves in must not be sent its code.
    await w.db.update(residents).set({ status: 'moved_out' }).where(eq(residents.userId, meera.userId))
    const kavya = await w.person('resident', soc.id, { unitIds: [flat()], relation: 'tenant' })
    await w.db.update(residents).set({ movedInOn: '2026-12-31' }).where(eq(residents.userId, kavya.userId))
    w.later(DAY)
    await run('gate.parcels')
    expect([await inbox(meera), await inbox(landlord), await inbox(kavya)]).toEqual([2, 0, 0])
  })
})
