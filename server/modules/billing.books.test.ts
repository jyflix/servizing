import { and, asc, eq, ne } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { newId } from '@shared/ids'
import type { SocietySettings } from '@shared/settings'
import { addDays, atTime, DAY, HOUR, istDay } from '@shared/time'
import { allJobs } from '../jobs'
import { schema } from '../db/client'
import { World } from '../test/harness'

type Person = Awaited<ReturnType<World['person']>>
const { amenities, invoices, payments } = schema
let w: World
let soc: Awaited<ReturnType<World['society']>>
let [vikram, farah, arjun, meera]: Person[] = []
let homes: Person[]

/** ₹5,000 a flat and nothing else, so interest is ₹2.50 a day and sums can be checked by eye. */
const plain = (s: SocietySettings) => Object.assign(s.billing, { fixedPaisePerSqft: 5_00, servicePct: 0, capitalPaisePerSqft: 0, commonPowerPaise: 0, waterPaise: 0, gst: 'none' })
const flat = (i: number) => soc.units[i]!.id
const nightly = () => allJobs.find((j) => j.name === 'billing.interest')!.run(w.services)
/** Sessions last ninety days, and these stories take longer. */
async function signIn() {
  vikram = await w.person('accountant', soc.id, { name: 'Vikram' })
  farah = await w.person('admin', soc.id, { name: 'Farah' })
  arjun = await w.person('hq', null)
  homes = await Promise.all(soc.units.map((u) => w.person('resident', soc.id, { unitIds: [u.id] })))
  meera = homes[0]!
}
const setInterest = async (lateMonthlyPct: number) => {
  const { settings } = await farah!.api.society.settings()
  await farah!.api.society.saveSettings({ billing: { ...settings.billing, lateMonthlyPct } })
}
beforeEach(async () => {
  w = await World.create()
  soc = await w.society('GUL', plain)
  await signIn()
})

/** Every screen that shows what is owed, held against the accountant's own page. */
async function disagreements(): Promise<string[]> {
  const sum = <T,>(list: readonly T[], amount: (x: T) => number) => list.reduce((n, x) => n + amount(x), 0)
  const books = await vikram!.api.billing.overview()
  const { money } = await farah!.api.society.overview()
  const portfolio = (await arjun!.api.org.portfolio()).societies[0]!
  const dues = await vikram!.api.billing.dues({})
  const facade = await farah!.api.society.facade({ lens: 'dues' })
  const accounts = await Promise.all(soc.units.map((u) => vikram!.api.billing.account({ unitId: u.id })))
  const flats = await Promise.all(soc.units.map((u) => farah!.api.people.flat({ unitId: u.id })))
  const own = await Promise.all(homes.map((h) => h.api.billing.myBills({})))
  const csv = (await farah!.api.reports.csv({ report: 'invoices', from: '2026-08-01', to: istDay(w.clock) })).text.split('\r\n').slice(1, -1).map((line) => Number(line.split(',')[10]))
  const month = await vikram!.api.billing.invoices({ month: books.month })
  const says: [where: string, figure: number, books: number][] = [
    ['the list of dues', dues.outstandingPaise, books.outstandingPaise],
    ['the list of dues, overdue', dues.overduePaise, books.overduePaise],
    ['the accounts of all flats', sum(accounts, (a) => a.outstandingPaise), books.outstandingPaise],
    ['the accounts of all flats, overdue', sum(accounts, (a) => a.overduePaise), books.overduePaise],
    ['the advances of all flats', sum(accounts, (a) => a.advancePaise), books.advancePaise],
    ['what residents see', sum(own, (b) => b.outstandingPaise), books.outstandingPaise],
    ['the pages of all flats', sum(flats, (f) => f.dues!.outstandingPaise), books.outstandingPaise],
    ['the society, overdue', money!.overduePaise, books.overduePaise],
    ['the society, flats overdue', money!.flatsOverdue, books.flatsOverdue],
    ['the society, billed', money!.billedPaise, books.billedPaise],
    ['the society, paid of it', money!.billedPaidPaise, books.billedPaidPaise],
    ['the society, collected', money!.collectedPaise, books.collectedPaise],
    ['head office, overdue', portfolio.overduePaise, books.overduePaise],
    ['the page about spending, collected', (await farah!.api.expenses.summary({ months: 1 })).collectedPaise, books.collectedPaise],
    ['the façade, flats overdue', facade.towers[0]!.flats.filter((f) => f.level >= 2).length, books.flatsOverdue],
    ['the spreadsheet', Math.round(sum(csv, (n) => n) * 100), books.outstandingPaise],
    ['the bills of the month', month.paidPaise, books.billedPaidPaise],
    ['more paid than billed', Math.max(0, books.billedPaidPaise - books.billedPaise), 0],
  ]
  return says.filter(([, figure, right]) => figure !== right).map(([where, figure, right]) => `${where}: ${figure}, and the books say ${right}`)
}

