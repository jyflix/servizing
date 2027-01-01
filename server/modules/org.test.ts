import type { PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { and, asc, eq } from 'drizzle-orm'
import { newId } from '@shared/ids'
import { DAY, HOUR, MINUTE } from '@shared/time'
import { createContext } from '../core/context'
import { startSession } from '../core/session'
import { schema } from '../db/client'
import { message, World } from '../test/harness'
import { writeStory } from './tickets.testkit'

type Soc = Awaited<ReturnType<World['society']>>
type Person = Awaited<ReturnType<World['person']>>
type Row<T extends { $inferInsert: unknown }> = Partial<T['$inferInsert']>

let w: World
let hq: Person
let number = 0

beforeEach(async () => {
  w = await World.create()
  hq = await w.person('hq', null, { name: 'Arjun' })
  w.events.length = 0
})

const ago = (ms: number) => new Date(w.clock.getTime() - ms)

/** A society with a name people know and somebody in charge, so nothing about it needs attention until a test says so. */
async function named(code: string, name: string): Promise<Soc> {
  const soc = await w.society(code)
  await w.db.update(schema.societies).set({ name }).where(eq(schema.societies.id, soc.id))
  await w.person('admin', soc.id, { name: `${name} admin` })
  return soc
}
async function ticket(soc: Soc, over: Row<typeof schema.tickets> = {}) {
  const createdAt = over.createdAt ?? ago(HOUR)
  const row = { id: newId('tkt'), societyId: soc.id, number: ++number, unitId: soc.units[0]!.id, category: 'plumbing', title: 'Leak', raisedBy: hq.userId, respondBy: createdAt, resolveBy: new Date(w.clock.getTime() + DAY), closeCode: '1234', createdAt, updatedAt: createdAt, ...over }
  await w.db.insert(schema.tickets).values(row)
  await writeStory(w.db, row, w.clock)
}
const fixed = (soc: Soc, resolvedAt: Date, onTime = true) =>
  ticket(soc, { status: 'closed', createdAt: new Date(resolvedAt.getTime() - DAY), resolvedAt, closedAt: resolvedAt, visits: 1, resolveBy: new Date(resolvedAt.getTime() + (onTime ? HOUR : -HOUR)) })
async function late(soc: Soc, n: number, daysLate: number, over: Row<typeof schema.tickets> = {}) {
  for (let i = 0; i < n; i++) await ticket(soc, { status: 'assigned', createdAt: ago((daysLate + 2) * DAY), resolveBy: ago(daysLate * DAY), ...over })
}
async function visits(soc: Soc, n: number, over: Row<typeof schema.visits>) {
  const createdAt = over.createdAt ?? ago(DAY)
  await w.db.insert(schema.visits).values(Array.from({ length: n }, () => ({ id: newId('vis'), societyId: soc.id, unitId: soc.units[0]!.id, kind: 'guest' as const, name: 'Rohit', status: 'left' as const, rings: 1, ...over, createdAt })))
}
async function bill(soc: Soc, unit: number, period: string, dueOn: string, over: Row<typeof schema.invoices> = {}) {
  const id = newId('inv')
  const unitId = soc.units[unit]!.id
  await w.db.insert(schema.invoices).values({ id, societyId: soc.id, unitId, number: id, period, title: period, issuedOn: `${period}-01`, dueOn, lines: [], subtotalPaise: 1000_00, totalPaise: 1000_00, ...over })
  if (!over.paidPaise) return
  // Paid in time, so without interest.
  await w.db.insert(schema.payments).values({ id: `pay_${id}`, societyId: soc.id, unitId, amountPaise: over.paidPaise, method: 'upi', status: 'confirmed', paidOn: dueOn })
  await w.db.insert(schema.allocations).values({ id: `alc_${id}`, paymentId: `pay_${id}`, invoiceId: id, amountPaise: over.paidPaise })
}
const sentences = async () => (await hq.api.org.portfolio()).attention.map((a) => a.text)

describe('every society side by side', () => {
  it('adds up the resident scores of the quarter each society stands on, and not the first few answers of a new one', async () => {
    const answers = async (soc: Soc, quarter: string, scores: number[]) => {
      for (const score of scores) await w.db.insert(schema.pulses).values({ id: newId('pul'), societyId: soc.id, userId: (await w.person('resident', soc.id)).userId, quarter, score })
    }
    const [a, b] = [await named('AAA', 'Amaltas Park'), await named('BBB', 'Banyan Court')]
    await answers(a, '2026-Q3', [10, 10, 10, 10, 9, 5])
    await answers(b, '2026-Q3', [10, 10, 9, 9, 7, 7])
    // Three have answered in each: too few to count for either, and still too few when they are put together.
    await answers(a, '2026-Q4', [0, 0, 0])
    await answers(b, '2026-Q4', [0, 0, 0])
    const { societies, totals } = await hq.api.org.portfolio()
    expect(societies.map((s) => [s.nps, s.npsQuarter])).toEqual([[67, '2026-Q3'], [67, '2026-Q3']])
    expect(totals).toMatchObject({ nps: 67, npsAnswers: 12, npsQuarter: '2026-Q3' })
  })

  it('gives a builder with one society the same score in the sum as in its row', async () => {
    const a = await named('AAA', 'Amaltas Park')
    const answers = { '2026-Q2': [10, 10, 10, 10], '2026-Q3': [0, 0, 10], '2026-Q4': [9, 9] }
    for (const [quarter, scores] of Object.entries(answers)) for (const score of scores) await w.db.insert(schema.pulses).values({ id: newId('pul'), societyId: a.id, userId: (await w.person('resident', a.id)).userId, quarter, score })
    const { societies, totals } = await hq.api.org.portfolio()
    const of = (x: { nps: number | null; npsAnswers: number; npsQuarter: string; before: { nps: number | null } }) => [x.nps, x.npsAnswers, x.npsQuarter, x.before.nps]
    expect(of(societies[0]!)).toEqual([-33, 3, '2026-Q3', 100])
    expect(of(totals)).toEqual(of(societies[0]!))
  })

  it('writes what needs attention in full sentences, worst first, with a place to go', async () => {
    const palash = await named('PAL', 'Palash Enclave')
    const neem = await named('NEE', 'Neem Heights')
    const kachnar = await named('KAC', 'Kachnar Court')
    await named('AMA', 'Amaltas Park')
    await late(palash, 2, 9)
    await late(palash, 4, 1)
    await late(neem, 1, 9)
    await w.db.insert(schema.compliances).values({ id: newId('cmp'), societyId: kachnar.id, title: 'Fire NOC', expiresOn: '2026-12-18' })
    await w.db.insert(schema.sosAlerts).values({ id: newId('sos'), societyId: neem.id, unitId: neem.units[3]!.id, place: neem.units[3]!.label, userId: hq.userId, kind: 'medical', createdAt: ago(4 * MINUTE) })
    const { attention, attentionMore, societies } = await hq.api.org.portfolio()
    expect(attention).toEqual([
      { id: `${neem.id}:sos`, societyId: neem.id, society: 'Neem Heights', tree: 'neem', level: 'urgent', area: 'care', link: `/hq/society/${neem.id}/sos-history`, text: 'An SOS from A-202 at Neem Heights has had no answer for 4 min.' },
      { id: `${kachnar.id}:expired`, societyId: kachnar.id, society: 'Kachnar Court', tree: 'neem', level: 'urgent', area: 'assets', link: `/hq/society/${kachnar.id}/licences`, text: 'Fire NOC at Kachnar Court expired 12 days ago.' },
      { id: `${palash.id}:late`, societyId: palash.id, society: 'Palash Enclave', tree: 'neem', level: 'soon', area: 'tickets', link: `/hq/society/${palash.id}/complaints?lateOnly=1`, text: 'Palash Enclave has 6 complaints past their deadline, 4 more than last week.' },
      { id: `${neem.id}:late`, societyId: neem.id, society: 'Neem Heights', tree: 'neem', level: 'watch', area: 'tickets', link: `/hq/society/${neem.id}/complaints?lateOnly=1`, text: 'Neem Heights has 1 complaint past its deadline, the same as last week.' },
    ])
    expect(attentionMore).toBe(0)
    expect(societies.map((s) => [s.name, s.level, s.attentionCount])).toEqual([['Amaltas Park', 'calm', 0], ['Kachnar Court', 'urgent', 1], ['Neem Heights', 'urgent', 2], ['Palash Enclave', 'soon', 1]])
  })

  it('puts emergencies past their deadline near the top, and says when things are getting better', async () => {
    const soc = await named('PAL', 'Palash Enclave')
    await late(soc, 1, 1, { priority: 'emergency' })
    await late(soc, 1, 9)
    // Two that were late last week and are fixed now.
    for (let i = 0; i < 2; i++) await ticket(soc, { status: 'closed', createdAt: ago(12 * DAY), resolveBy: ago(10 * DAY), resolvedAt: ago(2 * DAY), visits: 1 })
    const { attention } = await hq.api.org.portfolio()
    expect(attention[0]).toMatchObject({ level: 'urgent', text: 'Palash Enclave has 2 complaints past their deadline, 1 fewer than last week. One of them is an emergency.' })
  })

  it('notices slower repairs, thin collections and growing dues', async () => {
    const soc = await named('PAL', 'Palash Enclave')
    for (let i = 0; i < 5; i++) await fixed(soc, ago((40 + i) * DAY))
    for (let i = 0; i < 5; i++) await fixed(soc, ago((2 + i) * DAY), i > 1)
    await bill(soc, 0, '2026-11', '2026-11-11', { paidPaise: 1000_00, status: 'paid' })
    await bill(soc, 0, '2026-12', '2026-12-11', { totalPaise: 60_000_00, paidPaise: 6_000_00, status: 'part_paid' })
    expect(await sentences()).toEqual([
      'On-time fixes at Palash Enclave fell from 100% to 60% in a month.',
      "Palash Enclave has collected 10% of December's bills. By this day last month it was 100%.",
      // ₹54,000 and nineteen days of interest on it.
      'Overdue bills at Palash Enclave grew by ₹54.5K in a month, to ₹54.5K.',
    ])
  })

  it('notices guards deciding for residents, residents not answering, and unhappy ones', async () => {
    const soc = await named('PAL', 'Palash Enclave')
    const byGuard = { decidedVia: 'override', overrideReason: 'Known to me' } as const
    await visits(soc, 14, byGuard)
    await visits(soc, 6, { decidedVia: 'app' })
    await visits(soc, 5, { ...byGuard, createdAt: ago(40 * DAY) })
    // Children who went out are nobody the guards let in.
    await visits(soc, 3, { ...byGuard, kind: 'child_exit', rings: 0 })
    const answer = async (quarter: string, scores: number[]) => {
      for (const score of scores) await w.db.insert(schema.pulses).values({ id: newId('pul'), societyId: soc.id, userId: (await w.person('resident', soc.id)).userId, quarter, score })
    }
    await answer('2026-Q3', [10, 9, 8, 8, 3])
    await answer('2026-Q4', [9, 5, 4, 3, 2])
    expect(await sentences()).toEqual([
      'The resident score at Palash Enclave is −60, down from 20 the quarter before.',
      'Guards at Palash Enclave let 14 visitors in without an answer in the last 30 days, up from 5.',
      'Residents of Palash Enclave answer only 30% of the calls from their gate.',
    ])
  })

  it('notices broken machines, licences about to lapse, empty seats and stuck set-ups', async () => {
    const soc = await named('PAL', 'Palash Enclave')
    const asset = (name: string, place = '') => w.db.insert(schema.assets).values({ id: newId('ast'), societyId: soc.id, name, place, kind: 'lift', code: name, status: 'down' })
    await asset('Lift 1', 'Tower B')
    expect(await sentences()).toEqual(['Lift 1 (Tower B) at Palash Enclave is out of order.'])
    for (const name of ['Lift 2', 'Pump 1', 'Pump 2']) await asset(name)
    for (const [title, expiresOn] of [['Lift licence', '2027-01-05'], ['Pool licence', '2027-01-20']] as const) await w.db.insert(schema.compliances).values({ id: newId('cmp'), societyId: soc.id, title, expiresOn })
    const bare = await w.society('BAR')
    await w.db.update(schema.societies).set({ name: 'Bare Hills', status: 'onboarding', createdAt: ago(41 * DAY) }).where(eq(schema.societies.id, bare.id))
    expect(await sentences()).toEqual([
      '2 licences at Palash Enclave expire within 30 days, Lift licence first, in 6 days.',
      '4 machines at Palash Enclave are out of order: Lift 1 (Tower B), Lift 2 and 2 more.',
      'Bare Hills has no admin. Invite one.',
      'Bare Hills has been in set-up for 41 days and is not live yet.',
    ])
  })

  it('forgets licences and machines that were taken off the list', async () => {
    const soc = await named('GUL', 'Gulmohar Greens')
    const { api } = await w.person('admin', soc.id)
    const licence = await api.assets.saveLicence({ title: 'Lift licence', expiresOn: '2026-12-01' })
    const pump = await api.assets.save({ name: 'Old pump', kind: 'pump' })
    await api.assets.setStatus({ assetId: pump.id, status: 'down' })
    const shown = async () => {
      const { totals, societies, attention } = await hq.api.org.portfolio()
      return [(await api.society.overview()).licences.length, totals.licencesDue, societies[0]!.outOfOrder, attention.length]
    }
    expect(await shown()).toEqual([1, 1, 1, 2])
    await api.assets.archive({ what: 'licence', id: licence.id })
    await api.assets.archive({ what: 'asset', id: pump.id })
    expect(await shown()).toEqual([0, 0, 0, 0])
  })
  it('gives each society its towers, flats and figures, the same ones its own dashboard shows', async () => {
    const soc = await named('PAL', 'Palash Enclave')
    await w.db.update(schema.units).set({ occupancy: 'vacant' }).where(eq(schema.units.id, soc.units[0]!.id))
    await late(soc, 2, 9)
    await fixed(soc, ago(DAY))
    await fixed(soc, ago(2 * DAY), false)
    await fixed(soc, ago(45 * DAY))
    await visits(soc, 1, { decidedVia: 'app' })
    await bill(soc, 0, '2026-12', '2026-12-11', { paidPaise: 1000_00, status: 'paid' })
    await bill(soc, 1, '2026-12', '2026-12-11')
    await w.db.insert(schema.compliances).values({ id: newId('cmp'), societyId: soc.id, title: 'Lift licence', expiresOn: '2027-02-20' })
    const { societies } = await hq.api.org.portfolio()
    expect(societies).toHaveLength(1)
    expect(societies[0]).toMatchObject({
      name: 'Palash Enclave', code: 'PAL', status: 'live', towers: [{ name: 'A', floors: 3, perFloor: 2, flats: 6, occupied: 5 }], flats: 6, occupied: 5, occupiedPct: 83, admin: { name: 'Palash Enclave admin' },
      open: 2, late: 2, lateLastWeek: 2, onTimePct: 50, firstVisitPct: 100, gateAnsweredPct: 100, collectionPct: 50, overduePaise: 1010_00, nps: null, licencesDue: 1, licencesExpired: 0, nextLicence: { title: 'Lift licence', daysLeft: 52 },
      before: { late: 0, onTimePct: 100, collectionPct: null },
    })
    const own = await (await w.as(hq.token, soc.id)).society.overview()
    const [s] = societies
    expect(own.complaints).toMatchObject({ open: s!.open, late: s!.late, onTimePct: s!.onTimePct, firstVisitPct: s!.firstVisitPct })
    expect(own.money).toMatchObject({ collectionPct: s!.collectionPct, overduePaise: s!.overduePaise })
  })

  it('adds societies up from their counts, not from their percentages', async () => {
    const a = await named('PAL', 'Palash Enclave')
    const b = await named('NEE', 'Neem Heights')
    await fixed(a, ago(DAY), false)
    for (let i = 0; i < 9; i++) await fixed(b, ago(DAY + i))
    const { totals } = await hq.api.org.portfolio()
    expect(totals).toMatchObject({ societies: 2, live: 2, flats: 12, occupied: 12, occupiedPct: 100, fixed: 10, onTimePct: 90 })
  })

  it('asks the database the same number of questions for one society as for five', async () => {
    const client = (w.db as unknown as { $client: PGlite }).$client
    const questions = async () => {
      const spy = vi.spyOn(client, 'query')
      await hq.api.org.portfolio()
      const n = spy.mock.calls.length
      spy.mockRestore()
      return n
    }
    await late(await named('ONE', 'One'), 1, 1)
    const one = await questions()
    for (const code of ['TWO', 'THR', 'FOU', 'FIV']) await late(await named(code, code), 1, 1)
    expect(await questions()).toBe(one)
  })

  it('caps the list and says how much more there is', async () => {
    for (let i = 0; i < 22; i++) await late(await named(`S${String.fromCharCode(65 + i)}X`, `Society ${i}`), 1, 9)
    const { attention, attentionMore } = await hq.api.org.portfolio()
    expect(attention).toHaveLength(20)
    expect(attentionMore).toBe(2)
  })

  it('starts empty, and never shows another builder’s societies', async () => {
    expect(await hq.api.org.portfolio()).toMatchObject({ societies: [], attention: [], totals: { societies: 0, flats: 0, occupiedPct: null, onTimePct: null } })
    await w.db.insert(schema.orgs).values({ id: 'org_rival_portfolio', name: 'Rival' })
    await w.society('RIV', undefined, 'org_rival_portfolio')
    expect((await hq.api.org.portfolio()).societies).toEqual([])
  })

  it('is for head office alone', async () => {
    const soc = await w.society()
    for (const role of ['admin', 'supervisor', 'resident'] as const) {
      const p = await w.person(role, soc.id)
      expect(await message(p.api.org.portfolio())).toBe('Only head office can do this.')
      expect(await message(p.api.org.admins())).toBe('Only head office can do this.')
      expect(await message(p.api.org.audit({}))).toBe('Only head office can do this.')
      expect(await message(p.api.org.goLive({ societyId: soc.id }))).toBe('Only head office can do this.')
      expect(await message(p.api.org.broadcast({ everySociety: true, kind: 'general', title: 'Hello', body: 'Hello' }))).toBe('Only head office can do this.')
    }
  })
})

type NewSociety = Parameters<Person['api']['org']['createSociety']>[0]
const plan = (over: Partial<NewSociety> = {}): NewSociety => ({
  name: 'Gulmohar Greens', code: 'gul', kind: 'family', tree: 'gulmohar', city: 'Jaipur', state: 'Rajasthan', address: 'Ajmer Road', pincode: '302006',
  towers: [{ name: 'A', floors: 12, perFloor: 4, layout: '3 BHK', area: 1450 }, { name: 'b', floors: 9, perFloor: 4, layout: '2 BHK', area: 1100 }],
  admin: { name: 'Farah Siddiqui', phone: '9822200001' }, ...over,
})
/** Phone numbers live outside any one builder, so each test takes its own. */
let phones = 9822210000
const phone = () => String(++phones)

describe('a new society', () => {
  it('comes with every flat, its usual places, patrol points and an admin who can walk straight in', async () => {
    const made = await hq.api.org.createSociety(plan({ admin: { name: 'Farah Siddiqui', phone: phone() } }))
    expect(made).toMatchObject({ code: 'GUL', towers: 2, flats: 84, admin: { name: 'Farah Siddiqui' } })
    const id = made.societyId
    const [society] = await w.db.select().from(schema.societies).where(eq(schema.societies.id, id))
    expect(society).toMatchObject({ orgId: w.orgId, code: 'GUL', status: 'onboarding', liveOn: null, state: 'Rajasthan', settings: { billing: { prefix: 'GUL', lateMonthlyPct: 1.5 }, features: { wellbeing: false, childExit: true } } })

    const flats = await w.db.select().from(schema.units).where(eq(schema.units.societyId, id)).orderBy(asc(schema.units.towerId), asc(schema.units.floor), asc(schema.units.place))
    expect(flats).toHaveLength(84)
    expect(flats.filter((u) => u.label.startsWith('A-')).slice(0, 5).map((u) => u.label)).toEqual(['A-101', 'A-102', 'A-103', 'A-104', 'A-201'])
    expect(flats.find((u) => u.label === 'B-904')).toMatchObject({ number: '904', floor: 9, place: 4, layout: '2 BHK', areaSqft: 1100, occupancy: 'vacant' })
    expect(flats.find((u) => u.label === 'A-1203')).toMatchObject({ number: '1203', floor: 12, place: 3 })

    const places = await w.db.select().from(schema.amenities).where(eq(schema.amenities.societyId, id)).orderBy(asc(schema.amenities.sort))
    expect(places.map((a) => a.kind)).toEqual(['pool', 'gym', 'badminton', 'table_tennis', 'hall'])
    const points = await w.db.select().from(schema.checkpoints).where(eq(schema.checkpoints.societyId, id)).orderBy(asc(schema.checkpoints.sort))
    expect(points.map((c) => c.name)).toEqual(['Main gate', 'Tower A lobby', 'Tower B lobby', 'Basement parking', 'Pump room', 'Generator room', 'Clubhouse'])
    expect(new Set(points.map((c) => c.code)).size).toBe(points.length)
    const guard = await w.person('guard', id)
    await guard.api.security.startPatrol()
    expect((await guard.api.security.scan({ code: points[1]!.code })).point).toBe('Tower A lobby')
    expect(await w.db.select().from(schema.upkeepPlans).where(eq(schema.upkeepPlans.societyId, id))).toHaveLength(0)

    const open = await w.as(null)
    expect(await open.auth.invite({ token: made.admin.token! })).toMatchObject({ state: 'open', name: 'Farah Siddiqui', role: 'Society admin', society: 'Gulmohar Greens' })
    const farah = await w.as((await open.auth.acceptInvite({ token: made.admin.token! })).token)
    expect(await farah.me.get()).toMatchObject({ active: { role: 'admin' }, society: { id } })
    expect((await farah.society.audit({})).items.map((i) => i.summary).sort()).toEqual(['Arjun made Farah Siddiqui the admin of Gulmohar Greens', 'Arjun set up Gulmohar Greens in Jaipur with 2 towers and 84 flats'])
    expect(w.events.some((e) => e.touch.includes('org') && e.to?.roles?.includes('hq'))).toBe(true)
  })

  it('suits its kind and its state', async () => {
    const { societyId } = await hq.api.org.createSociety(plan({ kind: 'senior', state: 'Maharashtra', city: 'Pune', admin: { name: 'Asha Kulkarni', phone: phone() } }))
    const [society] = await w.db.select().from(schema.societies).where(eq(schema.societies.id, societyId))
    expect(society!.settings).toMatchObject({ billing: { lateMonthlyPct: 1 }, features: { wellbeing: true, childExit: false } })
    const places = await w.db.select({ kind: schema.amenities.kind }).from(schema.amenities).where(eq(schema.amenities.societyId, societyId))
    expect(places.map((p) => p.kind)).toEqual(expect.arrayContaining(['yoga', 'library', 'guest_room']))
  })

  it('keeps codes apart within a builder, even when two people press save together', async () => {
    const both = await Promise.allSettled([hq.api.org.createSociety(plan({ admin: { name: 'First One', phone: phone() } })), hq.api.org.createSociety(plan({ name: 'Gulab Residency', admin: { name: 'Second One', phone: phone() } }))])
    expect(both.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    expect(await message(hq.api.org.createSociety(plan({ name: 'Third', admin: { name: 'Third One', phone: phone() } })))).toMatch(/^Gul.* already uses the code GUL\. Choose another one\.$/)
    // The one that lost left nothing behind.
    expect(await w.db.select().from(schema.societies).where(eq(schema.societies.orgId, w.orgId))).toHaveLength(1)
    const orgId = newId('org')
    await w.db.insert(schema.orgs).values({ id: orgId, name: 'Rival' })
    const rival = await w.person('hq', null, { orgId })
    expect((await rival.api.org.createSociety(plan({ admin: { name: 'Rival Admin', phone: phone() } }))).code).toBe('GUL')
  })

  it('explains what is wrong with the plan', async () => {
    const tower = plan().towers[0]!
    expect(await message(hq.api.org.createSociety(plan({ code: 'GULM' })))).toContain('three letters')
    expect(await message(hq.api.org.createSociety(plan({ towers: [] })))).toContain('Add at least one tower.')
    expect(await message(hq.api.org.createSociety(plan({ towers: [tower, { ...tower, name: 'a' }] })))).toContain('Two towers have the same name.')
    expect(await message(hq.api.org.createSociety(plan({ towers: [{ ...tower, name: 'A-1' }] })))).toContain('letters and numbers')
    expect(await message(hq.api.org.createSociety(plan({ towers: Array.from({ length: 4 }, (_, i) => ({ ...tower, name: `T${i}`, floors: 40, perFloor: 20 })) })))).toContain('3,000 flats at most')
    expect(await message(hq.api.org.createSociety(plan({ state: 'Atlantis' as 'Goa' })))).toContain('Choose the state.')
    expect(await message(hq.api.org.createSociety(plan({ pincode: '30200' })))).toContain('six digits')
    const soc = await w.society()
    expect(await message((await w.person('admin', soc.id)).api.org.createSociety(plan()))).toBe('Only head office can do this.')
  })

  it('opens to residents once it is live, and only once', async () => {
    const { societyId } = await hq.api.org.createSociety(plan({ name: 'Zebrawood Court', admin: { name: 'Farah Siddiqui', phone: phone() } }))
    const stranger = await w.person('resident', (await w.society('OTH')).id)
    expect(await stranger.api.auth.findSociety({ query: 'zebrawood' })).toHaveLength(0)
    expect(await hq.api.org.goLive({ societyId })).toEqual({ liveOn: '2026-12-30' })
    expect((await stranger.api.auth.findSociety({ query: 'zebrawood' })).map((s) => s.id)).toEqual([societyId])
    expect(await message(hq.api.org.goLive({ societyId }))).toBe('Zebrawood Court is already live.')
    const bare = await w.society('BAR')
    await w.db.update(schema.societies).set({ status: 'onboarding' }).where(eq(schema.societies.id, bare.id))
    expect(await message(hq.api.org.goLive({ societyId: bare.id }))).toContain('needs an admin before it goes live')
  })

  it('can have its particulars corrected, and takes its interest down when it moves to Maharashtra', async () => {
    const soc = await w.society()
    await hq.api.org.updateSociety({ societyId: soc.id, name: 'Gulmohar Gardens', state: 'Maharashtra', city: 'Pune' })
    const [now] = await w.db.select().from(schema.societies).where(eq(schema.societies.id, soc.id))
    expect(now).toMatchObject({ name: 'Gulmohar Gardens', state: 'Maharashtra', city: 'Pune', tree: 'neem', settings: { billing: { lateMonthlyPct: 1, upiId: 'gulmohar@example' } } })
    expect((await hq.api.org.audit({ societyId: soc.id })).items[0]!.summary).toBe('Arjun changed GUL Greens: name to Gulmohar Gardens, city to Pune, state to Maharashtra')
    await hq.api.org.updateSociety({ societyId: soc.id, city: 'Pune' })
    expect((await hq.api.org.audit({ societyId: soc.id })).items).toHaveLength(1)
  })
})

describe('admins', () => {
  it('lists who runs each society, who has joined and who nobody has invited yet', async () => {
    const run = await w.society('AAA')
    await w.society('BBB')
    await w.person('admin', run.id, { name: 'Farah' })
    const number = phone()
    const invited = await hq.api.org.inviteAdmin({ societyId: run.id, name: 'Nikhil', phone: number })
    expect(invited).toMatchObject({ name: 'Nikhil', phone: number, expiresAt: new Date(w.clock.getTime() + 7 * DAY) })
    const all = await hq.api.org.admins()
    expect(all.map((s) => [s.society, s.admins.map((a) => [a.name, a.joining])])).toEqual([['AAA Greens', [['Farah', 'joined'], ['Nikhil', 'invited']]], ['BBB Greens', []]])
    w.later(8 * DAY)
    expect((await hq.api.org.admins())[0]!.admins[1]!.joining).toBe('link_expired')
  })

  it('makes a fresh link that replaces the old one', async () => {
    const soc = await w.society()
    const who = { societyId: soc.id, name: 'Nikhil Rao', phone: phone() }
    const first = await hq.api.org.inviteAdmin(who)
    const second = await hq.api.org.inviteAdmin(who)
    const open = await w.as(null)
    expect(await message(open.auth.acceptInvite({ token: first.token! }))).toContain('already been used')
    expect((await open.auth.acceptInvite({ token: second.token! })).token).toBeTruthy()
    expect((await hq.api.org.admins())[0]!.admins).toHaveLength(1)
    expect((await hq.api.org.audit({ societyId: soc.id })).items.map((i) => i.summary).slice(0, 2)).toEqual([expect.stringContaining('made a new joining link for Nikhil Rao, the admin of'), expect.stringContaining('made Nikhil Rao the admin of')])
  })

  it('never makes a link that would open somebody’s account with another builder, or head office’s own', async () => {
    const soc = await w.society()
    const orgId = newId('org')
    await w.db.insert(schema.orgs).values({ id: orgId, name: 'Rival' })
    const theirs = await w.society('RIV', undefined, orgId)
    const outsider = await w.person('admin', theirs.id, { orgId, name: 'Kavya' })
    const made = await hq.api.org.inviteAdmin({ societyId: soc.id, name: 'Someone', phone: outsider.phone })
    expect(made).toMatchObject({ name: 'Kavya', token: null, expiresAt: null })
    // The role is there all the same, and they hear about it in the app they already use.
    expect((await outsider.api.me.get()).hats.map((h) => h.society)).toContain('GUL Greens')
    expect((await outsider.api.me.notifications({})).items[0]!.title).toBe('You have a new role at GUL Greens')
    const boss = await w.person('hq', null, { name: 'Boss' })
    expect((await hq.api.org.inviteAdmin({ societyId: soc.id, name: 'Boss', phone: boss.phone })).token).toBeNull()
    expect(await message(hq.api.org.inviteAdmin({ societyId: theirs.id, name: 'Me Too', phone: phone() }))).toBe('We could not find that society.')
  })
})

describe('head office itself', () => {
  const staff = async () => (await hq.api.org.colleagues()).map((p) => [p.name, p.joining, p.you])
  const join = async (token: string) => w.as((await (await w.as(null)).auth.acceptInvite({ token })).token)

  it('brings in a colleague, and gives a new link to whoever has no way in any more', async () => {
    w.platform.demo = false
    const leena = { name: 'Leena Thomas', phone: phone() }
    const first = await hq.api.org.inviteColleague(leena)
    expect(await staff()).toEqual([[hq.name, 'joined', true], ['Leena Thomas', 'invited', false]])
    const her = await join(first.token!)
    expect(await her.me.get()).toMatchObject({ active: { role: 'hq' }, viaLink: true, hats: [{ role: 'hq' }] })
    await her.auth.setPin({ pin: '4826' })
    expect((await her.org.colleagues()).map((p) => [p.name, p.joining, p.you])).toEqual([[hq.name, 'joined', false], ['Leena Thomas', 'joined', true]])
    // She has forgotten it, and no codes are sent here. The one she is signed in with ends only when the new link is opened.
    const second = await hq.api.org.inviteColleague(leena)
    expect((await her.me.get()).user.name).toBe('Leena Thomas')
    const again = await join(second.token!)
    expect(await message(her.me.get())).toBe('Please sign in again.')
    expect(await again.me.get()).toMatchObject({ active: { role: 'hq' }, user: { hasPin: false } })
    expect((await hq.api.org.audit({})).items.map((i) => i.summary).slice(0, 2)).toEqual([`${hq.name} made a new joining link for Leena Thomas at head office`, `${hq.name} brought Leena Thomas into head office`])
    expect(await message(hq.api.org.inviteColleague({ name: 'Me', phone: hq.phone }))).toBe('That is your own number.')
  })

  it('opens the societies somebody already runs as well, but never their account with another builder', async () => {
    const soc = await w.society()
    const farah = await w.person('admin', soc.id, { name: 'Farah' })
    const both = await join((await hq.api.org.inviteColleague({ name: 'Farah Khan', phone: farah.phone })).token!)
    const now = await both.me.get()
    expect([now.active!.role, now.viaLink, now.hats.map((h) => h.role).toSorted()]).toEqual(['hq', false, ['admin', 'hq']])
    const orgId = newId('org')
    await w.db.insert(schema.orgs).values({ id: orgId, name: 'Rival' })
    const theirs = await w.society('RIV', undefined, orgId)
    const outsider = await w.person('admin', theirs.id, { orgId, name: 'Kavya' })
    expect((await hq.api.org.inviteColleague({ name: 'Kavya', phone: outsider.phone })).token).toBeNull()
    expect((await outsider.api.me.notifications({})).items[0]).toMatchObject({ title: 'You have a new role at Vriksha Homes', body: 'Head office. Switch to it from your profile.' })
    const [seat] = (await outsider.api.me.get()).hats.filter((h) => h.role === 'hq')
    await outsider.api.me.switchTo({ membershipId: seat!.id })
    expect((await outsider.api.org.admins()).map((s) => s.code)).toEqual(['GUL'])
  })

  it('takes a colleague off, with the link they have not opened yet, and leaves them whatever else they are', async () => {
    const soc = await w.society()
    const leena = await w.person('hq', null, { name: 'Leena' })
    const flat = await w.hat(leena, 'resident', soc.id, { unitIds: [soc.units[0]!.id] })
    const invited = await hq.api.org.inviteColleague({ name: 'Nikhil', phone: phone() })
    // She has made one for the colleague who now takes her off, and kept it.
    const kept = await leena.api.org.inviteColleague({ name: hq.name, phone: hq.phone })
    const seats = new Map((await hq.api.org.colleagues()).map((p) => [p.name, p.membershipId]))
    for (const name of ['Leena', 'Nikhil']) await hq.api.org.removeColleague({ membershipId: seats.get(name)! })
    expect(await staff()).toEqual([[hq.name, 'joined', true]])
    expect(await message(leena.api.org.portfolio())).toBe('Please sign in again.')
    for (const { token } of [invited, kept]) expect(await message(join(token!))).toContain('expired')
    expect((await hq.api.me.get()).active!.role).toBe('hq')
    const home = await w.as(await startSession({ ...(await createContext(w.services, new Request('http://test/'))), userAgent: 'test' }, leena.userId))
    expect((await home.me.get()).hats.map((h) => h.id)).toEqual([flat])
    expect(await message(hq.api.org.removeColleague({ membershipId: seats.get('Leena')! }))).toBe('We could not find that person.')
    // Somebody who comes back gets the same seat.
    await hq.api.org.inviteColleague({ name: 'Leena', phone: leena.phone })
    expect((await staff()).map(([name]) => name)).toEqual([hq.name, 'Leena'].toSorted())
  })

  it('is never left empty, even when two take each other off at the same moment', async () => {
    const own = (await hq.api.org.colleagues())[0]!
    expect(await message(hq.api.org.removeColleague({ membershipId: own.membershipId }))).toBe('You cannot take yourself off. Ask a colleague at head office.')
    for (let round = 0; round < 6; round++) {
      const pair = [await w.person('hq', null), await w.person('hq', null)] as const
      const done = await Promise.allSettled([pair[0].api.org.removeColleague({ membershipId: pair[1].membershipId }), pair[1].api.org.removeColleague({ membershipId: pair[0].membershipId })])
      expect(done.map((d) => d.status).toSorted()).toEqual(['fulfilled', 'rejected'])
      expect(await hq.api.org.colleagues()).toHaveLength(2 + round)
    }
    // Another builder's people are not ours to take off.
    const orgId = newId('org')
    await w.db.insert(schema.orgs).values({ id: orgId, name: 'Rival' })
    const rival = await w.person('hq', null, { orgId })
    expect(await message(hq.api.org.removeColleague({ membershipId: rival.membershipId }))).toBe('We could not find that person.')
  })
})

describe('a notice to many societies', () => {
  const words = { kind: 'general', title: 'Office closed on Friday', body: 'We are back on Saturday.' } as const

  it('reaches everyone it is for in every society, once each', async () => {
    const a = await w.society('AAA')
    const b = await w.society('BBB')
    const both = await w.person('resident', a.id, { unitIds: [a.units[0]!.id] })
    await w.db.insert(schema.residents).values({ id: newId('res'), societyId: b.id, unitId: b.units[0]!.id, userId: both.userId, name: both.name, relation: 'owner' })
    const tenant = await w.person('resident', b.id, { unitIds: [b.units[1]!.id], relation: 'tenant' })
    const waiting = await w.person('resident', b.id, { unitIds: [b.units[2]!.id], status: 'pending' })
    const guard = await w.person('guard', b.id)
    const inbox = async (p: Person) => (await p.api.me.notifications({})).items.map((n) => n.title)

    const sent = await hq.api.org.broadcast({ ...words, everySociety: true })
    expect(sent).toMatchObject({ societies: 2, reach: 2 })
    expect(await w.db.select().from(schema.notices).where(eq(schema.notices.orgId, w.orgId))).toMatchObject([{ id: sent.noticeIds[0], societyId: null, title: words.title, createdBy: hq.userId }])
    expect(await inbox(both)).toEqual([words.title])
    expect(await inbox(tenant)).toEqual([words.title])
    expect(await inbox(waiting)).toEqual([])
    expect(await inbox(guard)).toEqual([])

    expect(await hq.api.org.broadcast({ ...words, everySociety: true, audience: 'owners' })).toMatchObject({ reach: 1 })
    expect(await hq.api.org.broadcast({ ...words, everySociety: true, audience: 'staff' })).toMatchObject({ reach: 1 })
    expect(await hq.api.org.broadcast({ ...words, everySociety: true, audience: 'everyone' })).toMatchObject({ reach: 3 })
    expect((await hq.api.org.audit({})).items[0]!.summary).toBe('Arjun sent "Office closed on Friday" to every society')
  })

  it('goes only to the ones chosen, with a copy for each', async () => {
    const [a, b, c] = [await w.society('AAA'), await w.society('BBB'), await w.society('CCC')]
    const outside = await w.person('resident', c.id, { unitIds: [c.units[0]!.id] })
    const sent = await hq.api.org.broadcast({ ...words, societyIds: [a.id, b.id] })
    expect(sent.noticeIds).toHaveLength(2)
    expect((await outside.api.me.notifications({})).items).toHaveLength(0)
    const [mine] = await w.db.select().from(schema.notices).where(and(eq(schema.notices.societyId, a.id)))
    expect(mine).toMatchObject({ title: words.title })
    expect((await hq.api.org.audit({})).items[0]!.summary).toBe('Arjun sent "Office closed on Friday" to AAA Greens and BBB Greens')
  })

  it('asks for what is missing, and will not write to another builder’s residents', async () => {
    const soc = await w.society()
    const orgId = newId('org')
    await w.db.insert(schema.orgs).values({ id: orgId, name: 'Rival' })
    const theirs = await w.society('RIV', undefined, orgId)
    const send = (over: Partial<Parameters<typeof hq.api.org.broadcast>[0]>) => message(hq.api.org.broadcast({ ...words, societyIds: [soc.id], ...over }))
    expect(await send({ societyIds: [] })).toBe('Choose at least one society.')
    expect(await send({ societyIds: [soc.id, theirs.id] })).toBe('We could not find that society.')
    expect(await send({ kind: 'event' })).toBe('Choose the day and time it starts.')
    expect(await send({ rsvp: true })).toContain('Add a start time')
    expect(await send({ startsAt: ago(HOUR) })).toBe('That start time has already passed.')
    expect(await send({ expiresAt: ago(HOUR) })).toBe('Choose an end date that is still ahead.')
    expect(await send({ fileId: 'fil_not_mine' })).toContain('could not find the attached file')
    expect(await w.db.select().from(schema.notices).where(eq(schema.notices.orgId, w.orgId))).toHaveLength(0)
  })

  it('opens an attachment in every society it was sent to', async () => {
    const [a, b] = [await w.society('AAA'), await w.society('BBB')]
    const fileId = newId('fil')
    await w.db.insert(schema.files).values({ id: fileId, orgId: w.orgId, societyId: a.id, ownerId: hq.userId, kind: 'document', mime: 'application/pdf', size: 1, bytes: new Uint8Array([1]) })
    await hq.api.org.broadcast({ ...words, societyIds: [a.id, b.id], fileId, startsAt: new Date(w.clock.getTime() + DAY), kind: 'event', venue: 'Clubhouse' })
    const [file] = await w.db.select({ societyId: schema.files.societyId }).from(schema.files).where(eq(schema.files.id, fileId))
    expect(file!.societyId).toBeNull()
    const [notice] = await w.db.select().from(schema.notices).where(eq(schema.notices.societyId, b.id))
    // It comes down at the end of the day it happens.
    expect(notice).toMatchObject({ fileId, venue: 'Clubhouse', expiresAt: new Date('2026-12-31T18:30:00Z') })
  })
})

describe('the audit trail of the whole builder', () => {
  it('names the society of each entry, can be narrowed to one, and leaves other builders out', async () => {
    const [a, b] = [await w.society('AAA'), await w.society('BBB')]
    await hq.api.org.updateSociety({ societyId: a.id, city: 'Kota' })
    await hq.api.org.updateSociety({ societyId: b.id, city: 'Ajmer' })
    await w.db.insert(schema.auditLog).values({ id: newId('aud'), orgId: 'org_elsewhere', actorRole: 'hq', action: 'x', entity: 'x', summary: 'Not ours' })
    expect((await hq.api.org.audit({})).items.map((i) => [i.society, i.who, i.role])).toEqual([['BBB Greens', 'Arjun', 'Head office'], ['AAA Greens', 'Arjun', 'Head office']])
    expect((await hq.api.org.audit({ societyId: a.id })).items).toHaveLength(1)
    expect((await hq.api.org.audit({ search: 'ajmer' })).items).toHaveLength(1)
  })
})

describe('handing over flats', () => {
  let soc: Soc
  let desk: Person
  beforeEach(async () => {
    soc = await w.society()
    desk = await w.person('helpdesk', soc.id, { name: 'Pooja' })
  })
  const start = (over: Partial<Parameters<typeof desk.api.org.saveHandover>[0]> = {}) => desk.api.org.saveHandover({ unitId: soc.units[0]!.id, ownerName: 'Kavya Rao', ownerPhone: '98111 00099', possessionOn: '2027-01-10', ...over })

  it('shows what is done, what is late and what comes next', async () => {
    const h = await start()
    expect(h).toMatchObject({ unit: 'A-101', society: 'GUL Greens', ownerName: 'Kavya Rao', ownerPhone: '9811100099', daysLeft: 11, stage: 'ready', done: 0, total: 12, next: { id: 'profile', label: 'Family details collected' } })
    // Eleven days to go: everything from the first stage should be done by now, and nothing else is late yet.
    expect(h.steps.filter((s) => s.late).map((s) => s.id)).toEqual(['profile', 'dues', 'meters'])
    const after = await desk.api.org.tickStep({ handoverId: h.id, step: 'profile', done: true })
    expect(after).toMatchObject({ done: 1, late: 2, next: { id: 'dues' } })
    expect(after.steps[0]).toMatchObject({ doneOn: '2026-12-30', late: false })
    expect((await desk.api.org.tickStep({ handoverId: h.id, step: 'profile', done: false })).done).toBe(0)
  })

  it('counts both ticks when two people tick at once, dates the keys, and finishes when all is done', async () => {
    const h = await start({ possessionOn: '2026-12-29' })
    const admin = await w.person('admin', soc.id)
    await Promise.all([desk.api.org.tickStep({ handoverId: h.id, step: 'keys', done: true, on: '2026-12-29' }), admin.api.org.tickStep({ handoverId: h.id, step: 'team', done: true })])
    const [flat] = await w.db.select({ handedOverOn: schema.units.handedOverOn }).from(schema.units).where(eq(schema.units.id, soc.units[0]!.id))
    expect(flat!.handedOverOn).toBe('2026-12-29')
    let last = h
    for (const s of h.steps) last = await desk.api.org.tickStep({ handoverId: h.id, step: s.id, done: true })
    expect(last).toMatchObject({ done: 12, stage: 'done', completedOn: '2026-12-30', next: null })
    expect((await desk.api.org.handovers({})).items).toHaveLength(0)
    expect(await desk.api.org.handovers({ show: 'done' })).toMatchObject({ items: [{ unit: 'A-101' }], counts: { open: 0, soon: 0, done: 1 } })
    expect((await desk.api.org.tickStep({ handoverId: h.id, step: 'call', done: false })).completedOn).toBeNull()
  })

  it('keeps one handover for a flat and records a new date', async () => {
    const h = await start()
    expect(await message(start({ ownerName: 'Someone Else' }))).toBe('A-101 already has a handover. Open that one instead.')
    await start({ id: h.id, possessionOn: '2027-01-20', note: 'Loan papers late' })
    const [admin] = [await w.person('admin', soc.id)]
    expect((await admin.api.society.audit({})).items[0]!.summary).toBe('Pooja changed the handover of A-101: possession moved from 10 Jan 2027 to 20 Jan 2027')
    // Chosen for the wrong flat: it can move until the keys are given.
    expect(await start({ id: h.id, unitId: soc.units[1]!.id })).toMatchObject({ id: h.id, unit: 'A-102' })
    await desk.api.org.tickStep({ handoverId: h.id, step: 'keys', done: true })
    expect(await message(start({ id: h.id, unitId: soc.units[2]!.id }))).toContain('The keys of A-102 have been given')
    expect(await message(start({ unitId: soc.units[3]!.id, possessionOn: '2099-01-01' }))).toContain('years away')
    expect(await message(start({ unitId: soc.units[3]!.id, possessionOn: '2027-02-30' }))).toContain('Pick a date.')
    expect(await message(desk.api.org.tickStep({ handoverId: h.id, step: 'team', done: true, on: '2027-01-02' }))).toBe('That day has not come yet.')
  })

  it('lets head office look across societies or into one, and everyone else only at their own', async () => {
    const other = await w.society('NEE')
    const theirs = await w.person('helpdesk', other.id)
    const h = await start()
    await theirs.api.org.saveHandover({ unitId: other.units[0]!.id, ownerName: 'Dev Shah', possessionOn: '2027-01-02' })
    expect((await hq.api.org.handovers({})).items.map((x) => [x.society, x.ownerName])).toEqual([['NEE Greens', 'Dev Shah'], ['GUL Greens', 'Kavya Rao']])
    expect((await hq.api.org.handovers({ societyId: soc.id })).items).toHaveLength(1)
    expect((await hq.api.org.handovers({ search: 'dev' })).items).toHaveLength(1)
    // A link names one, whether it is finished or far down the list, and never one of another builder.
    const [one] = (await hq.api.org.handovers({ search: 'kavya' })).items
    expect((await hq.api.org.handovers({ id: one!.id, show: 'all' })).items.map((x) => x.ownerName)).toEqual(['Kavya Rao'])
    expect((await (await w.as(hq.token, soc.id)).org.handovers({})).items).toHaveLength(1)
    expect((await theirs.api.org.handovers({ show: 'all' })).items.map((x) => x.ownerName)).toEqual(['Dev Shah'])
    expect((await theirs.api.org.handovers({ societyId: soc.id })).items).toHaveLength(0)
    expect(await message(theirs.api.org.tickStep({ handoverId: h.id, step: 'keys', done: true }))).toBe('We could not find that handover.')
    expect(await message(theirs.api.org.saveHandover({ unitId: soc.units[2]!.id, ownerName: 'Thief', possessionOn: '2027-01-02' }))).toBe('We could not find that flat.')
    for (const role of ['guard', 'technician', 'resident', 'accountant'] as const) expect(await message((await w.person(role, soc.id)).api.org.handovers({}))).toBe('Your role does not allow this.')
  })
})
