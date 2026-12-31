import { and, desc, eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { newId } from '@shared/ids'
import type { SocietySettings } from '@shared/settings'
import { addDays, atTime, DAY, HOUR, istDay, MINUTE } from '@shared/time'
import { schema } from '../db/client'
import { message, World } from '../test/harness'

const { auditLog, bookings, charges, invoices, residents } = schema

type Person = Awaited<ReturnType<World['person']>>
let w: World
let soc: Awaited<ReturnType<World['society']>>
let admin: Person
let desk: Person
let meera: Person
let arun: Person

beforeEach(async () => {
  w = await World.create()
  soc = await w.society()
  admin = await w.person('admin', soc.id, { name: 'Farah' })
  desk = await w.person('helpdesk', soc.id, { name: 'Pooja' })
  meera = await w.person('resident', soc.id, { name: 'Meera', unitIds: [soc.units[0]!.id] })
  arun = await w.person('resident', soc.id, { name: 'Arun', unitIds: [soc.units[1]!.id] })
  w.events.length = 0
})

type Place = Parameters<Person['api']['amenities']['save']>[0]
const court: Place = { name: 'Badminton court', kind: 'badminton', capacity: 1, shared: false, slotMinutes: 60, opensAt: '06:00', closesAt: '22:00', pricePaise: 0, weeklyLimit: 4, advanceDays: 7, needsApproval: false }
const hall: Partial<Place> = { name: 'Community hall', kind: 'hall', slotMinutes: 240, opensAt: '10:00', pricePaise: 2500_00, needsApproval: true, advanceDays: 90 }
const place = async (over: Partial<Place> = {}) => (await admin.api.amenities.save({ ...court, ...over })).id

// The clock starts at 10:30 am on Wednesday, 30 December 2026.
const TODAY = '2026-12-30'
const book = (who: Person, amenityId: string, day: string, time: string, over: { people?: number; note?: string; unitId?: string } = {}) =>
  who.api.amenities.book({ amenityId, unitId: who === arun ? soc.units[1]!.id : soc.units[0]!.id, startsAt: atTime(day, time), ...over })
const slotAt = async (who: Person, amenityId: string, day: string, time: string, unitId?: string) =>
  (await who.api.amenities.slots({ amenityId, day, unitId })).slots.find((s) => s.startsAt.getTime() === atTime(day, time).getTime())!
const chargesOf = (bookingId: string) => w.db.select().from(charges).where(and(eq(charges.source, 'booking'), eq(charges.sourceId, bookingId)))
const latest = async (who: Person) => (await who.api.me.notifications({})).items[0]
const owes = async (unitId: string, dueOn: string, status: 'due' | 'part_paid' | 'paid' | 'void' = 'due') => {
  const id = newId('inv')
  await w.db.insert(invoices).values({ id, societyId: soc.id, unitId, number: newId('no'), period: newId('per'), title: 'Bill', issuedOn: dueOn, dueOn, lines: [], subtotalPaise: 4000_00, totalPaise: 4000_00, status })
  return id
}

describe('times', () => {
  it('cuts the day into slots in Indian time and leaves out a part slot at the end', async () => {
    const id = await place({ slotMinutes: 90 })
    const { slots } = await meera.api.amenities.slots({ amenityId: id, day: '2026-12-31' })
    expect(slots).toHaveLength(10)
    expect(slots[0]).toMatchObject({ startsAt: new Date('2026-12-31T00:30:00Z'), label: '6:00 am to 7:30 am', left: 1, open: true, why: null, mine: null })
    expect(slots.at(-1)!.label).toBe('7:30 pm to 9:00 pm')
  })
  it('closes the times that have already started', async () => {
    const id = await place()
    expect(await slotAt(meera, id, TODAY, '10:00')).toMatchObject({ open: false, why: 'This time has already started.' })
    expect(await slotAt(meera, id, TODAY, '11:00')).toMatchObject({ open: true, why: null })
    expect(await message(book(meera, id, TODAY, '10:00'))).toBe('This time has already started.')
    expect((await meera.api.amenities.slots({ amenityId: id, day: '2026-12-29' })).why).toBe('This day has passed. Choose a later one.')
  })
  it('handles a place that stays open past midnight, and one that is let by the day', async () => {
    const theatre = await place({ name: 'Theatre', kind: 'theatre', opensAt: '18:00', closesAt: '01:00' })
    expect((await meera.api.amenities.slots({ amenityId: theatre, day: '2026-12-31' })).slots.map((s) => s.label)).toEqual(
      ['12:00 am to 1:00 am', '6:00 pm to 7:00 pm', '7:00 pm to 8:00 pm', '8:00 pm to 9:00 pm', '9:00 pm to 10:00 pm', '10:00 pm to 11:00 pm', '11:00 pm to 12:00 am'],
    )
    expect((await book(meera, theatre, '2026-12-31', '00:00')).when).toBe('Thu, 31 Dec, 12:00 am to 1:00 am')
    const room = await place({ name: 'Guest room', kind: 'guest_room', opensAt: '12:00', closesAt: '11:00', slotMinutes: 1440 })
    expect((await meera.api.amenities.slots({ amenityId: room, day: '2026-12-31' })).slots.map((s) => s.label)).toEqual(['12:00 pm to Fri, 1 Jan, 11:00 am'])
    const lawn = await place({ name: 'Lawn', kind: 'bbq', opensAt: '00:00', closesAt: '23:59', slotMinutes: 1440 })
    expect((await meera.api.amenities.slots({ amenityId: lawn, day: '2026-12-31' })).slots).toMatchObject([{ startsAt: atTime('2026-12-31', '00:00'), endsAt: atTime('2027-01-01', '00:00') }])
  })
  it('refuses a time that is not one of the slots', async () => {
    const id = await place()
    for (const time of ['06:30', '05:00', '22:00']) expect(await message(book(meera, id, '2026-12-31', time))).toBe('Badminton court is open from 6:00 am to 10:00 pm. Choose one of the times shown.')
  })
  it('keeps a booking safe when the slot length changes later', async () => {
    const id = await place()
    await book(meera, id, '2026-12-31', '07:00')
    await admin.api.amenities.save({ ...court, id, slotMinutes: 90 })
    const { slots } = await arun.api.amenities.slots({ amenityId: id, day: '2026-12-31' })
    expect(slots.map((s) => s.left).slice(0, 3)).toEqual([0, 0, 1])
    expect(await message(book(arun, id, '2026-12-31', '07:30'))).toBe('This time is full. Choose another one.')
  })
})

describe('booking', () => {
  it('takes the slot, shows it as mine, and as taken to everyone else', async () => {
    const id = await place()
    const b = await book(meera, id, '2026-12-31', '07:00', { note: 'Doubles', people: 4 })
    expect(b).toMatchObject({ amenity: 'Badminton court', unit: 'A-101', status: 'confirmed', when: 'Thu, 31 Dec, 7:00 am to 8:00 am', people: 4, note: 'Doubles', bookedBy: 'Meera', byOffice: false, canCancel: true, amountPaise: 0, phone: null })
    expect(await slotAt(meera, id, '2026-12-31', '07:00')).toMatchObject({ left: 0, open: false, why: 'A-101 already has this time.', mine: { id: b.id, by: 'Meera', status: 'confirmed' } })
    expect(await slotAt(arun, id, '2026-12-31', '07:00')).toMatchObject({ left: 0, open: false, why: 'This time is full. Choose another one.', mine: null })
    expect(await message(book(arun, id, '2026-12-31', '07:00'))).toBe('This time is full. Choose another one.')
    expect((await meera.api.amenities.mine()).upcoming.map((x) => x.id)).toEqual([b.id])
    expect((await arun.api.amenities.mine()).upcoming).toHaveLength(0)
    expect(w.events.some((e) => e.touch.includes('amenities'))).toBe(true)
    expect(await chargesOf(b.id)).toHaveLength(0)
  })
  it('counts people in a shared place and bookings in a private one', async () => {
    const pool = await place({ name: 'Pool', kind: 'pool', shared: true, capacity: 5 })
    await book(meera, pool, '2026-12-31', '07:00', { people: 3 })
    expect((await slotAt(arun, pool, '2026-12-31', '07:00')).left).toBe(2)
    expect(await message(book(arun, pool, '2026-12-31', '07:00', { people: 3 }))).toBe('Only 2 places left at this time.')
    await book(arun, pool, '2026-12-31', '07:00', { people: 2 })
    const courts = await place({ capacity: 2 })
    await book(meera, courts, '2026-12-31', '07:00', { people: 4 })
    expect((await slotAt(arun, courts, '2026-12-31', '07:00')).left).toBe(1)
  })
  it('gives a private place to a flat once, but lets a family share a pool', async () => {
    const dev = await w.person('resident', soc.id, { name: 'Dev', unitIds: [soc.units[0]!.id], relation: 'family' })
    const courts = await place({ capacity: 2 })
    await book(meera, courts, '2026-12-31', '07:00')
    expect(await message(book(dev, courts, '2026-12-31', '07:00'))).toBe('A-101 already has this time.')
    const pool = await place({ name: 'Pool', kind: 'pool', shared: true, capacity: 5 })
    await book(meera, pool, '2026-12-31', '07:00')
    expect(await message(book(meera, pool, '2026-12-31', '07:00'))).toBe('A-101 already has this time.')
    expect(await slotAt(dev, pool, '2026-12-31', '07:00')).toMatchObject({ open: true, mine: { by: 'Meera' } })
    expect((await book(dev, pool, '2026-12-31', '07:00')).status).toBe('confirmed')
  })
  it('opens only so many days ahead', async () => {
    const id = await place()
    expect((await book(meera, id, '2027-01-06', '07:00')).status).toBe('confirmed')
    expect(await message(book(meera, id, '2027-01-07', '07:00'))).toBe('Bookings for Thu, 7 Jan open on Thu, 31 Dec.')
    const day = await meera.api.amenities.slots({ amenityId: id, day: '2027-01-07' })
    expect(day).toMatchObject({ lastDay: '2027-01-06', why: 'Bookings for Thu, 7 Jan open on Thu, 31 Dec.' })
    expect(day.slots.every((s) => !s.open)).toBe(true)
  })
  it('limits a flat from Monday to Sunday, for the whole family, and forgets cancelled bookings', async () => {
    const dev = await w.person('resident', soc.id, { name: 'Dev', unitIds: [soc.units[0]!.id], relation: 'family' })
    const id = await place({ weeklyLimit: 3 })
    const first = await book(meera, id, TODAY, '18:00')
    await book(dev, id, '2027-01-01', '07:00')
    await book(meera, id, '2027-01-03', '21:00')
    const full = 'A-101 has used its 3 bookings here for that week. Cancel one, or choose a day from Mon, 4 Jan.'
    expect(await message(book(dev, id, '2027-01-02', '07:00'))).toBe(full)
    expect(await meera.api.amenities.slots({ amenityId: id, day: '2027-01-02' })).toMatchObject({ weeklyLimit: 3, usedThisWeek: 3, why: full })
    expect((await book(meera, id, '2027-01-04', '06:00')).status).toBe('confirmed')
    expect((await book(arun, id, '2027-01-02', '07:00')).status).toBe('confirmed')
    await meera.api.amenities.cancel({ bookingId: first.id })
    expect((await book(dev, id, '2027-01-02', '08:00')).status).toBe('confirmed')
  })
  it('has no weekly limit when it is set to zero', async () => {
    const id = await place({ weeklyLimit: 0 })
    for (let i = 6; i < 14; i++) await book(meera, id, '2026-12-31', `${String(i).padStart(2, '0')}:00`)
    expect((await meera.api.amenities.mine()).upcoming).toHaveLength(8)
  })
})

describe('any place, on any day, at any hour', () => {
  it('takes exactly the times it offers, says the same when it refuses, and never holds more than fit', async () => {
    // A fixed sequence of dice, so a failure can be repeated.
    let seed = 7
    const dice = (n: number) => {
      seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9) | 0
      return ((seed ^ (seed >>> 13)) >>> 0) % n
    }
    const hour = (halves: number) => `${String(Math.floor(halves / 2)).padStart(2, '0')}:${halves % 2 ? '30' : '00'}`
    const flats = soc.units.slice(0, 4)
    const homes = await Promise.all(flats.map((u) => w.person('resident', soc.id, { unitIds: [u.id] })))
    let [taken, refused] = [0, 0]
    for (let round = 0; round < 25; round++) {
      const shared = dice(2) === 0
      const rules = { id: newId('amn'), societyId: soc.id, name: `Place ${round}`, kind: 'hall' as const, shared, capacity: 1 + dice(shared ? 5 : 2), slotMinutes: [15, 30, 45, 60, 90, 240, 1440][dice(7)]!, opensAt: hour(dice(48)), closesAt: dice(6) ? hour(dice(48)) : '23:59', weeklyLimit: dice(4), advanceDays: 1 + dice(9) }
      await w.db.insert(schema.amenities).values(rules)
      for (let k = 0; k < 14; k++) {
        if (dice(4) === 0) w.later(dice(20) * HOUR + dice(60) * MINUTE)
        const i = dice(4)
        const day = addDays(istDay(w.clock), dice(rules.advanceDays + 3) - 1)
        const { slots } = await homes[i]!.api.amenities.slots({ amenityId: rules.id, day })
        if (!slots.length) continue
        for (const [n, x] of slots.entries()) {
          expect(istDay(x.startsAt)).toBe(day)
          if (n) expect(x.startsAt >= slots[n - 1]!.endsAt).toBe(true)
        }
        const slot = slots[dice(slots.length)]!
        const answer = await homes[i]!.api.amenities.book({ amenityId: rules.id, unitId: flats[i]!.id, startsAt: slot.startsAt }).then(() => null, (e: Error) => e.message)
        if (answer === null) taken++
        else refused++
        const about = `${JSON.stringify(rules)}, ${slot.startsAt.toISOString()} asked at ${w.clock.toISOString()}`
        expect(answer === null, about).toBe(slot.why === null)
        if (slot.startsAt > w.clock) expect(answer, about).toBe(slot.why)
      }
      const all = await w.db.select().from(bookings).where(and(eq(bookings.amenityId, rules.id), eq(bookings.status, 'confirmed')))
      for (const { startsAt } of all) {
        const there = all.filter((b) => b.startsAt <= startsAt && startsAt < b.endsAt)
        expect(shared ? there.reduce((n, b) => n + b.people, 0) : there.length).toBeLessThanOrEqual(rules.capacity)
      }
    }
    expect(taken).toBeGreaterThan(20)
    expect(refused).toBeGreaterThan(20)
  }, 30_000)
})