describe('one figure, whoever looks and wherever', () => {
  it('whatever has happened, at any hour', async () => {
    let seed = 99
    const dice = (n: number) => {
      seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9) | 0
      return ((seed ^ (seed >>> 13)) >>> 0) % n
    }
    const pick = <T,>(list: T[]): T | undefined => list[dice(list.length || 1)]
    w.clock = atTime('2026-09-01', '10:00')
    await signIn()
    let utr = 200000000000
    const seen = new Set<string>()
    for (let step = 0; step < 30; step++) {
      const i = dice(3)
      const amountPaise = (100 + dice(70) * 100) * 100
      const paidOn = addDays(istDay(w.clock), -dice(10))
      const steps: Record<string, () => Promise<unknown>> = {
        issue: () => vikram!.api.billing.issue({ month: istDay(w.clock).slice(0, 7) }),
        pay: () => vikram!.api.billing.record({ unitId: flat(i), amountPaise, method: 'cheque', reference: String(++utr), paidOn }),
        claim: async () => {
          const { paymentId } = await homes[i]!.api.billing.claim({ amountPaise, method: 'upi', reference: String(++utr), paidOn })
          w.later(dice(3) * DAY)
          await vikram!.api.billing.decide({ paymentId, decision: 'confirm' })
        },
        bounce: async () => {
          const p = pick(await w.db.select().from(payments).where(and(eq(payments.societyId, soc.id), eq(payments.status, 'confirmed'), eq(payments.method, 'cheque'))).orderBy(asc(payments.reference)))
          if (p) await vikram!.api.billing.bounce({ paymentId: p.id, reason: 'Funds insufficient' })
        },
        cancel: async () => {
          const b = pick(await w.db.select().from(invoices).where(and(eq(invoices.unitId, flat(i)), ne(invoices.status, 'void'))).orderBy(asc(invoices.number)))
          if (b) await vikram!.api.billing.voidInvoice({ invoiceId: b.id, reason: 'A mistake in the bill' })
        },
        rate: () => setInterest([0.5, 1, 1.5][dice(3)]!),
        // Time passes, and the nightly round has not always been yet.
        wait: async () => w.later(dice(12) * DAY + dice(24) * HOUR),
        night: async () => {
          w.later(DAY)
          await nightly()
        },
      }
      const name = pick(['issue', 'issue', 'pay', 'pay', 'pay', 'claim', 'claim', 'bounce', 'cancel', 'rate', 'wait', 'wait', 'wait', 'night'])!
      await steps[name]!()
      seen.add(name)
      if (step % 15 === 14) await signIn()
      expect(await disagreements(), `after ${name}, step ${step}, at ${w.clock.toISOString()}`).toEqual([])
    }
    expect(seen.size).toBe(8)
  }, 60_000)

  it('counts today’s interest before the nightly round has written it down', async () => {
    await vikram!.api.billing.issue({ month: '2026-12' }) // due on 9 January
    w.clock = atTime('2027-01-15', '03:00')
    await nightly()
    w.clock = atTime('2027-01-16', '00:30')
    // Six flats, a week late: ₹17.50 each, which is counted as ₹18.
    expect((await farah!.api.society.overview()).money!.overduePaise).toBe(6 * 5018_00)
    expect(await disagreements()).toEqual([])
  })
  it('follows a lower rate at once', async () => {
    await vikram!.api.billing.issue({ month: '2026-12' })
    w.clock = atTime('2027-02-15', '03:00')
    await nightly()
    await setInterest(1)
    // 37 days at one per cent a month.
    expect((await farah!.api.society.overview()).money!.overduePaise).toBe(6 * 5062_00)
    expect(await disagreements()).toEqual([])
  })
  it('says everyone has paid only when everyone has', async () => {
    await vikram!.api.billing.issue({ month: '2027-01' }) // due on 11 January
    w.clock = atTime('2027-01-26', '10:00')
    // Five flats pay with ₹38 of interest each. That does not pay for the sixth.
    for (let i = 0; i < 5; i++) await vikram!.api.billing.record({ unitId: flat(i), amountPaise: 5038_00, method: 'bank', reference: `NEFT00000${i}` })
    const books = await vikram!.api.billing.overview()
    expect(books).toMatchObject({ bills: 6, paidBills: 5, billedPaise: 6 * 5000_00, billedPaidPaise: 5 * 5000_00, collectedPaise: 5 * 5038_00 })
    expect((await farah!.api.society.overview()).money).toMatchObject({ collectionPct: 83 })
    expect(await disagreements()).toEqual([])
  })
})

