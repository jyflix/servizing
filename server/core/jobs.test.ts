import { describe, expect, it } from 'vitest'
import { DAY, HOUR } from '@shared/time'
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
  it('forgets visitors when the society says so', async () => {
    const w = await World.create({ fresh: true })
    await w.db.insert((await import('../db/client')).schema.orgs).values({ id: (w.orgId = 'org_t'), name: 'T' })
    const soc = await w.society('GUL', (s) => (s.retention = { visitorPhotoDays: 30, visitorLogDays: 60 }))
    const guard = await w.person('guard', soc.id)
    await guard.api.gate.askFlat({ unitIds: [soc.units[0]!.id], kind: 'guest', name: 'Rohit', phone: '9811100099' })
    w.later(61 * DAY)
    await runDueJobs(w.services, gateJobs)
    const hq = await w.person('hq', null)
    const { items } = await (await w.as(hq.token, soc.id)).gate.log({})
    expect(items[0]).toMatchObject({ name: 'Visitor', phone: null, status: 'no_reply' })
  })
})