describe('races', () => {
  const crowd = (n: number) => Promise.all(Array.from({ length: n }, async (_, i) => ({ unitId: soc.units[i % 6]!.id, who: await w.person('resident', soc.id, { unitIds: [soc.units[i % 6]!.id] }) })))
  const won = (tries: PromiseSettledResult<unknown>[]) => tries.filter((t) => t.status === 'fulfilled').length

  it('gives the last court to exactly one of many who tap together', async () => {
    const id = await place({ capacity: 2 })
    const tries = await Promise.allSettled((await crowd(6)).map(({ who, unitId }) => who.api.amenities.book({ amenityId: id, unitId, startsAt: atTime('2026-12-31', '07:00') })))
    expect(won(tries)).toBe(2)
    for (const t of tries) if (t.status === 'rejected') expect((t.reason as Error).message).toBe('This time is full. Choose another one.')
  })
  it('never lets more people into a shared place than it holds', async () => {
    const id = await place({ name: 'Pool', kind: 'pool', shared: true, capacity: 5 })
    const tries = await Promise.allSettled((await crowd(8)).map(({ who, unitId }) => who.api.amenities.book({ amenityId: id, unitId, people: 2, startsAt: atTime('2026-12-31', '07:00') })))
    expect(won(tries)).toBe(2)
    expect((await slotAt(meera, id, '2026-12-31', '07:00')).left).toBe(1)
  })
  it('holds the weekly limit when one flat taps many times at once', async () => {
    const id = await place({ weeklyLimit: 2 })
    const tries = await Promise.allSettled(['06:00', '07:00', '08:00', '09:00', '10:00'].map((time) => book(meera, id, '2026-12-31', time)))
    expect(won(tries)).toBe(2)
  })
  it('makes one booking and one charge from a double tap', async () => {
    const id = await place({ name: 'Pool', kind: 'pool', shared: true, capacity: 5, pricePaise: 100_00 })
    expect(won(await Promise.allSettled([1, 2, 3].map(() => book(meera, id, '2026-12-31', '07:00'))))).toBe(1)
    expect(await w.db.select().from(charges).where(eq(charges.unitId, soc.units[0]!.id))).toHaveLength(1)
  })
  it('answers a request once, and never leaves a charge on a booking cancelled at the same moment', async () => {
    const id = await place(hall)
    const one = await book(meera, id, '2027-01-02', '10:00')
    expect(won(await Promise.allSettled([desk, admin, desk].map((p) => p.api.amenities.decide({ bookingId: one.id, answer: 'confirm' }))))).toBe(1)
    expect(await chargesOf(one.id)).toHaveLength(1)
    const two = await book(meera, id, '2027-01-03', '10:00')
    await Promise.allSettled([desk.api.amenities.decide({ bookingId: two.id, answer: 'confirm' }), meera.api.amenities.cancel({ bookingId: two.id })])
    const [after] = await w.db.select().from(bookings).where(eq(bookings.id, two.id))
    expect(await chargesOf(two.id)).toHaveLength(after!.status === 'confirmed' ? 1 : 0)
  })
})

