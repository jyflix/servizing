import { and, asc, eq, isNull, sql } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { newId, secretToken } from '@shared/ids'
import type { SocietySettings } from '@shared/settings'
import { addDays, atTime, DAY, HOUR, istDay, MINUTE } from '@shared/time'
import { runDueJobs, type Job } from '../core/jobs'
import { migrate, rows, schema } from '../db/client'
import { openDatabase, type Database } from '../host/database'
import { freshPostgres, TEST_DATABASE_URL } from '../host/testdb'
import { allJobs } from '../jobs'
import { World } from '../test/harness'

type Person = Awaited<ReturnType<World['person']>>
const { allocations, amenities, attendance, bookings, charges, files, invoices, notifications, payments, tickets, units, workOrders } = schema

/** ₹5,000 a flat and nothing else. */
const plain = (s: SocietySettings) => Object.assign(s.billing, { fixedPaisePerSqft: 5_00, servicePct: 0, capitalPaisePerSqft: 0, commonPowerPaise: 0, waterPaise: 0, gst: 'none' })
const job = (name: string) => allJobs.find((j) => j.name === name)!
/** Anything that is not one of our own sentences: a deadlock, a broken rule of the database, a lost connection. */
const ODD = /deadlock|duplicate key|could not serialize|Failed query|violates|timeout|terminated/i

