import { and, eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { newId } from '@shared/ids'
import { LOG_KINDS, PERMIT_KINDS } from '@shared/security'
import { DAY, HOUR, MINUTE } from '@shared/time'
import { schema } from '../db/client'
import { message, World } from '../test/harness'

type Person = Awaited<ReturnType<World['person']>>
const WED = '2026-12-30'
const THU = '2026-12-31'
const FRI = '2027-01-01'

let w: World
let soc: Awaited<ReturnType<World['society']>>
let admin: Person
let anil: Person
let pooja: Person
let suresh: Person
let kishan: Person
let meera: Person
let arun: Person

beforeEach(async () => {
  w = await World.create()
  soc = await w.society()
  admin = await w.person('admin', soc.id, { name: 'Farah' })
  anil = await w.person('supervisor', soc.id, { name: 'Anil' })
  pooja = await w.person('helpdesk', soc.id, { name: 'Pooja' })
  suresh = await w.person('guard', soc.id, { name: 'Suresh' })
  kishan = await w.person('guard', soc.id, { name: 'Kishan' })
  meera = await w.person('resident', soc.id, { name: 'Meera', unitIds: [soc.units[0]!.id] })
  arun = await w.person('resident', soc.id, { name: 'Arun', unitIds: [soc.units[1]!.id] })
  w.events.length = 0
})

const refusals = async (...calls: Promise<unknown>[]) => [...new Set(await Promise.all(calls.map(message)))]
const inbox = async (p: Person) => (await p.api.me.notifications({})).items.map((n) => ({ title: n.title, body: n.body }))
const audits = async (action: string) => (await w.db.select().from(schema.auditLog).where(and(eq(schema.auditLog.societyId, soc.id), eq(schema.auditLog.action, action)))).map((a) => a.summary)

describe('rounds', () => {
  const setUp = async (...names: string[]) => {
    const codes: string[] = []
    for (const name of names) codes.push((await anil.api.security.saveCheckpoint({ name })).code)
    return codes
  }

  it('ticks every point in any order, once each, and ends as done', async () => {
    const [lobby, basement, terrace] = await setUp('Lobby', 'Basement 2', 'Terrace')
    const round = await suresh.api.security.startPatrol()
    expect(round).toMatchObject({ total: 3, done: 0 })
    expect(round.points.map((p) => p.name)).toEqual(['Lobby', 'Basement 2', 'Terrace'])
    expect(await suresh.api.security.scan({ code: terrace! })).toMatchObject({ point: 'Terrace', done: 1 })
    w.later(4 * MINUTE)
    // Typed in by hand when the camera will not focus.
    await suresh.api.security.scan({ code: ` ${lobby!.toLowerCase()} ` })
    expect(await message(suresh.api.security.scan({ code: terrace! }))).toBe('You have already checked Terrace on this round.')
    expect((await suresh.api.security.myPatrol()).round).toMatchObject({ done: 2, total: 3 })
    await suresh.api.security.scan({ code: basement! })
    expect(await suresh.api.security.endPatrol()).toMatchObject({ status: 'done', done: 3, total: 3, missed: [] })
    expect(await suresh.api.security.myPatrol()).toMatchObject({ round: null, checkpoints: 3, last: { by: 'Suresh', status: 'done' } })
    expect(await message(suresh.api.security.endPatrol())).toBe('You have no round going. Start one first.')
  })

  it('names what was missed, and still does after the checkpoints change', async () => {
    const [lobby] = await setUp('Lobby', 'Basement 2', 'Terrace')
    await suresh.api.security.startPatrol()
    await suresh.api.security.scan({ code: lobby! })
    w.later(10 * MINUTE)
    expect(await suresh.api.security.endPatrol({ reason: 'Water in the basement' })).toMatchObject({ status: 'incomplete', done: 1, total: 3, missed: ['Basement 2', 'Terrace'] })
    expect(await audits('patrol.incomplete')).toEqual(['Suresh ended a round without checking Basement 2, Terrace: Water in the basement'])
    await setUp('Pump room')
    const { items } = await anil.api.security.patrols({ only: 'incomplete' })
    expect(items).toMatchObject([{ guard: 'Suresh', status: 'incomplete', total: 3, done: 1, missed: ['Basement 2', 'Terrace'], reason: 'Water in the basement', scans: [{ name: 'Lobby', ok: true }] }])
    expect((await anil.api.security.patrols({ day: THU })).items).toHaveLength(0)
    expect((await anil.api.security.patrols({ day: WED, guardId: kishan.userId })).items).toHaveLength(0)
  })

  it('allows one running round for each guard, however fast they tap', async () => {
    await setUp('Lobby')
    const taps = await Promise.allSettled([suresh.api.security.startPatrol(), suresh.api.security.startPatrol(), suresh.api.security.startPatrol()])
    expect(taps.filter((t) => t.status === 'fulfilled')).toHaveLength(1)
    expect(await message(suresh.api.security.startPatrol())).toBe('You already have a round going. Finish it first.')
    await kishan.api.security.startPatrol()
    expect((await anil.api.security.patrols({})).items).toHaveLength(2)
  })

  it('tells the supervisor about a problem, and asks for a word about it', async () => {
    const [lobby] = await setUp('Lobby')
    await suresh.api.security.startPatrol()
    expect(await message(suresh.api.security.scan({ code: lobby!, ok: false }))).toBe('Say in a few words what is wrong here.')
    await suresh.api.security.scan({ code: lobby!, ok: false, note: 'Glass door broken' })
    for (const p of [anil, admin]) expect(await inbox(p)).toEqual([{ title: 'Problem at Lobby', body: 'Suresh on patrol: Glass door broken' }])
    expect((await anil.api.security.patrols({ only: 'problems' })).items).toMatchObject([{ problems: 1, status: 'active' }])
    expect((await suresh.api.security.checkpoints())[0]).toMatchObject({ last: { by: 'Suresh', ok: false, note: 'Glass door broken' } })
  })

  it('hides the codes from guards, and can replace one that has leaked', async () => {
    const [old] = await setUp('Lobby', 'Terrace')
    expect((await suresh.api.security.checkpoints()).map((p) => p.code)).toEqual([null, null])
    const [lobby] = await anil.api.security.checkpoints()
    expect(lobby!.code).toBe(old)
    const { code } = await anil.api.security.saveCheckpoint({ id: lobby!.id, name: 'Lobby', newCode: true })
    await suresh.api.security.startPatrol()
    expect(await message(suresh.api.security.scan({ code: old! }))).toContain('not one of our checkpoints')
    expect((await suresh.api.security.scan({ code })).point).toBe('Lobby')
  })

  it('follows points that are added or dropped during a round', async () => {
    const [, terrace] = await setUp('Lobby', 'Terrace')
    await suresh.api.security.startPatrol()
    const [lobby] = await anil.api.security.checkpoints()
    await anil.api.security.saveCheckpoint({ id: lobby!.id, name: 'Lobby', active: false })
    const [pump] = await setUp('Pump room')
    expect(await message(suresh.api.security.scan({ code: lobby!.code! }))).toBe('Lobby is no longer on the round. Carry on with the next one.')
    await suresh.api.security.scan({ code: terrace! })
    await suresh.api.security.scan({ code: pump! })
    expect(await suresh.api.security.endPatrol()).toMatchObject({ status: 'done', total: 2 })
    expect((await suresh.api.security.checkpoints()).map((p) => p.name)).toEqual(['Terrace', 'Pump room'])
    expect((await anil.api.security.checkpoints()).map((p) => p.active)).toEqual([false, true, true])
  })

  it('says what to do when there is nothing to walk or no round going', async () => {
    expect(await message(suresh.api.security.startPatrol())).toBe('No checkpoints are set up yet. Ask your supervisor to add them.')
    const [lobby] = await setUp('Lobby')
    expect(await message(suresh.api.security.scan({ code: lobby! }))).toBe('You have no round going. Start one first.')
    expect(await message(anil.api.security.saveCheckpoint({ name: 'lobby' }))).toBe('There is already a checkpoint called lobby.')
  })
})

describe('the log book', () => {
  it('passes a note to the next shift, who must read it themselves', async () => {
    const { id } = await suresh.api.security.addLog({ kind: 'handover', note: 'Lift 2 is stuck on the third floor, mechanic comes at 9' })
    expect((await suresh.api.security.log({})).unread).toMatchObject([{ id, by: 'Suresh', canAck: false }])
    expect(await message(suresh.api.security.ackHandover({ entryId: id }))).toBe('Someone on the next shift has to read this, not the person who wrote it.')
    expect((await kishan.api.security.log({})).unread).toMatchObject([{ canAck: true }])
    const reads = await Promise.allSettled([kishan.api.security.ackHandover({ entryId: id }), anil.api.security.ackHandover({ entryId: id })])
    expect(reads.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    expect(await message(admin.api.security.ackHandover({ entryId: id }))).toContain('has already read this.')
    const { items, unread } = await suresh.api.security.log({})
    expect(unread).toHaveLength(0)
    expect(items[0]!.ackBy).toMatch(/Kishan|Anil/)
    expect(items[0]!.ackAt).toEqual(w.clock)
  })
  it('asks for what each kind of entry needs, and keeps nothing else', async () => {
    const add = suresh.api.security.addLog
    expect(await message(add({ kind: 'note' }))).toBe('Write the note first.')
    expect(await message(add({ kind: 'key_out', detail: { key: 'Terrace' } }))).toBe('Enter the person.')
    expect(await message(add({ kind: 'tanker', detail: { vehicle: 'RJ14 GB 1234' } }))).toBe('Enter the litres.')
    expect(await message(add({ kind: 'tanker', detail: { litres: 'many' } }))).toContain('Enter the litres as a number.')
    await add({ kind: 'tanker', detail: { litres: '10000', vehicle: 'rj14 gb 1234', key: 'Terrace' } })
    expect((await anil.api.security.log({ kind: 'tanker' })).items).toMatchObject([{ detail: { litres: '10000', vehicle: 'RJ14GB1234' }, post: 'Main gate', by: 'Suresh' }])
    expect((await anil.api.security.log({ kind: 'tanker' })).items[0]!.detail).not.toHaveProperty('key')
    for (const k of Object.values(LOG_KINDS)) for (const field of k.required) expect(k.fields).toContain(field)
  })
  it('knows which keys are still out, and with whom', async () => {
    const { addLog } = suresh.api.security
    await addLog({ kind: 'key_out', detail: { key: 'Terrace', person: 'Ramesh' } })
    w.later(MINUTE)
    await addLog({ kind: 'key_out', detail: { key: 'Clubhouse', person: 'Sunil' } })
    w.later(MINUTE)
    await addLog({ kind: 'key_in', detail: { key: 'terrace' } })
    expect((await kishan.api.security.log({})).keysOut).toEqual([{ key: 'Clubhouse', person: 'Sunil', by: 'Suresh', at: new Date(w.clock.getTime() - MINUTE) }])
  })
  it('can be read a day at a time', async () => {
    await suresh.api.security.addLog({ kind: 'note', note: 'Quiet night' })
    w.later(DAY)
    await suresh.api.security.addLog({ kind: 'note', note: 'Power cut at 4' })
    expect((await anil.api.security.log({ day: WED })).items.map((e) => e.note)).toEqual(['Quiet night'])
    expect((await anil.api.security.log({ before: w.clock })).items.map((e) => e.note)).toEqual(['Quiet night'])
  })
})

describe('incidents', () => {
  const theft = { kind: 'theft' as const, title: 'Scooter missing', place: 'Basement 1' }

  it('reaches supervisors and the admin, and head office when it is serious', async () => {
    const hq = await w.person('hq', null)
    await suresh.api.security.report({ ...theft, severity: 'low' })
    expect(await inbox(anil)).toEqual([{ title: 'Theft. Scooter missing', body: 'Basement 1. Reported by Suresh.' }])
    expect(await inbox(hq)).toHaveLength(0)
    await suresh.api.security.report({ ...theft, severity: 'high' })
    expect((await inbox(hq))[0]!.title).toBe('Serious: Theft. Scooter missing')
    expect(await inbox(admin)).toHaveLength(2)
  })
  it('shows guards and crew only their own', async () => {
    const ramesh = await w.person('technician', soc.id)
    await suresh.api.security.report(theft)
    await ramesh.api.security.report({ kind: 'damage', title: 'Wall hit by a truck' })
    expect((await suresh.api.security.incidents({})).items.map((i) => i.title)).toEqual(['Scooter missing'])
    expect((await ramesh.api.security.incidents({})).items.map((i) => i.title)).toEqual(['Wall hit by a truck'])
    for (const p of [anil, admin, pooja]) expect((await p.api.security.incidents({})).items).toHaveLength(2)
    const wall = (await pooja.api.security.incidents({})).items[0]!
    expect(wall.canClose).toBe(false)
    // A message opens one of them by itself, for the same people.
    expect(await anil.api.security.incident({ incidentId: wall.id })).toMatchObject({ title: 'Wall hit by a truck', canClose: true })
    expect(await message(suresh.api.security.incident({ incidentId: wall.id }))).toBe('We could not find that incident.')
  })
  it('closes once, with what was done, and tells whoever reported it', async () => {
    const { id } = await suresh.api.security.report(theft)
    expect(await message(anil.api.security.closeIncident({ incidentId: id, resolution: ' ' }))).toContain('what was done')
    const tries = await Promise.allSettled([anil.api.security.closeIncident({ incidentId: id, resolution: 'Found in the visitor bay' }), admin.api.security.closeIncident({ incidentId: id, resolution: 'Police report filed' })])
    expect(tries.filter((t) => t.status === 'fulfilled')).toHaveLength(1)
    expect(await message(anil.api.security.closeIncident({ incidentId: id, resolution: 'Again' }))).toMatch(/^(Anil|Farah) has already closed this incident\.$/)
    expect((await inbox(suresh)).map((n) => n.title)).toEqual(['Closed: Scooter missing'])
    expect((await anil.api.security.incidents({})).items).toHaveLength(0)
    expect((await suresh.api.security.incidents({ status: 'closed' })).items[0]).toMatchObject({ status: 'closed', reportedBy: 'Suresh', canClose: false })
    expect(await refusals(suresh.api.security.closeIncident({ incidentId: id, resolution: 'Mine' }), pooja.api.security.closeIncident({ incidentId: id, resolution: 'Mine' }))).toEqual(['Your role does not allow this.'])
  })
})

describe('permits', () => {
  type Ask = Parameters<Person['api']['security']['askPermit']>[0]
  const ask = (p: Person, over: Partial<Ask> = {}) => p.api.security.askPermit({ unitId: soc.units[0]!.id, kind: 'move_out', fromDay: THU, toDay: THU, vehicleNo: 'HR 26 CK 4821', ...over })
  const owe = async (unitId: string, totalPaise: number, over: Partial<typeof schema.invoices.$inferInsert> = {}) => {
    const [id, paymentId] = [newId('inv'), newId('pay')]
    await w.db.insert(schema.invoices).values({ id, societyId: soc.id, unitId, number: newId('n'), period: newId('p'), title: 'December', issuedOn: '2026-12-01', dueOn: '2026-12-10', lines: [], subtotalPaise: totalPaise, totalPaise, ...over })
    if (!over.paidPaise) return
    await w.db.insert(schema.payments).values({ id: paymentId, societyId: soc.id, unitId, amountPaise: over.paidPaise, method: 'upi', status: 'confirmed', paidOn: '2026-12-09' })
    await w.db.insert(schema.allocations).values({ id: newId('alc'), paymentId, invoiceId: id, amountPaise: over.paidPaise })
  }

  it('goes from asked to approved to finished, with a code that works at the gate on the day', async () => {
    const { id } = await ask(meera)
    expect(await inbox(pooja)).toEqual([{ title: 'Moving out: A-101 asks for a permit', body: 'Thu, 31 Dec. Please approve or decline it.' }])
    expect((await meera.api.security.permits({})).items).toMatchObject([{ id, status: 'asked', code: null, unit: 'A-101', askedBy: 'Meera', canCancel: true, canDecide: false }])
    const done = await pooja.api.security.decidePermit({ permitId: id, approve: true, note: 'Use the service lift.' })
    expect(done).toMatchObject({ status: 'approved', decidedBy: 'Pooja', decisionNote: 'Use the service lift.' })
    expect(await inbox(meera)).toEqual([{ title: 'Moving out: approved', body: `Thu, 31 Dec. Show code ${done.code} at the gate. Use the service lift.` }])
    const [mine] = (await meera.api.security.permits({})).items
    expect(mine!.code).toBe(done.code)

    expect(await suresh.api.security.todayPermits()).toHaveLength(0)
    expect(await suresh.api.gate.checkCode({ code: done.code! })).toMatchObject({ type: 'permit', problem: 'This permit is not for today.' })
    expect(await message(suresh.api.security.finishPermit({ permitId: id }))).toBe('This permit is for Thu, 31 Dec.')
    w.later(DAY)
    expect(await suresh.api.security.todayPermits()).toMatchObject([{ id, unit: 'A-101', vehicleNo: 'HR26CK4821', decisionNote: 'Use the service lift.', code: null, canFinish: true }])
    expect(await suresh.api.gate.checkCode({ code: done.code! })).toMatchObject({ type: 'permit', problem: null })
    await suresh.api.security.finishPermit({ permitId: id })
    expect(await message(suresh.api.security.finishPermit({ permitId: id }))).toBe('This is already marked as finished.')
    expect(await suresh.api.security.todayPermits()).toHaveLength(0)
    expect((await meera.api.security.permits({ only: 'all' })).items[0]).toMatchObject({ status: 'done', code: null })
  })

  it('must be asked for a day ahead, except goods going out', async () => {
    expect(await message(ask(meera, { fromDay: WED, toDay: WED }))).toBe('Please ask at least one day ahead, so the gate and the lift can be kept ready.')
    expect(await message(ask(pooja, { kind: 'move_in', fromDay: WED, toDay: WED }))).toContain('one day ahead')
    expect(await message(ask(meera, { kind: 'renovation', fromDay: WED, toDay: FRI, contractor: 'Sharma', detail: 'Tiles' }))).toContain('one day ahead')
    await ask(meera, { kind: 'goods_out', fromDay: WED, toDay: WED, detail: 'Old sofa' })
    expect(await message(ask(meera, { kind: 'goods_out', fromDay: '2026-12-29', toDay: WED, detail: 'Old sofa' }))).toBe('That day has already passed.')
    // One minute to midnight is still the day before.
    w.clock = new Date(`${THU}T23:59:00+05:30`)
    await ask(meera, { fromDay: FRI, toDay: FRI })
  })

  it('asks for what the gate and the office need to know', async () => {
    const cases: [Partial<Ask>, string][] = [
      [{ fromDay: FRI, toDay: THU }, 'The last day must be on or after the first day.'],
      [{ toDay: '2027-01-07' }, 'Moving out can take 7 days at most on one permit.'],
      [{ fromDay: '2027-08-01', toDay: '2027-08-01' }, 'Choose a day within the next six months.'],
      [{ kind: 'renovation', detail: 'New tiles' }, 'Enter who will do the work.'],
      [{ kind: 'renovation', contractor: 'Sharma and sons' }, 'Say what work will be done.'],
      [{ kind: 'goods_out' }, 'List what is being taken out.'],
    ]
    for (const [over, why] of cases) expect(await message(ask(meera, over))).toBe(why)
    expect(await message(ask(meera, { fromDay: '2027-02-30', toDay: '2027-02-30' }))).toContain('Pick a date.')
    await ask(meera, { kind: 'renovation', fromDay: THU, toDay: '2027-04-01', contractor: 'Sharma and sons', detail: 'New tiles', workers: 4 })
    expect(PERMIT_KINDS.renovation.maxDays).toBe(92)
  })

  it('shows the office what a family moving out still owes, and never stops them for it', async () => {
    const flat = soc.units[0]!.id
    // ₹4,000 and ₹3,000 left, with ₹40 and ₹30 for twenty days of paying late.
    await owe(flat, 5_000_00, { paidPaise: 1_000_00, status: 'part_paid' })
    await owe(flat, 3_000_00)
    await owe(flat, 9_000_00, { status: 'paid', paidPaise: 9_000_00 })
    await owe(flat, 9_000_00, { status: 'void' })
    await owe(soc.units[1]!.id, 8_000_00)
    const { id } = await ask(meera)
    await ask(meera, { kind: 'renovation', contractor: 'Sharma', detail: 'Tiles' })
    const dues = async (p: Person) => (await p.api.security.permits({})).items.map((x) => x.duesPaise)
    const accountant = await w.person('accountant', soc.id)
    for (const p of [pooja, admin, accountant]) expect((await dues(p)).sort()).toEqual([7_070_00, null])
    for (const p of [meera, suresh, anil]) expect(await dues(p)).toEqual([null, null])
    expect(await pooja.api.security.decidePermit({ permitId: id, approve: true })).toMatchObject({ status: 'approved', duesPaise: 7_070_00 })
    expect(await audits('permit.approve')).toEqual(['Pooja approved moving out for A-101, Thu, 31 Dec, with ₹7,070 unpaid'])
  })
  it('says zero, not nothing, when a family moving out owes nothing', async () => {
    await ask(meera)
    expect((await pooja.api.security.permits({})).items[0]!.duesPaise).toBe(0)
  })
  it('stops showing the flat’s dues once they have left, and reminds the office to end their access', async () => {
    const { id } = await ask(meera)
    const { code } = await pooja.api.security.decidePermit({ permitId: id, approve: true })
    w.later(DAY)
    await suresh.api.security.finishPermit({ permitId: id })
    for (const p of [pooja, admin]) expect((await p.api.me.notifications({})).items[0]).toMatchObject({ title: 'A-101 has finished moving out', link: `/people/${soc.units[0]!.id}?move=out` })
    // The next family's bill is not the last family's business, or the office's reason to call them.
    await owe(soc.units[0]!.id, 4_000_00)
    expect((await pooja.api.security.permits({ only: 'all' })).items[0]).toMatchObject({ status: 'done', duesPaise: null })
    // It was approved, and whoever comes back with the code is told what is true.
    expect((await suresh.api.gate.checkCode({ code: code! })).problem).toBe('This has been marked as finished.')
  })

  it('is decided once, with a reason when it is a no', async () => {
    const { id } = await ask(meera)
    expect(await message(pooja.api.security.decidePermit({ permitId: id, approve: false }))).toBe('Say why, so the family knows what to do next.')
    const answers = await Promise.allSettled([pooja.api.security.decidePermit({ permitId: id, approve: true }), admin.api.security.decidePermit({ permitId: id, approve: false, note: 'Lift under repair' })])
    expect(answers.filter((a) => a.status === 'fulfilled')).toHaveLength(1)
    expect(await message(pooja.api.security.decidePermit({ permitId: id, approve: true }))).toMatch(/^(Pooja|Farah) has already decided this\.$/)
    const other = await ask(arun, { unitId: soc.units[1]!.id })
    await admin.api.security.decidePermit({ permitId: other.id, approve: false, note: 'The lift is under repair on Thursday' })
    expect(await inbox(arun)).toEqual([{ title: 'Moving out: not approved', body: 'The lift is under repair on Thursday' }])
    expect(await message(suresh.api.security.finishPermit({ permitId: other.id }))).toBe('The office has not approved this permit.')
  })

  it('is asked for once, however many people in the flat tap', async () => {
    const dev = await w.person('resident', soc.id, { name: 'Dev', unitIds: [soc.units[0]!.id], relation: 'family' })
    const taps = await Promise.allSettled([ask(meera), ask(meera), ask(dev)])
    expect(taps.filter((t) => t.status === 'fulfilled')).toHaveLength(1)
    expect(await message(ask(dev, { toDay: FRI }))).toBe('A-101 already has a permit for moving out, Thu, 31 Dec.')
    await ask(dev, { fromDay: FRI, toDay: FRI })
  })

  it('can be called off by the family, or by the office with a reason', async () => {
    const first = await ask(meera)
    await meera.api.security.cancelPermit({ permitId: first.id })
    expect(await message(pooja.api.security.decidePermit({ permitId: first.id, approve: true }))).toBe('This request was cancelled.')
    const second = await ask(meera)
    const { code } = await pooja.api.security.decidePermit({ permitId: second.id, approve: true })
    expect(await message(pooja.api.security.cancelPermit({ permitId: second.id }))).toContain('Say why')
    await pooja.api.security.cancelPermit({ permitId: second.id, note: 'The lift broke down' })
    expect((await inbox(meera))[0]).toEqual({ title: 'Moving out: not approved', body: 'The lift broke down' })
    // The message opens this permit, and the family can tell a yes that was taken back from one they gave up themselves.
    expect((await meera.api.me.notifications({})).items[0]!.link).toBe(`/permits?id=${second.id}`)
    const mine = (await meera.api.security.permits({ only: 'all' })).items
    expect(Object.fromEntries(mine.map((p) => [p.id, p.cancelledBy]))).toEqual({ [first.id]: 'family', [second.id]: 'office' })
    expect(await message(meera.api.security.cancelPermit({ permitId: second.id }))).toBe('This permit is already closed.')
    w.later(DAY)
    expect((await suresh.api.gate.checkCode({ code: code! })).problem).toBe('This permit has been called off.')
  })

  it('cannot be approved after its days have gone by', async () => {
    const { id } = await ask(meera)
    w.later(2 * DAY)
    expect(await message(pooja.api.security.decidePermit({ permitId: id, approve: true }))).toBe('Those days have passed. Ask the family to choose new ones.')
    expect((await pooja.api.security.permits({})).items).toHaveLength(0)
    expect((await pooja.api.security.permits({ only: 'all' })).items[0]).toMatchObject({ over: true, canDecide: false })
  })

  it('lets the office ask for a flat that phoned', async () => {
    const { id } = await ask(pooja, { unitId: soc.units[2]!.id, kind: 'move_in' })
    expect((await admin.api.security.permits({})).items[0]).toMatchObject({ id, unit: 'A-201', askedBy: 'Pooja', kind: 'move_in' })
    expect(await message(ask(pooja, { unitId: 'unt_nowhere' }))).toBe('We could not find that flat.')
  })

  it('shows guards what they need and no phone number', async () => {
    const { id } = await ask(meera, { kind: 'renovation', contractor: 'Sharma and sons', contractorPhone: '9811300001', detail: 'New tiles', workers: 4 })
    await pooja.api.security.decidePermit({ permitId: id, approve: true })
    w.later(DAY)
    expect(await suresh.api.security.todayPermits()).toMatchObject([{ contractor: 'Sharma and sons', contractorPhone: '98xxxxxx01', workers: 4, code: null, duesPaise: null }])
    expect((await meera.api.security.permits({})).items[0]!.contractorPhone).toBe('9811300001')
    expect((await pooja.api.security.permits({})).items[0]!.contractorPhone).toBe('9811300001')
  })

  it('keeps the last family’s movers from the next one, but not their own', async () => {
    const flat = soc.units[0]!.id
    await ask(meera)
    w.later(2 * DAY)
    await w.db.update(schema.residents).set({ status: 'moved_out' }).where(eq(schema.residents.userId, meera.userId))
    // Kavya is approved today and moves in on Sunday. She asks for the lift before her first day here.
    const kavya = await w.person('resident', soc.id, { name: 'Kavya', unitIds: [flat], relation: 'tenant' })
    await w.db.update(schema.residents).set({ movedInOn: '2027-01-03' }).where(eq(schema.residents.userId, kavya.userId))
    await ask(kavya, { kind: 'goods_out', fromDay: FRI, toDay: FRI, detail: 'Broken cupboard' })
    await ask(kavya, { kind: 'move_in', fromDay: '2027-01-03', toDay: '2027-01-03' })
    expect((await kavya.api.security.permits({ only: 'all' })).items.map((p) => p.kind).sort()).toEqual(['goods_out', 'move_in'])
    expect(await message(meera.api.security.permits({ only: 'all' }))).toBe('The office has to confirm your flat first.')
    // An owner who has let the flat still hears about work on it, for as long as it has been theirs.
    const owner = await w.person('resident', soc.id, { name: 'Dr Rao', unitIds: [flat] })
    const own = (createdAt: Date) => w.db.update(schema.residents).set({ livesHere: false, createdAt }).where(eq(schema.residents.userId, owner.userId))
    await own(new Date(w.clock.getTime() - 30 * DAY))
    expect((await owner.api.security.permits({ only: 'all' })).items).toHaveLength(3)
    await own(w.clock)
    expect((await owner.api.security.permits({ only: 'all' })).items.map((p) => p.kind).sort()).toEqual(['goods_out', 'move_in'])
  })
})

describe('who may do what', () => {
  const NO = ['Your role does not allow this.']

  it('keeps rounds for guards and their review for supervisors', async () => {
    for (const p of [anil, admin, pooja, meera]) {
      const s = p.api.security
      expect(await refusals(s.startPatrol(), s.myPatrol(), s.scan({ code: 'CP-X' }), s.endPatrol())).toEqual(NO)
    }
    for (const p of [suresh, pooja, meera]) {
      const s = p.api.security
      expect(await refusals(s.patrols({}), s.saveCheckpoint({ name: 'Lobby' }))).toEqual(NO)
    }
    expect(await refusals(meera.api.security.checkpoints(), pooja.api.security.checkpoints())).toEqual(NO)
  })
  it('keeps the log book and incidents from residents', async () => {
    const s = meera.api.security
    expect(await refusals(s.log({}), s.addLog({ kind: 'note', note: 'Hello' }), s.ackHandover({ entryId: 'log_x' }), s.incidents({}), s.report({ kind: 'other', title: 'Noise' }), s.closeIncident({ incidentId: 'inc_x', resolution: 'Done' }), s.todayPermits(), s.finishPermit({ permitId: 'prm_x' }), s.decidePermit({ permitId: 'prm_x', approve: true }))).toEqual(NO)
    const ramesh = await w.person('technician', soc.id)
    expect(await refusals(ramesh.api.security.log({}), ramesh.api.security.todayPermits(), pooja.api.security.addLog({ kind: 'note', note: 'Hello' }))).toEqual(NO)
    expect((await ramesh.api.security.permits({ only: 'all' })).items).toHaveLength(0)
  })
  it('keeps permits from guards, supervisors and other flats', async () => {
    const { id } = await meera.api.security.askPermit({ unitId: soc.units[0]!.id, kind: 'move_out', fromDay: THU, toDay: THU })
    const ask = { unitId: soc.units[0]!.id, kind: 'move_out' as const, fromDay: FRI, toDay: FRI }
    for (const p of [suresh, anil]) expect(await refusals(p.api.security.askPermit(ask), p.api.security.decidePermit({ permitId: id, approve: true }), p.api.security.cancelPermit({ permitId: id }))).toEqual(NO)
    expect(await message(arun.api.security.askPermit(ask))).toBe('We could not find that flat.')
    expect(await message(arun.api.security.cancelPermit({ permitId: id }))).toBe('We could not find that permit.')
    expect((await arun.api.security.permits({ only: 'all' })).items).toHaveLength(0)
    const newcomer = await w.person('resident', soc.id, { unitIds: [soc.units[0]!.id], status: 'pending' })
    for (const call of [() => newcomer.api.security.permits({ only: 'all' }), () => newcomer.api.security.askPermit(ask)]) expect(await message(call())).toBe('The office has to confirm your flat first.')
  })
  it('keeps one society out of another', async () => {
    const other = await w.society('NEE')
    const [guard, boss, desk] = [await w.person('guard', other.id), await w.person('supervisor', other.id), await w.person('helpdesk', other.id)]
    const { id: pointId, code } = await anil.api.security.saveCheckpoint({ name: 'Lobby' })
    await boss.api.security.saveCheckpoint({ name: 'Lobby' })
    await suresh.api.security.startPatrol()
    await guard.api.security.startPatrol()
    expect(await message(guard.api.security.scan({ code }))).toContain('not one of our checkpoints')
    expect(await message(boss.api.security.saveCheckpoint({ id: pointId, name: 'Mine now' }))).toBe('We could not find that checkpoint.')
    expect((await boss.api.security.patrols({})).items.map((p) => p.guardId)).toEqual([guard.userId])

    const { id: entryId } = await suresh.api.security.addLog({ kind: 'handover', note: 'Lift 2 is stuck' })
    const { id: incidentId } = await suresh.api.security.report({ kind: 'theft', title: 'Scooter missing' })
    const { id: permitId } = await meera.api.security.askPermit({ unitId: soc.units[0]!.id, kind: 'move_out', fromDay: THU, toDay: THU })
    expect(await message(guard.api.security.ackHandover({ entryId }))).toBe('We could not find that handover note.')
    expect(await message(boss.api.security.closeIncident({ incidentId, resolution: 'Not ours' }))).toBe('We could not find that incident.')
    expect(await refusals(desk.api.security.decidePermit({ permitId, approve: true }), desk.api.security.cancelPermit({ permitId, note: 'Not ours' }), guard.api.security.finishPermit({ permitId }))).toEqual(['We could not find that permit.'])
    expect(await message(desk.api.security.askPermit({ unitId: soc.units[0]!.id, kind: 'move_in', fromDay: THU, toDay: THU }))).toBe('We could not find that flat.')
    expect(await guard.api.security.log({})).toMatchObject({ items: [], unread: [], keysOut: [] })
    expect((await boss.api.security.incidents({ status: 'all' })).items).toHaveLength(0)
    expect((await desk.api.security.permits({ only: 'all' })).items).toHaveLength(0)
  })
  it('lets head office look in, one society at a time', async () => {
    const hq = await w.person('hq', null)
    expect(await message(hq.api.security.patrols({}))).toBe('Choose a society first.')
    await suresh.api.security.report({ kind: 'fire', title: 'Smoke in the DG room', severity: 'high' })
    const inside = await w.as(hq.token, soc.id)
    expect((await inside.security.incidents({})).items).toHaveLength(1)
    expect((await inside.security.permits({})).items).toHaveLength(0)
    w.later(HOUR)
    expect((await inside.security.log({})).items).toHaveLength(0)
  })
})
