import { and, asc, eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { newId } from '@shared/ids'
import { messages } from '@shared/messages'
import { addDays, DAY, HOUR, istDay } from '@shared/time'
import { BACK_REASONS, isAnswered, isFine, problemText, rangeText } from '@shared/upkeep'
import { createApp } from '../app'
import { runDueJobs } from '../core/jobs'
import { schema } from '../db/client'
import { message, World } from '../test/harness'
import { assetJobs } from './assets'
import { raiseSystemTicket } from './tickets'

// The real thing, wrapped so that one test can make it fail.
vi.mock('./tickets', async (original) => {
  const real = await original<typeof import('./tickets')>()
  return { ...real, raiseSystemTicket: vi.fn(real.raiseSystemTicket) }
})

type Person = Awaited<ReturnType<World['person']>>
const { workOrders, upkeepPlans, tickets, auditLog, notifications, memberships, orgs, files, users, appState } = schema

/** The world's clock starts at 10:30 am on this day. */
const TODAY = '2026-12-30'
const BELL = { id: 'bell', label: 'Alarm bell', kind: 'tick' as const }
const OIL = { id: 'oil', label: 'Oil pressure', kind: 'number' as const, unit: 'bar', min: 2, max: 5 }
const GOOD = [{ id: 'bell', ok: true }, { id: 'oil', value: 3 }]
const BAD = [{ id: 'bell', ok: true }, { id: 'oil', value: 1.2 }]

let w: World
let soc: Awaited<ReturnType<World['society']>>
let anil: Person
let raju: Person

beforeEach(async () => {
  w = await World.create()
  soc = await w.society()
  anil = await w.person('supervisor', soc.id, { name: 'Anil' })
  raju = await w.person('technician', soc.id, { name: 'Raju', skills: ['lift'] })
  w.events.length = 0
})

type SaveAsset = Parameters<Person['api']['assets']['save']>[0]
type SavePlan = Parameters<Person['api']['assets']['savePlan']>[0]
const machine = (over: Partial<SaveAsset> = {}) => anil.api.assets.save({ name: 'Lift A1', kind: 'lift', place: 'Tower A', ...over })
const plan = (over: Partial<SavePlan> = {}) => anil.api.assets.savePlan({ title: 'Weekly check', everyDays: 7, skill: 'lift', nextOn: TODAY, checklist: [BELL, OIL], ...over })
const ordersOf = (planId: string) => w.db.select().from(workOrders).where(eq(workOrders.planId, planId)).orderBy(asc(workOrders.dueOn))
const nextOn = async (planId: string) => (await w.db.select({ on: upkeepPlans.nextOn }).from(upkeepPlans).where(eq(upkeepPlans.id, planId)))[0]!.on
const complaints = () => w.db.select().from(tickets).where(eq(tickets.societyId, soc.id)).orderBy(asc(tickets.number))
const recorded = async (action: string) => (await w.db.select({ summary: auditLog.summary }).from(auditLog).where(and(eq(auditLog.societyId, soc.id), eq(auditLog.action, action)))).map((a) => a.summary)
/** A picture taken in front of a machine. The number is all there is to see on it. */
const photo = async (n = 1, societyId = soc.id) => {
  const id = newId('fil')
  await w.db.insert(files).values({ id, orgId: w.orgId, societyId, ownerId: raju.userId, kind: 'upkeep', mime: 'image/jpeg', size: 1, bytes: new Uint8Array([n]) })
  return id
}
/** A lift with a weekly check that is due today. */
const liftDue = async (over: Partial<SavePlan> = {}) => {
  const { id: assetId } = await machine()
  const { id: planId } = await plan({ assetId, ...over })
  const [order] = await ordersOf(planId)
  return { assetId, planId, workId: order!.id }
}

describe('checks', () => {
  it('judges a number by its range, ends included, and a tick by what was said', () => {
    expect([1.9, 2, 5, 5.1].map((value) => isFine(OIL, { value }))).toEqual([false, true, true, false])
    expect(isFine(OIL, { ok: true })).toBe(false)
    expect(isFine({ ...OIL, min: undefined, max: undefined }, { value: -40 })).toBe(true)
    expect([true, false].map((ok) => isFine(BELL, { ok }))).toEqual([true, false])
    expect([isAnswered(BELL, { ok: false }), isAnswered(OIL, { ok: true }), isAnswered(OIL, { value: 0 }), isAnswered(BELL, undefined)]).toEqual([true, false, true, false])
  })
  it('puts ranges and failures in words', () => {
    expect([rangeText(OIL), rangeText({ ...OIL, max: undefined }), rangeText({ ...OIL, min: undefined, unit: undefined }), rangeText(BELL)]).toEqual(['2 to 5 bar', 'at least 2 bar', 'at most 5', ''])
    expect(rangeText(OIL, 'hi')).toBe('2 से 5 bar')
    expect([problemText({ ...OIL, value: 1.2 }), problemText(BELL)]).toEqual(['Oil pressure: 1.2 bar, should be 2 to 5 bar', 'Alarm bell: not OK'])
  })
})

describe('things no longer in use', () => {
  it('leaves the lists, stops its checks and warnings, and keeps its history', async () => {
    const { assetId, planId, workId } = await liftDue()
    const { id: vendorId } = await anil.api.assets.saveVendor({ name: 'Otis', service: 'Lifts', contractTo: addDays(TODAY, 30) })
    const { id: licenceId } = await anil.api.assets.saveLicence({ title: 'Lift licence', expiresOn: addDays(TODAY, 30) })
    expect(await message(raju.api.assets.archive({ what: 'asset', id: assetId }))).toBe('Your role does not allow this.')
    for (const [what, id] of [['asset', assetId], ['vendor', vendorId], ['licence', licenceId]] as const) await anil.api.assets.archive({ what, id })

    expect((await anil.api.assets.list({})).items).toHaveLength(0)
    expect((await anil.api.assets.list({})).counts).toEqual({ running: 0, attention: 0, down: 0 })
    expect((await anil.api.assets.list({ archived: true })).items.map((a) => a.id)).toEqual([assetId])
    expect((await anil.api.assets.vendors()).items).toHaveLength(0)
    expect((await anil.api.assets.vendors({ archived: true })).items.map((v) => v.id)).toEqual([vendorId])
    expect((await anil.api.assets.licences()).items).toHaveLength(0)
    expect((await ordersOf(planId)).map((o) => [o.id, o.status])).toEqual([[workId, 'skipped']])
    expect((await anil.api.assets.get({ assetId })).history.items).toHaveLength(1)
    expect(await message(plan({ assetId, title: 'Another check' }))).toContain('taken out of use')

    w.later(DAY)
    await runDueJobs(w.services, assetJobs)
    expect((await anil.api.me.notifications({})).items.filter((n) => ['licence', 'vendor_contract'].includes(n.kind))).toHaveLength(0)
    await anil.api.assets.archive({ what: 'asset', id: assetId, archived: false })
    expect((await anil.api.assets.list({})).items.map((a) => a.id)).toEqual([assetId])
    expect(await recorded('asset.restore')).toEqual(['Anil put Lift A1 back on the list'])
  })
  it('cannot be reached from another society', async () => {
    const { id } = await machine()
    const other = await w.person('admin', (await w.society('OTH')).id)
    expect(await message(other.api.assets.archive({ what: 'asset', id }))).toContain('find')
  })
})

describe('the equipment register', () => {
  it('gives each machine the next free code, and opens by it however it is typed', async () => {
    expect((await machine()).code).toBe('LIFT-1')
    expect((await machine({ name: 'Lift A2', code: 'lift-7' })).code).toBe('LIFT-7')
    expect((await machine({ name: 'Lift B1' })).code).toBe('LIFT-8')
    expect((await machine({ name: 'Bore pump', kind: 'pump' })).code).toBe('PUMP-1')
    expect(await raju.api.assets.byCode({ code: ' lift-7 ' })).toMatchObject({ name: 'Lift A2', status: 'running' })
    expect(await message(raju.api.assets.byCode({ code: 'LIFT-99' }))).toBe('No equipment here has this code. Check the label and try again.')
  })
  it('keeps one code to one machine', async () => {
    await machine()
    const { id } = await machine({ name: 'Lift A2' })
    expect(await message(machine({ name: 'Lift A3', code: 'LIFT-1' }))).toBe('Lift A1 already has the code LIFT-1. Choose another.')
    expect(await message(machine({ id, name: 'Lift A2', code: 'LIFT-1' }))).toBe('Lift A1 already has the code LIFT-1. Choose another.')
    expect(await machine({ id, name: 'Lift A2, goods', make: 'Otis' })).toEqual({ id, code: 'LIFT-2' })
    expect(await raju.api.assets.get({ assetId: id })).toMatchObject({ name: 'Lift A2, goods', make: 'Otis', code: 'LIFT-2' })
    expect(await recorded('asset.edit')).toEqual(['Anil changed the details of Lift A2, goods'])
  })
  it('lists trouble first, with what is due and what people complained about', async () => {
    const { assetId } = await liftDue({ nextOn: addDays(TODAY, 3) })
    const dg = await machine({ name: 'DG set 1', kind: 'dg', place: 'Basement' })
    await machine({ name: 'Bore pump', kind: 'pump', place: 'Basement' })
    await anil.api.assets.setStatus({ assetId: dg.id, status: 'attention' })
    const [society] = await w.db.select().from(schema.societies).where(eq(schema.societies.id, soc.id))
    await raiseSystemTicket(w.services, { society: society!, actorId: raju.userId, category: 'lift', sub: 'noise', title: '', detail: '', place: 'Tower A', assetId })

    const all = await raju.api.assets.list({})
    expect(all.items.map((a) => a.name)).toEqual(['DG set 1', 'Lift A1', 'Bore pump'])
    expect(all).toMatchObject({ more: false, counts: { running: 2, attention: 1, down: 0 } })
    expect(all.items[1]).toMatchObject({ nextOn: addDays(TODAY, 3), daysLeft: 3, late: false, openTickets: 1, vendor: null })
    expect(all.items[2]).toMatchObject({ nextOn: null, daysLeft: null, openTickets: 0 })
    const names = async (over: Parameters<typeof raju.api.assets.list>[0]) => (await raju.api.assets.list(over)).items.map((a) => a.name)
    expect(await names({ kind: 'pump' })).toEqual(['Bore pump'])
    expect(await names({ status: 'attention' })).toEqual(['DG set 1'])
    expect(await names({ search: 'basement' })).toEqual(['DG set 1', 'Bore pump'])
    expect(await names({ search: 'generator' })).toEqual(['DG set 1'])
  })
  it('refuses dates that cannot be right', async () => {
    expect(await message(machine({ installedOn: '2024-05-01', warrantyTill: '2023-05-01' }))).toBe('The warranty must end after the installation date.')
    expect(await message(machine({ installedOn: '2026-02-30' }))).toContain('Pick a date.')
    await machine({ installedOn: '', warrantyTill: '2026-12-30' })
    expect((await raju.api.assets.list({})).items[0]).toMatchObject({ warrantyTill: '2026-12-30', inWarranty: true })
  })
  it('lets the crew report trouble, but only a supervisor say it is over', async () => {
    const { id: assetId } = await machine()
    const farah = await w.person('admin', soc.id, { name: 'Farah' })
    await Promise.all([1, 2].map(() => raju.api.assets.setStatus({ assetId, status: 'down', note: 'Rope noise' })))
    expect((await farah.api.me.notifications({})).items.map((n) => [n.title, n.body])).toEqual([['Lift A1 is not working', 'Tower A. Rope noise. Reported by Raju.']])
    expect(await recorded('asset.status')).toEqual(['Raju marked Lift A1 as not working: Rope noise'])
    expect(await message(raju.api.assets.setStatus({ assetId, status: 'running' }))).toBe('Your supervisor has to check it before it is marked as running.')
    await anil.api.assets.setStatus({ assetId, status: 'running', note: '' })
    expect(await raju.api.assets.get({ assetId })).toMatchObject({ status: 'running', note: '' })
  })
})

describe('upkeep plans', () => {
  it('puts work due within a week in front of the crew at once, and leaves later work for later', async () => {
    const soon = await plan({ nextOn: addDays(TODAY, 7) })
    const later = await plan({ nextOn: addDays(TODAY, 8) })
    expect((await ordersOf(soon.id)).map((o) => [o.dueOn, o.status])).toEqual([[addDays(TODAY, 7), 'due']])
    expect(await ordersOf(later.id)).toEqual([])
    const { items } = await raju.api.assets.plans({})
    expect(items.map((p) => [p.id, p.daysLeft, p.late, p.lastDoneAt])).toEqual([[soon.id, 7, false, null], [later.id, 8, false, null]])
  })
  it('shows a large society every plan it has, and all the work of a week', async () => {
    const ids = Array.from({ length: 300 }, () => newId('pln'))
    await w.db.insert(upkeepPlans).values(ids.map((id, i) => ({ id, societyId: soc.id, title: `Check ${i}`, everyDays: 1, skill: 'lift', checklist: [BELL], nextOn: TODAY })))
    await w.db.insert(workOrders).values(ids.map((planId, i) => ({ id: newId('wrk'), societyId: soc.id, planId, title: `Check ${i}`, dueOn: TODAY, checklist: [BELL] })))
    const plans = await anil.api.assets.plans({})
    expect([plans.items.length, plans.more]).toEqual([300, false])
    const work = await anil.api.assets.work({ from: TODAY, to: addDays(TODAY, 6) })
    expect([work.items.length, work.more, new Set(work.items.map((x) => x.planId)).size]).toEqual([300, false, 300])
  })
  it('moves waiting work when the plan changes, but not work under way', async () => {
    const { assetId, planId, workId } = await liftDue()
    await plan({ id: planId, assetId, title: 'Fortnightly check', everyDays: 14, nextOn: addDays(TODAY, 2), checklist: [BELL], assigneeId: raju.userId })
    expect(await ordersOf(planId)).toMatchObject([{ id: workId, title: 'Fortnightly check', dueOn: addDays(TODAY, 2), checklist: [BELL], assigneeId: raju.userId }])
    await raju.api.assets.startWork({ workId })
    await plan({ id: planId, assetId, title: 'Deep check', nextOn: addDays(TODAY, 2) })
    expect(await ordersOf(planId)).toMatchObject([{ id: workId, title: 'Fortnightly check', checklist: [BELL], status: 'in_progress' }])
    // Moved on and back again: the date still has one piece of work, the one under way.
    await plan({ id: planId, assetId, nextOn: addDays(TODAY, 5) })
    expect((await ordersOf(planId)).map((o) => [o.dueOn, o.status])).toEqual([[addDays(TODAY, 2), 'in_progress'], [addDays(TODAY, 5), 'due']])
    await plan({ id: planId, assetId, nextOn: addDays(TODAY, 2) })
    expect((await ordersOf(planId)).map((o) => [o.dueOn, o.status])).toEqual([[addDays(TODAY, 2), 'in_progress']])
  })
  it('takes waiting work away when a plan is switched off, and brings it back when it is switched on', async () => {
    const { assetId, planId } = await liftDue()
    await plan({ id: planId, assetId, active: false })
    expect(await ordersOf(planId)).toEqual([])
    expect((await raju.api.assets.get({ assetId })).nextService).toBeNull()
    await plan({ id: planId, assetId, active: true })
    expect(await ordersOf(planId)).toMatchObject([{ dueOn: TODAY, status: 'due' }])
    expect(await recorded('upkeep.plan')).toEqual([expect.stringContaining('Anil planned "Weekly check" for Lift A1, every 7 days from 30 Dec'), 'Anil switched the plan "Weekly check" for Lift A1 off', 'Anil switched the plan "Weekly check" for Lift A1 on'])
  })
  it('says what is wrong with a plan', async () => {
    expect(await message(plan({ nextOn: addDays(TODAY, -1) }))).toBe('Pick today or a later date for the next service.')
    expect(await message(plan({ checklist: [] }))).toContain('Add at least one thing to check.')
    expect(await message(plan({ checklist: [{ ...OIL, min: 9 }] }))).toBe('For "Oil pressure", the lowest value is above the highest.')
    const meera = await w.person('resident', soc.id, { unitIds: [soc.units[0]!.id] })
    expect(await message(plan({ assigneeId: meera.userId }))).toBe('Choose someone from the maintenance crew.')
    await w.db.update(memberships).set({ status: 'suspended' }).where(eq(memberships.id, raju.membershipId))
    expect(await message(plan({ assigneeId: raju.userId }))).toBe('Choose someone from the maintenance crew.')
  })
  it('gives every item its own id and drops a range from a plain tick', async () => {
    const { id } = await plan({ checklist: [{ label: 'Belt', kind: 'tick', unit: 'bar', min: 1 }, { ...OIL, max: null }, { ...BELL, id: 'oil' }] })
    const [a, b, c] = (await raju.api.assets.plans({})).items.find((p) => p.id === id)!.checklist
    expect(a).toEqual({ id: expect.stringMatching(/^chk_/), label: 'Belt', kind: 'tick' })
    expect(b).toEqual({ id: 'oil', label: 'Oil pressure', kind: 'number', unit: 'bar', min: 2 })
    expect(c!.id).toMatch(/^chk_/)
  })
  it('lets an overdue plan be corrected without moving its date, but never back to a day already done', async () => {
    const { assetId, planId, workId } = await liftDue()
    w.later(3 * DAY)
    await plan({ id: planId, assetId, title: 'Weekly lift check' })
    expect(await ordersOf(planId)).toMatchObject([{ title: 'Weekly lift check', dueOn: TODAY }])
    await raju.api.assets.finishWork({ workId, results: GOOD })
    w.later(-3 * DAY)
    expect(await message(plan({ id: planId, assetId }))).toMatch(/^This was already done or skipped for 30 Dec.*Pick a later date\.$/)
  })
})

describe('doing the work', () => {
  it('shows the crew what is theirs by trade or by name, oldest first, and nothing early', async () => {
    const mohan = await w.person('technician', soc.id, { name: 'Mohan', skills: ['plant'] })
    await plan({ title: 'Lift, late' })
    w.later(2 * DAY)
    const today = addDays(TODAY, 2)
    await plan({ title: 'Lift, today', nextOn: today })
    await plan({ title: 'Lift, tomorrow', nextOn: addDays(today, 1) })
    await plan({ title: 'Pump, today', nextOn: today, skill: 'plant' })
    await plan({ title: 'Garden, for Raju', nextOn: today, skill: 'gardener', assigneeId: raju.userId })
    const titles = async (p: Person) => (await p.api.assets.myWork()).items.map((x) => x.title)
    expect(await titles(raju)).toEqual(['Lift, late', 'Garden, for Raju', 'Lift, today'])
    expect(await titles(mohan)).toEqual(['Pump, today'])
    expect(await titles(anil)).toEqual(['Lift, late', 'Garden, for Raju', 'Lift, today', 'Pump, today'])
    expect((await raju.api.assets.myWork()).items[0]).toMatchObject({ late: true, daysLeft: -2, mine: false, canDo: true, assignee: null, checks: [{ label: 'Alarm bell', ok: null }, { label: 'Oil pressure', min: 2, max: 5, value: null }] })
    // What somebody has started stays on top.
    const last = (await raju.api.assets.myWork()).items.at(-1)!
    await raju.api.assets.startWork({ workId: last.id })
    expect(await titles(raju)).toEqual(['Lift, today', 'Lift, late', 'Garden, for Raju'])
  })
  it('asks nobody else for what is with one person by name, until that person has begun it', async () => {
    const asha = await w.person('technician', soc.id, { name: 'Asha', skills: ['lift'] })
    const { workId } = await liftDue({ assigneeId: raju.userId })
    const mine = async (p: Person) => (await p.api.assets.myWork()).items.map((x) => [x.assignee, x.status, x.mine])
    expect([await mine(raju), await mine(asha), (await asha.api.assets.work({ status: 'open' })).items]).toEqual([[['Raju', 'due', true]], [], []])
    // Left half done at the end of a shift: whoever comes next finds it, and may still finish it.
    await raju.api.assets.startWork({ workId })
    expect(await mine(asha)).toEqual([['Raju', 'in_progress', false]])
    // Handed back and given to Asha for this once, it is no longer asked of Raju.
    await raju.api.assets.handBack({ workId, reason: 'The room is locked' })
    await anil.api.assets.putBack({ workId, assigneeId: asha.userId })
    expect([await mine(raju), await mine(asha)]).toEqual([[], [['Asha', 'due', true]]])
  })
  it('lists work by day, and never hides what is overdue', async () => {
    await plan({ title: 'Late' })
    w.later(2 * DAY)
    await plan({ title: 'Soon', nextOn: addDays(TODAY, 5) })
    await plan({ title: 'Pump', nextOn: addDays(TODAY, 5), skill: 'plant' })
    const titles = async (p: Person, over: Parameters<Person['api']['assets']['work']>[0]) => (await p.api.assets.work(over)).items.map((x) => x.title)
    expect(await titles(anil, { status: 'open' })).toEqual(['Late', 'Pump', 'Soon'])
    expect(await titles(anil, { from: addDays(TODAY, 1), to: addDays(TODAY, 9) })).toEqual(['Pump', 'Soon'])
    expect(await titles(anil, { status: 'closed' })).toEqual([])
    expect(await titles(raju, { status: 'open' })).toEqual(['Late', 'Soon'])
    expect((await anil.api.assets.work({ from: addDays(TODAY, 3) })).overdue).toBe(1)
    expect(await message(anil.api.assets.work({ from: TODAY, to: addDays(TODAY, -1) }))).toBe('The last day must come after the first.')
  })
  it('is started once, by one person with the right trade', async () => {
    const { workId } = await liftDue()
    const asha = await w.person('technician', soc.id, { name: 'Asha', skills: ['lift', 'electrician'] })
    const mohan = await w.person('technician', soc.id, { name: 'Mohan', skills: ['plant'] })
    expect(await message(mohan.api.assets.startWork({ workId }))).toBe('This needs another skill: Lift technician. Ask your supervisor to give it to you.')
    const both = await Promise.allSettled([raju.api.assets.startWork({ workId }), asha.api.assets.startWork({ workId })])
    expect(both.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    const [starter, other] = both[0].status === 'fulfilled' ? [raju, asha] : [asha, raju]
    expect(await starter.api.assets.startWork({ workId })).toMatchObject({ status: 'in_progress', mine: true, assignee: starter.name })
    expect(await message(other.api.assets.startWork({ workId }))).toBe(`${starter.name} has already started this.`)
    // The next shift can still hand it in.
    expect(await other.api.assets.finishWork({ workId, results: GOOD })).toMatchObject({ status: 'done', assignee: other.name })
  })
  it('records a good check, plans the next one and bothers nobody', async () => {
    const { assetId, planId, workId } = await liftDue()
    const done = await raju.api.assets.finishWork({ workId, results: GOOD, note: 'Greased the rails' })
    expect(done).toMatchObject({ status: 'done', nextOn: addDays(TODAY, 7), ticket: null, problems: [], assignee: 'Raju', assetStatus: 'running', note: 'Greased the rails', checks: [{ id: 'bell', ok: true }, { id: 'oil', ok: true, value: 3 }] })
    expect(await complaints()).toEqual([])
    expect((await ordersOf(planId)).map((o) => [o.dueOn, o.status])).toEqual([[TODAY, 'done'], [addDays(TODAY, 7), 'due']])
    expect(await raju.api.assets.myWork()).toEqual({ items: [], more: false, doneToday: 1 })
    expect(await raju.api.assets.get({ assetId })).toMatchObject({
      nextService: { title: 'Weekly check', on: addDays(TODAY, 7), daysLeft: 7 }, openWork: [{ dueOn: addDays(TODAY, 7) }],
      // The numbers come with it, so that a page about one machine does not have to ask for every check again.
      history: { items: [{ id: workId, assignee: 'Raju', checkCount: 2, numbers: [{ ...OIL, value: 3 }] }], more: false }, tickets: { items: [], more: false }, plans: [{ lastDoneAt: w.clock }],
    })
  })
  it('wants every item answered, and a number for a number', async () => {
    const { workId } = await liftDue({ checklist: [BELL, OIL, { id: 'a', label: 'Doors', kind: 'tick' }, { id: 'b', label: 'Fan', kind: 'tick' }, { id: 'c', label: 'Light', kind: 'tick' }] })
    expect(await message(raju.api.assets.finishWork({ workId, results: [{ id: 'bell', ok: true }, { id: 'oil', ok: true }, { id: 'a', ok: true }, { id: 'b', ok: true }, { id: 'c', ok: true }] }))).toBe('Please answer every item. Still to do: Oil pressure.')
    expect(await message(raju.api.assets.finishWork({ workId, results: [{ id: 'c', ok: true }] }))).toBe('Please answer every item. Still to do: Alarm bell, Oil pressure, Doors and 1 more.')
    expect((await raju.api.assets.workOrder({ workId })).status).toBe('due')
  })
  it('turns an out-of-range reading into a complaint on the machine, and says so', async () => {
    const { assetId, workId } = await liftDue()
    const done = await raju.api.assets.finishWork({ workId, results: [{ id: 'bell', ok: false, note: 'Wire cut' }, { id: 'oil', ok: true, value: 1.2 }], note: 'Called Otis' })
    expect(done).toMatchObject({ assetStatus: 'attention', problems: ['Alarm bell: not OK', 'Oil pressure: 1.2 bar, should be 2 to 5 bar'], nextOn: addDays(TODAY, 7), ticket: { number: 1 } })
    expect(await complaints()).toMatchObject([
      { id: done.ticket!.id, assetId, category: 'lift', sub: 'stopped', priority: 'high', source: 'upkeep', place: 'Tower A', raisedBy: raju.userId, unitId: null, title: 'Lift A1: 2 problems found', detail: 'Raju found this during "Weekly check".\nAlarm bell: not OK (Wire cut)\nOil pressure: 1.2 bar, should be 2 to 5 bar\nCalled Otis' },
    ])
    expect(await recorded('upkeep.failed')).toEqual(['Raju found a problem during "Weekly check" on Lift A1: Alarm bell: not OK; Oil pressure: 1.2 bar, should be 2 to 5 bar. Complaint #1 was raised'])
    expect((await anil.api.assets.get({ assetId })).tickets.items).toMatchObject([{ number: 1, open: true }])
    // Whoever opens the check later is led from it to what came of it, and by the plate to the machine.
    const treasurer = await w.person('resident', soc.id, { unitIds: [soc.units[1]!.id], committee: true })
    for (const p of [anil, raju, treasurer]) expect(await p.api.assets.workOrder({ workId })).toMatchObject({ ticket: done.ticket, assetCode: 'LIFT-1' })
    expect((await anil.api.assets.get({ assetId })).history.items[0]).toMatchObject({ ticketId: done.ticket!.id, assetCode: 'LIFT-1' })
    expect((await anil.api.me.notifications({})).items).toHaveLength(1)
    expect(w.events.some((e) => e.type === 'refresh' && e.touch.includes('tickets'))).toBe(true)
  })
  it('sends each kind of machine to the right desk', async () => {
    const want = { lift: 'lift/stopped', pump: 'water/pressure', wtp: 'water/pressure', stp: 'water/sewage', dg: 'common_power/backup', fire: 'other/other', panel: 'other/other' } as const
    for (const kind of Object.keys(want) as (keyof typeof want)[]) {
      const { id: assetId } = await machine({ name: `My ${kind}`, kind })
      const [order] = await ordersOf((await plan({ assetId })).id)
      await raju.api.assets.finishWork({ workId: order!.id, results: BAD })
    }
    expect((await complaints()).map((t) => `${t.category}/${t.sub}`)).toEqual(Object.values(want))
    expect((await complaints())[0]!.title).toBe('My lift, Oil pressure: 1.2 bar, should be 2 to 5 bar')
  })
  it('leaves a machine that is down marked down, and copes with a round that has no machine', async () => {
    const { assetId, workId } = await liftDue()
    await anil.api.assets.setStatus({ assetId, status: 'down' })
    expect((await raju.api.assets.finishWork({ workId, results: BAD })).assetStatus).toBe('down')
    const [round] = await ordersOf((await plan({ title: 'Walk the fire exits', checklist: [{ id: 'clear', label: 'Exits clear', kind: 'tick' }] })).id)
    expect(await raju.api.assets.finishWork({ workId: round!.id, results: [{ id: 'clear', ok: false }] })).toMatchObject({ asset: null, assetStatus: null, ticket: { number: 2 } })
    expect((await complaints())[1]).toMatchObject({ category: 'other', sub: 'other', assetId: null, title: 'Walk the fire exits, Exits clear: not OK' })
  })
  it('takes a double tap, and a retry much later, as the same answer', async () => {
    const { planId, workId } = await liftDue()
    const [a, b, c] = await Promise.all([1, 2, 3].map(() => raju.api.assets.finishWork({ workId, results: BAD })))
    expect(a!.ticket).toEqual({ id: expect.any(String), number: 1 })
    expect(b).toEqual(a)
    expect(c).toEqual(a)
    w.later(HOUR)
    expect(await raju.api.assets.finishWork({ workId, results: GOOD })).toEqual(a)
    expect(await complaints()).toHaveLength(1)
    expect(await recorded('upkeep.failed')).toHaveLength(1)
    expect((await ordersOf(planId)).map((o) => o.dueOn)).toEqual([TODAY, addDays(TODAY, 7)])
    expect(await nextOn(planId)).toBe(addDays(TODAY, 7))
  })
  it('takes one of two people who finish at the same moment, and tells the other who it was', async () => {
    const { planId, workId } = await liftDue()
    const asha = await w.person('technician', soc.id, { name: 'Asha', skills: ['lift'] })
    const both = await Promise.allSettled([raju.api.assets.finishWork({ workId, results: BAD }), asha.api.assets.finishWork({ workId, results: GOOD })])
    const won = both[0].status === 'fulfilled' ? 0 : 1
    expect(both.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    expect((both[1 - won] as PromiseRejectedResult).reason.message).toBe(`${['Raju', 'Asha'][won]} has already finished this.`)
    expect(await complaints()).toHaveLength(1 - won)
    expect(await ordersOf(planId)).toHaveLength(2)
  })
  it('saves a failed check and its complaint together or not at all', async () => {
    const { assetId, planId, workId } = await liftDue()
    const raise = vi.mocked(raiseSystemTicket).getMockImplementation()!
    vi.mocked(raiseSystemTicket).mockImplementationOnce(async (...given) => {
      await raise(...given)
      throw new Error('the database went away')
    })
    w.events.length = 0
    await expect(raju.api.assets.finishWork({ workId, results: BAD })).rejects.toThrow('the database went away')
    expect(await raju.api.assets.workOrder({ workId })).toMatchObject({ status: 'due', assetStatus: 'running', checks: [{ ok: null }, { ok: null }] })
    expect(await nextOn(planId)).toBe(TODAY)
    expect(await complaints()).toEqual([])
    expect(w.events).toEqual([])
    expect(await raju.api.assets.finishWork({ workId, results: BAD })).toMatchObject({ assetStatus: 'attention', ticket: { number: 1 } })
    expect((await raju.api.assets.get({ assetId })).status).toBe('attention')
  })
  it('counts the next date from the due date, and never lands in the past', async () => {
    const weekly = await liftDue()
    const daily = await plan({ title: 'Daily round', everyDays: 1 })
    const monthly = await plan({ title: 'Monthly service', everyDays: 30, nextOn: addDays(TODAY, 5) })
    const [round] = await ordersOf(daily.id)
    const [service] = await ordersOf(monthly.id)
    // Early work does not bring the next one forward.
    expect((await raju.api.assets.finishWork({ workId: service!.id, results: GOOD })).nextOn).toBe(addDays(TODAY, 35))
    // Half past midnight: yesterday's round is done, today's is not.
    w.later(14 * HOUR)
    expect((await raju.api.assets.finishWork({ workId: round!.id, results: GOOD })).nextOn).toBe(addDays(TODAY, 1))
    expect((await raju.api.assets.myWork()).items.map((x) => x.title)).toEqual(['Weekly check', 'Daily round'])
    // Sixteen days late, the weekly check keeps its weekday and skips the rounds that have gone by.
    w.later(15 * DAY)
    expect((await raju.api.assets.finishWork({ workId: weekly.workId, results: GOOD })).nextOn).toBe(addDays(TODAY, 21))
  })
  it('does not bring back a plan that was switched off, or undo a date a supervisor picked', async () => {
    const off = await liftDue()
    await raju.api.assets.startWork({ workId: off.workId })
    await plan({ id: off.planId, assetId: off.assetId, active: false })
    expect(await raju.api.assets.finishWork({ workId: off.workId, results: GOOD })).toMatchObject({ status: 'done', nextOn: null })
    expect(await ordersOf(off.planId)).toHaveLength(1)
    const moved = await plan({ title: 'Moved' })
    const [order] = await ordersOf(moved.id)
    await raju.api.assets.startWork({ workId: order!.id })
    await plan({ id: moved.id, title: 'Moved', nextOn: addDays(TODAY, 20) })
    expect((await raju.api.assets.finishWork({ workId: order!.id, results: GOOD })).nextOn).toBe(addDays(TODAY, 20))
  })
  it('can be skipped with a reason, once', async () => {
    const { assetId, planId, workId } = await liftDue()
    expect(await message(anil.api.assets.skipWork({ workId, reason: ' ' }))).toContain('Enter the reason')
    const tries = await Promise.allSettled([1, 2].map(() => anil.api.assets.skipWork({ workId, reason: 'Lift closed for painting' })))
    expect(tries.filter((t) => t.status === 'fulfilled')).toHaveLength(1)
    expect((await ordersOf(planId)).map((o) => [o.dueOn, o.status])).toEqual([[TODAY, 'skipped'], [addDays(TODAY, 7), 'due']])
    expect(await message(raju.api.assets.finishWork({ workId, results: GOOD }))).toBe('This was skipped, so there is nothing left to do.')
    expect((await raju.api.assets.get({ assetId })).history.items).toMatchObject([{ status: 'skipped', note: 'Lift closed for painting' }])
    expect(await recorded('upkeep.skipped')).toHaveLength(1)
  })
  it('takes a photo only from this society', async () => {
    const { workId } = await liftDue()
    const [mine, theirs] = [await photo(), await photo(1, (await w.society('NEE')).id)]
    const gone = 'We could not find that photo. Please add it again.'
    expect(await message(raju.api.assets.finishWork({ workId, results: GOOD, photoId: theirs }))).toBe(gone)
    expect(await message(raju.api.assets.finishWork({ workId, results: [{ id: 'bell', ok: false, photoId: mine }, { id: 'oil', value: 1.2, photoId: theirs }] }))).toBe(gone)
    expect(await complaints()).toEqual([])
    // One that came up while the answer was being put right belongs to nothing.
    expect(await raju.api.assets.finishWork({ workId, results: GOOD.map((r) => ({ ...r, photoId: mine })), photoId: mine })).toMatchObject({ photoId: mine, checks: [{ photoId: null }, { photoId: null }] })
  })
  it('keeps a picture with every answer that is not right, and the complaint has them all for whoever comes to mend it', async () => {
    const { workId } = await liftDue({ checklist: [BELL, { id: 'door', label: 'Doors', kind: 'tick' }, OIL] })
    const [wire, dial, whole] = [await photo(1), await photo(2), await photo(3)]
    const done = await raju.api.assets.finishWork({ workId, results: [{ id: 'oil', value: 1.2, photoId: dial }, { id: 'door', ok: true }, { id: 'bell', ok: false, note: 'Wire cut', photoId: wire }], photoId: whole })
    expect(done.checks.map((c) => [c.id, c.photoId])).toEqual([['bell', wire], ['door', null], ['oil', dial]])
    expect((await anil.api.assets.workOrder({ workId })).checks).toEqual(done.checks)

    const { photos } = await anil.api.tickets.get({ ticketId: done.ticket!.id })
    expect(photos.map((p) => [p.stage, p.by])).toEqual([['issue', 'Raju'], ['issue', 'Raju'], ['issue', 'Raju']])
    const app = createApp(w.services)
    const opened = async (p: Person, id: string) => {
      const res = await app.request(`/api/files/${id}`, { headers: { authorization: `Bearer ${p.token}` } })
      return res.status === 200 ? [...new Uint8Array(await res.arrayBuffer())] : res.status
    }
    // In the order of the checklist. A neighbour who reads the complaint sees its pictures, and still not those of the machines.
    const meera = await w.person('resident', soc.id, { unitIds: [soc.units[0]!.id] })
    for (const p of [anil, meera]) expect(await Promise.all(photos.map((x) => opened(p, x.id)))).toEqual([[1], [2], [3]])
    expect([await opened(anil, wire), await opened(meera, wire)]).toEqual([[1], 404])
  })
})

describe('a check that cannot be done', () => {
  const LOCKED = 'The room is locked'
  const told = async (p: Person, kind: string) => (await p.api.me.notifications({})).items.filter((n) => n.kind === kind).map((n) => [n.title, n.body, n.link])
  const titles = async (p: Person) => (await p.api.assets.myWork()).items.map((x) => [x.title, x.back?.reason ?? null])

  it('stays open with who, when and why, and whoever runs the place hears of it once, in their language', async () => {
    const farah = await w.person('admin', soc.id, { name: 'Farah' })
    await w.db.update(users).set({ lang: 'hi' }).where(eq(users.id, farah.userId))
    const { planId, workId } = await liftDue()
    await raju.api.assets.startWork({ workId })
    const first = await raju.api.assets.handBack({ workId, reason: LOCKED })
    expect(first).toMatchObject({ status: 'due', open: true, startedAt: null, assignee: null, mine: false, canDo: true, back: { by: 'Raju', at: w.clock, reason: LOCKED, mine: true } })
    // Said again, or sent again because the answer was lost on the stairs.
    w.later(60_000)
    expect(await raju.api.assets.handBack({ workId, reason: 'It is not safe to go there' })).toEqual(first)
    expect(await anil.api.assets.workOrder({ workId })).toMatchObject({ back: { by: 'Raju', reason: LOCKED, mine: false } })
    expect(await told(anil, 'upkeep_back')).toEqual([['Raju cannot do this check: Lift A1', 'The room is locked. Weekly check, Tower A. Please decide what happens now.', `/upkeep/${workId}`]])
    expect(await told(farah, 'upkeep_back')).toEqual([['Raju यह जांच नहीं कर पाएंगे: लिफ्ट A1', 'कमरे पर ताला है। हफ़्ते की जांच, टावर A. कृपया तय करें कि अब क्या करना है।', `/upkeep/${workId}`]])
    expect(await told(raju, 'upkeep_back')).toEqual([])
    expect(await recorded('upkeep.handed_back')).toEqual([expect.stringMatching(/^Raju could not do "Weekly check" on Lift A1, due 30 Dec.*: The room is locked$/)])
    expect((await ordersOf(planId)).map((o) => [o.dueOn, o.status])).toEqual([[TODAY, 'due']])
    expect(await message(raju.api.assets.handBack({ workId, reason: ' ' }))).toContain('Enter the reason')
  })
  it('says a round without a machine by its own name, and somebody’s own words as they are', async () => {
    const [round] = await ordersOf((await plan({ title: 'Walk the fire exits' })).id)
    await raju.api.assets.handBack({ workId: round!.id, reason: 'The key is with Mohan.' })
    expect(await told(anil, 'upkeep_back')).toEqual([['Raju cannot do this check: Walk the fire exits', 'The key is with Mohan. Please decide what happens now.', `/upkeep/${round!.id}`]])
    const { hi } = messages.upkeep_back({ by: 'Raju', machine: '', check: 'Round', place: '', reason: 'चाबी मोहन के पास है।' })
    expect(hi.body).toBe('चाबी मोहन के पास है। कृपया तय करें कि अब क्या करना है।')
    for (const [en, inHindi] of BACK_REASONS) expect(messages.upkeep_back({ by: 'Raju', machine: '', check: 'Round', place: '', reason: en }).hi.body).toContain(inHindi)
  })
  it('waits at the end of the crew’s list, and starting it again clears the mark', async () => {
    const { workId } = await liftDue()
    await plan({ title: 'Round' })
    await raju.api.assets.handBack({ workId, reason: LOCKED })
    expect(await titles(raju)).toEqual([['Round', null], ['Weekly check', LOCKED]])
    // The news that he had begun it arrives late, from the same cellar. That he could not do it stands.
    expect(await message(raju.api.assets.startWork({ workId }))).toBe('This was handed back. Read why before you begin.')
    expect(await titles(raju)).toEqual([['Round', null], ['Weekly check', LOCKED]])
    expect(await raju.api.assets.startWork({ workId, after: true })).toMatchObject({ status: 'in_progress', mine: true, back: null })
    expect(await titles(raju)).toEqual([['Weekly check', null], ['Round', null]])
    // Not done after all, and then done without a word of starting it, as a phone without a signal does.
    await raju.api.assets.handBack({ workId, reason: 'No power or water' })
    expect(await raju.api.assets.finishWork({ workId, results: GOOD })).toMatchObject({ status: 'done', back: null })
    expect(await told(anil, 'upkeep_back')).toHaveLength(2)
  })
  it('is for whoever may do it, and not for a check that is with somebody else or over', async () => {
    const { workId } = await liftDue()
    const mohan = await w.person('technician', soc.id, { name: 'Mohan', skills: ['plant'] })
    const asha = await w.person('technician', soc.id, { name: 'Asha', skills: ['lift'] })
    const back = (p: Person) => p.api.assets.handBack({ workId, reason: LOCKED })
    expect(await message(back(mohan))).toContain('This needs another skill')
    await asha.api.assets.startWork({ workId })
    expect(await message(back(raju))).toBe('Asha has already started this.')
    await asha.api.assets.finishWork({ workId, results: GOOD })
    expect(await message(back(asha))).toBe('Asha has already finished this.')
    expect(await told(anil, 'upkeep_back')).toEqual([])
  })
  it('can be wanted again from the crew, and whoever gave it back is told', async () => {
    const { workId, planId } = await liftDue({ assigneeId: raju.userId })
    await raju.api.assets.handBack({ workId, reason: LOCKED })
    // It is still his by the plan, and marked.
    expect(await anil.api.assets.workOrder({ workId })).toMatchObject({ assignee: 'Raju', back: { by: 'Raju' } })
    for (let twice = 0; twice < 2; twice++) expect(await anil.api.assets.putBack({ workId })).toMatchObject({ status: 'due', assignee: 'Raju', back: null })
    expect(await told(raju, 'upkeep_given')).toEqual([['Back on your list: Lift A1', 'Weekly check, Tower A. Anil asks for it today.', `/upkeep/${workId}`]])
    expect(await titles(raju)).toEqual([['Weekly check', null]])
    expect(await recorded('upkeep.put_back')).toEqual(['Anil put "Weekly check" on Lift A1 back on the list'])
    expect((await ordersOf(planId)).map((o) => o.dueOn)).toEqual([TODAY])
  })
  it('can be given to one person, for this once', async () => {
    const { workId, planId } = await liftDue({ assigneeId: raju.userId })
    const mohan = await w.person('technician', soc.id, { name: 'Mohan', skills: ['plant'] })
    const meera = await w.person('resident', soc.id, { unitIds: [soc.units[0]!.id] })
    await raju.api.assets.handBack({ workId, reason: 'The right tool is missing' })
    expect(await message(anil.api.assets.putBack({ workId, assigneeId: meera.userId }))).toBe('Choose someone from the maintenance crew.')
    expect(await anil.api.assets.putBack({ workId, assigneeId: mohan.userId })).toMatchObject({ assignee: 'Mohan', back: null })
    expect(await told(mohan, 'upkeep_given')).toEqual([['A check for you: Lift A1', 'Weekly check, Tower A. Anil asks for it today.', `/upkeep/${workId}`]])
    expect(await told(raju, 'upkeep_given')).toEqual([])
    expect(await recorded('upkeep.put_back')).toEqual(['Anil gave "Weekly check" on Lift A1 to Mohan'])
    // Another supervisor who decides a moment later hears what was decided.
    const farah = await w.person('admin', soc.id, { name: 'Farah' })
    expect(await message(farah.api.assets.putBack({ workId, assigneeId: raju.userId }))).toBe('This is back on the list already, with Mohan.')
    expect(await message(farah.api.assets.putBack({ workId, assigneeId: null }))).toBe('This is back on the list already, with Mohan.')
    // Mohan has not the trade. What he could not do either goes back to the plan, and he still sees that it is not his any more.
    await mohan.api.assets.handBack({ workId, reason: LOCKED })
    expect(await anil.api.assets.workOrder({ workId })).toMatchObject({ assignee: 'Raju', back: { by: 'Mohan' } })
    expect(await titles(mohan)).toEqual([['Weekly check', LOCKED]])
    expect(await mohan.api.assets.finishWork({ workId, results: GOOD })).toMatchObject({ assignee: 'Mohan', back: null })
    expect((await w.db.select({ who: upkeepPlans.assigneeId }).from(upkeepPlans).where(eq(upkeepPlans.id, planId)))[0]!.who).toBe(raju.userId)
    expect(await message(anil.api.assets.putBack({ workId }))).toBe('Mohan has already finished this.')
  })
  it('can be left out, and the record keeps both reasons', async () => {
    const { workId, assetId } = await liftDue()
    await raju.api.assets.handBack({ workId, reason: LOCKED })
    await anil.api.assets.skipWork({ workId, reason: 'Painting till Monday' })
    expect(await raju.api.assets.workOrder({ workId })).toMatchObject({ status: 'skipped', note: 'Painting till Monday', back: { by: 'Raju', reason: LOCKED } })
    expect((await anil.api.assets.get({ assetId })).history.items).toMatchObject([{ status: 'skipped', note: 'Painting till Monday', numbers: [] }])
    expect(await message(raju.api.assets.handBack({ workId, reason: LOCKED }))).toBe('This was skipped, so there is nothing left to do.')
  })
  it('is answered by another day or another person in the plan, and not by a new title', async () => {
    const { workId, planId, assetId } = await liftDue()
    const back = async () => (await anil.api.assets.workOrder({ workId })).back
    await raju.api.assets.handBack({ workId, reason: LOCKED })
    await plan({ id: planId, assetId, title: 'Weekly lift check' })
    expect(await back()).toMatchObject({ by: 'Raju' })
    await plan({ id: planId, assetId, nextOn: addDays(TODAY, 2) })
    expect(await back()).toBeNull()
    // One that lies ahead can come back early. It is at the end of his list too, though its day has not come.
    await raju.api.assets.handBack({ workId, reason: 'The company will do it' })
    expect(await titles(raju)).toEqual([['Weekly check', 'The company will do it']])
    await plan({ id: planId, assetId, nextOn: addDays(TODAY, 2), assigneeId: raju.userId })
    expect(await back()).toBeNull()
  })
})

describe('vendors and licences', () => {
  it('shows who to call and how long the contract runs, and the amount only to those who mind the money', async () => {
    const { id } = await anil.api.assets.saveVendor({ name: 'Otis', service: 'Lift AMC', phone: '1800 425 1900', contractFrom: '2026-02-01', contractTo: '2027-01-31', yearlyPaise: 4_20_000_00 })
    await anil.api.assets.saveVendor({ name: 'Bharat Diesel', service: 'DG service', phone: '+91 141 234 5678' })
    await machine({ vendorId: id })
    const accounts = await w.person('accountant', soc.id)
    const [diesel, otis] = (await accounts.api.assets.vendors()).items
    expect(otis).toMatchObject({ name: 'Otis', phone: '18004251900', daysLeft: 32, state: 'soon', yearlyPaise: 4_20_000_00, assets: [{ name: 'Lift A1' }] })
    expect(diesel).toMatchObject({ phone: '+911412345678', contractTo: null, daysLeft: null, state: null, assets: [] })
    const desk = await w.person('helpdesk', soc.id)
    for (const p of [raju, desk]) expect((await p.api.assets.vendors()).items[1]).toMatchObject({ name: 'Otis', phone: '18004251900', yearlyPaise: null })
    expect((await anil.api.assets.vendors()).items[1]!.yearlyPaise).toBe(4_20_000_00)
    await anil.api.assets.saveVendor({ id, name: 'Otis India', service: 'Lift AMC', contractTo: '2028-01-31' })
    expect((await raju.api.assets.list({})).items[0]!.vendor).toBe('Otis India')
    expect(await message(anil.api.assets.saveVendor({ name: 'X', service: 'Y', contractFrom: '2027-01-01', contractTo: '2026-01-01' }))).toBe('The contract must end after it starts.')
    expect(await message(anil.api.assets.saveVendor({ name: 'X', service: 'Y', phone: '12' }))).toContain('Check the phone number.')
  })
  it('puts the licence that lapses first on top, and keeps a renewal on record', async () => {
    const noc = await anil.api.assets.saveLicence({ title: 'Fire NOC', authority: 'Fire department', issuedOn: '2024-06-01', expiresOn: '2027-06-01' })
    const lift = await anil.api.assets.saveLicence({ title: 'Lift licence', number: 'RJ/118', expiresOn: '2026-12-29' })
    expect([noc.state, lift.state]).toEqual(['ok', 'expired'])
    const { items } = await raju.api.assets.licences()
    expect(items.map((l) => [l.title, l.daysLeft, l.state])).toEqual([['Lift licence', -1, 'expired'], ['Fire NOC', 153, 'ok']])
    expect(await anil.api.assets.saveLicence({ id: lift.id, title: 'Lift licence', number: 'RJ/118', expiresOn: '2027-02-28' })).toEqual({ id: lift.id, daysLeft: 60, state: 'soon' })
    expect(await recorded('licence.edit')).toEqual(['Anil renewed Lift licence till 28 Feb 2027'])
    expect(await message(anil.api.assets.saveLicence({ title: 'STP consent', issuedOn: '2026-05-01', expiresOn: '2026-04-01' }))).toBe('The licence must end after the day it was issued.')
    expect(await message(anil.api.assets.saveLicence({ title: 'STP consent', expiresOn: '2027-01-01', fileId: 'fil_nowhere' }))).toBe('We could not find that scan. Please add it again.')
  })
})

describe('the plant-room log book', () => {
  it('holds one figure a day for each kind, and records corrections', async () => {
    await raju.api.assets.logReading({ kind: 'grid_kwh', value: 450, day: addDays(TODAY, -2) })
    expect(await raju.api.assets.logReading({ kind: 'grid_kwh', value: 540 })).toEqual({ day: TODAY, replaced: null })
    expect(await anil.api.assets.logReading({ kind: 'grid_kwh', value: 504, note: 'Digits were swapped' })).toEqual({ day: TODAY, replaced: 540 })
    await raju.api.assets.logReading({ kind: 'dg_hours', value: 2, day: addDays(TODAY, -1) })
    const book = await raju.api.assets.readings()
    expect([book.days.length, book.days[0], book.days[29]]).toEqual([30, addDays(TODAY, -29), TODAY])
    expect(book.kinds).toHaveLength(9)
    expect(book.kinds[0]).toEqual({
      kind: 'grid_kwh', unit: 'units', total: 954, average: 477, loggedToday: true, latest: { day: TODAY, value: 504, note: 'Digits were swapped', by: 'Anil' },
      points: [{ day: addDays(TODAY, -2), value: 450, note: '', by: 'Raju' }, { day: TODAY, value: 504, note: 'Digits were swapped', by: 'Anil' }],
    })
    expect(book.kinds[1]).toMatchObject({ kind: 'dg_hours', loggedToday: false, total: 2 })
    expect(book.kinds[2]).toMatchObject({ points: [], total: 0, average: null, latest: null, loggedToday: false })
    expect(await recorded('reading.corrected')).toEqual([expect.stringMatching(/^Anil corrected grid power for 30 Dec.* from 540 to 504 units$/)])
  })
  it('takes no guesses about tomorrow and no old history, and keeps half hours', async () => {
    expect(await message(raju.api.assets.logReading({ kind: 'water_kl', value: 3, day: addDays(TODAY, 1) }))).toBe('That day has not come yet.')
    expect(await message(raju.api.assets.logReading({ kind: 'water_kl', value: 3, day: addDays(TODAY, -30) }))).toBe('You can fill in the last thirty days only.')
    await raju.api.assets.logReading({ kind: 'dg_hours', value: 1.5 })
    expect((await anil.api.assets.readings()).kinds.find((k) => k.kind === 'dg_hours')).toMatchObject({ total: 1.5, latest: { value: 1.5 } })
    expect(await message(raju.api.assets.logReading({ kind: 'water_kl', value: -1 }))).toContain('below zero')
  })
  it('reads how full the tanks are and how much chlorine is in the water, to the tenth', async () => {
    for (const [i, value] of [0.4, 0.5, 0.2].entries()) await raju.api.assets.logReading({ kind: 'chlorine_ppm', value, day: addDays(TODAY, -i) })
    await raju.api.assets.logReading({ kind: 'tank_pct', value: 85 })
    const { kinds } = await anil.api.assets.readings()
    expect(kinds.find((k) => k.kind === 'chlorine_ppm')).toMatchObject({ unit: 'ppm', average: 0.37, latest: { value: 0.4 }, loggedToday: true })
    expect(kinds.find((k) => k.kind === 'tank_pct')).toMatchObject({ unit: '%', average: 85 })
    expect(await message(raju.api.assets.logReading({ kind: 'tank_pct', value: 850 }))).toBe('Water in the tanks cannot be more than 100 %. Please check the figure.')
    // Four, where the point was forgotten, may still be meant. Forty is no figure for a glass of water.
    expect(await message(raju.api.assets.logReading({ kind: 'chlorine_ppm', value: 40 }))).toContain('cannot be more than 10 ppm')
  })
  it('keeps one figure when two people write at the same moment', async () => {
    const both = await Promise.all([raju.api.assets.logReading({ kind: 'tankers', value: 3 }), anil.api.assets.logReading({ kind: 'tankers', value: 4 })])
    expect(both.map((r) => r.replaced).filter((r) => r !== null)).toHaveLength(1)
    expect((await raju.api.assets.readings()).kinds.find((k) => k.kind === 'tankers')!.points).toHaveLength(1)
    expect(await recorded('reading.corrected')).toHaveLength(1)
  })
})

describe('by itself', () => {
  let alone: Promise<World> | undefined
  /** Jobs run for everybody at once, so these tests share a database of their own. Each starts as if no job had ever run. */
  const freshStart = async () => {
    w.db = (await (alone ??= World.create({ fresh: true }))).db
    await w.db.delete(appState)
    await w.db.insert(orgs).values({ id: w.orgId, name: 'Vriksha Homes' })
    soc = await w.society()
    anil = await w.person('supervisor', soc.id, { name: 'Anil' })
    raju = await w.person('technician', soc.id, { name: 'Raju', skills: ['lift'] })
  }

  it('brings out the coming week at five each morning, once for each plan and date', async () => {
    await freshStart()
    const eight = await plan({ nextOn: addDays(TODAY, 8) })
    const nine = await plan({ nextOn: addDays(TODAY, 9) })
    const off = await plan({ nextOn: addDays(TODAY, 8), active: false })
    w.clock = new Date('2026-12-30T23:29:00Z') // 4:59 am the next day
    expect(await runDueJobs(w.services, assetJobs)).not.toContain('assets.due')
    expect(await ordersOf(eight.id)).toEqual([])
    w.later(60_000)
    w.events.length = 0
    expect(await runDueJobs(w.services, assetJobs)).toEqual(['assets.due'])
    expect(await ordersOf(eight.id)).toMatchObject([{ dueOn: addDays(TODAY, 8), status: 'due', checklist: [BELL, OIL], createdAt: w.clock }])
    expect(w.events.filter((e) => e.societyId === soc.id)).toMatchObject([{ type: 'refresh', touch: ['assets', 'society'] }])
    expect([...(await ordersOf(nine.id)), ...(await ordersOf(off.id))]).toEqual([])
    // Several servers, or a server that is started again, add nothing.
    w.later(DAY)
    await Promise.all([1, 2, 3].map(() => assetJobs[0]!.run(w.services)))
    expect([(await ordersOf(eight.id)).length, (await ordersOf(nine.id)).length]).toEqual([1, 1])
    // Nor does an overdue check pile up day after day.
    w.later(20 * DAY)
    await runDueJobs(w.services, assetJobs)
    expect(await ordersOf(eight.id)).toHaveLength(1)
  })

  it('never makes the same work twice while someone is handing it in', async () => {
    const { planId, workId } = await liftDue()
    await Promise.all([assetJobs[0]!.run(w.services), raju.api.assets.finishWork({ workId, results: GOOD }), assetJobs[0]!.run(w.services)])
    expect((await ordersOf(planId)).map((o) => o.dueOn)).toEqual([TODAY, addDays(TODAY, 7)])
  })

  const heard = async (p: Person) => (await w.db.select().from(notifications).where(eq(notifications.userId, p.userId)).orderBy(asc(notifications.createdAt), asc(notifications.kind))).map((n) => `${istDay(n.createdAt)} ${n.title}`)

  it('warns 60, 30, 7 and 0 days before a licence or a contract ends, and once after', async () => {
    await freshStart()
    const hq = await w.person('hq', null)
    const ends = '2027-03-05'
    const licence = await anil.api.assets.saveLicence({ title: 'Lift licence', expiresOn: ends })
    const otis = await anil.api.assets.saveVendor({ name: 'Otis', service: 'Lift AMC', contractTo: ends })
    await anil.api.assets.saveVendor({ name: 'Open-ended', service: 'Garden' })
    // Ten minutes to nine: too early for the day's first warning.
    w.clock = new Date('2027-01-04T03:20:00Z')
    await runDueJobs(w.services, assetJobs)
    expect(await heard(anil)).toEqual([])
    w.later(HOUR)
    for (let i = 0; i < 70; i++) {
      await runDueJobs(w.services, assetJobs)
      w.later(DAY)
    }
    expect(await heard(anil)).toEqual([
      '2027-01-04 Lift licence expires in 60 days', '2027-01-04 The contract with Otis ends in 60 days',
      '2027-02-03 Lift licence expires in 30 days', '2027-02-03 The contract with Otis ends in 30 days',
      '2027-02-26 Lift licence expires in 7 days', '2027-02-26 The contract with Otis ends in 7 days',
      '2027-03-05 Lift licence expires today', '2027-03-05 The contract with Otis ends today',
      '2027-03-06 Lift licence has expired', '2027-03-06 The contract with Otis has ended',
    ])
    expect((await anil.api.me.notifications({})).items.slice(0, 2).map((n) => n.link).sort()).toEqual([`/licences?id=${licence.id}`, `/vendors?id=${otis.id}`])
    expect(await heard(hq)).toEqual(['2027-03-06 Lift licence has expired'])
    expect(await heard(raju)).toEqual([])
  })

  it('makes up for days when nobody was looking', async () => {
    await freshStart()
    await anil.api.assets.saveLicence({ title: 'Fire NOC', expiresOn: addDays(TODAY, 9) })
    await anil.api.assets.saveLicence({ title: 'Lift licence', expiresOn: addDays(TODAY, 33) })
    await runDueJobs(w.services, assetJobs)
    expect(await heard(anil)).toEqual([])
    w.later(5 * DAY)
    await runDueJobs(w.services, assetJobs)
    await assetJobs[1]!.run(w.services)
    expect(await heard(anil)).toEqual(['2027-01-04 Fire NOC expires in 4 days', '2027-01-04 Lift licence expires in 28 days'])
    w.later(7 * DAY)
    await runDueJobs(w.services, assetJobs)
    expect((await heard(anil)).slice(2)).toEqual(['2027-01-11 Fire NOC has expired'])
  })
  it('says one day as people do', () => {
    expect([2, 1, -1].map((days) => messages.licence({ title: 'Lift licence', days }).en.title)).toEqual(['Lift licence expires in 2 days', 'Lift licence expires in 1 day', 'Lift licence has expired'])
  })
})

describe('who may do what', () => {
  const NO = 'Your role does not allow this.'
  /** The different answers a set of refused calls got. */
  const answers = async (calls: Promise<unknown>[]) => [...new Set(await Promise.all(calls.map(message)))]

  it('keeps residents and guards out, and lets the committee look', async () => {
    const { assetId, workId } = await liftDue()
    const meera = await w.person('resident', soc.id, { unitIds: [soc.units[0]!.id] })
    const guard = await w.person('guard', soc.id)
    for (const { api } of [meera, guard]) {
      const a = api.assets
      expect(await answers([a.list({}), a.get({ assetId }), a.byCode({ code: 'LIFT-1' }), a.plans({}), a.work({}), a.workOrder({ workId }), a.myWork(), a.vendors(), a.licences(), a.readings()])).toEqual([NO])
      expect(await answers([a.setStatus({ assetId, status: 'down' }), a.startWork({ workId }), a.handBack({ workId, reason: 'Locked' }), a.finishWork({ workId, results: GOOD }), a.logReading({ kind: 'tankers', value: 1 })])).toEqual([NO])
    }
    const treasurer = await w.person('resident', soc.id, { unitIds: [soc.units[1]!.id], committee: true })
    expect((await treasurer.api.assets.list({})).items).toHaveLength(1)
    expect((await treasurer.api.assets.work({ status: 'open' })).items[0]).toMatchObject({ canDo: false, mine: false })
    expect(await message(treasurer.api.assets.finishWork({ workId, results: GOOD }))).toBe(NO)
    expect(await message((await w.as(null)).assets.list({}))).toBe('Please sign in again.')
  })
  it('leaves changes to the supervisor and the admin', async () => {
    const { assetId, workId } = await liftDue()
    const desk = await w.person('helpdesk', soc.id)
    const hq = await w.person('hq', null)
    const visiting = await w.as(hq.token, soc.id)
    expect(await message(hq.api.assets.list({}))).toBe('Choose a society first.')
    expect((await visiting.assets.list({})).items).toHaveLength(1)
    for (const { assets: a } of [raju.api, desk.api, visiting])
      expect(await answers([a.save({ name: 'Lift A2', kind: 'lift' }), a.savePlan({ title: 'Mine', everyDays: 7, nextOn: TODAY, checklist: [BELL] }), a.skipWork({ workId, reason: 'Not today' }), a.putBack({ workId }), a.saveVendor({ name: 'Otis', service: 'Lifts' }), a.saveLicence({ title: 'NOC', expiresOn: '2027-06-01' })])).toEqual([NO])
    for (const { assets: a } of [desk.api, visiting])
      expect(await answers([a.setStatus({ assetId, status: 'down' }), a.startWork({ workId }), a.handBack({ workId, reason: 'Locked' }), a.finishWork({ workId, results: GOOD }), a.logReading({ kind: 'tankers', value: 1 })])).toEqual([NO])
    const farah = await w.person('admin', soc.id)
    expect((await farah.api.assets.save({ name: 'Lift A2', kind: 'lift' })).code).toBe('LIFT-2')
    expect(await message(farah.api.assets.finishWork({ workId, results: GOOD }))).toBe(NO)
  })
  it('keeps one society out of another', async () => {
    const { assetId, planId, workId } = await liftDue()
    const vendor = await anil.api.assets.saveVendor({ name: 'Otis', service: 'Lifts' })
    const licence = await anil.api.assets.saveLicence({ title: 'Lift licence', expiresOn: '2027-06-01' })
    await raju.api.assets.logReading({ kind: 'tankers', value: 2 })
    const other = await w.society('NEE')
    const boss = (await w.person('supervisor', other.id)).api.assets
    const crew = (await w.person('technician', other.id, { skills: ['lift'] })).api.assets
    const lists = await Promise.all([boss.list({}), boss.plans({}), boss.work({ status: 'open' }), boss.myWork(), boss.vendors(), boss.licences(), crew.myWork()])
    expect(lists.flatMap((l): unknown[] => l.items)).toEqual([])
    expect((await boss.list({})).counts).toEqual({ running: 0, attention: 0, down: 0 })
    expect((await boss.readings()).kinds.every((k) => k.points.length === 0)).toBe(true)

    const gone = (thing: string) => `We could not find that ${thing}.`
    const basic = { title: 'Mine now', everyDays: 1, nextOn: TODAY, checklist: [BELL] }
    expect(await message(boss.get({ assetId }))).toBe(gone('equipment'))
    expect(await message(boss.byCode({ code: 'LIFT-1' }))).toContain('No equipment here has this code')
    expect(await message(boss.save({ id: assetId, name: 'Mine now', kind: 'lift' }))).toBe(gone('equipment'))
    expect(await message(boss.save({ name: 'Lift', kind: 'lift', vendorId: vendor.id }))).toBe(gone('vendor'))
    expect(await message(boss.setStatus({ assetId, status: 'down' }))).toBe(gone('equipment'))
    expect(await message(boss.savePlan({ ...basic, id: planId }))).toBe(gone('upkeep plan'))
    expect(await message(boss.savePlan({ ...basic, assetId }))).toBe(gone('equipment'))
    expect(await message(boss.savePlan({ ...basic, assigneeId: raju.userId }))).toBe('Choose someone from the maintenance crew.')
    expect(await message(boss.saveVendor({ id: vendor.id, name: 'Mine', service: 'Now' }))).toBe(gone('vendor'))
    expect(await message(boss.saveLicence({ id: licence.id, title: 'Mine now', expiresOn: '2030-01-01' }))).toBe(gone('licence'))
    expect(await answers([boss.workOrder({ workId }), boss.skipWork({ workId, reason: 'Not mine' }), boss.putBack({ workId }), crew.startWork({ workId }), crew.handBack({ workId, reason: 'Locked' }), crew.finishWork({ workId, results: GOOD })])).toEqual([gone('work')])
    // The two societies count their machines separately.
    expect((await boss.save({ name: 'Lift', kind: 'lift' })).code).toBe('LIFT-1')
    expect(await raju.api.assets.get({ assetId })).toMatchObject({ name: 'Lift A1', status: 'running', openWork: [{ id: workId, status: 'due' }] })
  })
})