describe('money that was paid in time', () => {
  it('costs no interest because the office was slow, even when other money has paid the bill by then', async () => {
    await vikram!.api.billing.issue({ month: '2026-12' }) // due on 9 January
    w.clock = atTime('2027-01-09', '18:00')
    const { paymentId } = await meera!.api.billing.claim({ amountPaise: 5000_00, method: 'upi', reference: '612233445566', paidOn: '2027-01-09' })
    // Nobody has looked, so ten days later the family pays again, with interest.
    w.clock = atTime('2027-01-19', '11:00')
    await vikram!.api.billing.record({ unitId: flat(0), amountPaise: 5025_00, method: 'cash' })
    await vikram!.api.billing.decide({ paymentId, decision: 'confirm' })
    const account = await vikram!.api.billing.account({ unitId: flat(0) })
    expect(account).toMatchObject({ outstandingPaise: 0, advancePaise: 5025_00 })
    expect(account.bills[0]).toMatchObject({ status: 'paid', latePaise: 0, paidPaise: 5000_00 })
  })
})

describe('paying what the app asks for', () => {
  const claimAll = async (reference: string) => {
    const { toPayPaise } = await meera!.api.billing.myBills({})
    const { paymentId } = await meera!.api.billing.claim({ amountPaise: toPayPaise, method: 'upi', reference, paidOn: istDay(w.clock) })
    return { toPayPaise, confirm: () => vikram!.api.billing.decide({ paymentId, decision: 'confirm' }) }
  }
  it('is enough, even when the society raises its interest again before the office has looked', async () => {
    await vikram!.api.billing.issue({ month: '2026-12' }) // due on 9 January
    w.clock = atTime('2027-02-08', '10:00')
    await setInterest(1)
    const { toPayPaise, confirm } = await claimAll('612233445566')
    expect(toPayPaise).toBe(5050_00) // 30 days at one per cent a month
    w.clock = atTime('2027-02-09', '02:00')
    await nightly()
    await setInterest(1.5)
    await confirm()
    expect(await vikram!.api.billing.account({ unitId: flat(0) })).toMatchObject({ outstandingPaise: 0, advancePaise: 0, bills: [{ status: 'paid', latePaise: 50_00 }] })
    // Nor do the neighbours owe more for the months gone by, and the next bills come with the new interest.
    w.clock = atTime('2027-02-08', '18:00')
    expect((await vikram!.api.billing.account({ unitId: flat(1) })).outstandingPaise).toBe(5050_00)
    await vikram!.api.billing.issue({ month: '2027-02' })
    const [bill] = await w.db.select().from(invoices).where(and(eq(invoices.unitId, flat(1)), eq(invoices.period, '2027-02')))
    expect(bill!.lateMonthlyPct).toBe(1.5)
  })
  it('does not turn a slip in the settings into a gift, when it is put right the same day', async () => {
    await vikram!.api.billing.issue({ month: '2026-12' })
    w.clock = atTime('2027-02-08', '10:00')
    await setInterest(0.1)
    await setInterest(1.5)
    await nightly()
    expect((await vikram!.api.billing.account({ unitId: flat(1) })).outstandingPaise).toBe(5075_00)
  })
})