describe('paying', () => {
  it('puts a confirmed paid booking on the next bill, and takes it off when cancelled', async () => {
    const id = await place({ ...hall, needsApproval: false })
    const b = await book(meera, id, '2027-01-02', '10:00')
    expect(await chargesOf(b.id)).toMatchObject([{ societyId: soc.id, unitId: soc.units[0]!.id, label: 'Community hall, Sat, 2 Jan, 10:00 am to 2:00 pm', amountPaise: 2500_00, taxable: true, invoiceId: null, createdBy: meera.userId }])
    expect(w.events.some((e) => e.touch.includes('billing') && e.to?.unitIds?.includes(soc.units[0]!.id))).toBe(true)
    expect(await meera.api.amenities.cancel({ bookingId: b.id })).toEqual({ ok: true, onBill: null })
    expect(await chargesOf(b.id)).toHaveLength(0)
    expect((await meera.api.amenities.mine()).past[0]).toMatchObject({ id: b.id, status: 'cancelled', canCancel: false })
    expect((await slotAt(arun, id, '2027-01-02', '10:00')).open).toBe(true)
  })
  it('leaves a charge that is already on a bill, and says which bill', async () => {
    const id = await place({ ...hall, needsApproval: false })
    const b = await book(meera, id, '2027-01-02', '10:00')
    const [bill] = await w.db.insert(invoices).values({ id: newId('inv'), societyId: soc.id, unitId: soc.units[0]!.id, number: 'GUL/26-27/00042', period: '2027-01', title: 'January', issuedOn: '2027-01-01', dueOn: '2027-01-11', lines: [], subtotalPaise: 2500_00, totalPaise: 2500_00 }).returning()
    await w.db.update(charges).set({ invoiceId: bill!.id }).where(eq(charges.sourceId, b.id))
    expect(await meera.api.amenities.cancel({ bookingId: b.id })).toEqual({ ok: true, onBill: 'GUL/26-27/00042' })
    expect(await chargesOf(b.id)).toHaveLength(1)
    const [note] = await w.db.select().from(auditLog).where(eq(auditLog.entityId, b.id))
    expect(note!.summary).toBe("Meera cancelled A-101's booking of Community hall on Sat, 2 Jan, 10:00 am to 2:00 pm. The ₹2,500 is already on bill GUL/26-27/00042")
  })
  it('keeps the price the family agreed to when it goes up later', async () => {
    const id = await place(hall)
    const b = await book(meera, id, '2027-01-02', '10:00')
    await admin.api.amenities.save({ ...court, ...hall, id, pricePaise: 3000_00 })
    await desk.api.amenities.decide({ bookingId: b.id, answer: 'confirm' })
    expect(await chargesOf(b.id)).toMatchObject([{ amountPaise: 2500_00 }])
  })
})