/** The tests on PGlite take turns on one connection. Here ten calls really run at the same time. */
describe.skipIf(!TEST_DATABASE_URL)('at the same moment, on a real Postgres', () => {
  let pgdb: Awaited<ReturnType<typeof freshPostgres>>
  let database: Database
  const w = new World()
  let soc: Awaited<ReturnType<World['society']>>
  let [vikram, second, farah, pooja, anil, raju]: Person[] = []
  let homes: Person[]
  const flat = (i: number) => soc.units[i]!.id

  beforeAll(async () => {
    pgdb = await freshPostgres()
    database = await openDatabase({ databaseUrl: pgdb.url, dataDir: '' })
    await migrate(database.db)
    w.db = database.db
    w.orgId = newId('org')
    await w.db.insert(schema.orgs).values({ id: w.orgId, name: 'Vriksha Homes' })
  })
  afterAll(async () => {
    await database.close()
    await pgdb.drop()
  })
  beforeEach(async () => {
    w.clock = new Date('2026-12-30T05:00:00Z')
    soc = await w.society(secretToken(5).toUpperCase(), plain)
    ;[vikram, second] = [await w.person('accountant', soc.id), await w.person('accountant', soc.id)]
    ;[farah, pooja] = [await w.person('admin', soc.id), await w.person('helpdesk', soc.id)]
    ;[anil, raju] = [await w.person('supervisor', soc.id), await w.person('technician', soc.id, { skills: ['plumber'] })]
    homes = await Promise.all(soc.units.map((u) => w.person('resident', soc.id, { unitIds: [u.id] })))
  })

  /** Runs them together. Being refused in our own words is fine. */
  const together = async (calls: Promise<unknown>[]) => {
    const done = await Promise.allSettled(calls)
    const refused = done.flatMap((d) => (d.status === 'rejected' ? [(d.reason as Error).message] : []))
    expect(refused.filter((m) => ODD.test(m))).toEqual([])
    return { ok: done.length - refused.length, refused }
  }
  const place = async (over: Partial<typeof amenities.$inferInsert>) => {
    const id = newId('amn')
    await w.db.insert(amenities).values({ id, societyId: soc.id, name: 'Party hall', kind: 'hall', opensAt: '06:00', closesAt: '22:00', weeklyLimit: 0, advanceDays: 300, ...over })
    return id
  }
  /** What must be true of the money whatever happened together. */
  const checkBooks = async () => {
    const bills = await w.db.select().from(invoices).where(eq(invoices.societyId, soc.id))
    const money = await w.db.select().from(payments).where(eq(payments.societyId, soc.id))
    const used = (await w.db.select({ a: allocations }).from(allocations).innerJoin(payments, eq(payments.id, allocations.paymentId)).where(eq(payments.societyId, soc.id))).map((x) => x.a)
    const on = (id: string) => used.reduce((n, a) => n + (a.invoiceId === id ? a.amountPaise : 0), 0)
    const from = (id: string) => used.reduce((n, a) => n + (a.paymentId === id ? a.amountPaise : 0), 0)
    for (const p of money) expect(from(p.id)).toBeLessThanOrEqual(p.status === 'confirmed' ? p.amountPaise : 0)
    for (const b of bills) {
      const owed = b.totalPaise + b.latePaise - b.paidPaise
      expect(b.paidPaise).toBe(on(b.id))
      expect(b.status).toBe(b.status === 'void' ? 'void' : owed === 0 ? 'paid' : b.paidPaise ? 'part_paid' : 'due')
      if (b.status === 'due' || b.status === 'part_paid') expect(money.filter((p) => p.unitId === b.unitId && p.status === 'confirmed').reduce((n, p) => n + p.amountPaise - from(p.id), 0)).toBe(0)
    }
    const numbers = [...bills.map((b) => b.number), ...money.flatMap((p) => p.receiptNo ?? [])]
    for (const series of new Set(numbers.map((n) => n.slice(0, -5)))) {
      const mine = numbers.filter((n) => n.startsWith(series)).map((n) => Number(n.slice(-5))).sort((a, b) => a - b)
      expect(mine).toEqual(mine.map((_, i) => i + 1))
    }
    return bills
  }

  it('has told every connection not to compile what it is asked', async () => {
    const said = await Promise.all(Array.from({ length: 6 }, () => rows<{ jit: string }>(w.db, sql`select current_setting('jit') as jit, pg_sleep(0.05)`)))
    expect(said.flat().map((r) => r.jit)).toEqual(Array(6).fill('off'))
  })

  it('bills go out once, all at one rate', async () => {
    await together([vikram!, second!, farah!, vikram!].map((p) => p.api.billing.issue({ month: '2026-12' })))
    expect(await checkBooks()).toHaveLength(6)
    await together([vikram!.api.billing.issue({ month: '2027-01' }), second!.api.billing.changeRates({ perSqftPaise: 520, effectiveOn: '2027-01-01', reason: 'Wages' }), farah!.api.billing.issue({ month: '2027-01' })])
    const january = (await checkBooks()).filter((b) => b.period === '2027-01')
    expect(january).toHaveLength(6)
    expect(new Set(january.map((b) => b.totalPaise)).size).toBe(1)
  })

  it('everything happens to the same three flats, many times over', async () => {
    let seed = 5
    const dice = (n: number) => {
      seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9) | 0
      return ((seed ^ (seed >>> 13)) >>> 0) % n
    }
    const pick = <T,>(list: T[]): T | undefined => list[dice(list.length || 1)]
    const hall = await place({ pricePaise: 300_00 })
    let [utr, hour] = [300000000000, 0]
    for (let round = 0; round < 10; round++) {
      const money = await w.db.select().from(payments).where(eq(payments.societyId, soc.id)).orderBy(asc(payments.reference))
      const bills = await w.db.select().from(invoices).where(and(eq(invoices.societyId, soc.id))).orderBy(asc(invoices.number))
      const booked = await w.db.select().from(bookings).where(and(eq(bookings.societyId, soc.id), eq(bookings.status, 'confirmed'))).orderBy(asc(bookings.startsAt))
      const today = istDay(w.clock)
      const calls = Array.from({ length: 12 }, async () => {
        const i = dice(3)
        const amountPaise = (1 + dice(60)) * 100_00
        const [claimed, cheque] = [pick(money.filter((p) => p.status === 'submitted')), pick(money.filter((p) => p.status === 'confirmed' && p.method === 'cheque'))]
        const [bill, booking] = [pick(bills.filter((b) => b.status !== 'void' && soc.units.slice(0, 3).some((u) => u.id === b.unitId))), pick(booked.filter((b) => b.startsAt > w.clock))]
        switch (dice(9)) {
          case 0: return vikram!.api.billing.issue({ month: today.slice(0, 7) })
          case 1: return vikram!.api.billing.record({ unitId: flat(i), amountPaise, method: 'cheque', reference: String(++utr), paidOn: addDays(today, -dice(9)) })
          case 2: return pooja!.api.billing.record({ unitId: flat(i), amountPaise, method: 'cheque', reference: String(++utr) })
          case 3: return homes[i]!.api.billing.claim({ amountPaise, method: 'upi', reference: String(++utr), paidOn: today })
          case 4: return claimed && second!.api.billing.decide({ paymentId: claimed.id, decision: 'confirm' })
          case 5: return cheque && second!.api.billing.bounce({ paymentId: cheque.id, reason: 'Funds insufficient', chargePaise: 100_00 })
          case 6: return bill && farah!.api.billing.voidInvoice({ invoiceId: bill.id, reason: 'A mistake in the bill' })
          case 7: return homes[i]!.api.amenities.book({ amenityId: hall, unitId: flat(i), startsAt: atTime(addDays(today, 2 + Math.floor(++hour / 14)), `${String(7 + (hour % 14)).padStart(2, '0')}:00`) })
          default: return booking && pooja!.api.amenities.cancel({ bookingId: booking.id, reason: 'They rang' })
        }
      })
      await together([...calls, job('billing.interest').run(w.services)])
      await checkBooks()
      w.later(dice(9) * DAY + dice(20) * HOUR)
    }
    // Nobody will be billed for an evening that was called off.
    const waiting = await w.db.select({ status: bookings.status }).from(charges).innerJoin(bookings, eq(bookings.id, charges.sourceId)).where(and(eq(charges.societyId, soc.id), isNull(charges.invoiceId), isNull(charges.waivedAt)))
    expect(waiting.filter((c) => c.status !== 'confirmed')).toEqual([])
  }, 60_000)

  it('a payment that is confirmed while the society lowers its interest costs the lower one', async () => {
    await vikram!.api.billing.issue({ month: '2026-12' }) // due on 9 January
    w.clock = atTime('2027-02-08', '10:00')
    const inTurn = soc.units.map((u, i) => ({ id: u.id, home: homes[i]! })).sort((a, b) => (a.id < b.id ? -1 : 1))
    const [first, last] = [inTurn[0]!, inTurn.at(-1)!]
    const { paymentId } = await first.home.api.billing.claim({ amountPaise: 5100_00, method: 'upi', reference: '612233445566', paidOn: '2027-02-08' })
    const { settings } = await farah!.api.society.settings()
    // Somebody is busy with the last flat, so the new interest waits there with all the others in its hands.
    let free = () => {}
    let busy!: Promise<void>
    await new Promise<void>((held) => {
      busy = w.db.transaction(async (tx) => {
        await tx.select().from(units).where(eq(units.id, last.id)).for('no key update')
        held()
        await new Promise<void>((go) => (free = go))
      })
    })
    const lowered = farah!.api.society.saveSettings({ billing: { ...settings.billing, prefix: 'GUL', lateMonthlyPct: 1 } })
    await new Promise((go) => setTimeout(go, 150))
    const confirmed = vikram!.api.billing.decide({ paymentId, decision: 'confirm' })
    await new Promise((go) => setTimeout(go, 150))
    free()
    await Promise.all([busy, lowered, confirmed])
    const [bill] = await w.db.select().from(invoices).where(eq(invoices.unitId, first.id))
    expect(bill).toMatchObject({ status: 'paid', latePaise: 50_00 })
    await checkBooks()
  })

  it('a family is reminded once, however many people press', async () => {
    await vikram!.api.billing.issue({ month: '2026-12' })
    w.later(20 * DAY)
    await together([vikram!, second!, farah!, vikram!].map((p) => p.api.billing.remind({})))
    for (const home of homes) expect(await w.db.select().from(notifications).where(and(eq(notifications.userId, home.userId), eq(notifications.kind, 'bill_reminder')))).toHaveLength(1)
  })

  it('a booking is cancelled while the bills go out: it is off the bill, or the family is told which bill it is on', async () => {
    const hall = await place({ pricePaise: 2500_00 })
    const booked = await Promise.all(homes.map((h, i) => h.api.amenities.book({ amenityId: hall, unitId: flat(i), startsAt: atTime('2027-01-10', `${10 + i}:00`) })))
    const issued = vikram!.api.billing.issue({ month: '2026-12' })
    const cancelled = await Promise.all(homes.map(async (h, i) => {
      await new Promise((done) => setTimeout(done, i * 4))
      return h.api.amenities.cancel({ bookingId: booked[i]!.id })
    }))
    await issued
    const bills = await w.db.select().from(invoices).where(eq(invoices.societyId, soc.id))
    for (const [i, { onBill }] of cancelled.entries()) {
      const bill = bills.find((b) => b.unitId === flat(i))!
      expect(onBill).toBe(bill.totalPaise > 5000_00 ? bill.number : null)
    }
    expect(await w.db.select().from(charges).where(and(eq(charges.societyId, soc.id), isNull(charges.invoiceId)))).toEqual([])
  })

  it('the last place goes to one flat, and nobody gets more than their share of the week', async () => {
    const [hall, gym] = [await place({ weeklyLimit: 2, pricePaise: 100_00 }), await place({ name: 'Gym', kind: 'gym', shared: true, capacity: 3 })]
    const startsAt = atTime('2027-01-04', '10:00')
    const ask = (amenityId: string) => homes.map((h, i) => h.api.amenities.book({ amenityId, unitId: flat(i), startsAt }))
    expect((await together([...ask(hall), ...ask(hall)])).ok).toBe(1)
    expect((await together(ask(gym))).ok).toBe(3)
    await together(Array.from({ length: 8 }, (_, i) => homes[0]!.api.amenities.book({ amenityId: hall, unitId: flat(0), startsAt: atTime('2027-01-05', `${10 + i}:00`) })))
    const got = await w.db.select().from(bookings).where(and(eq(bookings.amenityId, hall), eq(bookings.status, 'confirmed')))
    expect(got.filter((b) => b.unitId === flat(0))).toHaveLength(2)
    expect(await w.db.select().from(charges).where(eq(charges.societyId, soc.id))).toHaveLength(got.length)
  })

  it('complaints are numbered without a gap', async () => {
    const { ok } = await together(Array.from({ length: 24 }, (_, i) => homes[i % 6]!.api.tickets.raise({ category: 'plumbing', sub: i % 2 ? 'leak' : 'no_water', unitId: flat(i % 6) })))
    expect(ok).toBe(24)
    const numbers = (await w.db.select({ n: tickets.number }).from(tickets).where(eq(tickets.societyId, soc.id)).orderBy(asc(tickets.number))).map((t) => t.n)
    expect(numbers).toEqual(numbers.map((_, i) => i + 1))
  })

  it('three servers do each job once', async () => {
    let [daily, often] = [0, 0]
    const slow = () => new Promise((done) => setTimeout(done, 30))
    const jobs: Job[] = [
      { name: `daily-${soc.id}`, every: { dailyAt: '10:00' }, run: async () => (daily++, void (await slow())) },
      { name: `often-${soc.id}`, every: { seconds: 60 }, run: async () => (often++, void (await slow())) },
    ]
    await together([1, 2, 3].map(() => runDueJobs(w.services, jobs)))
    w.later(MINUTE)
    await together([1, 2, 3].map(() => runDueJobs(w.services, jobs)))
    expect([daily, often]).toEqual([1, 2])
  })

  it('a late complaint is told to each person once, and closed once', async () => {
    const { id: ticketId } = await homes[0]!.api.tickets.raise({ category: 'plumbing', sub: 'leak', unitId: flat(0) })
    await anil!.api.tickets.assign({ ticketId, userId: raju!.userId })
    await raju!.api.tickets.act({ ticketId, action: 'start' })
    w.later(3 * DAY)
    await together([1, 2, 3].map(() => job('tickets.escalate').run(w.services)))
    const told = await w.db.select().from(notifications).where(and(eq(notifications.userId, farah!.userId), eq(notifications.kind, 'ticket_late')))
    expect(told).toHaveLength(1)
    const photo = newId('fil')
    await w.db.insert(files).values({ id: photo, orgId: w.orgId, societyId: soc.id, ownerId: raju!.userId, kind: 'ticket', mime: 'image/jpeg', size: 1, bytes: new Uint8Array([1]) })
    await raju!.api.tickets.act({ ticketId, action: 'resolve', note: 'Done', photoIds: [photo] })
    // The family answers at the very moment their silence would have.
    w.later(48 * HOUR + MINUTE)
    await together([homes[0]!.api.tickets.act({ ticketId, action: 'close' }), job('tickets.autoclose').run(w.services), job('tickets.autoclose').run(w.services)])
    expect((await anil!.api.tickets.get({ ticketId })).events.filter((e) => e.kind === 'closed')).toHaveLength(1)
  })

  it('one number is sent six codes in an hour, however many are asked for together', async () => {
    w.platform.revealCodes = true
    const anyone = await w.as(null)
    const { ok, refused } = await together(Array.from({ length: 25 }, () => anyone.auth.requestCode({ phone: '9811300009' })))
    expect([ok, new Set(refused).size]).toEqual([6, 1])
    expect(await w.db.select().from(schema.loginCodes).where(eq(schema.loginCodes.phone, '9811300009'))).toHaveLength(6)
  })

  it('a code is judged five times at most, and a code or a joining link opens the door once', async () => {
    w.platform.revealCodes = true
    const anyone = await w.as(null)
    const phone = homes[0]!.phone
    const { shown } = await anyone.auth.requestCode({ phone })
    const wrong = Array.from({ length: 30 }, (_, i) => String(300_000 + i)).filter((code) => code !== shown)
    const { ok, refused } = await together(wrong.map((code) => anyone.auth.verifyCode({ phone, code })))
    expect([ok, refused.filter((m) => m.includes('not right')).length]).toEqual([0, 5])
    const next = await anyone.auth.requestCode({ phone: homes[1]!.phone })
    expect((await together([1, 2, 3].map(() => anyone.auth.verifyCode({ phone: homes[1]!.phone, code: next.shown! })))).ok).toBe(1)
    const { token } = await farah!.api.team.invite({ name: 'Gopal', phone: '9811300001', role: 'guard' })
    expect((await together([1, 2, 3].map(() => anyone.auth.acceptInvite({ token: token! })))).ok).toBe(1)
  })

  it('upkeep work is made once and finished once, and a shift is begun once', async () => {
    const plan = await farah!.api.assets.savePlan({ title: 'Pump check', everyDays: 1, checklist: [{ label: 'Runs without noise', kind: 'tick' }], nextOn: '2026-12-31', skill: 'plumber' })
    w.later(DAY)
    await together([1, 2, 3].map(() => job('assets.due').run(w.services)))
    const [work] = await w.db.select().from(workOrders).where(eq(workOrders.planId, plan.id))
    const { checks } = await raju!.api.assets.workOrder({ workId: work!.id })
    await together([1, 2, 3].map(() => raju!.api.assets.finishWork({ workId: work!.id, results: [{ id: checks[0]!.id, ok: true }] })))
    const all = await w.db.select().from(workOrders).where(eq(workOrders.planId, plan.id)).orderBy(asc(workOrders.dueOn))
    expect(all.map((x) => [x.dueOn, x.status])).toEqual([['2026-12-31', 'done'], ['2027-01-01', 'due']])
    expect((await together([1, 2, 3].map(() => raju!.api.team.punchIn({})))).ok).toBe(1)
    expect(await w.db.select().from(attendance).where(eq(attendance.userId, raju!.userId))).toHaveLength(1)
  })
})
