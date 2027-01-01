import { beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { newId } from '@shared/ids'
import { defaultSettings, type SocietySettings } from '@shared/settings'
import { DAY, HOUR, MINUTE } from '@shared/time'
import { schema } from '../db/client'
import { message, World } from '../test/harness'
import { settingChanges } from './society'
import { writeStory } from './tickets.testkit'

type Soc = Awaited<ReturnType<World['society']>>
type Person = Awaited<ReturnType<World['person']>>
type Row<T extends { $inferInsert: unknown }> = Partial<T['$inferInsert']>

let w: World
let soc: Soc
let admin: Person
let number = 0

beforeEach(async () => {
  w = await World.create()
  soc = await w.society()
  admin = await w.person('admin', soc.id, { name: 'Farah' })
  w.events.length = 0
})

const ago = (ms: number) => new Date(w.clock.getTime() - ms)
const flat = (i: number, s = soc) => s.units[i]!.id

async function ticket(over: Row<typeof schema.tickets> = {}) {
  const id = newId('tkt')
  const createdAt = over.createdAt ?? ago(HOUR)
  const row = { id, societyId: soc.id, number: ++number, unitId: flat(0), category: 'plumbing', sub: 'leak', title: 'Leaking tap', raisedBy: admin.userId, respondBy: createdAt, resolveBy: new Date(w.clock.getTime() + 3 * DAY), closeCode: '1234', createdAt, updatedAt: createdAt, ...over }
  await w.db.insert(schema.tickets).values(row)
  await writeStory(w.db, row, w.clock)
  return id
}
const fixed = (resolvedAt: Date, over: Row<typeof schema.tickets> = {}) => ticket({ status: 'closed', createdAt: new Date(resolvedAt.getTime() - DAY), resolveBy: new Date(resolvedAt.getTime() + HOUR), resolvedAt, closedAt: resolvedAt, visits: 1, ...over })

async function visit(over: Row<typeof schema.visits> = {}) {
  const id = newId('vis')
  await w.db.insert(schema.visits).values({ id, societyId: soc.id, unitId: flat(0), kind: 'guest', name: 'Rohit', status: 'waiting', createdAt: ago(5 * MINUTE), askedAt: ago(5 * MINUTE), ...over })
  return id
}
async function bill(period: string, dueOn: string, over: Row<typeof schema.invoices> = {}) {
  const id = newId('inv')
  await w.db.insert(schema.invoices).values({ id, societyId: soc.id, unitId: flat(0), number: id, period, title: period, issuedOn: `${period}-01`, dueOn, lines: [], subtotalPaise: 1000_00, totalPaise: 1000_00, ...over })
  return id
}
async function pay(invoiceId: string, paidOn: string, amountPaise: number, over: Row<typeof schema.payments> = {}) {
  const id = newId('pay')
  await w.db.insert(schema.payments).values({ id, societyId: soc.id, unitId: flat(0), amountPaise, method: 'upi', status: 'confirmed', paidOn, createdAt: ago(HOUR), ...over })
  await w.db.insert(schema.allocations).values({ id: newId('alo'), paymentId: id, invoiceId, amountPaise })
}
const pulse = async (quarter: string, scores: number[]) => {
  for (const score of scores) await w.db.insert(schema.pulses).values({ id: newId('pul'), societyId: soc.id, userId: (await w.person('resident', soc.id)).userId, quarter, score })
}

describe('the dashboard', () => {
  it('counts complaints that are open, late, due today, on hold and nobody’s', async () => {
    await ticket()
    await ticket({ status: 'assigned', resolveBy: ago(HOUR) })
    await ticket({ status: 'accepted', resolveBy: new Date(w.clock.getTime() + 2 * HOUR) })
    // Past its deadline on paper, but it has two hours on hold to its credit.
    await ticket({ status: 'accepted', resolveBy: ago(HOUR), heldMs: 2 * HOUR })
    // Waiting for a part: the clock stands still.
    await ticket({ status: 'on_hold', resolveBy: ago(HOUR), heldAt: ago(2 * HOUR) })
    await ticket({ priority: 'emergency', status: 'in_progress', resolveBy: ago(MINUTE) })
    await ticket({ status: 'cancelled', resolveBy: ago(HOUR) })
    const { complaints } = await admin.api.society.overview()
    expect(complaints).toMatchObject({ open: 6, late: 2, dueToday: 2, unassigned: 1, emergencies: 1, lateLastWeek: 0, onTimePct: null, firstVisitPct: null })
  })

  it('takes on-time and first-visit shares over the last thirty days, with the thirty before beside them', async () => {
    await fixed(ago(DAY))
    await fixed(ago(2 * DAY), { resolveBy: ago(3 * DAY) })
    await fixed(ago(3 * DAY), { resolveBy: ago(4 * DAY), heldMs: 2 * DAY, visits: 2 })
    await fixed(ago(4 * DAY), { reopens: 1, status: 'resolved' })
    await fixed(ago(45 * DAY))
    await fixed(ago(50 * DAY), { resolveBy: ago(51 * DAY) })
    await fixed(ago(70 * DAY), { resolveBy: ago(71 * DAY) })
    const { complaints } = await admin.api.society.overview()
    expect(complaints).toMatchObject({ fixed: 4, onTimePct: 75, firstVisitPct: 50, before: { fixed: 2, onTimePct: 50, firstVisitPct: 100 } })
  })

  it('remembers how many were open and late a week and a month ago', async () => {
    // Late for ten days and still open.
    await ticket({ createdAt: ago(12 * DAY), resolveBy: ago(10 * DAY), status: 'assigned' })
    // Late a week ago, fixed since.
    await fixed(ago(2 * DAY), { createdAt: ago(20 * DAY), resolveBy: ago(15 * DAY) })
    // Late a month ago, fixed since.
    await fixed(ago(20 * DAY), { createdAt: ago(40 * DAY), resolveBy: ago(35 * DAY) })
    // Open a month ago but not late then, and called off later.
    await ticket({ createdAt: ago(31 * DAY), resolveBy: ago(25 * DAY), status: 'cancelled', updatedAt: ago(26 * DAY) })
    // Late only since yesterday.
    await ticket({ createdAt: ago(3 * DAY), resolveBy: ago(DAY), status: 'assigned' })
    const { complaints } = await admin.api.society.overview()
    expect(complaints).toMatchObject({ open: 2, late: 2, lateLastWeek: 2, before: { open: 2, late: 1 } })
  })

  it('shows money only to roles that may see bills', async () => {
    const paid = await bill('2026-12', '2026-12-11', { paidPaise: 1000_00, status: 'paid' })
    await pay(paid, '2026-12-09', 1000_00)
    await bill('2026-12', '2026-12-11', { unitId: flat(1), latePaise: 10_00 })
    await bill('2026-12', '2026-12-11', { unitId: flat(2), status: 'void' })
    await w.db.insert(schema.payments).values({ id: newId('pay'), societyId: soc.id, unitId: flat(1), amountPaise: 1010_00, method: 'upi', status: 'submitted', paidOn: '2026-12-30' })
    const { money } = await admin.api.society.overview()
    expect(money).toMatchObject({ month: '2026-12', billedPaise: 2000_00, billedPaidPaise: 1000_00, collectionPct: 50, collectedPaise: 1000_00, overduePaise: 1010_00, flatsOverdue: 1, toCheck: 1 })
    for (const role of ['supervisor', 'helpdesk'] as const) expect((await (await w.person(role, soc.id)).api.society.overview()).money).toBeNull()
    expect((await (await w.person('accountant', soc.id)).api.society.overview()).money).toMatchObject({ collectionPct: 50 })
    const committee = await w.person('resident', soc.id, { committee: true, unitIds: [flat(3)] })
    expect((await committee.api.society.overview()).money).toMatchObject({ collectionPct: 50 })
  })

  it('compares this month’s bills with last month’s as they stood on the same day', async () => {
    w.clock = new Date('2026-12-12T05:00:00Z')
    const early = await bill('2026-11', '2026-11-11', { paidPaise: 1000_00, status: 'paid' })
    await pay(early, '2026-11-08', 1000_00)
    const late = await bill('2026-11', '2026-11-11', { unitId: flat(1), paidPaise: 1000_00, status: 'paid' })
    await pay(late, '2026-11-28', 1000_00)
    await bill('2026-12', '2026-12-11')
    const part = await bill('2026-12', '2026-12-11', { unitId: flat(1), paidPaise: 250_00, status: 'part_paid' })
    await pay(part, '2026-12-10', 250_00, { unitId: flat(1) })
    const { money } = await admin.api.society.overview()
    // By 12 November only the first of the two had paid.
    expect(money).toMatchObject({ collectionPct: 13, before: { collectionPct: 50, collectedPaise: 1000_00 } })
  })

  it('works out what was overdue a month ago from what was paid since', async () => {
    // Overdue for 60 days, so half of today's interest was there 30 days ago. Nobody has written it down yet.
    await bill('2026-10', '2026-10-31')
    // Overdue then, with ₹8 of interest. Cleared last week, when it was ₹13.
    const cleared = await bill('2026-10', '2026-10-31', { unitId: flat(1), totalPaise: 500_00, latePaise: 13_00, paidPaise: 513_00, status: 'paid' })
    await pay(cleared, '2026-12-23', 513_00)
    // Not overdue until this month.
    await bill('2026-12', '2026-12-11')
    const { money } = await admin.api.society.overview()
    expect(money).toMatchObject({ overduePaise: 1030_00 + 1010_00, flatsOverdue: 1, before: { overduePaise: 1015_00 + 508_00 } })
  })

  it('counts the staff who should be here by now, and those who are', async () => {
    const book = (p: Person, status: (typeof schema.attendance.$inferInsert)['status'], over: Row<typeof schema.attendance> = {}) => w.db.insert(schema.attendance).values({ id: newId('att'), societyId: soc.id, userId: p.userId, day: '2026-12-30', status, ...over })
    const plan = (p: Person, shift: 'A' | 'B' | 'C' | 'G' | 'OFF', day = '2026-12-30') => w.db.insert(schema.roster).values({ id: newId('ros'), societyId: soc.id, userId: p.userId, day, shift })
    const [here, late, away, evening, off, leave] = await Promise.all(Array.from({ length: 6 }, () => w.person('guard', soc.id)))
    await plan(here!, 'A')
    await book(here!, 'present', { inAt: ago(4 * HOUR) })
    await book(late!, 'late', { inAt: ago(HOUR) })
    await plan(away!, 'A')
    await plan(evening!, 'B')
    await plan(off!, 'OFF')
    await book(leave!, 'leave')
    await w.db.update(schema.memberships).set({ createdAt: ago(30 * DAY) }).where(eq(schema.memberships.societyId, soc.id))
    // Nobody waits for the one who was added this morning, here as on the team page.
    const fresh = await w.person('guard', soc.id)
    await w.db.update(schema.memberships).set({ createdAt: ago(HOUR) }).where(eq(schema.memberships.id, fresh.membershipId))
    // The admin keeps office hours too and has not come in. The evening shift is not missing anybody yet.
    expect((await admin.api.society.overview()).staff).toEqual({ expected: 4, present: 2, onDuty: 2, onLeave: 1 })
    expect((await admin.api.team.attendance({})).totals).toMatchObject({ onDuty: 2, missing: 2, expected: 2 })
    // At one in the morning the people at work are last night's.
    w.clock = new Date('2026-12-30T19:30:00Z')
    await w.db.insert(schema.memberships).values({ id: newId('mem'), userId: evening!.userId, orgId: w.orgId, societyId: soc.id, role: 'supervisor' })
    const night = await w.person('guard', soc.id)
    await plan(night, 'C')
    await book(night, 'present', { inAt: ago(3 * HOUR) })
    expect((await admin.api.society.overview()).staff.onDuty).toBe(1)
  })

  it('counts who is inside, what is due and who is waiting', async () => {
    await visit({ status: 'inside', enteredAt: ago(HOUR) })
    await visit({ status: 'inside', kind: 'child_exit', enteredAt: ago(HOUR) })
    await visit({ ringUntil: new Date(w.clock.getTime() + 30_000), rings: 1 })
    await visit({ ringUntil: ago(MINUTE), rings: 1 })
    await w.db.insert(schema.parcels).values({ id: newId('par'), societyId: soc.id, unitId: flat(0), courier: 'DTDC', code: '1111' })
    for (const [dueOn, status] of [['2026-12-30', 'due'], ['2026-12-28', 'in_progress'], ['2026-12-27', 'done'], ['2027-01-04', 'due']] as const) await w.db.insert(schema.workOrders).values({ id: newId('wo'), societyId: soc.id, title: 'Pump check', dueOn, status, checklist: [] })
    for (const [title, expiresOn] of [['Fire NOC', '2026-12-20'], ['Lift licence', '2027-01-09'], ['Pool licence', '2027-06-01']] as const) await w.db.insert(schema.compliances).values({ id: newId('cmp'), societyId: soc.id, title, expiresOn })
    await w.person('resident', soc.id, { unitIds: [flat(1)], status: 'pending' })
    const o = await admin.api.society.overview()
    expect(o.gate).toMatchObject({ inside: 1, ringing: 1, parcelsHeld: 1 })
    expect(o.upkeep).toEqual({ today: 1, overdue: 1 })
    expect(o.licences.map((l) => [l.title, l.daysLeft])).toEqual([['Fire NOC', -10], ['Lift licence', 10]])
    expect(o.requests).toBe(1)
  })

  it('counts what waits for a yes or a no, and only for those who can give it', async () => {
    const day = '2027-01-10'
    const starts = new Date(w.clock.getTime() + DAY)
    const people = { guard: await w.person('guard', soc.id), supervisor: await w.person('supervisor', soc.id), helpdesk: await w.person('helpdesk', soc.id), resident: await w.person('resident', soc.id, { unitIds: [flat(0)] }), committee: await w.person('resident', soc.id, { committee: true, unitIds: [flat(1)] }) }
    const gone = await w.person('technician', soc.id)
    await w.db.update(schema.memberships).set({ status: 'suspended' }).where(eq(schema.memberships.id, gone.membershipId))
    for (const [amountPaise, status] of [[1000_00, 'pending'], [500_00, 'pending'], [9000_00, 'approved']] as const) await w.db.insert(schema.expenses).values({ id: newId('exp'), societyId: soc.id, category: 'repairs', title: 'Pump', amountPaise, on: '2026-12-29', status, createdBy: people.supervisor.userId })
    for (const [who, status] of [[people.guard, 'pending'], [people.guard, 'approved'], [people.supervisor, 'pending'], [admin, 'pending'], [gone, 'pending']] as const) await w.db.insert(schema.leaves).values({ id: newId('lea'), societyId: soc.id, userId: who.userId, fromDay: day, toDay: day, reason: 'A wedding', status })
    // Somebody with two roles here has still asked once.
    await w.hat(people.guard, 'technician', soc.id)
    const amenityId = newId('ame')
    await w.db.insert(schema.amenities).values({ id: amenityId, societyId: soc.id, name: 'Hall', kind: 'hall' })
    for (const [startsAt, status] of [[starts, 'pending'], [starts, 'confirmed'], [ago(HOUR), 'pending']] as const) await w.db.insert(schema.bookings).values({ id: newId('bkg'), societyId: soc.id, amenityId, unitId: flat(0), userId: people.resident.userId, startsAt, endsAt: new Date(startsAt.getTime() + HOUR), status })

    const decide = async (p: Person) => (await p.api.society.overview()).decide
    expect(await decide(admin)).toEqual({ spending: { count: 2, paise: 1500_00 }, leave: 2, bookings: 1 })
    expect(await decide(people.supervisor)).toEqual({ spending: { count: 0, paise: 0 }, leave: 1, bookings: 0 })
    expect(await decide(people.helpdesk)).toEqual({ spending: { count: 0, paise: 0 }, leave: 0, bookings: 1 })
    expect(await decide(people.committee)).toEqual({ spending: { count: 2, paise: 1500_00 }, leave: 0, bookings: 0 })
    // The page each of them is led to says the same.
    for (const p of [admin, people.supervisor]) expect((await p.api.team.leaves({})).items.filter((l) => l.canDecide)).toHaveLength((await decide(p)).leave)
  })

  it('counts how often flats answered their gate, and how often guards decided for them', async () => {
    const rang = { rings: 1, createdAt: ago(3 * DAY) }
    await visit({ ...rang, status: 'left', decidedVia: 'app' })
    await visit({ ...rang, status: 'left', decidedVia: 'call' })
    await visit({ ...rang, status: 'left', decidedVia: 'override', overrideReason: 'Known rider' })
    await visit({ ...rang, status: 'no_reply' })
    await visit({ ...rang, status: 'cancelled' })
    await visit({ rings: 0, createdAt: ago(3 * DAY), status: 'left', decidedVia: 'pass' })
    await visit({ rings: 1, createdAt: ago(40 * DAY), status: 'left', decidedVia: 'app' })
    expect((await admin.api.society.overview()).gate).toMatchObject({ answeredPct: 50, overrides: 1, before: { answeredPct: 100, overrides: 0 } })
    // Allowed in and then gone: the flat had answered. A child a guard let out is no visitor he let in.
    await visit({ ...rang, status: 'cancelled', decidedVia: 'app', decidedAt: ago(3 * DAY) })
    await visit({ ...rang, rings: 0, status: 'left', kind: 'child_exit', decidedVia: 'override', overrideReason: 'Goes to school at this hour' })
    expect((await admin.api.society.overview()).gate).toMatchObject({ answeredPct: 60, overrides: 1 })
  })

  it('waits for five answers before a new quarter replaces the last one', async () => {
    await pulse('2026-Q3', [10, 9, 9, 3])
    await pulse('2026-Q2', [10, 6])
    await pulse('2026-Q4', [2, 2])
    expect((await admin.api.society.overview()).nps).toEqual({ score: 50, answers: 4, quarter: '2026-Q3', before: 0 })
    await pulse('2026-Q4', [9, 9, 10])
    expect((await admin.api.society.overview()).nps).toEqual({ score: 20, answers: 5, quarter: '2026-Q4', before: 50 })
  })

  it('counts nothing from another society', async () => {
    const other = await w.society('NEE')
    await ticket({ societyId: other.id, unitId: flat(0, other), resolveBy: ago(HOUR) })
    await visit({ societyId: other.id, unitId: flat(0, other), status: 'inside' })
    await bill('2026-12', '2026-12-11', { societyId: other.id, unitId: flat(0, other) })
    const o = await admin.api.society.overview()
    expect(o.complaints).toMatchObject({ open: 0, late: 0 })
    expect(o.gate.inside).toBe(0)
    expect(o.money).toMatchObject({ billedPaise: 0, collectionPct: null })
  })

  it('is not for guards, crew or residents outside the committee', async () => {
    for (const role of ['guard', 'technician', 'resident'] as const) {
      const p = await w.person(role, soc.id)
      expect(await message(p.api.society.overview())).toBe('Your role does not allow this.')
      expect(await message(p.api.society.facade({ lens: 'complaints' }))).toBe('Your role does not allow this.')
      expect(await message(p.api.society.feed())).toBe('Your role does not allow this.')
    }
    expect(await message((await w.as(null)).society.overview())).toBe('Please sign in again.')
  })
})

describe('the building picture', () => {
  const levels = async (lens: 'complaints' | 'dues' | 'occupancy' | 'visitors') => {
    const f = await admin.api.society.facade({ lens })
    return f.towers[0]!.flats.map((u) => [u.label, u.level, u.reason])
  }

  it('grades complaints from none to emergency, and keeps shared areas apart', async () => {
    await ticket({ unitId: flat(1) })
    await ticket({ unitId: flat(2) })
    await ticket({ unitId: flat(2) })
    await ticket({ unitId: flat(3), resolveBy: ago(HOUR) })
    await ticket({ unitId: flat(4), priority: 'emergency' })
    await ticket({ unitId: flat(4) })
    await ticket({ unitId: flat(5), status: 'closed', resolvedAt: ago(HOUR) })
    await ticket({ unitId: null, place: 'Lift 1', resolveBy: ago(HOUR) })
    const f = await admin.api.society.facade({ lens: 'complaints' })
    expect(f.towers[0]!.flats.map((u) => [u.label, u.level, u.reason])).toEqual([
      ['A-101', 0, 'No open complaints'],
      ['A-102', 1, '1 open complaint'],
      ['A-201', 2, '2 open complaints'],
      ['A-202', 3, '1 complaint past its deadline'],
      ['A-301', 4, 'Emergency open, and 1 more'],
      ['A-302', 0, 'No open complaints'],
    ])
    expect(f.common).toEqual({ level: 3, reason: '1 complaint past its deadline' })
    expect(f.legend.map((l) => l.flats)).toEqual([2, 1, 1, 1, 1])
    expect(f.towers[0]).toMatchObject({ name: 'A', floors: 3, perFloor: 2 })
  })

  it('grades dues by how old the oldest unpaid bill is', async () => {
    await bill('2026-12', '2026-12-11', { unitId: flat(0), paidPaise: 1000_00, status: 'paid' })
    await bill('2027-01', '2027-01-11', { unitId: flat(1), totalPaise: 4250_00 })
    await bill('2026-12', '2026-12-10', { unitId: flat(2), latePaise: 10_00 })
    await bill('2026-11', '2026-11-10', { unitId: flat(3) })
    await bill('2026-12', '2027-01-05', { unitId: flat(3) })
    const part = await bill('2026-10', '2026-10-10', { unitId: flat(4), paidPaise: 400_00, status: 'part_paid' })
    await pay(part, '2026-10-05', 400_00, { unitId: flat(4) })
    // With interest up to today, as the flats themselves see it.
    expect(await levels('dues')).toEqual([
      ['A-101', 0, 'Nothing to pay'],
      ['A-102', 1, '₹4,250 due by 11 Jan 2027'],
      ['A-201', 2, '₹1,010 overdue since 10 Dec'],
      ['A-202', 3, '₹1,025 overdue since 10 Nov'],
      ['A-301', 4, '₹624 overdue since 10 Oct'],
      ['A-302', 0, 'Nothing to pay'],
    ])
  })

  it('shows who lives where, and how many came today', async () => {
    await w.db.update(schema.units).set({ occupancy: 'vacant' }).where(eq(schema.units.id, flat(0)))
    await w.db.update(schema.units).set({ occupancy: 'tenant' }).where(eq(schema.units.id, flat(1)))
    expect((await levels('occupancy')).slice(0, 3)).toEqual([['A-101', 0, 'Vacant'], ['A-102', 2, 'Rented'], ['A-201', 4, 'Owner lives here']])
    const f = await admin.api.society.facade({ lens: 'occupancy' })
    expect(f.legend).toEqual([{ level: 0, label: 'Vacant', flats: 1 }, { level: 2, label: 'Rented', flats: 1 }, { level: 4, label: 'Owner lives here', flats: 4 }])

    const midnight = new Date('2026-12-29T18:30:00Z')
    const after = new Date(midnight.getTime() + 2 * MINUTE)
    // Rang just before midnight, came in just after.
    await visit({ createdAt: new Date(midnight.getTime() - MINUTE), enteredAt: after, status: 'inside' })
    await visit({ createdAt: ago(DAY), enteredAt: ago(DAY), status: 'left' })
    await visit({ enteredAt: ago(MINUTE), kind: 'child_exit', status: 'inside' })
    for (let i = 0; i < 6; i++) await visit({ unitId: flat(1), enteredAt: ago(HOUR), createdAt: ago(HOUR), status: 'left' })
    expect((await levels('visitors')).slice(0, 3)).toEqual([['A-101', 1, '1 visitor today'], ['A-102', 4, '6 visitors today'], ['A-201', 0, 'No visitors today']])
  })

  it('keeps dues from those who may not see bills, and visitors from those who may not read the gate log', async () => {
    const supervisor = await w.person('supervisor', soc.id)
    expect(await message(supervisor.api.society.facade({ lens: 'dues' }))).toBe('Your role does not allow this.')
    expect((await supervisor.api.society.facade({ lens: 'visitors' })).lenses).toEqual(['complaints', 'occupancy', 'visitors'])
    const committee = await w.person('resident', soc.id, { committee: true, unitIds: [flat(0)] })
    expect(await message(committee.api.society.facade({ lens: 'visitors' }))).toBe('Your role does not allow this.')
    expect((await committee.api.society.facade({ lens: 'dues' })).lenses).toEqual(['complaints', 'dues', 'occupancy'])
  })

  it('paints only this society', async () => {
    const other = await w.society('NEE')
    await ticket({ societyId: other.id, unitId: flat(0, other) })
    const f = await admin.api.society.facade({ lens: 'complaints' })
    expect(f.towers).toHaveLength(1)
    expect(f.towers[0]!.flats.every((u) => u.level === 0)).toBe(true)
  })
})

describe('what just happened', () => {
  const event = (ticketId: string, kind: (typeof schema.ticketEvents.$inferInsert)['kind'], over: Row<typeof schema.ticketEvents> = {}) =>
    w.db.insert(schema.ticketEvents).values({ id: newId('evt'), ticketId, kind, actorId: admin.userId, actorRole: 'admin', createdAt: ago(MINUTE), ...over })
  const say = async (who = admin) => (await who.api.society.feed()).items.map((i) => i.text)

  it('tells every part of the day in sentences, newest first', async () => {
    const meera = await w.person('resident', soc.id, { name: 'Meera', unitIds: [flat(0)] })
    const guard = await w.person('guard', soc.id, { name: 'Suresh' })
    const id = await ticket({ number: 142 })
    await event(id, 'created', { actorId: meera.userId, actorRole: 'resident', createdAt: ago(60 * MINUTE) })
    await event(id, 'assigned', { data: { to: 'Ramesh' }, createdAt: ago(55 * MINUTE) })
    const passId = newId('pas')
    await w.db.insert(schema.passes).values({ id: passId, societyId: soc.id, unitId: flat(0), createdBy: meera.userId, kind: 'guest', name: 'Rohit', code: '123456', validFrom: ago(DAY), validTo: ago(-DAY) })
    await visit({ name: 'Kabir', unitId: flat(1), rings: 1, askedAt: ago(52 * MINUTE), ringUntil: ago(51 * MINUTE) })
    await visit({ status: 'inside', enteredAt: ago(50 * MINUTE), decidedVia: 'pass', passId })
    await visit({ name: 'Amazon', company: 'Amazon', kind: 'delivery', status: 'leave_at_gate', decidedAt: ago(45 * MINUTE), decidedVia: 'app' })
    await visit({ name: 'Ravi', company: 'Swiggy', status: 'inside', enteredAt: ago(40 * MINUTE), decidedVia: 'override', decidedBy: guard.userId, overrideReason: 'known rider.' })
    await w.db.insert(schema.payments).values({ id: newId('pay'), societyId: soc.id, unitId: flat(0), amountPaise: 12_480_00, method: 'upi', status: 'confirmed', paidOn: '2026-12-30', createdAt: ago(DAY), decidedAt: ago(35 * MINUTE) })
    await w.db.insert(schema.parcels).values({ id: newId('par'), societyId: soc.id, unitId: flat(1), courier: 'Blue Dart', pieces: 2, code: '1111', receivedAt: ago(30 * MINUTE) })
    await w.db.insert(schema.sosAlerts).values({ id: newId('sos'), societyId: soc.id, unitId: flat(0), place: 'A-101', userId: meera.userId, kind: 'lift', status: 'acknowledged', ackBy: guard.userId, ackAt: ago(25 * MINUTE), createdAt: ago(26 * MINUTE) })
    await w.db.insert(schema.notices).values({ id: newId('ntc'), orgId: w.orgId, societyId: null, kind: 'general', title: 'Ready for the new year?', body: 'x', createdBy: admin.userId, createdAt: ago(20 * MINUTE) })
    await w.db.insert(schema.notices).values({ id: newId('ntc'), orgId: w.orgId, societyId: soc.id, kind: 'maintenance', title: 'Water off on Sunday', body: 'x', createdBy: admin.userId, createdAt: ago(15 * MINUTE) })
    expect(await say()).toEqual([
      'Farah posted a notice: Water off on Sunday.',
      'Head office posted a notice: Ready for the new year?',
      'Suresh is answering the SOS from Meera at A-101.',
      '2 Blue Dart parcels for A-102 are at the gate.',
      'A-101 paid ₹12,480 by UPI.',
      'Suresh let Ravi from Swiggy in to A-101 without an answer: known rider.',
      'Amazon is leaving a delivery for A-101 at the gate.',
      'Rohit came in for A-101 with a pass.',
      'Nobody at A-102 has answered for Kabir.',
      'Farah gave #142 at A-101 to Ramesh: Leaking tap.',
      'Meera raised #142 at A-101: Leaking tap.',
    ])
    const [first] = (await admin.api.society.feed()).items.filter((i) => i.kind === 'ticket')
    expect(first).toMatchObject({ link: `/complaints/${id}`, tone: 'plain' })
  })

  it('says it truly when a guard decided and when a child went out', async () => {
    const guard = await w.person('guard', soc.id, { name: 'Suresh' })
    const own = { decidedVia: 'override', decidedBy: guard.userId, overrideReason: 'Known to me' } as const
    const child = { kind: 'child_exit', name: 'Aarav' } as const
    await visit({ ...child, status: 'waiting', ringUntil: ago(-MINUTE), askedAt: ago(MINUTE) })
    await visit({ ...child, status: 'denied', decidedVia: 'app', decidedAt: ago(2 * MINUTE) })
    await visit({ ...child, status: 'left', decidedVia: 'app', enteredAt: ago(3 * MINUTE), leftAt: ago(MINUTE) })
    await visit({ ...child, ...own, status: 'inside', enteredAt: ago(4 * MINUTE) })
    // As it was written down when a guard's decision was one step and the gate another.
    await visit({ ...own, name: 'Ravi', company: 'Swiggy', status: 'approved', decidedAt: ago(5 * MINUTE) })
    await visit({ ...child, ...own, status: 'approved', decidedAt: ago(6 * MINUTE) })
    expect(await say()).toEqual([
      'Aarav is at Main gate for A-101.',
      'A-101 did not let Aarav go out.',
      'Aarav went out from A-101.',
      'Suresh let Aarav out of A-101 without an answer: Known to me.',
      'Suresh said yes to Ravi from Swiggy for A-101 without an answer: Known to me.',
      'Suresh said yes to Aarav for A-101 without an answer: Known to me.',
    ])
    const tones = (await admin.api.society.feed()).items.map((i) => i.tone)
    expect(tones).toEqual(['plain', 'plain', 'plain', 'bad', 'bad', 'bad'])
  })

  it('says how a complaint was closed, and tells each step from what was written down at the time', async () => {
    const id = await ticket({ number: 7, unitId: null, place: 'Lift 1' })
    await event(id, 'priority', { data: { from: 'normal', to: 'high' }, createdAt: ago(7 * MINUTE) })
    // Two stars at the time, though the complaint has been reopened since and carries no rating now.
    await event(id, 'rated', { data: { stars: 2 }, createdAt: ago(6 * MINUTE) })
    await event(id, 'closed', { actorId: null, actorRole: 'system', createdAt: ago(5 * MINUTE) })
    await event(id, 'closed', { data: { withCode: true }, createdAt: ago(4 * MINUTE) })
    await event(id, 'closed', { data: { byOffice: true }, createdAt: ago(3 * MINUTE) })
    await event(id, 'closed', { createdAt: ago(2 * MINUTE) })
    await event(id, 'held', { data: { reason: 'part' }, createdAt: ago(MINUTE) })
    expect(await say()).toEqual([
      'Farah put #7 at Lift 1 on hold: Waiting for a part.',
      'Farah confirmed that #7 at Lift 1 is fixed.',
      'Farah closed #7 at Lift 1 for the resident.',
      "Farah closed #7 at Lift 1 with the resident's code.",
      '#7 at Lift 1 closed on its own after no reply.',
      'Farah gave 2 stars for #7 at Lift 1.',
      'Farah changed #7 at Lift 1 to high priority.',
    ])
  })

  it('leaves out money, visitors, internal notes and neighbours’ names for those who may not know them', async () => {
    const meera = await w.person('resident', soc.id, { name: 'Meera', unitIds: [flat(0)] })
    const id = await ticket({ number: 9 })
    await event(id, 'created', { actorId: meera.userId, actorRole: 'resident' })
    await event(id, 'comment', { internal: true })
    await visit({ status: 'inside', enteredAt: ago(MINUTE) })
    await w.db.insert(schema.payments).values({ id: newId('pay'), societyId: soc.id, unitId: flat(0), amountPaise: 100_00, method: 'cash', status: 'confirmed', paidOn: '2026-12-30', createdAt: ago(MINUTE) })
    const kinds = async (p: Person) => [...new Set((await p.api.society.feed()).items.map((i) => i.kind))].sort()
    expect(await kinds(admin)).toEqual(['payment', 'ticket', 'visit'])
    expect(await kinds(await w.person('supervisor', soc.id))).toEqual(['ticket', 'visit'])
    expect(await kinds(await w.person('accountant', soc.id))).toEqual(['payment'])
    const committee = await w.person('resident', soc.id, { committee: true, unitIds: [flat(1)] })
    expect(await kinds(committee)).toEqual(['payment', 'ticket'])
    expect(await say(committee)).toContain('A resident raised #9 at A-101: Leaking tap.')
    expect((await say(committee)).join()).not.toContain('wrote about')
  })

  it('stops at forty and says there is more, and never tells another society’s news', async () => {
    const id = await ticket()
    for (let i = 1; i <= 40; i++) await event(id, 'comment', { createdAt: ago(i * MINUTE) })
    const other = await w.society('NEE')
    await visit({ societyId: other.id, unitId: flat(0, other), name: 'Stranger', status: 'inside', enteredAt: ago(1000) })
    const feed = await admin.api.society.feed()
    expect(feed.items).toHaveLength(40)
    expect(feed.more).toBe(false)
    await event(id, 'comment', { createdAt: ago(41 * MINUTE) })
    expect((await admin.api.society.feed()).more).toBe(true)
    await visit({ status: 'inside', enteredAt: ago(1000) })
    const again = await admin.api.society.feed()
    expect(again.items[0]!.text).toBe('Rohit came in for A-101.')
    expect(again.items).toHaveLength(40)
  })
})

describe('settings', () => {
  it('keeps what no screen shows: that the UPI account belongs to a merchant', async () => {
    const [row] = await w.db.select({ settings: schema.societies.settings }).from(schema.societies).where(eq(schema.societies.id, soc.id))
    await w.db.update(schema.societies).set({ settings: { ...row!.settings, billing: { ...row!.settings.billing, upiMerchant: true } } }).where(eq(schema.societies.id, soc.id))
    const { settings } = await admin.api.society.settings()
    const { upiMerchant: _, ...billing } = settings.billing
    await admin.api.society.saveSettings({ billing: { ...billing, dueDays: 12 } })
    expect((await admin.api.society.settings()).settings.billing).toMatchObject({ dueDays: 12, upiMerchant: true })
  })
  const read = async () => (await admin.api.society.settings()).settings
  const billing = async (over: Partial<SocietySettings['billing']>) => ({ billing: { ...(await read()).billing, ...over } })
  const lastAudit = async () => (await admin.api.society.audit({})).items[0]!

  it('saves one section, leaves the rest alone, and writes down what changed', async () => {
    const before = await read()
    const { changes } = await admin.api.society.saveSettings({ gate: { ...before.gate, ringSeconds: 45, gates: ['Main gate', 'Back gate'], phone: '0141-400 1234' } })
    expect(changes).toEqual([
      { label: 'ring time', from: '60 seconds', to: '45 seconds' },
      { label: 'gates', from: 'Main gate', to: 'Main gate, Back gate' },
      { label: 'gate phone', from: 'none', to: '01414001234' },
    ])
    expect(await read()).toEqual({ ...before, gate: { ...before.gate, ringSeconds: 45, gates: ['Main gate', 'Back gate'], phone: '01414001234' } })
    expect(await lastAudit()).toMatchObject({ who: 'Farah', role: 'Society admin', summary: 'Farah changed ring time from 60 seconds to 45 seconds; gates from Main gate to Main gate, Back gate; gate phone from none to 01414001234' })
    expect(w.events.at(-1)).toMatchObject({ societyId: soc.id, touch: expect.arrayContaining(['society', 'gate']) })
  })

  it('takes every setting back as it was, and writes nothing when nothing changed', async () => {
    expect(await admin.api.society.saveSettings(await read())).toEqual({ changes: [], settings: await read() })
    expect(await admin.api.society.saveSettings({ gate: undefined })).toEqual({ changes: [], settings: await read() })
    expect((await admin.api.society.audit({})).items).toHaveLength(0)
  })

  it('has words for every setting, so no change can go unrecorded', () => {
    const base = defaultSettings()
    const leaves = (value: unknown, path: string[] = []): string[][] => (typeof value === 'object' && value !== null && !Array.isArray(value) && Object.keys(value).length ? Object.entries(value).flatMap(([k, v]) => leaves(v, [...path, k])) : [path])
    const other = (v: unknown) => (typeof v === 'number' ? v + 1 : typeof v === 'boolean' ? !v : typeof v === 'string' ? `${v}x` : Array.isArray(v) ? v.slice(0, -1) : { plumbing: { respond: 60, resolve: 120 } })
    const missed = leaves(base).filter((path) => {
      const changed = structuredClone(base) as unknown as Record<string, unknown>
      const parent = path.slice(0, -1).reduce((o, k) => o[k] as Record<string, unknown>, changed)
      const key = path.at(-1)!
      parent[key] = key === 'gst' ? 'none' : other(parent[key])
      return !settingChanges(base, changed as unknown as SocietySettings).length
    })
    expect(missed).toEqual([])
  })

  it('explains what is wrong with a value', async () => {
    const s = await read()
    const save = (over: Parameters<typeof admin.api.society.saveSettings>[0]) => message(admin.api.society.saveSettings(over))
    expect(await save({ gate: { ...s.gate, ringSeconds: 5 } })).toContain('Let a flat ring for 20 to 180 seconds.')
    expect(await save({ gate: { ...s.gate, gates: ['East', 'east'] } })).toContain('Two gates have the same name.')
    expect(await save({ helpdesk: { ...s.helpdesk, phone: '12345' } })).toContain('Enter a 10-digit mobile')
    expect(await save({ helpdesk: { ...s.helpdesk, sla: { plumbing: { respond: 600, resolve: 60 } } } })).toContain('cannot be longer than the time to fix')
    expect(await save({ helpdesk: { ...s.helpdesk, sla: { magic: { respond: 60, resolve: 600 } } } })).toContain('not known')
    expect(await save(await billing({ prefix: 'GULMOHAR' }))).toContain('2 to 4 letters or digits')
    expect(await save(await billing({ upiId: 'nobody' }))).toContain('A UPI ID looks like name@bank.')
    expect(await save(await billing({ payee: '' }))).toContain('Enter the name on the account')
    expect(await save(await billing({ upiId: '', payee: '', bank: { account: '000011112222', ifsc: 'DEMO0000001' } }))).toContain('Enter the name on the account')
    expect(await save(await billing({ bank: { account: '1234', ifsc: 'DEMO0000001' } }))).toContain('An account number has 9 to 18 digits.')
    expect(await save(await billing({ bank: { account: '000011112222', ifsc: 'DEMO1000001' } }))).toContain('An IFSC has 11 characters')
    expect(await save({ emergency: [] })).toContain('Keep at least one emergency number.')
    expect(await save({ site: { lat: 0, lng: 0, radiusMetres: 200 } })).toContain('Mark where the society is')
    expect(await save({ retention: { visitorPhotoDays: 90, visitorLogDays: 60 } })).toContain('Photos cannot be kept longer')
    expect(await save({ holdBookingsAfterDays: 5 })).toContain('Wait at least 15 days')
    expect(await read()).toEqual(s)
  })

  it('takes a bank account as people write it, and keeps every digit', async () => {
    // Twelve digits that begin with 91 are an account here, and not a phone number with its country code.
    const { changes } = await admin.api.society.saveSettings(await billing({ bank: { account: '9100 1111 2222', ifsc: ' demo0000001 ' } }))
    expect(changes).toContainEqual({ label: 'bank account', from: 'none', to: '910011112222, DEMO0000001' })
    // Changing something else leaves it there. Taking it away does not need the UPI ID to go as well.
    await admin.api.society.saveSettings(await billing({ dueDays: 20 }))
    expect((await read()).billing.bank).toEqual({ account: '910011112222', ifsc: 'DEMO0000001' })
    await admin.api.society.saveSettings(await billing({ bank: null }))
    expect((await read()).billing.bank).toBeNull()
  })

  it('keeps late interest within the law of the state', async () => {
    expect((await admin.api.society.settings()).lateInterestCap).toBe(1.5)
    expect(await message(admin.api.society.saveSettings(await billing({ lateMonthlyPct: 1.6 })))).toBe('Late interest can be 1.5% a month at most, which is 18% a year.')
    await w.db.update(schema.societies).set({ state: 'Maharashtra' }).where(eq(schema.societies.id, soc.id))
    expect((await admin.api.society.settings()).lateInterestCap).toBe(1)
    expect(await message(admin.api.society.saveSettings(await billing({ lateMonthlyPct: 1.5 })))).toBe('In Maharashtra, late interest can be 1% a month at most, which is 12% a year.')
    await admin.api.society.saveSettings(await billing({ lateMonthlyPct: 1 }))
    expect((await read()).billing.lateMonthlyPct).toBe(1)
  })

  it('stops quiet rises once bills have gone out', async () => {
    expect((await admin.api.society.settings()).ratesLocked).toBe(false)
    await admin.api.society.saveSettings(await billing({ fixedPaisePerSqft: 210, servicePct: 30 }))
    await bill('2026-12', '2026-12-11')
    expect((await admin.api.society.settings()).ratesLocked).toBe(true)
    expect(await message(admin.api.society.saveSettings(await billing({ fixedPaisePerSqft: 220 })))).toContain('under Rates')
    expect(await message(admin.api.society.saveSettings(await billing({ servicePct: 35 })))).toContain("needs the committee's consent")
    // Lowering needs nobody's leave, and a raise with consent is on record.
    await admin.api.society.saveSettings(await billing({ servicePct: 25 }))
    await admin.api.society.saveSettings({ ...(await billing({ capitalPaisePerSqft: 60 })), consentNote: 'AGM of 12 December, item 4' })
    expect((await lastAudit()).summary).toBe('Farah changed repairs reserve from ₹0.40 a sq ft to ₹0.60 a sq ft. Consent: AGM of 12 December, item 4')
  })

  it('keeps both changes when two people save different sections at once', async () => {
    const second = await w.person('admin', soc.id)
    const s = await read()
    await Promise.all([
      admin.api.society.saveSettings({ gate: { ...s.gate, ringSeconds: 90 } }),
      second.api.society.saveSettings({ features: { wellbeing: true, childExit: false } }),
    ])
    expect(await read()).toMatchObject({ gate: { ringSeconds: 90 }, features: { wellbeing: true, childExit: false } })
  })

  it('keeps both changes when two people save the same page, and says so only of what each has changed', async () => {
    const second = await w.person('admin', soc.id, { name: 'Gita' })
    const was = await read()
    const mine = (over: Partial<SocietySettings['gate']>) => ({ gate: { ...was.gate, ...over }, was })
    await admin.api.society.saveSettings(mine({ overstay: { ...was.gate.overstay, delivery: 90 }, gates: [...was.gate.gates, 'School gate'] }))
    // Gita opened the page before that, and has not heard of it.
    const { changes, settings } = await second.api.society.saveSettings(mine({ overstay: { ...was.gate.overstay, cab: 45 }, gates: [...was.gate.gates, 'North gate'] }))
    expect(changes.map((c) => c.label)).toEqual(['gates', 'cab overstay'])
    // The page goes on from what is on record now, and that has the other change in it.
    expect(settings).toEqual(await read())
    expect((await read()).gate).toEqual({ ...was.gate, overstay: { ...was.gate.overstay, delivery: 90, cab: 45 }, gates: ['Main gate', 'North gate', 'School gate'] })
    // Pressed once more, with the same page still open: nothing of this is new any more.
    expect((await second.api.society.saveSettings(mine({ overstay: { ...was.gate.overstay, cab: 45 } }))).changes).toEqual([])
    // Each kind of complaint has its own time. One is taken off the list while another is put on it.
    const walls = { civil: { respond: 480, resolve: 7200 } }
    await admin.api.society.saveSettings({ helpdesk: { ...was.helpdesk, sla: walls }, was })
    const then = await read()
    await admin.api.society.saveSettings({ helpdesk: { ...then.helpdesk, sla: { ...walls, plumbing: { respond: 60, resolve: 480 } } }, was: then })
    await second.api.society.saveSettings({ helpdesk: { ...then.helpdesk, sla: {} }, was: then })
    expect((await read()).helpdesk.sla).toEqual({ plumbing: { respond: 60, resolve: 480 } })
  })

  it('refuses in words what only comes to be wrong together, and never makes an account out of two', async () => {
    const second = await w.person('admin', soc.id)
    await admin.api.society.saveSettings({ retention: { visitorPhotoDays: 30, visitorLogDays: 180 } })
    const was = await read()
    await admin.api.society.saveSettings({ retention: { ...was.retention, visitorLogDays: 60 }, was })
    expect(await message(second.api.society.saveSettings({ retention: { ...was.retention, visitorPhotoDays: 90 }, was }))).toContain('Photos cannot be kept longer')
    expect((await read()).retention).toEqual({ visitorPhotoDays: 30, visitorLogDays: 60 })

    const bank = { account: '000011112222', ifsc: 'DEMO0000001' }
    await admin.api.society.saveSettings({ billing: { ...was.billing, upiId: 'gulmohar@example', payee: 'Gulmohar Greens', bank }, was })
    const then = await read()
    await admin.api.society.saveSettings({ billing: { ...then.billing, bank: { ...bank, account: '000033334444' } }, was: then })
    await second.api.society.saveSettings({ billing: { ...then.billing, bank: { ...bank, ifsc: 'DEMO0000009' } }, was: then })
    expect((await read()).billing.bank).toEqual({ account: '000011112222', ifsc: 'DEMO0000009' })
  })

  it('does not take away what a form knows nothing about, even when it cannot read what the form began with', async () => {
    const [row] = await w.db.select({ settings: schema.societies.settings }).from(schema.societies).where(eq(schema.societies.id, soc.id))
    await w.db.update(schema.societies).set({ settings: { ...row!.settings, billing: { ...row!.settings.billing, upiMerchant: true } } }).where(eq(schema.societies.id, soc.id))
    const was = await read()
    const { upiMerchant: _, ...rest } = was.billing
    await admin.api.society.saveSettings({ billing: { ...rest, dueDays: 12 }, was: { billing: { ...was.billing, dueDays: 900 } } })
    expect((await read()).billing).toMatchObject({ dueDays: 12, upiMerchant: true })
    for (const odd of [[], {}, { billing: null }, { billing: 'x', gate: 7 }]) await admin.api.society.saveSettings({ billing: { ...rest, dueDays: 14 }, was: odd as never })
    expect((await read()).billing).toMatchObject({ dueDays: 14, upiMerchant: true })
  })

  it('is for the admin and head office of this society only', async () => {
    const s = await read()
    for (const role of ['guard', 'helpdesk', 'accountant', 'supervisor'] as const) {
      const p = await w.person(role, soc.id)
      expect(await message(p.api.society.settings())).toBe('Your role does not allow this.')
      expect(await message(p.api.society.saveSettings({ gate: s.gate }))).toBe('Your role does not allow this.')
      expect(await message(p.api.society.audit({}))).toBe('Your role does not allow this.')
    }
    const other = await w.society('NEE')
    const neighbour = await w.person('admin', other.id)
    await neighbour.api.society.saveSettings({ gate: { ...s.gate, ringSeconds: 120 } })
    expect((await read()).gate.ringSeconds).toBe(60)
    const hq = await w.person('hq', null, { name: 'Arjun' })
    await (await w.as(hq.token, soc.id)).society.saveSettings({ gate: { ...s.gate, ringSeconds: 75 } })
    expect((await read()).gate.ringSeconds).toBe(75)
    expect(await lastAudit()).toMatchObject({ who: 'Arjun', role: 'Head office' })
  })
})

describe('the audit trail', () => {
  it('can be searched and paged, and stays inside the society', async () => {
    const add = (summary: string, createdAt: Date, societyId = soc.id) => w.db.insert(schema.auditLog).values({ id: newId('aud'), orgId: w.orgId, societyId, actorId: admin.userId, actorRole: 'admin', action: 'x.y', entity: 'x', summary, createdAt })
    for (let i = 0; i < 61; i++) await add(`Farah did thing ${i}`, ago(i * MINUTE))
    await add('A secret of the neighbours', ago(1000), (await w.society('NEE')).id)
    const first = await admin.api.society.audit({})
    expect(first.items).toHaveLength(60)
    expect(first.more).toBe(true)
    expect(first.items[0]!.summary).toBe('Farah did thing 0')
    const rest = await admin.api.society.audit({ before: first.items.at(-1)!.at })
    expect(rest.items.map((i) => i.summary)).toEqual(['Farah did thing 60'])
    expect((await admin.api.society.audit({ search: 'thing 42' })).items).toHaveLength(1)
    expect((await admin.api.society.audit({ search: '100%' })).items).toHaveLength(0)
    await add("Meera changed B-904's details", w.clock)
    for (const search of ['B-904', 'b904', 'B 904']) expect((await admin.api.society.audit({ search })).items, search).toHaveLength(1)
  })
})