describe('requests the office answers', () => {
  it('holds the place while waiting, charges only once confirmed, and tells the family', async () => {
    const id = await place(hall)
    const b = await book(meera, id, '2027-01-02', '10:00', { note: 'Diya turns five', people: 60 })
    expect(b).toMatchObject({ status: 'pending', amountPaise: 2500_00 })
    expect(await chargesOf(b.id)).toHaveLength(0)
    expect(await latest(desk)).toMatchObject({ kind: 'booking_asked', title: 'A-101 asked for Community hall', link: `/bookings?id=${b.id}` })
    expect(await message(book(arun, id, '2027-01-02', '10:00'))).toBe('This time is full. Choose another one.')
    expect((await desk.api.amenities.calendar({})).waiting).toMatchObject([{ id: b.id, unit: 'A-101', bookedBy: 'Meera', phone: meera.phone, note: 'Diya turns five', people: 60 }])
    expect(await desk.api.amenities.decide({ bookingId: b.id, answer: 'confirm' })).toMatchObject({ status: 'confirmed', decidedBy: 'Pooja', note: 'Diya turns five' })
    expect(await chargesOf(b.id)).toHaveLength(1)
    expect(await latest(meera)).toMatchObject({ kind: 'booking', title: 'Community hall booking confirmed', body: 'Sat, 2 Jan, 10:00 am to 2:00 pm', link: `/bookings?id=${b.id}` })
    expect(await message(admin.api.amenities.decide({ bookingId: b.id, answer: 'reject', reason: 'Painting' }))).toBe('This request has already been dealt with.')
    // The office may already be setting up chairs, so it hears about it when the family changes its mind.
    await meera.api.amenities.cancel({ bookingId: b.id })
    expect(await latest(desk)).toMatchObject({ kind: 'booking', title: 'A-101, Community hall booking cancelled', body: 'Sat, 2 Jan, 10:00 am to 2:00 pm' })
  })
  it('frees the place when declined, with a reason the family can read', async () => {
    const id = await place(hall)
    const b = await book(meera, id, '2027-01-02', '10:00', { note: 'Diya turns five' })
    expect(await message(desk.api.amenities.decide({ bookingId: b.id, answer: 'reject' }))).toBe('Say why, so the family can plan around it.')
    await desk.api.amenities.decide({ bookingId: b.id, answer: 'reject', reason: 'The hall is being painted' })
    expect((await meera.api.amenities.mine()).past[0]).toMatchObject({ status: 'rejected', note: 'Diya turns five\nDeclined: The hall is being painted', decidedBy: 'Pooja', canCancel: false })
    expect((await latest(meera))!.body).toBe('Sat, 2 Jan, 10:00 am to 2:00 pm. The hall is being painted')
    expect(await chargesOf(b.id)).toHaveLength(0)
    expect((await book(arun, id, '2027-01-02', '10:00')).status).toBe('pending')
    expect(await message(meera.api.amenities.cancel({ bookingId: b.id }))).toBe('The office declined this request, so there is nothing to cancel.')
  })
  it('reads as declined when its time comes without an answer, and stops counting', async () => {
    const id = await place({ ...hall, weeklyLimit: 1 })
    const b = await book(meera, id, TODAY, '14:00')
    expect(await message(book(meera, id, '2026-12-31', '14:00'))).toContain('has used its 1 booking here')
    w.later(4 * HOUR)
    expect(await meera.api.amenities.mine()).toMatchObject({ upcoming: [], past: [{ id: b.id, status: 'rejected', note: 'The office did not answer in time.', canCancel: false }] })
    expect(await message(desk.api.amenities.decide({ bookingId: b.id, answer: 'confirm' }))).toBe('This time has already passed, so there is nothing left to decide.')
    expect((await desk.api.amenities.calendar({})).waiting).toHaveLength(0)
    expect((await book(meera, id, '2026-12-31', '14:00')).status).toBe('pending')
  })
})