describe('what was called off', () => {
  /** The lines beside the upkeep on the next bill for flat A-101, and what the audit trail says of the last one. */
  const billAgain = async (reason: string) => {
    const [bill] = await w.db.select().from(invoices).where(eq(invoices.unitId, flat(0)))
    await vikram!.api.billing.voidInvoice({ invoiceId: bill!.id, reason })
    const { flats } = await vikram!.api.billing.preview({ month: '2026-12' })
    const [said] = (await farah!.api.society.audit({})).items
    return { lines: flats.find((f) => f.unitId === flat(0))!.lines.slice(1).map((l) => l.label), said: said!.summary }
  }

  it('does not come back when a bill with a cancelled booking is made again', async () => {
    const hall = newId('amn')
    await w.db.insert(amenities).values({ id: hall, societyId: soc.id, name: 'Party hall', kind: 'hall', pricePaise: 2500_00, slotMinutes: 60, opensAt: '06:00', closesAt: '22:00', weeklyLimit: 4, advanceDays: 60 })
    const { id } = await meera!.api.amenities.book({ amenityId: hall, unitId: flat(0), startsAt: atTime('2027-01-10', '18:00') })
    await meera!.api.amenities.book({ amenityId: hall, unitId: flat(0), startsAt: atTime('2027-01-11', '18:00') })
    await vikram!.api.billing.issue({ month: '2026-12' })
    expect((await meera!.api.amenities.cancel({ bookingId: id })).onBill).toBe('GUL/26-27/00001')
    const { lines, said } = await billAgain('They cancelled the hall')
    // The other evening stands, so it goes on the new bill.
    expect(lines).toEqual([expect.stringContaining('11 Jan')])
    expect(said).toContain('(₹2,500) was called off, so it will not be billed again')
  })

  it('does not come back when the builder turned out to pay, until somebody says he does not', async () => {
    const anil = await w.person('supervisor', soc.id)
    const ramesh = await w.person('technician', soc.id, { skills: ['plumber'] })
    const { id: ticketId } = await meera!.api.tickets.raise({ category: 'plumbing', sub: 'leak', unitId: flat(0) })
    await anil.api.tickets.assign({ ticketId, userId: ramesh.userId })
    await ramesh.api.tickets.act({ ticketId, action: 'start' })
    await ramesh.api.tickets.addLabour({ ticketId })
    await vikram!.api.billing.issue({ month: '2026-12' })
    await anil.api.tickets.setDefect({ ticketId, defect: true })
    expect((await billAgain('The builder pays for the leak')).lines).toEqual([])
    await anil.api.tickets.setDefect({ ticketId, defect: false })
    const { flats } = await vikram!.api.billing.preview({ month: '2026-12' })
    expect(flats.find((f) => f.unitId === flat(0))!.lines.slice(1).map((l) => l.label)).toEqual([expect.stringMatching(/^Labour for/)])
  })
})
