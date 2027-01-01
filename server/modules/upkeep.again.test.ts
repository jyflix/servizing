import { asc, eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { messages } from '@shared/messages'
import { addDays, DAY } from '@shared/time'
import { schema } from '../db/client'
import { message, World } from '../test/harness'

/*
 * One check and several people: whose it is while somebody is away, after it has been handed back, given on, or its plan has changed.
 */
const { workOrders } = schema
type Person = Awaited<ReturnType<World['person']>>
type Plan = Parameters<Person['api']['assets']['savePlan']>[0]

const TODAY = '2026-12-30'
const BELL = { id: 'bell', label: 'Bell rings', kind: 'tick' as const }
const LOCKED = 'The room is locked'

async function start() {
  const w = await World.create()
  const soc = await w.society()
  const anil = await w.person('supervisor', soc.id, { name: 'Anil' })
  const farah = await w.person('admin', soc.id, { name: 'Farah' })
  const raju = await w.person('technician', soc.id, { name: 'Raju', skills: ['lift'] })
  const asha = await w.person('technician', soc.id, { name: 'Asha', skills: ['lift'] })
  /** Of another trade. */
  const mohan = await w.person('technician', soc.id, { name: 'Mohan', skills: ['plant'] })
  const plan = (over: Partial<Plan> = {}) => anil.api.assets.savePlan({ title: 'Lift check', everyDays: 7, skill: 'lift', nextOn: TODAY, checklist: [BELL], ...over })
  const orders = (planId: string) => w.db.select().from(workOrders).where(eq(workOrders.planId, planId)).orderBy(asc(workOrders.dueOn))
  const due = async (over: Partial<Plan> = {}) => {
    const { id } = await plan(over)
    return { id, workId: (await orders(id))[0]!.id }
  }
  /** How many checks somebody finds on their list. */
  const list = async (p: Person) => (await p.api.assets.myWork()).items.length
  /** What the messages say that somebody has been given a check. */
  const given = async (p: Person) => (await p.api.me.notifications({})).items.filter((n) => n.kind === 'upkeep_given').map((n) => `${n.title}. ${n.body}`)
  const back = (p: Person, workId: string) => p.api.assets.handBack({ workId, reason: LOCKED })
  return { w, soc, anil, farah, raju, asha, mohan, plan, orders, due, list, given, back }
}

describe('a check that is with somebody who is not here', () => {
  it('is asked of the trade while they are away, and of them alone once they are back', async () => {
    const { anil, raju, asha, mohan, due, list } = await start()
    const { workId } = await due({ assigneeId: raju.userId })
    expect(await list(asha)).toBe(0)
    await anil.api.team.markFor({ userId: raju.userId, day: TODAY, status: 'absent' })
    expect((await asha.api.assets.myWork()).items).toMatchObject([{ id: workId, away: true, mine: false, canDo: true }])
    expect(await list(mohan)).toBe(0)
    expect((await anil.api.assets.work({ status: 'open' })).items).toMatchObject([{ assignee: 'Raju', away: true }])
    await raju.api.team.punchIn({})
    expect([await list(asha), await list(raju)]).toEqual([0, 1])
    expect((await anil.api.assets.workOrder({ workId })).away).toBe(false)
  })

  it('goes by the roster while the book is empty, and by whoever was given it for once', async () => {
    const { anil, raju, asha, mohan, due, list, back } = await start()
    const { workId } = await due({ assigneeId: raju.userId })
    await anil.api.team.setRoster({ cells: [{ userId: raju.userId, day: TODAY, shift: 'OFF' }] })
    expect(await list(asha)).toBe(1)
    await raju.api.team.punchIn({})
    expect(await list(asha), 'came in on a day off').toBe(0)
    await back(raju, workId)
    await anil.api.assets.putBack({ workId, assigneeId: mohan.userId })
    expect(await list(asha)).toBe(0)
    await anil.api.team.markFor({ userId: mohan.userId, day: TODAY, status: 'absent' })
    expect(await list(asha)).toBe(1)
  })

  it('looks at the day it is due when that lies ahead', async () => {
    const { anil, raju, asha, due } = await start()
    const day = addDays(TODAY, 3)
    await due({ assigneeId: raju.userId, nextOn: day })
    const ahead = async () => (await asha.api.assets.work({ status: 'open' })).items.length
    await anil.api.team.markFor({ userId: raju.userId, day: TODAY, status: 'absent' })
    expect(await ahead()).toBe(0)
    await anil.api.team.setRoster({ cells: [{ userId: raju.userId, day, shift: 'OFF' }] })
    expect(await ahead()).toBe(1)
  })

  it('can be finished by a colleague when it was left half done', async () => {
    const { anil, raju, asha, due } = await start()
    const { workId } = await due()
    await raju.api.assets.startWork({ workId })
    expect((await asha.api.assets.myWork()).items).toMatchObject([{ status: 'in_progress', away: false }])
    await anil.api.team.markFor({ userId: raju.userId, day: TODAY, status: 'leave' })
    expect((await asha.api.assets.myWork()).items).toMatchObject([{ status: 'in_progress', away: true }])
    expect(await asha.api.assets.finishWork({ workId, results: [{ id: 'bell', ok: true }] })).toMatchObject({ assignee: 'Asha', away: false })
  })

  it('is with nobody by name once they have another job, and the plan can be stopped', async () => {
    const { farah, anil, raju, asha, due, plan, orders, list } = await start()
    const { id } = await due({ assigneeId: raju.userId })
    await farah.api.team.update({ id: raju.membershipId, role: 'guard' })
    expect(await orders(id)).toMatchObject([{ assigneeId: null, status: 'due' }])
    expect(await list(asha)).toBe(1)
    expect((await anil.api.assets.plans({})).items.map((p) => p.assigneeId)).toEqual([null])
    await plan({ id, active: false })
    expect(await orders(id)).toEqual([])
  })
})

describe('a check that was handed back', () => {
  it('is told to whoever has it now, and not to the one who could not do it', async () => {
    const { anil, raju, mohan, due, given, back } = await start()
    const { workId } = await due({ assigneeId: raju.userId })
    await back(raju, workId)
    await anil.api.assets.putBack({ workId, assigneeId: mohan.userId })
    await back(mohan, workId)
    await anil.api.assets.putBack({ workId })
    expect([await given(raju), await given(mohan)]).toEqual([['A check for you: Lift check. Anil asks for it today.'], ['A check for you: Lift check. Anil asks for it today.']])
  })

  it('goes to the one who gave it back when it is anybody’s, but only if it is their trade', async () => {
    const { anil, raju, asha, mohan, due, given, back } = await start()
    const { workId } = await due()
    await back(raju, workId)
    await anil.api.assets.putBack({ workId, assigneeId: mohan.userId })
    await back(mohan, workId)
    await anil.api.assets.putBack({ workId })
    expect([await given(raju), (await given(mohan)).length]).toEqual([[], 1])
    await back(asha, workId)
    await anil.api.assets.putBack({ workId })
    expect(await given(asha)).toEqual(['Back on your list: Lift check. Anil asks for it today.'])
  })

  it('is asked for on its day when that is still to come, and today when it is late', async () => {
    const { w, anil, raju, asha, due, given, back } = await start()
    const { workId } = await due({ nextOn: addDays(TODAY, 5) })
    await back(raju, workId)
    await anil.api.assets.putBack({ workId, assigneeId: asha.userId })
    expect(await given(asha)).toEqual([expect.stringMatching(/^A check for you: Lift check\. Anil asks for it on Mon, 4 Jan( 2027)?\.$/)])
    expect(messages.upkeep_given({ by: 'Anil', machine: 'Lift', check: '', place: '', again: false, on: 'Mon, 4 Jan' }).hi.body).toBe('Anil ने सोम, 4 जनवरी को करने को कहा है।')
    w.later(7 * DAY)
    await back(asha, workId)
    await anil.api.assets.putBack({ workId, assigneeId: raju.userId })
    expect(await given(raju)).toEqual(['A check for you: Lift check. Anil asks for it today.'])
  })

  it('can be given on, and the first of two answers stands', async () => {
    const { anil, farah, raju, asha, mohan, due, given, back } = await start()
    const { workId } = await due({ assigneeId: raju.userId })
    await back(raju, workId)
    await anil.api.assets.putBack({ workId, assigneeId: mohan.userId })
    expect(await message(farah.api.assets.putBack({ workId, assigneeId: asha.userId }))).toBe('This is back on the list already, with Mohan.')
    expect(await anil.api.assets.putBack({ workId, assigneeId: asha.userId, from: mohan.userId })).toMatchObject({ assignee: 'Asha' })
    expect(await message(farah.api.assets.putBack({ workId, assigneeId: raju.userId, from: mohan.userId }))).toBe('This is back on the list already, with Asha.')
    expect(await given(asha)).toEqual(['A check for you: Lift check. Anil asks for it today.'])
    expect(await anil.api.assets.putBack({ workId, assigneeId: null, from: asha.userId })).toMatchObject({ assignee: null })
    expect(await anil.api.assets.putBack({ workId, assigneeId: raju.userId, from: null })).toMatchObject({ assignee: 'Raju' })
    await raju.api.assets.startWork({ workId })
    expect(await message(anil.api.assets.putBack({ workId, assigneeId: asha.userId, from: raju.userId }))).toBe('Raju has already started this.')
  })
})

describe('a plan that changes while one of its checks is out', () => {
  const later = addDays(TODAY, 3)
  it.each<[string, Partial<Plan>, string]>([
    ['another person', { nextOn: later, assigneeId: 'mohan' }, later],
    ['another title', { nextOn: later, title: 'New' }, later],
    ['another day', { nextOn: addDays(TODAY, 5) }, addDays(TODAY, 5)],
    ['the day it was on before', { nextOn: TODAY }, TODAY],
  ])('can be saved with %s after a check that was under way has come back', async (_, over, left) => {
    const { w, raju, mohan, due, plan, orders, back } = await start()
    const { id, workId } = await due()
    await raju.api.assets.startWork({ workId })
    await plan({ id, nextOn: later })
    await back(raju, workId)
    const who = over.assigneeId ? mohan : null
    await plan({ id, ...over, ...(who ? { assigneeId: who.userId } : {}) })
    const waiting = await orders(id)
    expect(waiting.map((o) => [o.dueOn, o.status, o.assigneeId])).toEqual([[left, 'due', who?.userId ?? null]])
    // And the round goes on.
    w.later(8 * DAY)
    await (who ?? raju).api.assets.finishWork({ workId: waiting[0]!.id, results: [{ id: 'bell', ok: true }] })
    expect((await orders(id)).map((x) => x.status)).toEqual(['done', 'due'])
  })

  it('leaves a check with whoever was given it for once, and gives it to a new person of the plan', async () => {
    const { anil, raju, asha, mohan, due, plan, back } = await start()
    const { id, workId } = await due({ assigneeId: raju.userId })
    await back(raju, workId)
    await anil.api.assets.putBack({ workId, assigneeId: mohan.userId })
    await plan({ id, assigneeId: raju.userId, checklist: [BELL, { id: 'doors', label: 'Doors close', kind: 'tick' }] })
    expect(await anil.api.assets.workOrder({ workId })).toMatchObject({ assignee: 'Mohan', checkCount: 2 })
    await plan({ id, assigneeId: asha.userId })
    expect(await anil.api.assets.workOrder({ workId })).toMatchObject({ assignee: 'Asha', back: null })
  })

  it('asks what the plan says now, of the machine it names now', async () => {
    const { anil, raju, due, plan, back } = await start()
    const level = (min: number) => [{ id: 'level', label: 'Water level', kind: 'number' as const, min, max: 180, unit: 'feet' }]
    const { id: assetId } = await anil.api.assets.save({ name: 'Lift A1', kind: 'lift', place: 'Tower A' })
    const { id, workId } = await due({ checklist: level(90) })
    await raju.api.assets.startWork({ workId })
    await plan({ id, checklist: level(50), title: 'New', assetId })
    await back(raju, workId)
    await anil.api.assets.putBack({ workId })
    expect(await raju.api.assets.workOrder({ workId })).toMatchObject({ title: 'New', asset: 'Lift A1', status: 'due', checks: [{ min: 50 }] })
    expect(await raju.api.assets.finishWork({ workId, results: [{ id: 'level', value: 60 }] })).toMatchObject({ problems: [], ticket: null })
  })
})