describe('flats that are far behind on dues', () => {
  const paused = 'Bookings for A-101 are paused because a bill is more than 60 days late. Pay it under Bills and they open again as soon as the payment is confirmed. If you need more time, please talk to the office.'
  it('pauses bookings after the set number of days, kindly, and only for that flat', async () => {
    const id = await place()
    await owes(soc.units[0]!.id, '2026-10-31') // exactly 60 days
    expect((await book(meera, id, '2026-12-31', '07:00')).status).toBe('confirmed')
    await owes(soc.units[0]!.id, '2026-10-30', 'part_paid') // 61 days
    expect(await message(book(meera, id, '2026-12-31', '08:00'))).toBe(paused)
    expect(await message(desk.api.amenities.bookFor({ amenityId: id, unitId: soc.units[0]!.id, startsAt: atTime('2026-12-31', '08:00') }))).toBe(paused)
    expect(await meera.api.amenities.slots({ amenityId: id, day: '2026-12-31' })).toMatchObject({ why: paused })
    expect((await book(arun, id, '2026-12-31', '08:00')).status).toBe('confirmed')
  })
  it('opens again once the bill is paid or void, and never pauses when the society has switched it off', async () => {
    const id = await place()
    await owes(soc.units[0]!.id, '2026-08-01', 'paid')
    await owes(soc.units[0]!.id, '2026-08-01', 'void')
    expect((await book(meera, id, '2026-12-31', '07:00')).status).toBe('confirmed')
    await owes(soc.units[0]!.id, '2026-08-01')
    expect(await message(book(meera, id, '2026-12-31', '08:00'))).toBe(paused)
    const off = (s: SocietySettings) => void (s.holdBookingsAfterDays = 0)
    const other = await w.society('OFF', off)
    const boss = await w.person('admin', other.id)
    const ravi = await w.person('resident', other.id, { unitIds: [other.units[0]!.id] })
    await w.db.insert(invoices).values({ id: newId('inv'), societyId: other.id, unitId: other.units[0]!.id, number: '1', period: '2026-01', title: 'Bill', issuedOn: '2026-01-01', dueOn: '2026-01-11', lines: [], subtotalPaise: 1, totalPaise: 1 })
    const there = (await boss.api.amenities.save(court)).id
    expect((await ravi.api.amenities.book({ amenityId: there, unitId: other.units[0]!.id, startsAt: atTime('2026-12-31', '07:00') })).status).toBe('confirmed')
  })
})

describe('cancelling', () => {
  it('is free until the start, and not after', async () => {
    const id = await place()
    const soon = await book(meera, id, TODAY, '11:00')
    const later = await book(meera, id, TODAY, '12:00')
    w.later(29 * MINUTE)
    await meera.api.amenities.cancel({ bookingId: soon.id })
    expect(await message(meera.api.amenities.cancel({ bookingId: soon.id }))).toBe('This booking is already cancelled.')
    w.clock = atTime(TODAY, '12:00')
    expect(await message(book(arun, id, TODAY, '12:00'))).toBe('This time has already started.')
    expect(await message(meera.api.amenities.cancel({ bookingId: later.id }))).toBe('This booking has already started, so it can no longer be cancelled.')
    expect((await meera.api.amenities.mine()).upcoming).toMatchObject([{ id: later.id, canCancel: false }])
  })
  it('lets the office cancel for any flat, with a reason that reaches the family', async () => {
    const id = await place()
    const b = await book(meera, id, '2026-12-31', '07:00')
    expect(await message(desk.api.amenities.cancel({ bookingId: b.id }))).toBe('Say why, so the family knows.')
    await desk.api.amenities.cancel({ bookingId: b.id, reason: 'The floor is wet' })
    expect(await latest(meera)).toMatchObject({ title: 'Badminton court booking cancelled', body: 'Thu, 31 Dec, 7:00 am to 8:00 am. The floor is wet' })
    expect((await meera.api.amenities.mine()).past[0]).toMatchObject({ status: 'cancelled', note: 'Cancelled by the office: The floor is wet', decidedBy: 'Pooja' })
  })
  it('keeps other flats and other societies away', async () => {
    const id = await place()
    const b = await book(meera, id, '2026-12-31', '07:00')
    expect(await message(arun.api.amenities.cancel({ bookingId: b.id }))).toBe('We could not find that booking.')
    const other = await w.society('NEE')
    const outsider = await w.person('helpdesk', other.id)
    expect(await message(outsider.api.amenities.cancel({ bookingId: b.id, reason: 'x' }))).toBe('We could not find that booking.')
    expect(await message(outsider.api.amenities.decide({ bookingId: b.id, answer: 'confirm' }))).toBe('We could not find that booking.')
    expect((await meera.api.amenities.mine()).upcoming).toHaveLength(1)
  })
})

describe('the desk', () => {
  it('books for a family that phoned: confirmed at once, charged, and the family is told', async () => {
    const id = await place(hall)
    const b = await desk.api.amenities.bookFor({ amenityId: id, unitId: soc.units[0]!.id, startsAt: atTime('2027-01-02', '10:00'), people: 40 })
    expect(b).toMatchObject({ status: 'confirmed', unit: 'A-101', bookedBy: 'Pooja', byOffice: true, phone: null })
    expect(await chargesOf(b.id)).toHaveLength(1)
    expect((await latest(meera))!.title).toBe('Community hall booking confirmed')
    expect((await meera.api.amenities.mine()).upcoming).toMatchObject([{ id: b.id, byOffice: true, canCancel: true }])
    // The desk can serve two flats at the same time in a shared place, and is never shown their bookings as its own.
    const pool = await place({ name: 'Pool', kind: 'pool', shared: true, capacity: 5 })
    for (const u of soc.units.slice(0, 2)) await desk.api.amenities.bookFor({ amenityId: pool, unitId: u.id, startsAt: atTime('2026-12-31', '07:00') })
    expect(await message(desk.api.amenities.bookFor({ amenityId: pool, unitId: soc.units[0]!.id, startsAt: atTime('2026-12-31', '07:00') }))).toBe('A-101 already has this time.')
    expect((await desk.api.amenities.list()).every((a) => a.myNext === null)).toBe(true)
    expect(await desk.api.amenities.mine()).toEqual({ upcoming: [], past: [], more: false })
  })
  it('sees the times as the flat it is helping would', async () => {
    const id = await place({ weeklyLimit: 1 })
    const b = await book(meera, id, '2026-12-31', '07:00')
    expect(await slotAt(desk, id, '2026-12-31', '07:00', soc.units[0]!.id)).toMatchObject({ mine: { id: b.id, by: 'Meera' }, open: false })
    expect(await desk.api.amenities.slots({ amenityId: id, day: '2026-12-31', unitId: soc.units[0]!.id })).toMatchObject({ flat: { label: 'A-101' }, usedThisWeek: 1 })
    expect(await desk.api.amenities.slots({ amenityId: id, day: '2026-12-31' })).toMatchObject({ flat: null, usedThisWeek: 0, why: null })
  })
  it('shows a range of days, one place or all, with cancelled ones only when asked', async () => {
    const id = await place()
    const pool = await place({ name: 'Pool', kind: 'pool', shared: true, capacity: 5 })
    const a = await book(meera, id, '2026-12-31', '07:00')
    await book(arun, id, '2027-01-05', '07:00')
    await book(arun, pool, '2027-01-02', '09:00')
    const week = await desk.api.amenities.calendar({})
    expect(week).toMatchObject({ from: TODAY, to: addDays(TODAY, 6), more: false, waiting: [] })
    expect(week.bookings.map((b) => `${b.amenity} ${b.unit}`)).toEqual(['Badminton court A-101', 'Pool A-102', 'Badminton court A-102'])
    expect((await desk.api.amenities.calendar({ from: '2026-12-31', to: '2027-01-02', amenityId: id })).bookings).toHaveLength(1)
    await meera.api.amenities.cancel({ bookingId: a.id })
    expect((await desk.api.amenities.calendar({ from: '2026-12-31', to: '2026-12-31' })).bookings).toHaveLength(0)
    expect((await desk.api.amenities.calendar({ from: '2026-12-31', to: '2026-12-31', cancelled: true })).bookings).toMatchObject([{ status: 'cancelled' }])
    expect(await message(desk.api.amenities.calendar({ from: '2027-01-02', to: '2027-01-01' }))).toBe('The last day has to come after the first.')
    expect(await message(desk.api.amenities.calendar({ from: '2027-01-02', to: '2027-04-01' }))).toBe('Choose a month at most.')
  })
})

describe('the list of places', () => {
  it('says what is open, how free it is now, and what I have next', async () => {
    const pool = await place({ name: 'Pool', kind: 'pool', shared: true, capacity: 5, sort: 1, rules: ['Shower first'] })
    const night = await place({ name: 'Theatre', kind: 'theatre', opensAt: '20:00', closesAt: '01:00', sort: 2 })
    await book(meera, pool, TODAY, '11:00', { people: 2 })
    const next = await book(meera, pool, '2026-12-31', '07:00')
    w.later(45 * MINUTE)
    const mine = await meera.api.amenities.list()
    expect(mine.map((a) => a.id)).toEqual([pool, night])
    expect(mine[0]).toMatchObject({ hours: '6:00 am to 10:00 pm', openNow: true, freeNow: 3, rules: ['Shower first'], myNext: { id: next.id, when: 'Thu, 31 Dec, 7:00 am to 8:00 am' } })
    expect(mine[1]).toMatchObject({ openNow: false, freeNow: 0, myNext: null })
    expect((await arun.api.amenities.list())[0]!.myNext).toBeNull()
    w.clock = atTime('2026-12-31', '00:30')
    expect((await meera.api.amenities.list()).map((a) => a.openNow)).toEqual([false, true])
  })
  it('is shown to every member, and only for their own society', async () => {
    await place()
    const guard = await w.person('guard', soc.id)
    const hq = await w.person('hq', null)
    expect(await guard.api.amenities.list()).toHaveLength(1)
    expect(await (await w.as(hq.token, soc.id)).amenities.list()).toHaveLength(1)
    const other = await w.society('NEE')
    const outsider = await w.person('resident', other.id, { unitIds: [other.units[0]!.id] })
    expect(await outsider.api.amenities.list()).toHaveLength(0)
  })
})

describe('setting places up', () => {
  it('adds and changes a place, and writes down what changed', async () => {
    const id = await place()
    await admin.api.amenities.save({ ...court, id, pricePaise: 100_00, closesAt: '21:00', advanceDays: 1 })
    expect((await meera.api.amenities.list())[0]).toMatchObject({ pricePaise: 100_00, hours: '6:00 am to 9:00 pm', status: 'open' })
    const [entry] = await w.db.select().from(auditLog).where(and(eq(auditLog.entityId, id), eq(auditLog.action, 'amenity.change')))
    expect(entry!.summary).toBe('Farah changed Badminton court: the price from free to ₹100, the hours to 6:00 am to 9:00 pm, booking ahead from 7 to 1 day')
    expect(await message(admin.api.amenities.save({ ...court, name: 'badminton COURT' }))).toBe('There is already a place called badminton COURT. Give this one another name.')
    expect(await message(admin.api.amenities.save({ ...court, name: ' ' }))).toContain('Enter a name.')
    expect(await message(admin.api.amenities.save({ ...court, name: 'Gym', slotMinutes: 5 }))).toContain('A slot is 15 minutes at least.')
  })
  it('closes with a reason, stops new bookings, and leaves what stands unless asked', async () => {
    const id = await place({ pricePaise: 100_00 })
    const a = await book(meera, id, '2026-12-31', '07:00')
    const b = await book(arun, id, '2027-01-02', '07:00')
    expect(await message(admin.api.amenities.setStatus({ amenityId: id, status: 'closed' }))).toBe('Say why it is closed and until when, so people can plan.')
    expect(await admin.api.amenities.setStatus({ amenityId: id, status: 'closed', note: 'New floor, back on Monday' })).toEqual({ ok: true, upcoming: 2, cancelled: 0, onBills: [] })
    expect((await meera.api.amenities.list())[0]).toMatchObject({ status: 'closed', openNow: false, closedNote: 'New floor, back on Monday' })
    expect(await message(book(meera, id, '2027-01-04', '07:00'))).toBe('Badminton court is closed. New floor, back on Monday')
    expect(await admin.api.amenities.setStatus({ amenityId: id, status: 'closed', note: 'Needs a month', cancelBookings: true })).toEqual({ ok: true, upcoming: 0, cancelled: 2, onBills: [] })
    expect((await latest(arun))!.body).toBe('Sat, 2 Jan, 7:00 am to 8:00 am. Needs a month')
    for (const x of [a, b]) expect(await chargesOf(x.id)).toHaveLength(0)
    await admin.api.amenities.setStatus({ amenityId: id, status: 'open' })
    expect((await book(meera, id, '2027-01-04', '07:00')).status).toBe('confirmed')
    const [entry] = await w.db.select().from(auditLog).where(eq(auditLog.entityId, id)).orderBy(desc(auditLog.id)).limit(1)
    expect(entry!.summary).toBe('Farah opened Badminton court again')
  })
  it('names the bills that already had the money for what was cancelled', async () => {
    const id = await place({ pricePaise: 100_00 })
    const billed = await book(meera, id, '2026-12-31', '07:00')
    await book(arun, id, '2027-01-02', '07:00')
    await w.db.update(charges).set({ invoiceId: await owes(soc.units[0]!.id, '2027-01-10') }).where(eq(charges.sourceId, billed.id))
    const [bill] = await w.db.select().from(invoices).where(eq(invoices.unitId, soc.units[0]!.id))
    expect(await admin.api.amenities.setStatus({ amenityId: id, status: 'closed', note: 'Needs a month', cancelBookings: true })).toEqual({ ok: true, upcoming: 0, cancelled: 2, onBills: [{ unit: 'A-101', number: bill!.number, amountPaise: 100_00 }] })
    const [entry] = await w.db.select().from(auditLog).where(eq(auditLog.entityId, id)).orderBy(desc(auditLog.id)).limit(1)
    expect(entry!.summary).toBe(`Farah closed Badminton court: Needs a month. 2 bookings cancelled. The ₹100 for A-101 is already on bill ${bill!.number}`)
  })
})

describe('who may do what', () => {
  it('keeps each role to its own part', async () => {
    const id = await place()
    const no = 'Your role does not allow this.'
    const guard = await w.person('guard', soc.id)
    const accountant = await w.person('accountant', soc.id)
    expect(await message(book(guard, id, '2026-12-31', '07:00'))).toBe(no)
    expect(await message(desk.api.amenities.book({ amenityId: id, unitId: soc.units[0]!.id, startsAt: atTime('2026-12-31', '07:00') }))).toBe(no)
    expect(await message(meera.api.amenities.bookFor({ amenityId: id, unitId: soc.units[1]!.id, startsAt: atTime('2026-12-31', '07:00') }))).toBe(no)
    expect(await message(meera.api.amenities.calendar({}))).toBe(no)
    expect(await message(accountant.api.amenities.decide({ bookingId: 'bkg_x', answer: 'confirm' }))).toBe(no)
    expect(await message(desk.api.amenities.save(court))).toBe(no)
    expect(await message(desk.api.amenities.setStatus({ amenityId: id, status: 'open' }))).toBe(no)
    expect(await message((await w.as(null)).amenities.list())).toBe('Please sign in again.')
  })
  it('keeps one flat from booking as another, and a newcomer from booking at all', async () => {
    const id = await place()
    expect(await message(book(meera, id, '2026-12-31', '07:00', { unitId: soc.units[1]!.id }))).toBe('We could not find that flat.')
    expect(await message(meera.api.amenities.slots({ amenityId: id, day: '2026-12-31', unitId: soc.units[1]!.id }))).toBe('We could not find that flat.')
    const newcomer = await w.person('resident', soc.id, { unitIds: [soc.units[0]!.id], status: 'pending' })
    expect(await message(book(newcomer, id, '2026-12-31', '07:00'))).toBe('The office has to confirm your flat first.')
  })
  it('keeps one society out of another', async () => {
    const id = await place()
    const other = await w.society('NEE')
    const outsider = await w.person('resident', other.id, { unitIds: [other.units[0]!.id] })
    const boss = await w.person('admin', other.id)
    const missing = 'We could not find that place.'
    expect(await message(outsider.api.amenities.book({ amenityId: id, unitId: other.units[0]!.id, startsAt: atTime('2026-12-31', '07:00') }))).toBe(missing)
    expect(await message(outsider.api.amenities.slots({ amenityId: id, day: '2026-12-31' }))).toBe(missing)
    expect(await message(boss.api.amenities.save({ ...court, id }))).toBe(missing)
    expect(await message(boss.api.amenities.setStatus({ amenityId: id, status: 'closed', note: 'x' }))).toBe(missing)
    expect(await message(boss.api.amenities.bookFor({ amenityId: id, unitId: soc.units[0]!.id, startsAt: atTime('2026-12-31', '07:00') }))).toBe('We could not find that flat.')
    expect((await boss.api.amenities.calendar({})).bookings).toHaveLength(0)
  })
  it('follows who lives in the flat: not the owner who let it, and not the family before', async () => {
    const id = await place()
    const old = await book(meera, id, '2026-12-31', '07:00')
    await w.db.update(residents).set({ livesHere: false }).where(eq(residents.userId, meera.userId))
    w.later(DAY / 2)
    const kavya = await w.person('resident', soc.id, { name: 'Kavya', unitIds: [soc.units[0]!.id], relation: 'tenant' })
    const hers = await book(kavya, id, '2027-01-01', '07:00')
    expect((await kavya.api.amenities.mine()).upcoming.map((b) => b.id)).toEqual([hers.id])
    expect(await message(kavya.api.amenities.cancel({ bookingId: old.id }))).toBe('We could not find that booking.')
    expect((await slotAt(kavya, id, '2026-12-31', '07:00')).mine).toBeNull()
    expect((await meera.api.amenities.mine()).upcoming.map((b) => b.id)).toEqual([old.id])
    expect(await message(meera.api.amenities.cancel({ bookingId: hers.id }))).toBe('We could not find that booking.')
    const away = 'Bookings are for the people living in the flat. The office can book for you if you need a place.'
    expect(await message(book(meera, id, '2027-01-02', '07:00'))).toBe(away)
    const day = await meera.api.amenities.slots({ amenityId: id, day: '2027-01-02' })
    expect(day).toMatchObject({ flat: null, why: away })
    expect(day.slots.every((s) => !s.open && s.why === away)).toBe(true)
    await meera.api.amenities.cancel({ bookingId: old.id })
    expect(istDay(w.clock)).toBe(TODAY)
  })
})
