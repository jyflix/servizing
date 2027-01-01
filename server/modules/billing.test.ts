import { and, asc, eq, sql } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { newId } from '@shared/ids'
import type { SocietySettings } from '@shared/settings'
import { addDays, DAY, istDay, MINUTE } from '@shared/time'
import { runDueJobs } from '../core/jobs'
import { schema } from '../db/client'
import { migrations } from '../db/migrations.gen'
import { message, World } from '../test/harness'
import { billingJobs } from './billing'

type Person = Awaited<ReturnType<World['person']>>
const { allocations, auditLog, charges, counters, invoices, notifications, payments, rateChanges, societies, units } = schema

let w: World
let soc: Awaited<ReturnType<World['society']>>
let vikram: Person // accounts
let farah: Person // admin
let meera: Person // A-101
let arun: Person // A-102

/** ₹5,000 a flat and nothing else, so interest is ₹2.50 a day and sums can be checked by eye. */
const plain = (s: SocietySettings) => Object.assign(s.billing, { fixedPaisePerSqft: 5_00, servicePct: 0, capitalPaisePerSqft: 0, commonPowerPaise: 0, waterPaise: 0, gst: 'none' })

async function start(tune?: (s: SocietySettings) => void) {
  w = await World.create()
  soc = await w.society('GUL', tune)
  vikram = await w.person('accountant', soc.id, { name: 'Vikram' })
  farah = await w.person('admin', soc.id, { name: 'Farah' })
  meera = await w.person('resident', soc.id, { name: 'Meera', unitIds: [flat(0)] })
  arun = await w.person('resident', soc.id, { name: 'Arun', unitIds: [flat(1)] })
  w.events.length = 0
}

const flat = (i: number) => soc.units[i]!.id
const day = (n = 0) => addDays(istDay(w.clock), n)
const leave = async (i: number, who: Person) => {
  const [r] = await w.db.select({ id: schema.residents.id }).from(schema.residents).where(and(eq(schema.residents.unitId, flat(i)), eq(schema.residents.userId, who.userId)))
  await farah.api.people.moveOut({ unitId: flat(i), residentIds: [r!.id] })
}
const issue = (month = '2026-12') => vikram.api.billing.issue({ month })
const cash = (rupees: number, over: Partial<Parameters<Person['api']['billing']['record']>[0]> = {}) => vikram.api.billing.record({ unitId: flat(0), amountPaise: rupees * 100, method: 'cash', ...over })
let utr = 100000000000
const claim = (rupees: number, over: Partial<Parameters<Person['api']['billing']['claim']>[0]> = {}) => meera.api.billing.claim({ amountPaise: rupees * 100, method: 'upi', reference: String(++utr), paidOn: day(), ...over })
const confirm = (paymentId: string, by = vikram) => by.api.billing.decide({ paymentId, decision: 'confirm' })
const account = async (i = 0) => vikram.api.billing.account({ unitId: flat(i) })
const billOf = async (i = 0, month = '2026-12') => (await w.db.select().from(invoices).where(and(eq(invoices.unitId, flat(i)), eq(invoices.period, month))))[0]!
async function setBilling(over: Partial<SocietySettings['billing']>) {
  const [s] = await w.db.select().from(societies).where(eq(societies.id, soc.id))
  await w.db.update(societies).set({ settings: { ...s!.settings, billing: { ...s!.settings.billing, ...over } } }).where(eq(societies.id, soc.id))
}
const inbox = async (p: Person, kind: string) => w.db.select().from(notifications).where(and(eq(notifications.userId, p.userId), eq(notifications.kind, kind))).orderBy(asc(notifications.createdAt))
const ledger = async () => ({
  invoices: await w.db.select().from(invoices).where(eq(invoices.societyId, soc.id)).orderBy(asc(invoices.id)),
  payments: await w.db.select().from(payments).where(eq(payments.societyId, soc.id)).orderBy(asc(payments.id)),
  allocations: (await w.db.select({ a: allocations }).from(allocations).innerJoin(payments, eq(payments.id, allocations.paymentId)).where(eq(payments.societyId, soc.id)).orderBy(asc(allocations.id))).map((x) => x.a),
})
const everything = async () => ({
  ...(await ledger()),
  charges: await w.db.select().from(charges).where(eq(charges.societyId, soc.id)).orderBy(asc(charges.id)),
  counters: await w.db.select().from(counters).orderBy(asc(counters.key)),
  audit: await w.db.select({ id: auditLog.id }).from(auditLog).where(eq(auditLog.societyId, soc.id)).orderBy(asc(auditLog.id)),
})

/** What must be true of the society's money at any moment, whatever has happened. */
async function checkBooks() {
  const all = await ledger()
  const on = new Map<string, number>()
  const from = new Map<string, number>()
  const unitOf = new Map([...all.invoices, ...all.payments].map((x) => [x.id, x.unitId]))
  for (const a of all.allocations) {
    expect(a.amountPaise).toBeGreaterThan(0)
    expect(unitOf.get(a.invoiceId)).toBe(unitOf.get(a.paymentId))
    on.set(a.invoiceId, (on.get(a.invoiceId) ?? 0) + a.amountPaise)
    from.set(a.paymentId, (from.get(a.paymentId) ?? 0) + a.amountPaise)
  }
  for (const i of all.invoices) {
    expect(i.paidPaise).toBe(on.get(i.id) ?? 0)
    const owed = i.totalPaise + i.latePaise - i.paidPaise
    expect(i.status).toBe(i.status === 'void' ? 'void' : owed === 0 ? 'paid' : i.paidPaise > 0 ? 'part_paid' : 'due')
    if (i.status === 'void') expect(i.paidPaise + i.latePaise).toBe(0)
    else expect(owed).toBeGreaterThanOrEqual(0)
  }
  for (const p of all.payments) {
    expect(from.get(p.id) ?? 0).toBeLessThanOrEqual(p.status === 'confirmed' ? p.amountPaise : 0)
  }
  const advance = new Map<string, number>()
  for (const p of all.payments) if (p.status === 'confirmed') advance.set(p.unitId, (advance.get(p.unitId) ?? 0) + p.amountPaise - (from.get(p.id) ?? 0))
  // Money never sits idle beside an unpaid bill.
  for (const i of all.invoices) if (i.status === 'due' || i.status === 'part_paid') expect(advance.get(i.unitId) ?? 0).toBe(0)
  // No gaps and no repeats, in bills or receipts, in any financial year.
  const numbers = [...all.invoices.map((i) => i.number), ...all.payments.flatMap((p) => p.receiptNo ?? [])]
  for (const series of new Set(numbers.map((n) => n.slice(0, -5)))) {
    const used = numbers.filter((n) => n.startsWith(series)).map((n) => Number(n.slice(-5)))
    expect(used.sort((a, b) => a - b)).toEqual(used.map((_, i) => i + 1))
  }
  return { ...all, advance }
}

describe('a month of bills', () => {
  beforeEach(() => start())

  it('shows every flat and how each amount was reached, and writes nothing', async () => {
    const before = await everything()
    const p = await vikram.api.billing.preview({ month: '2026-12' })
    expect(p).toMatchObject({ title: 'December 2026', issuedOn: '2026-12-30', dueOn: '2027-01-09', blocked: null, perSqftPaise: 200, more: false, totals: { newBills: 6, newPaise: 6 * 4189_00, alreadyIssued: 0, extras: 0 } })
    expect(p.flats.map((x) => x.unit)).toEqual(['A-101', 'A-102', 'A-201', 'A-202', 'A-301', 'A-302'])
    // 2,000 + 500 + 400 + 450 + 200 = 3,550, and 18% of that is 639.
    expect(p.flats[0]).toMatchObject({ isNew: true, subtotalPaise: 3550_00, gstPaise: 639_00, totalPaise: 4189_00, lastPaise: null })
    expect(p.flats[0]!.lines.map((l) => l.basis)).toEqual(['1,000 sq ft × ₹2.00', '25% of upkeep', '1,000 sq ft × ₹0.40', 'Your share, at cost', 'Your share, at cost'])
    expect(await everything()).toEqual(before)
  })

  it('bills every flat once, empty ones too, and a second run changes nothing', async () => {
    await w.db.update(units).set({ occupancy: 'vacant' }).where(eq(units.id, flat(5)))
    expect(await issue()).toMatchObject({ title: 'December 2026', dueOn: '2027-01-09', created: 6, alreadyIssued: 0, totalPaise: 6 * 4189_00 })
    const { items } = await vikram.api.billing.invoices({})
    expect(items.map((i) => i.number)).toEqual([1, 2, 3, 4, 5, 6].map((n) => `GUL/26-27/0000${n}`))
    expect(items[0]).toMatchObject({ unit: 'A-101', billedTo: 'Meera', title: 'December 2026', month: '2026-12', status: 'due', outstandingPaise: 4189_00, daysLate: 0 })
    const after = await everything()
    expect(await issue()).toMatchObject({ created: 0, alreadyIssued: 6, totalPaise: 0 })
    expect(await everything()).toEqual(after)
    expect((await inbox(meera, 'bill_new')).map((n) => n.title)).toEqual(['December 2026 bill: ₹4,189'])
    expect((await vikram.api.billing.preview({ month: '2026-12' })).totals).toMatchObject({ newBills: 0, alreadyIssued: 6, alreadyPaise: 6 * 4189_00 })
  })

  it('adds only the flats that are missing', async () => {
    await issue()
    await w.db.insert(units).values({ id: newId('unt'), label: 'A-303', societyId: soc.id, towerId: soc.towerId, floor: 3, place: 3, number: '303', areaSqft: 1500 })
    expect(await issue()).toMatchObject({ created: 1, alreadyIssued: 6 })
    expect((await vikram.api.billing.invoices({ search: 'A-303' })).items[0]).toMatchObject({ number: 'GUL/26-27/00007' })
  })

  it('makes one bill a flat when two people press the button together', async () => {
    const done = await Promise.all([issue(), farah.api.billing.issue({ month: '2026-12' })])
    expect(done.map((d) => d.created).sort()).toEqual([0, 6])
    expect((await checkBooks()).invoices).toHaveLength(6)
  })

  it('gives the full time to pay when bills go out early', async () => {
    expect((await issue('2027-01')).dueOn).toBe('2027-01-11')
  })

  it('charges GST the way the society is registered, and says how', async () => {
    await issue()
    expect(await meera.api.billing.invoice({ invoiceId: (await billOf()).id })).toMatchObject({ gstPaise: 639_00, gstBasis: '18% of ₹3,550', subtotalPaise: 3550_00, flat: { tower: 'A', areaSqft: 1000 }, society: { name: 'GUL Greens', city: 'Jaipur' } })
    await setBilling({ gst: 'above_7500' })
    await w.db.update(units).set({ areaSqft: 3000 }).where(eq(units.id, flat(1)))
    await issue('2027-01')
    expect(await meera.api.billing.invoice({ invoiceId: (await billOf(0, '2027-01')).id })).toMatchObject({ gstPaise: 0, gstBasis: 'None: the month is within ₹7,500' })
    // 3,000 sq ft: 6,000 + 1,500 + 1,200 + 650 = 9,350, taxed whole.
    expect(await arun.api.billing.invoice({ invoiceId: (await billOf(1, '2027-01')).id })).toMatchObject({ gstPaise: 1683_00, gstBasis: '18% of ₹9,350', totalPaise: 11033_00 })
  })

  it('waits until the society is live, and refuses months that make no sense', async () => {
    expect(await message(issue('2027-02'))).toBe('Bills can be made for next month and for the last twelve months.')
    expect(await message(issue('2025-11'))).toBe('Bills can be made for next month and for the last twelve months.')
    expect(await message(issue('December'))).toContain('Pick a month.')
    await w.db.update(societies).set({ status: 'onboarding' }).where(eq(societies.id, soc.id))
    expect(await message(issue())).toBe('GUL Greens is still being set up. Bills can go out once it is live.')
    expect((await vikram.api.billing.preview({ month: '2026-12' })).blocked).toContain('still being set up')
  })

  it('takes in waiting charges once, says where they came from, and leaves out what was let go', async () => {
    const fine = await vikram.api.billing.addCharge({ unitId: flat(0), label: 'Late hand-over of the hall', amountPaise: 500_00, source: 'fine' })
    const gone = await vikram.api.billing.addCharge({ unitId: flat(0), label: 'Tap washer', amountPaise: 80_00 })
    await vikram.api.billing.waiveCharge({ chargeId: gone.id, reason: 'Faulty from the start' })
    expect((await meera.api.billing.myBills({})).nextBill).toMatchObject([{ label: 'Late hand-over of the hall', amountPaise: 500_00, basis: 'Added on 30 Dec' }])
    expect((await inbox(meera, 'charge_added'))[0]!.title).toBe('₹500 will be on your next bill')
    expect((await vikram.api.billing.preview({ month: '2026-12' })).totals).toMatchObject({ extras: 1, extrasPaise: 500_00 })
    await issue()
    const mine = await billOf()
    expect(mine.lines.at(-1)).toEqual({ key: fine.id, label: 'Late hand-over of the hall', basis: 'Added on 30 Dec', amountPaise: 500_00, taxable: false })
    expect(mine).toMatchObject({ gstPaise: 639_00, totalPaise: 4689_00 })
    expect((await billOf(1)).totalPaise).toBe(4189_00)
    expect((await vikram.api.billing.charges({ state: 'billed' })).items).toMatchObject([{ id: fine.id, unit: 'A-101', number: mine.number, by: 'Vikram' }])
    expect((await vikram.api.billing.charges({ state: 'waived' })).items).toMatchObject([{ id: gone.id, waivedBy: 'Vikram' }])
    expect(await message(vikram.api.billing.waiveCharge({ chargeId: fine.id, reason: 'Sorry' }))).toBe(`This is already on bill ${mine.number}. Cancel that bill first, then let this go.`)
    expect(await message(vikram.api.billing.waiveCharge({ chargeId: gone.id, reason: 'Again' }))).toBe('This has already been let go.')
    await issue('2027-01')
    expect((await billOf(0, '2027-01')).totalPaise).toBe(4189_00)
    expect((await vikram.api.billing.preview({ month: '2027-01' })).flats[0]).toMatchObject({ isNew: false, lastPaise: 4689_00, changePaise: -500_00 })
  })

  it('names the flat when what was added to it cannot be right, and bills everybody once it is', async () => {
    const slips = []
    for (const label of ['One', 'Two', 'Three']) slips.push((await vikram.api.billing.addCharge({ unitId: flat(0), label, amountPaise: 1_00_00_000_00 })).id)
    expect(await message(vikram.api.billing.issue({ month: '2026-12' }))).toMatch(/^The bill for A-101 would come to ₹3,[\d,.]+\. Check the one-off amounts for this flat first\.$/)
    for (const chargeId of slips) await vikram.api.billing.waiveCharge({ chargeId, reason: 'A slip' })
    expect((await vikram.api.billing.issue({ month: '2026-12' })).created).toBe(6)
  })
  it('never puts one charge on two bills when a waiver and the bills race', async () => {
    const c = await vikram.api.billing.addCharge({ unitId: flat(0), label: 'Tap washer', amountPaise: 80_00, taxable: false })
    const [, waived] = await Promise.allSettled([issue(), farah.api.billing.waiveCharge({ chargeId: c.id, reason: 'Goodwill' })])
    const [row] = await w.db.select().from(charges).where(eq(charges.id, c.id))
    expect((await billOf()).totalPaise).toBe(waived.status === 'fulfilled' ? 4189_00 : 4269_00)
    expect(Boolean(row!.waivedAt)).toBe(waived.status === 'fulfilled')
    expect(Boolean(row!.invoiceId)).toBe(waived.status === 'rejected')
  })

  it('keeps numbers to sixteen characters and starts them again in April', async () => {
    await setBilling({ prefix: 'Green-Woods' })
    await issue()
    expect((await billOf()).number).toBe('GREE/26-27/00001')
    expect((await billOf()).number).toHaveLength(16)
    w.later(95 * DAY)
    const next = await w.person('accountant', soc.id)
    await next.api.billing.issue({ month: '2027-04' })
    expect((await billOf(0, '2027-04')).number).toBe('GREE/27-28/00001')
    expect((await next.api.billing.record({ unitId: flat(1), amountPaise: 100_00, method: 'cash' })).receiptNo).toBe('GREE-R/27-28/00001')
  })
})

describe('paying', () => {
  beforeEach(() => start(plain))

  it('goes from claim to check to receipt, and everyone sees the same thing', async () => {
    await issue()
    const owed = await meera.api.billing.myBills({})
    expect(owed).toMatchObject({ unit: 'A-101', outstandingPaise: 5000_00, toPayPaise: 5000_00, advancePaise: 0, dueOn: '2027-01-09', upi: { upiId: 'gulmohar@example', payee: 'Gulmohar Greens' } })
    // The flat and the bill number travel with the money, so it can be found in the bank.
    expect(owed.upi!.link).toBe('upi://pay?pa=gulmohar@example&pn=Gulmohar%20Greens&am=5000.00&cu=INR&tn=A-101%20GUL%2F26-27%2F00001')
    // An account to transfer to is only shown with the name it belongs to.
    expect(owed.bank).toBeNull()
    await setBilling({ bank: { account: '000011112222', ifsc: 'DEMO0000001' } })
    expect((await meera.api.billing.myBills({})).bank).toEqual({ account: '000011112222', ifsc: 'DEMO0000001', payee: 'Gulmohar Greens' })
    await setBilling({ upiMerchant: true })
    expect((await meera.api.billing.myBills({})).upi!.link).toContain('&tr=GUL262700001')

    const { paymentId } = await claim(5000, { reference: '6122 3344 5566' })
    expect((await inbox(vikram, 'payment_to_check')).map((n) => n.title)).toEqual(['Check a payment: ₹5,000'])
    // Still owed until the office has checked, but there is nothing more for the resident to do.
    expect(await meera.api.billing.myBills({})).toMatchObject({ outstandingPaise: 5000_00, checkingPaise: 5000_00, toPayPaise: 0, upi: { link: null }, claims: [{ reference: '612233445566', status: 'submitted', methodLabel: 'UPI' }] })
    expect(await message(meera.api.billing.receipt({ paymentId }))).toContain('still checking')
    expect((await vikram.api.billing.payments({ status: 'submitted' })).items).toMatchObject([{ unit: 'A-101', paidBy: 'Meera', claimedBy: 'Meera', owesPaise: 5000_00 }])

    const { receipt } = await confirm(paymentId)
    expect(receipt).toMatchObject({ receiptNo: 'GUL-R/26-27/00001', unit: 'A-101', from: 'Meera', confirmedBy: 'Vikram', inWords: 'Rupees Five Thousand only', advancePaise: 0, appliedTo: [{ number: 'GUL/26-27/00001', title: 'December 2026', amountPaise: 5000_00 }] })
    expect(await meera.api.billing.receipt({ paymentId })).toEqual(receipt)
    expect(await meera.api.billing.myBills({})).toMatchObject({ outstandingPaise: 0, toPayPaise: 0, dueOn: null, claims: [], bills: [{ status: 'paid', outstandingPaise: 0 }], payments: [{ receiptNo: 'GUL-R/26-27/00001', status: 'confirmed', reversed: false }] })
    expect((await inbox(meera, 'payment_confirmed')).map((n) => n.body)).toEqual(['Receipt GUL-R/26-27/00001 is ready.'])
    const bill = await meera.api.billing.invoice({ invoiceId: owed.bills[0]!.id })
    expect(bill).toMatchObject({ status: 'paid', billedTo: 'Meera', late: [], payments: [{ receiptNo: 'GUL-R/26-27/00001', amountPaise: 5000_00, fromAdvance: false }] })
    await checkBooks()
  })

  it('tells a resident why a payment was not accepted, and lets them send it again', async () => {
    const { paymentId } = await claim(5000, { reference: '612233445566' })
    expect(await message(vikram.api.billing.decide({ paymentId, decision: 'reject' }))).toBe('Say what is wrong, so the resident can put it right.')
    expect(await vikram.api.billing.decide({ paymentId, decision: 'reject', reason: 'The bank shows ₹500, not ₹5,000.' })).toEqual({ status: 'rejected', receipt: null })
    expect((await inbox(meera, 'payment_rejected'))[0]!.body).toBe('The bank shows ₹500, not ₹5,000.')
    expect(await message(meera.api.billing.receipt({ paymentId }))).toBe('This payment was not accepted: The bank shows ₹500, not ₹5,000.')
    // The reference is free again.
    await claim(500, { reference: '612233445566' })
    expect((await meera.api.billing.myBills({})).payments).toMatchObject([{ status: 'rejected', reversed: false, receiptNo: null }])
  })

  it('checks references by how the money was sent', async () => {
    expect(await message(claim(5000, { reference: '12345' }))).toContain('A UPI reference has 12 digits.')
    expect(await message(claim(5000, { method: 'bank', reference: 'N1' }))).toBe('Enter the reference (UTR) the bank gave for this transfer.')
    expect(await message(claim(5000, { method: 'cheque', reference: '4521' }))).toBe('Enter the six-digit cheque number.')
    expect(await message(claim(5000, { method: 'cash', reference: '' }))).toBe('Cash is recorded at the office when you pay it there. Ask for your receipt.')
    expect(await message(claim(0))).toContain('Enter an amount.')
    expect(await message(claim(5000, { paidOn: day(1) }))).toBe('That date has not come yet.')
    expect(await message(claim(5000, { paidOn: '2025-12-28' }))).toBe('That date is more than a year ago. Check the year.')
    expect(await message(claim(5000, { paidOn: '2026-02-31' }))).toContain('Pick a date.')
  })

  it('takes a picture of the payment, but only the payer\'s own', async () => {
    const picture = async (ownerId: string) => {
      const id = newId('fil')
      await w.db.insert(schema.files).values({ id, orgId: w.orgId, societyId: soc.id, ownerId, kind: 'payment', mime: 'image/png', size: 1, bytes: new Uint8Array([1]) })
      return id
    }
    expect(await message(claim(100, { photoId: await picture(arun.userId) }))).toContain('could not find that picture')
    const photoId = await picture(meera.userId)
    const { paymentId } = await claim(100, { photoId })
    expect((await vikram.api.billing.payments({})).items.find((p) => p.id === paymentId)).toMatchObject({ photoId, status: 'submitted' })
  })

  it('takes a reference once in the whole society', async () => {
    await claim(5000, { reference: '612233445566' })
    expect(await message(claim(5000, { reference: '6122-3344-5566' }))).toBe('You have already told us about this payment. We are checking it.')
    expect(await message(arun.api.billing.claim({ amountPaise: 5000_00, method: 'upi', reference: '612233445566', paidOn: day() }))).toBe('This reference has already been used. Check the number, or ask the office.')
    expect(await message(cash(5000, { unitId: flat(2), method: 'upi', reference: '612233445566' }))).toBe('This reference is already on ₹5,000 from A-101, paid 30 Dec.')
    const other = await w.society('NEE')
    const far = await w.person('resident', other.id, { unitIds: [other.units[0]!.id] })
    await far.api.billing.claim({ amountPaise: 100_00, method: 'upi', reference: '612233445566', paidOn: day() })
    // Two banks can print the same cheque number.
    await cash(5000, { method: 'cheque', reference: '000101' })
    expect(await message(cash(5000, { unitId: flat(1), method: 'cheque', reference: '000101' }))).toBe("This reference is already on ₹5,000 from A-101, paid 30 Dec. If this is another bank's, add the bank's name to it.")
    await cash(5000, { unitId: flat(1), method: 'cheque', reference: '000101 HDFC' })
  })

  it('takes one of two payments sent with the same reference at the same moment', async () => {
    const dev = await w.person('resident', soc.id, { name: 'Dev', unitIds: [flat(0)], relation: 'family' })
    const both = await Promise.allSettled([meera, dev, arun].map((p) => p.api.billing.claim({ amountPaise: 5000_00, method: 'upi', reference: '700000000001', paidOn: day() })))
    expect(both.filter((b) => b.status === 'fulfilled')).toHaveLength(1)
  })

  it('counts a payment once when two people confirm it together', async () => {
    await issue()
    const { paymentId } = await claim(3000)
    const both = await Promise.allSettled([confirm(paymentId), confirm(paymentId, farah)])
    expect(both.filter((b) => b.status === 'fulfilled')).toHaveLength(1)
    const books = await checkBooks()
    expect(books.allocations).toHaveLength(1)
    expect(await billOf()).toMatchObject({ paidPaise: 3000_00, status: 'part_paid' })
    expect(await message(confirm(paymentId))).toMatch(/^(Vikram|Farah) has already checked this payment\.$/)
  })

  it('shares a bill between two payments that arrive together', async () => {
    await issue()
    const { paymentId } = await claim(3000)
    await Promise.all([confirm(paymentId), farah.api.billing.record({ unitId: flat(0), amountPaise: 4000_00, method: 'cash' })])
    await checkBooks()
    expect(await billOf()).toMatchObject({ paidPaise: 5000_00, status: 'paid' })
    expect(await account()).toMatchObject({ outstandingPaise: 0, advancePaise: 2000_00 })
  })

  it('gives one answer when one person confirms and another rejects', async () => {
    await issue()
    const { paymentId } = await claim(5000)
    const both = await Promise.allSettled([confirm(paymentId), farah.api.billing.decide({ paymentId, decision: 'reject', reason: 'Not in the bank' })])
    expect(both.filter((b) => b.status === 'fulfilled')).toHaveLength(1)
    const { payments: [p] } = await checkBooks()
    expect((await billOf()).status).toBe(p!.status === 'confirmed' ? 'paid' : 'due')
  })

  it('pays the oldest bill first and keeps the rest as advance', async () => {
    await issue('2026-11')
    w.later(5 * DAY)
    await issue('2026-12')
    const receipt = await cash(7000)
    expect(receipt.appliedTo).toMatchObject([{ title: 'November 2026', amountPaise: 5000_00 }, { title: 'December 2026', amountPaise: 2000_00 }])
    expect((await account()).outstandingPaise).toBe(3000_00)
    expect(await cash(4500)).toMatchObject({ appliedTo: [{ title: 'December 2026', amountPaise: 3000_00 }], advancePaise: 1500_00 })
    expect(await account()).toMatchObject({ outstandingPaise: 0, advancePaise: 1500_00 })
    await checkBooks()
  })

  it('pays the earlier month first when two bills fall due together', async () => {
    await issue('2026-12')
    await issue('2026-11') // catching up, on the same day
    expect((await cash(5000)).appliedTo).toMatchObject([{ title: 'November 2026', number: 'GUL/26-27/00007', amountPaise: 5000_00 }])
  })

  it('leaves a trail that says who, how much, and when it was paid', async () => {
    await issue()
    const { paymentId } = await cash(5000, { method: 'cheque', reference: '000245', paidOn: '2026-12-28' })
    await vikram.api.billing.bounce({ paymentId, reason: 'Funds insufficient' })
    const { paymentId: claimed } = await claim(5000)
    await confirm(claimed, farah)
    // An accountant who also lives here may confirm their own payment, but not quietly.
    const { paymentId: own } = await claim(1000)
    await w.db.update(payments).set({ submittedBy: vikram.userId }).where(eq(payments.id, own))
    await confirm(own)
    const said = await w.db.select({ summary: auditLog.summary }).from(auditLog).where(eq(auditLog.societyId, soc.id)).orderBy(asc(auditLog.createdAt))
    expect(said.map((a) => a.summary)).toEqual([
      'Vikram issued 6 bills for December 2026, ₹30,000 in all',
      'Vikram recorded ₹5,000 by cheque from A-101, paid on 28 Dec, receipt GUL-R/26-27/00001',
      'Vikram returned ₹5,000 by cheque from A-101, paid on 28 Dec, receipt GUL-R/26-27/00001: Funds insufficient',
      'Farah confirmed ₹5,000 by UPI from A-101, paid on 30 Dec, receipt GUL-R/26-27/00002',
      'Vikram confirmed ₹1,000 by UPI from A-101, paid on 30 Dec, receipt GUL-R/26-27/00003, which they had claimed themselves',
    ])
  })

  it('uses an advance on the next bill, and says so', async () => {
    await cash(6000)
    await cash(1200, { unitId: flat(1) })
    expect((await vikram.api.billing.preview({ month: '2026-12' })).totals.fromAdvancePaise).toBe(6200_00)
    expect((await issue()).fromAdvancePaise).toBe(6200_00)
    expect((await inbox(meera, 'bill_covered')).map((n) => n.title)).toEqual(['December 2026 bill: ₹5,000, already paid'])
    expect(await inbox(meera, 'bill_new')).toHaveLength(0)
    expect((await inbox(arun, 'bill_new')).map((n) => n.title)).toEqual(['December 2026 bill: ₹3,800'])
    expect(await account()).toMatchObject({ outstandingPaise: 0, advancePaise: 1000_00 })
    expect((await vikram.api.billing.invoice({ invoiceId: (await billOf()).id })).payments).toMatchObject([{ amountPaise: 5000_00, fromAdvance: false }])
    await checkBooks()
  })

  it('records money at the desk, and catches a second tap', async () => {
    const pooja = await w.person('helpdesk', soc.id, { name: 'Pooja' })
    await issue()
    expect(await pooja.api.billing.account({ unitId: flat(0) })).toMatchObject({ unit: 'A-101', billedTo: 'Meera', outstandingPaise: 5000_00 })
    const pay = () => pooja.api.billing.record({ unitId: flat(0), amountPaise: 2500_00, method: 'cash', note: 'Paid by her son' })
    const taps = await Promise.allSettled([pay(), pay()])
    expect(taps.filter((t) => t.status === 'fulfilled')).toHaveLength(1)
    expect(await message(pay())).toContain('You have just recorded ₹2,500 in cash from A-101.')
    w.later(60_000)
    const second = await pay()
    expect(second).toMatchObject({ receiptNo: 'GUL-R/26-27/00002', from: 'Meera', confirmedBy: 'Pooja', methodLabel: 'Cash' })
    expect(await pooja.api.billing.receipt({ paymentId: second.paymentId })).toEqual(second)
    expect((await billOf()).status).toBe('paid')
    await checkBooks()
  })
})

describe('interest for paying late', () => {
  beforeEach(async () => {
    await start(plain)
    await issue() // due 9 January
  })

  it('is shown up to today, by the day, and explained', async () => {
    w.later(10 * DAY) // 9 January: the last day to pay
    expect(await account()).toMatchObject({ outstandingPaise: 5000_00, overduePaise: 0, latePaise: 0, daysLate: 0 })
    w.later(10 * DAY)
    expect(await account()).toMatchObject({ outstandingPaise: 5025_00, overduePaise: 5025_00, latePaise: 25_00, daysLate: 10 })
    expect((await billOf()).latePaise).toBe(0) // not written down yet
    const bill = await meera.api.billing.invoice({ invoiceId: (await billOf()).id })
    expect(bill).toMatchObject({ totalPaise: 5000_00, latePaise: 25_00, outstandingPaise: 5025_00, late: [{ from: '2027-01-10', to: '2027-01-19', days: 10, onPaise: 5000_00, amountPaise: 25_00, basis: '1.5% a month on ₹5,000 for 10 days' }] })
    expect(bill.upi!.link).toContain('am=5025.00')
  })

  it('is written down every night, once, and only where it is owed', async () => {
    await cash(5000, { unitId: flat(1) })
    w.later(40 * DAY)
    expect(await runDueJobs(w.services, billingJobs)).toEqual(['billing.interest'])
    expect(await billOf()).toMatchObject({ latePaise: 75_00, status: 'due' })
    expect(await billOf(1)).toMatchObject({ latePaise: 0, status: 'paid' })
    expect(await runDueJobs(w.services, billingJobs)).toEqual([])
    w.later(DAY)
    await runDueJobs(w.services, billingJobs)
    expect((await billOf()).latePaise).toBe(78_00) // 31 days: 77.50
    await checkBooks()
  })

  it('is paid before the bill itself, then runs only on what is left', async () => {
    w.later(40 * DAY) // 30 days late: ₹75
    await cash(2075)
    expect(await billOf()).toMatchObject({ paidPaise: 2075_00, latePaise: 75_00, status: 'part_paid' })
    expect(await account()).toMatchObject({ outstandingPaise: 3000_00, latePaise: 0 })
    w.later(20 * DAY) // ₹3,000 for 20 days: ₹30
    expect(await account()).toMatchObject({ outstandingPaise: 3030_00, latePaise: 30_00 })
    const full = async () => vikram.api.billing.invoice({ invoiceId: (await billOf()).id })
    const steps = ['1.5% a month on ₹5,000 for 30 days', '1.5% a month on ₹3,000 for 20 days']
    expect((await full()).late.map((l) => l.basis)).toEqual(steps)
    await cash(3030)
    expect(await billOf()).toMatchObject({ paidPaise: 5105_00, latePaise: 105_00, status: 'paid' })
    expect(await full()).toMatchObject({ latePaise: 105_00, late: steps.map((basis) => ({ basis })), payments: [{ amountPaise: 2075_00, toInterestPaise: 75_00 }, { amountPaise: 3030_00, toInterestPaise: 30_00 }] })
    // The society changes its interest later. A paid bill keeps its sum and the steps that led to it.
    await setBilling({ lateMonthlyPct: 1 })
    expect(await full()).toMatchObject({ latePaise: 105_00, outstandingPaise: 0, late: steps.map((basis) => ({ basis })) })
    // From before bills kept their own rate, only the sum is known.
    await w.db.update(schema.invoices).set({ lateMonthlyPct: null }).where(eq(schema.invoices.id, (await billOf()).id))
    expect(await full()).toMatchObject({ latePaise: 105_00, late: [{ amountPaise: 105_00, basis: 'For paying after the due date' }], payments: [{ toInterestPaise: null }, { toInterestPaise: null }] })
    await checkBooks()
  })

  it('is never charged on interest', async () => {
    w.later(70 * DAY) // 60 days late: ₹150
    await cash(10)
    w.later(30 * DAY) // ₹75 more on ₹5,000, and nothing on the ₹140 still owed
    vikram = await w.person('accountant', soc.id)
    expect(await account()).toMatchObject({ outstandingPaise: 5215_00, latePaise: 215_00 })
    await cash(5215)
    expect(await billOf()).toMatchObject({ latePaise: 225_00, status: 'paid' })
    await checkBooks()
  })

  it('stops for good once the bill is paid', async () => {
    w.later(40 * DAY)
    await cash(5075)
    w.later(40 * DAY)
    await runDueJobs(w.services, billingJobs)
    expect(await billOf()).toMatchObject({ latePaise: 75_00, status: 'paid' })
    expect(await account()).toMatchObject({ outstandingPaise: 0, bills: [{ latePaise: 75_00, outstandingPaise: 0, daysLate: 0 }] })
  })

  it('counts to the day the money was paid, not the day the office confirmed it', async () => {
    w.later(10 * DAY)
    const { paymentId } = await claim(5000) // on the last day
    w.later(6 * DAY)
    expect(await meera.api.billing.myBills({})).toMatchObject({ outstandingPaise: 5015_00, checkingPaise: 5000_00, toPayPaise: 0 })
    await confirm(paymentId)
    expect(await billOf()).toMatchObject({ latePaise: 0, paidPaise: 5000_00, status: 'paid' })
  })

  it('puts payments in the order they were paid, even when they are confirmed in another', async () => {
    w.later(20 * DAY)
    const { paymentId } = await claim(3000) // 10 days late: ₹25, leaving ₹2,025
    w.later(20 * DAY)
    await cash(1000) // counted first: ₹75 of interest, leaving ₹4,075
    expect((await account()).outstandingPaise).toBe(4075_00)
    await confirm(paymentId)
    // ₹2,025 for 20 days is ₹20.25, so ₹20; ₹1,000 clears that and leaves ₹1,045.
    expect(await account()).toMatchObject({ outstandingPaise: 1045_00 })
    expect(await billOf()).toMatchObject({ paidPaise: 4000_00, latePaise: 45_00 })
    await checkBooks()
  })

  it('is never more than the bill said it would be', async () => {
    await setBilling({ lateMonthlyPct: 1 })
    const bill = await billOf()
    await w.db.update(schema.invoices).set({ lateMonthlyPct: 1 }).where(eq(schema.invoices.id, bill.id))
    await setBilling({ lateMonthlyPct: 1.5 })
    w.later(40 * DAY) // 30 days late at 1%, not at the new 1.5%
    expect((await account()).outstandingPaise).toBe(5050_00)
    expect((await vikram.api.billing.invoice({ invoiceId: bill.id })).late.map((l) => l.basis)).toEqual(['1% a month on ₹5,000 for 30 days'])
    await checkBooks()
  })

  it('follows a lower rate at once, and gives back what was paid above it', async () => {
    w.later(40 * DAY)
    await cash(5060) // ₹15 short
    expect((await account()).outstandingPaise).toBe(15_00)
    await setBilling({ lateMonthlyPct: 1 })
    expect((await account()).outstandingPaise).toBe(0) // ₹50 of interest, not ₹75
    await runDueJobs(w.services, billingJobs)
    expect(await billOf()).toMatchObject({ latePaise: 50_00, paidPaise: 5050_00, status: 'paid' })
    expect((await account()).advancePaise).toBe(10_00)
    await checkBooks()
  })
})

describe('putting things right', () => {
  beforeEach(() => start(plain))

  it('cancels a wrong bill, returns its money, and bills the month again', async () => {
    const extra = await vikram.api.billing.addCharge({ unitId: flat(0), label: 'Tap washer', amountPaise: 80_00 })
    await issue()
    await cash(5080)
    const wrong = await billOf()
    expect(wrong.status).toBe('paid')
    expect(await vikram.api.billing.voidInvoice({ invoiceId: wrong.id, reason: 'The washer was free' })).toEqual({ returnedPaise: 5080_00, advancePaise: 5080_00 })
    expect((await inbox(meera, 'bill_cancelled'))[0]).toMatchObject({ title: 'December 2026 bill of ₹5,080 is cancelled', body: 'The washer was free' })
    expect(await meera.api.billing.invoice({ invoiceId: wrong.id })).toMatchObject({ status: 'void', month: '2026-12', outstandingPaise: 0, paidPaise: 0, cancelled: { reason: 'The washer was free', by: 'Vikram', on: '2026-12-30' } })
    expect(await message(vikram.api.billing.voidInvoice({ invoiceId: wrong.id, reason: 'Again' }))).toBe('This bill is already cancelled.')
    await vikram.api.billing.waiveCharge({ chargeId: extra.id, reason: 'Free part' })
    expect(await issue()).toMatchObject({ created: 1, alreadyIssued: 5, fromAdvancePaise: 5000_00 })
    expect(await billOf()).toMatchObject({ number: 'GUL/26-27/00007', totalPaise: 5000_00, status: 'paid' })
    expect(await account()).toMatchObject({ advancePaise: 80_00, bills: [{ status: 'paid' }, { status: 'void', number: wrong.number }] })
    await checkBooks()
  })

  it('moves the money of a cancelled bill to the flat’s other bills, from the day it was paid', async () => {
    await issue('2026-11')
    await cash(5000)
    await issue('2026-12')
    w.later(40 * DAY) // December is 30 days late
    expect((await account()).outstandingPaise).toBe(5075_00)
    expect(await vikram.api.billing.voidInvoice({ invoiceId: (await billOf(0, '2026-11')).id, reason: 'Billed twice' })).toEqual({ returnedPaise: 5000_00, advancePaise: 0 })
    expect(await billOf()).toMatchObject({ status: 'paid', latePaise: 0, paidPaise: 5000_00 })
    await checkBooks()
  })

  it('opens the bills again when a cheque comes back, with interest from their own due date', async () => {
    await issue()
    const cheque = await cash(6000, { method: 'cheque', reference: '000245' })
    expect(cheque.advancePaise).toBe(1000_00)
    w.later(20 * DAY)
    expect(await vikram.api.billing.bounce({ paymentId: cheque.paymentId, reason: 'Funds insufficient', chargePaise: 1000_00 })).toEqual({ outstandingPaise: 5025_00, chargePaise: 1000_00 })
    expect(await billOf()).toMatchObject({ status: 'due', paidPaise: 0, latePaise: 25_00 })
    const mine = await meera.api.billing.myBills({})
    expect(mine).toMatchObject({ outstandingPaise: 5025_00, advancePaise: 0, payments: [{ receiptNo: 'GUL-R/26-27/00001', status: 'rejected', reversed: true, note: 'Funds insufficient' }], nextBill: [{ label: 'Bank charge for returned cheque 000245', amountPaise: 1000_00, taxable: false }] })
    expect((await inbox(meera, 'payment_reversed'))[0]).toMatchObject({ title: 'Your cheque for ₹6,000 came back', body: 'Funds insufficient', link: `/resident/bills?payment=${cheque.paymentId}` })
    expect(await message(meera.api.billing.receipt({ paymentId: cheque.paymentId }))).toBe('Receipt GUL-R/26-27/00001 was cancelled: Funds insufficient')
    expect(await message(vikram.api.billing.bounce({ paymentId: cheque.paymentId, reason: 'Again' }))).toBe('This payment has already been taken back.')
    await checkBooks()
    // The next bill carries the charge, and the cheque number can be presented again.
    await issue('2027-01')
    expect((await billOf(0, '2027-01')).totalPaise).toBe(6000_00)
    await cash(5025, { method: 'cheque', reference: '000245' })
    expect((await billOf()).status).toBe('paid')
    await checkBooks()
  })

  it('uses the flat’s other money when a cheque comes back', async () => {
    await issue()
    const cheque = await cash(5000, { method: 'cheque', reference: '000245' })
    await cash(1500)
    expect((await account()).advancePaise).toBe(1500_00)
    await vikram.api.billing.bounce({ paymentId: cheque.paymentId, reason: 'Signature differs' })
    expect(await billOf()).toMatchObject({ status: 'part_paid', paidPaise: 1500_00 })
    await checkBooks()
  })

  it('takes back a cheque once when two people report it', async () => {
    await issue()
    const { paymentId } = await cash(5000, { method: 'cheque', reference: '000245' })
    const both = await Promise.allSettled([vikram, farah].map((p) => p.api.billing.bounce({ paymentId, reason: 'Funds insufficient', chargePaise: 500_00 })))
    expect(both.filter((b) => b.status === 'fulfilled')).toHaveLength(1)
    await checkBooks()
    expect((await vikram.api.billing.charges({})).items).toHaveLength(1)
  })

  it('undoes a payment put on the wrong flat, without calling it a bounced cheque', async () => {
    await issue()
    const { paymentId } = await cash(5000)
    expect(await message(vikram.api.billing.bounce({ paymentId, reason: 'x y' }))).toContain('Only a cheque can come back.')
    await vikram.api.billing.cancelPayment({ paymentId, reason: 'This was for A-102' })
    const cheque = await cash(5000, { method: 'cheque', reference: '000731' })
    await vikram.api.billing.cancelPayment({ paymentId: cheque.paymentId, reason: 'So was this' })
    expect((await inbox(meera, 'payment_reversed')).map((n) => n.title)).toEqual(Array(2).fill('A payment of ₹5,000 was taken off your account'))
    expect((await billOf()).status).toBe('due')
    const { paymentId: waiting } = await claim(5000, { method: 'cheque', reference: '000999' })
    expect(await message(vikram.api.billing.bounce({ paymentId: waiting, reason: 'x y' }))).toBe('This payment has not been confirmed yet. Reject it instead.')
    expect(await message(vikram.api.billing.cancelPayment({ paymentId: waiting, reason: 'x y' }))).toBe('This payment has not been confirmed yet. Reject it instead.')
    await vikram.api.billing.decide({ paymentId: waiting, decision: 'reject', reason: 'Never reached us' })
    expect(await message(vikram.api.billing.cancelPayment({ paymentId: waiting, reason: 'x y' }))).toBe('This payment was never accepted, so there is nothing to take back.')
    await checkBooks()
  })
})

describe('whatever happens, in any order', () => {
  it('every rupee can be found, and the books agree with the screens', async () => {
    await start(plain)
    w.clock = new Date('2026-09-01T05:00:00Z')
    // A fixed sequence of dice, so a failure can be repeated.
    let seed = 20261230
    const dice = (n: number) => {
      seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9) | 0
      return ((seed ^ (seed >>> 13)) >>> 0) % n
    }
    const pick = <T,>(list: T[]): T | undefined => list[dice(list.length || 1)]
    vikram = await w.person('accountant', soc.id)
    const homes = await Promise.all([0, 1, 2].map((i) => w.person('resident', soc.id, { unitIds: [flat(i)] })))
    const seen = new Set<string>()
    for (let step = 0; step < 80; step++) {
      const i = dice(3)
      const all = await w.db.select().from(payments).where(eq(payments.societyId, soc.id)).orderBy(asc(payments.reference))
      const amountPaise = (100 + dice(80) * 100) * 100 + (dice(4) ? 0 : dice(100))
      const paidOn = day(-dice(25))
      const steps: Record<string, () => Promise<unknown>> = {
        issue: () => vikram.api.billing.issue({ month: day().slice(0, 7) }),
        claim: () => homes[i]!.api.billing.claim({ amountPaise, method: 'upi', reference: String(++utr), paidOn }),
        desk: () => vikram.api.billing.record({ unitId: flat(i), amountPaise, method: 'cheque', reference: String(++utr), paidOn }),
        decide: async () => {
          const p = pick(all.filter((x) => x.status === 'submitted'))
          if (p) await vikram.api.billing.decide({ paymentId: p.id, decision: dice(4) ? 'confirm' : 'reject', reason: 'Checked with the bank' })
        },
        bounce: async () => {
          const p = pick(all.filter((x) => x.status === 'confirmed' && x.method === 'cheque'))
          if (p) await vikram.api.billing.bounce({ paymentId: p.id, reason: 'Funds insufficient', chargePaise: dice(2) ? 500_00 : undefined })
        },
        cancel: async () => {
          const list = await w.db.select().from(invoices).where(and(eq(invoices.societyId, soc.id), eq(invoices.unitId, flat(i)))).orderBy(asc(invoices.number))
          const b = pick(list.filter((x) => x.status !== 'void'))
          if (b) await vikram.api.billing.voidInvoice({ invoiceId: b.id, reason: 'A mistake in the bill' })
        },
        night: async () => {
          w.later((1 + dice(9)) * DAY)
          await runDueJobs(w.services, billingJobs)
        },
        rate: async () => {
          await setBilling({ lateMonthlyPct: [0, 1, 1.5][dice(3)]! })
          w.later(DAY)
          await runDueJobs(w.services, billingJobs)
        },
      }
      const name = pick(['issue', 'issue', 'claim', 'claim', 'desk', 'desk', 'decide', 'decide', 'decide', 'bounce', 'cancel', 'night', 'night', 'night', 'rate'])!
      await steps[name]!()
      seen.add(name)
      const { invoices: bills, advance } = await checkBooks()
      const shown = await vikram.api.billing.account({ unitId: flat(i) })
      expect(shown.advancePaise).toBe(advance.get(flat(i)) ?? 0)
      expect(shown.payments.every((p) => p.status !== 'submitted')).toBe(true)
      if (name === 'night' || name === 'rate') expect(shown.outstandingPaise).toBe(bills.filter((b) => b.unitId === flat(i) && b.status !== 'void').reduce((s, b) => s + b.totalPaise + b.latePaise - b.paidPaise, 0))
      // People and sessions outlast the dice.
      if (step % 40 === 39) {
        vikram = await w.person('accountant', soc.id)
        for (const [n] of homes.entries()) homes[n] = await w.person('resident', soc.id, { unitIds: [flat(n)] })
      }
    }
    expect(seen.size).toBe(8)
  })
})

describe('the office', () => {
  beforeEach(() => start(plain))

  it('sees what was billed, what came in, and how old the dues are', async () => {
    await issue('2026-11')
    await cash(5000)
    await cash(2000, { unitId: flat(1) })
    await issue('2026-12')
    await claim(5000)
    const now = await vikram.api.billing.overview()
    expect(now).toMatchObject({ month: '2026-12', title: 'December 2026', bills: 6, paidBills: 0, billedPaise: 30000_00, billedPaidPaise: 0, collectedPaise: 7000_00, outstandingPaise: 53000_00, overduePaise: 0, flatsOwing: 6, flatsOverdue: 0, toCheck: { count: 1, amountPaise: 5000_00 } })
    expect(now.trend).toHaveLength(12)
    expect(now.trend.slice(-2)).toEqual([{ month: '2026-11', label: 'Nov 2026', billedPaise: 30000_00, collectedPaise: 0 }, { month: '2026-12', label: 'Dec 2026', billedPaise: 30000_00, collectedPaise: 7000_00 }])
    w.later(20 * DAY)
    const later = await vikram.api.billing.overview()
    // Five flats owe November (one part-paid: ₹3,000) and all six owe December, each ten days late.
    expect(later).toMatchObject({ outstandingPaise: 53000_00 + 265_00, overduePaise: 53265_00, latePaise: 265_00, flatsOverdue: 6 })
    expect(later.ageing.map((a) => [a.label, a.amountPaise, a.bills, a.flats])).toEqual([['Not yet due', 0, 0, 0], ['1 to 30 days', 53265_00, 11, 6], ['31 to 60 days', 0, 0, 0], ['61 to 90 days', 0, 0, 0], ['Over 90 days', 0, 0, 0]])
  })

  it('finds bills and payments by flat, number, state and month', async () => {
    await issue('2026-11')
    w.later(12 * DAY)
    await issue('2027-01')
    await cash(5005)
    const find = async (q: Parameters<typeof vikram.api.billing.invoices>[0]) => (await vikram.api.billing.invoices(q)).items.map((i) => `${i.unit} ${i.month} ${i.status}`)
    for (const written of ['a-101', 'A101', 'a 101']) expect(await find({ search: written })).toEqual(['A-101 2027-01 due', 'A-101 2026-11 paid'])
    expect(await find({ search: '00002' })).toEqual(['A-102 2026-11 due'])
    expect(await find({ status: 'paid' })).toEqual(['A-101 2026-11 paid'])
    expect(await find({ status: 'overdue', unitId: flat(2) })).toEqual(['A-201 2026-11 due'])
    // Five rupees of it were interest, which is not part of what was billed.
    expect(await vikram.api.billing.invoices({ month: '2026-11' })).toMatchObject({ count: 6, totalPaise: 30000_00, paidPaise: 5000_00, more: false })
    await vikram.api.billing.voidInvoice({ invoiceId: (await billOf(1, '2026-11')).id, reason: 'A mistake' })
    expect(await find({ month: '2026-11', status: 'void' })).toEqual(['A-102 2026-11 void'])
    expect((await vikram.api.billing.payments({ search: 'R/26-27/00001' })).items).toMatchObject([{ unit: 'A-101', owesPaise: null }])
    expect((await vikram.api.billing.payments({ method: 'upi' })).items).toHaveLength(0)
    expect(await vikram.api.billing.payments({ month: '2027-01', status: 'confirmed' })).toMatchObject({ count: 1, amountPaise: 5005_00 })
    expect((await vikram.api.billing.payments({ month: '2026-12' })).items).toHaveLength(0)
  })

  it('pages through long lists and says when there is more', async () => {
    for (const month of ['2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']) await issue(month)
    const one = await vikram.api.billing.invoices({})
    const two = await vikram.api.billing.invoices({ offset: 60 })
    expect([one.items.length, one.more, one.count, two.items.length, two.more]).toEqual([60, true, 66, 6, false])
    expect(new Set([...one.items, ...two.items].map((i) => i.id)).size).toBe(66)
  })

  it('lists who owes, the longest overdue first, and reminds each flat once a day', async () => {
    await issue('2026-11')
    await cash(5000, { unitId: flat(2) })
    w.later(5 * DAY)
    await issue('2026-12')
    w.later(12 * DAY) // November is 7 days late, December 2
    const { items, flats, more } = await vikram.api.billing.dues({})
    expect([flats, more]).toEqual([6, false])
    expect(items.map((u) => u.unit)).toEqual(['A-101', 'A-102', 'A-202', 'A-301', 'A-302', 'A-201'])
    expect(items[0]).toMatchObject({ billedTo: 'Meera', phone: meera.phone, bills: 2, daysLate: 7, oldestDueOn: '2027-01-09', bucketLabel: '1 to 30 days', remindedAt: null, latePaise: 23_00, overduePaise: 10023_00 })
    expect((await vikram.api.billing.dues({ search: 'a-2' })).items.map((u) => u.unit)).toEqual(['A-202', 'A-201'])
    expect((await vikram.api.billing.dues({ bucket: 3 })).items).toEqual([])

    expect(await vikram.api.billing.remind({ unitIds: [flat(0)] })).toEqual({ reminded: ['A-101'], alreadyToday: [], checking: [], notReached: [] })
    expect((await inbox(meera, 'bill_reminder')).map((n) => n.title)).toEqual(['₹10,023 is overdue'])
    // Everyone overdue: Meera has heard today, and four flats have nobody on the app.
    expect(await vikram.api.billing.remind({})).toEqual({ reminded: ['A-102'], alreadyToday: ['A-101'], checking: [], notReached: ['A-202', 'A-301', 'A-302', 'A-201'] })
    expect((await vikram.api.billing.dues({})).items[0]).toMatchObject({ remindedAt: w.clock, checkingPaise: 0 })
    w.later(DAY)
    // Someone who has told us they paid is not chased while we check.
    await claim(10000)
    expect(await vikram.api.billing.remind({ unitIds: [flat(0), flat(1)] })).toEqual({ reminded: ['A-102'], alreadyToday: [], checking: ['A-101'], notReached: [] })
    expect((await vikram.api.billing.dues({})).items[0]).toMatchObject({ unit: 'A-101', checkingPaise: 10000_00 })
  })

  it('sends reminders for one person at a time, and does not wait for ever for one who has gone', async () => {
    await issue()
    w.later(20 * DAY)
    // A server that was stopped halfway leaves this behind.
    await w.db.insert(schema.appState).values({ key: `remind:${soc.id}`, value: farah.userId, updatedAt: w.clock })
    expect(await message(vikram.api.billing.remind({}))).toBe('Reminders are going out right now. Please look again in a moment.')
    w.later(3 * MINUTE)
    expect((await vikram.api.billing.remind({})).reminded).toEqual(['A-101', 'A-102'])
    expect((await farah.api.billing.remind({})).alreadyToday).toEqual(['A-101', 'A-102'])
    expect(await inbox(meera, 'bill_reminder')).toHaveLength(1)
  })
})

describe('rates', () => {
  beforeEach(() => start())
  const change = (rupees: number, over: Partial<Parameters<Person['api']['billing']['changeRates']>[0]> = {}) => vikram.api.billing.changeRates({ perSqftPaise: Math.round(rupees * 100), effectiveOn: '2027-01-01', reason: 'New guard contract', ...over })

  it('starts on its day, not before, and everyone is told why', async () => {
    expect(await change(2.1)).toEqual({ firstBill: 'January 2027', risePct: 5 })
    expect(await meera.api.billing.rates()).toMatchObject({ perSqftPaise: 200, next: { perSqftPaise: 210, effectiveOn: '2027-01-01', firstBill: 'January 2027' }, capPct: 8, withoutConsentPaise: 216, history: [{ beforePaisePerSqft: 200, afterPaisePerSqft: 210, risePct: 5, reason: 'New guard contract', by: 'Vikram' }] })
    expect((await inbox(meera, 'rate_change'))[0]).toMatchObject({ title: 'Upkeep will be ₹2.10 a sq ft from January 2027', body: 'It is ₹2 now. New guard contract' })
    const [s] = await w.db.select().from(societies).where(eq(societies.id, soc.id))
    expect(s!.settings.billing).toMatchObject({ fixedPaisePerSqft: 210, prefix: 'GUL', dueDays: 10 })
    await issue('2026-12')
    await issue('2027-01')
    expect((await billOf(0, '2026-12')).lines[0]).toMatchObject({ basis: '1,000 sq ft × ₹2.00', amountPaise: 2000_00 })
    expect((await billOf(0, '2027-01')).lines[0]).toMatchObject({ basis: '1,000 sq ft × ₹2.10', amountPaise: 2100_00 })
    expect(await vikram.api.billing.preview({ month: '2027-01' })).toMatchObject({ perSqftPaise: 210, lastPerSqftPaise: 200 })
    w.later(5 * DAY)
    expect(await meera.api.billing.rates()).toMatchObject({ perSqftPaise: 210, next: null })
  })

  it('is only being set up until the first bill goes out: no year to compare with, no reason, and nobody told', async () => {
    const set = (rupees: number) => vikram.api.billing.setFirstRate({ perSqftPaise: Math.round(rupees * 100) })
    expect(await vikram.api.billing.rates()).toMatchObject({ first: true, perSqftPaise: 200 })
    expect(await set(3.4)).toEqual({ perSqftPaise: 340 }) // 70% more than the society began with
    expect(await vikram.api.billing.rates()).toMatchObject({ first: true, perSqftPaise: 340, next: null, history: [] })
    expect(await inbox(meera, 'rate_change')).toEqual([])
    const wrote = () => w.db.select().from(auditLog).where(and(eq(auditLog.societyId, soc.id), eq(auditLog.action, 'rates.first')))
    expect((await wrote()).map((a) => a.summary)).toEqual([expect.stringContaining('set the upkeep rate for the first bills to ₹3.40 a sq ft')])
    await set(3.4)
    expect(await wrote()).toHaveLength(1)
    expect(await message(meera.api.billing.setFirstRate({ perSqftPaise: 100 }))).toBe('Your role does not allow this.')

    // The month we are in goes out at it as well, and from then on every change is on the record.
    await issue('2026-12')
    expect((await billOf(0, '2026-12')).lines[0]).toMatchObject({ basis: '1,000 sq ft × ₹3.40', amountPaise: 3400_00 })
    expect((await vikram.api.billing.rates()).first).toBe(false)
    expect(await message(set(3.5))).toBe('Bills have gone out at this rate by now. To change it from a later month, give the reason.')
    expect((await change(3.5)).risePct).toBe(2.9)
  })

  it('needs the committee’s consent for more than 8% in twelve months, however it is split', async () => {
    expect(await message(change(2.17))).toBe("This is 8.5% above the ₹2.00 charged a year earlier. A rise above 8% needs the committee's consent. Write down when and how they agreed.")
    expect((await change(2.16)).risePct).toBe(8) // exactly 8% is allowed
    expect(await message(change(2.2, { effectiveOn: '2027-03-01' }))).toContain('This is 10% above the ₹2.00 charged a year earlier.')
    await change(2.2, { effectiveOn: '2027-03-01', consentNote: 'Meeting of 20 December, 7 of 9 in favour' })
    expect((await w.db.select().from(rateChanges).where(eq(rateChanges.societyId, soc.id)).orderBy(asc(rateChanges.effectiveOn))).map((c) => [c.beforePaisePerSqft, c.afterPaisePerSqft, c.consentNote])).toEqual([[200, 216, ''], [216, 220, 'Meeting of 20 December, 7 of 9 in favour']])
  })

  it('measures from the rate twelve months before the change', async () => {
    const past = (effectiveOn: string, before: number, after: number) => w.db.insert(rateChanges).values({ id: `rat_${soc.id}_${effectiveOn}`, societyId: soc.id, effectiveOn, beforePaisePerSqft: before, afterPaisePerSqft: after, reason: 'Yearly change' })
    await past('2026-01-01', 185, 200)
    expect((await change(2.16)).risePct).toBe(8) // against ₹2.00 on 1 January 2026
    await w.db.delete(rateChanges).where(eq(rateChanges.societyId, soc.id))
    await past('2026-06-01', 190, 216)
    expect(await message(change(2.17))).toContain('above the ₹1.90 charged a year earlier')
  })

  it('refuses a change that would rewrite the past, and lets a slip be corrected the same day', async () => {
    expect(await message(change(2))).toBe('The rate is already ₹2 a sq ft.')
    expect(await message(change(2.1, { effectiveOn: '2026-11-01' }))).toBe('Choose a date from this month on. Bills that have gone out do not change.')
    expect(await message(change(2.1, { effectiveOn: '2028-02-01' }))).toBe('Choose a date within a year.')
    expect(await message(change(2.1, { effectiveOn: '2027-02-31' }))).toContain('Pick a date.')
    expect(await message(change(2.1, { reason: ' ' }))).toContain('Enter the reason.')
    await issue('2026-12')
    expect(await message(change(2.1, { effectiveOn: '2026-12-01' }))).toBe('Bills for December 2026 have already gone out at the old rate. Choose 1 Jan 2027 or later.')
    await change(2.15)
    expect(await message(change(2.1, { effectiveOn: '2026-12-31' }))).toBe('A change from 1 Jan 2027 is already agreed. Choose that day or a later one.')
    await change(2.05)
    // Everybody sees the rate that will be billed, and what it is now. The slip never came into force, so only the audit trail tells of it.
    expect(await meera.api.billing.rates()).toMatchObject({ perSqftPaise: 200, next: { perSqftPaise: 205, effectiveOn: '2027-01-01' } })
    expect((await meera.api.billing.rates()).history.map((c) => [c.beforePaisePerSqft, c.afterPaisePerSqft, c.risePct])).toEqual([[200, 205, 2.5]])
    await issue('2027-01')
    expect((await billOf(0, '2027-01')).lines[0]!.amountPaise).toBe(2050_00)
    expect(await vikram.api.billing.preview({ month: '2026-12' })).toMatchObject({ perSqftPaise: 200 })
  })

  it('bills a month wholly before or wholly after a change made at the same moment', async () => {
    const [, changed] = await Promise.allSettled([issue('2027-01'), change(2.1)])
    const paise = new Set((await vikram.api.billing.invoices({ month: '2027-01' })).items.map((i) => i.totalPaise))
    expect(paise.size).toBe(1)
    expect([...paise][0]! > 4189_00).toBe(changed.status === 'fulfilled')
  })
})

describe('who may see and do what', () => {
  const refused = async (...tries: (() => Promise<unknown>)[]) => {
    for (const t of tries) expect(await message(t())).toBe('Your role does not allow this.')
  }
  beforeEach(async () => {
    await start(plain)
    await issue()
  })

  it('keeps one flat’s money from another flat', async () => {
    const { paymentId } = await claim(5000)
    await confirm(paymentId)
    const theirs = await billOf()
    expect(await message(arun.api.billing.invoice({ invoiceId: theirs.id }))).toBe('We could not find that bill.')
    expect(await message(arun.api.billing.receipt({ paymentId }))).toBe('We could not find that payment.')
    expect(await message(arun.api.billing.myBills({ unitId: flat(0) }))).toBe('We could not find that flat.')
    expect(await message(arun.api.billing.claim({ unitId: flat(0), amountPaise: 1_00, method: 'upi', reference: String(++utr), paidOn: day() }))).toBe('We could not find that flat.')
    const { billing } = arun.api
    await refused(() => billing.overview(), () => billing.invoices({}), () => billing.payments({}), () => billing.dues({}), () => billing.account({ unitId: flat(0) }), () => billing.charges({}))
    // Other flats' screens are not even told that something changed.
    expect(w.events.filter((e) => e.type === 'refresh' && e.to?.unitIds?.includes(flat(0))).every((e) => !e.to!.unitIds!.includes(flat(1)) && !e.to!.roles!.includes('resident'))).toBe(true)
  })

  it('gives someone with two flats each one’s bills', async () => {
    const both = await w.person('resident', soc.id, { unitIds: [flat(3), flat(2)] })
    expect(await both.api.billing.myBills({})).toMatchObject({ unit: 'A-201', flats: [{ unit: 'A-201', outstandingPaise: 5000_00 }, { unit: 'A-202', outstandingPaise: 5000_00 }] })
    expect((await both.api.billing.myBills({ unitId: flat(3) })).unit).toBe('A-202')
    const pay = { amountPaise: 5000_00, method: 'upi' as const, reference: String(++utr), paidOn: day() }
    expect(await message(both.api.billing.claim(pay))).toBe('Choose which flat this payment is for.')
    await both.api.billing.claim({ ...pay, unitId: flat(3) })
    expect((await account(3)).checkingPaise).toBe(5000_00)
  })

  it('addresses a let flat’s bills to its owner, and keeps one household’s payments from the next', async () => {
    const { residents } = schema
    // Arun lives elsewhere and lets A-102. Ravi paid November and left; Kavya moves in on 20 December.
    await w.db.update(units).set({ occupancy: 'tenant' }).where(eq(units.id, flat(1)))
    await w.db.update(residents).set({ livesHere: false, primary: false }).where(eq(residents.userId, arun.userId))
    const ravi = await w.person('resident', soc.id, { name: 'Ravi', unitIds: [flat(1)], relation: 'tenant' })
    const now = w.clock
    w.clock = new Date('2026-11-02T05:00:00Z')
    await issue('2026-11')
    w.clock = now
    const november = await billOf(1, '2026-11')
    const { paymentId: his } = await ravi.api.billing.claim({ amountPaise: 6000_00, method: 'upi', reference: '611122223333', paidOn: '2026-11-10' })
    await confirm(his)
    await w.db.update(residents).set({ status: 'moved_out' }).where(eq(residents.userId, ravi.userId))
    const kavya = await w.person('resident', soc.id, { name: 'Kavya', unitIds: [flat(1)], relation: 'tenant' })
    await w.db.update(residents).set({ movedInOn: '2026-12-20' }).where(eq(residents.userId, kavya.userId))

    const hers = await kavya.api.billing.myBills({})
    expect(hers).toMatchObject({ billedTo: 'Arun', outstandingPaise: 4000_00, payments: [], bills: [{ title: 'December 2026', status: 'part_paid', billedTo: 'Arun' }] })
    // Her bill still adds up, without saying how the last tenant paid.
    expect((await kavya.api.billing.invoice({ invoiceId: hers.bills[0]!.id })).payments).toMatchObject([{ amountPaise: 1000_00, reference: '' }])
    expect(await message(kavya.api.billing.receipt({ paymentId: his }))).toBe('We could not find that payment.')
    expect(await message(kavya.api.billing.invoice({ invoiceId: november.id }))).toBe('We could not find that bill.')
    const { paymentId } = await kavya.api.billing.claim({ amountPaise: 4000_00, method: 'upi', reference: '644455556666', paidOn: day() })
    await confirm(paymentId)
    expect(await kavya.api.billing.myBills({})).toMatchObject({ outstandingPaise: 0, payments: [{ reference: '644455556666' }], bills: [{ title: 'December 2026', status: 'paid' }] })

    // The owner answers for the flat, so he sees it all; so does the office.
    for (const seen of [await arun.api.billing.myBills({}), await account(1)]) {
      expect(seen.payments.map((p) => [p.claimedBy, p.reference])).toEqual([['Kavya', '644455556666'], ['Ravi', '611122223333']])
      expect(seen.bills.map((b) => b.title).sort()).toEqual(['December 2026', 'November 2026'])
    }
    expect((await arun.api.billing.receipt({ paymentId: his })).from).toBe('Ravi')
    expect((await inbox(arun, 'payment_confirmed'))).toHaveLength(2)
  })

  it('leaves bills and receipts in the name they were made out to when a flat changes hands', async () => {
    await issue('2026-11')
    const first = await cash(5000)
    const claimed = (await claim(2000)).paymentId
    await confirm(claimed)
    w.later(10 * DAY)
    const sold = day()
    await leave(0, meera)
    const sanjay = await w.person('resident', soc.id, { name: 'Sanjay', unitIds: [flat(0)] })
    w.later(MINUTE)
    await issue('2027-01')

    for (const paymentId of [first.paymentId, claimed]) expect((await vikram.api.billing.receipt({ paymentId })).from).toBe('Meera')
    const bills = Object.fromEntries((await vikram.api.billing.invoices({ unitId: flat(0) })).items.map((b) => [b.month, b.billedTo]))
    expect(bills).toEqual({ '2026-11': 'Meera', '2026-12': 'Meera', '2027-01': 'Sanjay' })
    expect((await vikram.api.billing.invoice({ invoiceId: (await billOf()).id })).billedTo).toBe('Meera')
    // Both can be found by name, and the office sees who still owes what.
    expect((await vikram.api.billing.invoices({ search: 'meer' })).items.map((b) => b.month)).toEqual(['2026-12', '2026-11'])
    expect((await vikram.api.billing.payments({ search: 'meer' })).items.map((p) => p.paidBy)).toEqual(['Meera', 'Meera'])
    const left = { name: 'Meera', phone: meera.phone, leftOn: sold }
    expect((await vikram.api.billing.dues({})).items.find((u) => u.unit === 'A-101')).toMatchObject({ billedTo: 'Sanjay', phone: sanjay.phone, left })
    expect(await account()).toMatchObject({ billedTo: 'Sanjay', left })
    // What she left behind is between her and the office, and over once it is paid.
    expect(await sanjay.api.billing.myBills({})).toMatchObject({ billedTo: 'Sanjay', left: null })
    const neighbour = await w.person('resident', soc.id, { name: 'Ritu', unitIds: [flat(4)], committee: true })
    expect((await neighbour.api.billing.dues({})).items.find((u) => u.unit === 'A-101')!.left!.phone).toContain('xxxxxx')
    await cash(3100)
    expect(await account()).toMatchObject({ billedTo: 'Sanjay', left: null })
    expect((await vikram.api.billing.payments({ unitId: flat(0) })).items[0]).toMatchObject({ paidBy: 'Sanjay' })

    // Bills and receipts from before each kept its own name are given the same ones.
    const names = async () => {
      const { invoices, payments } = await ledger()
      return [invoices, payments].map((list) => list.filter((x) => x.unitId === flat(0)).map((x) => ('billedTo' in x ? x.billedTo : x.paidBy)))
    }
    const kept = await names()
    await w.db.update(invoices).set({ billedTo: '' })
    await w.db.update(payments).set({ paidBy: '' })
    for (const s of migrations.find((m) => m.id === '0018_whose_bill_it_was')!.statements) if (s.includes('UPDATE')) await w.db.execute(sql.raw(s))
    expect(await names()).toEqual(kept)
  })

  it('remembers who owes when a family has gone and nobody has come', async () => {
    w.later(3 * DAY)
    await leave(0, meera)
    expect((await vikram.api.billing.dues({})).items.find((u) => u.unit === 'A-101')).toMatchObject({ billedTo: null, phone: null, left: { name: 'Meera', phone: meera.phone } })
    // She comes to the desk to settle it, and that is what the receipt says.
    expect((await cash(1000)).from).toBe('Meera')
    w.later(30 * DAY)
    await issue('2027-01')
    expect(await vikram.api.billing.invoice({ invoiceId: (await billOf(0, '2027-01')).id })).toMatchObject({ billedTo: null })
    // A tenant who comes next sees what is open, and not who left it.
    const kavya = await w.person('resident', soc.id, { name: 'Kavya', unitIds: [flat(0)], relation: 'tenant' })
    await w.db.update(units).set({ occupancy: 'tenant' }).where(eq(units.id, flat(0)))
    const hers = await kavya.api.billing.myBills({})
    expect(hers.bills.map((b) => [b.title, b.billedTo])).toEqual([['January 2027', null], ['December 2026', null]])
    expect((await kavya.api.billing.invoice({ invoiceId: hers.bills[1]!.id })).billedTo).toBeNull()
    expect((await account()).bills.map((b) => b.billedTo)).toEqual([null, 'Meera'])
  })

  it('shows guards, crew and supervisors no money at all', async () => {
    const invoiceId = (await billOf()).id
    for (const role of ['guard', 'technician', 'supervisor'] as const) {
      const { billing } = (await w.person(role, soc.id)).api
      await refused(() => billing.myBills({}), () => billing.invoice({ invoiceId }), () => billing.overview(), () => billing.dues({}), () => billing.rates(), () => billing.account({ unitId: flat(0) }), () => billing.record({ unitId: flat(0), amountPaise: 1_00, method: 'cash' }), () => billing.issue({ month: '2027-01' }))
    }
  })

  it('lets the helpdesk take a payment, and nothing more', async () => {
    const { billing } = (await w.person('helpdesk', soc.id)).api
    const { paymentId } = await claim(5000)
    const invoiceId = (await billOf()).id
    await refused(() => billing.overview(), () => billing.dues({}), () => billing.decide({ paymentId, decision: 'confirm' }), () => billing.preview({ month: '2027-01' }), () => billing.voidInvoice({ invoiceId, reason: 'No' }), () => billing.changeRates({ perSqftPaise: 100, effectiveOn: '2027-01-01', reason: 'No' }))
  })

  it('lets the committee and head office look, but not touch', async () => {
    const chair = await w.person('resident', soc.id, { unitIds: [flat(2)], committee: true })
    const hq = await w.as((await w.person('hq', null)).token, soc.id)
    w.later(20 * DAY)
    const invoiceId = (await billOf()).id
    for (const { billing } of [chair.api, hq]) {
      expect((await billing.overview()).flatsOwing).toBe(6)
      expect((await billing.invoice({ invoiceId })).unit).toBe('A-101')
      await refused(() => billing.issue({ month: '2027-01' }), () => billing.voidInvoice({ invoiceId, reason: 'No' }))
    }
    expect((await chair.api.billing.dues({})).items[0]!.phone).toMatch(/^\d{2}x{6}\d{2}$/)
    expect((await hq.billing.dues({})).items[0]!.phone).toBe(meera.phone)
  })

  it('keeps one society out of another', async () => {
    const other = await w.society('NEE', plain)
    const rival = await w.person('accountant', other.id)
    const { paymentId } = await claim(5000)
    const { id: chargeId } = await vikram.api.billing.addCharge({ unitId: flat(0), label: 'Tap washer', amountPaise: 80_00 })
    const invoiceId = (await billOf()).id
    expect(await message(rival.api.billing.invoice({ invoiceId }))).toBe('We could not find that bill.')
    expect(await message(rival.api.billing.voidInvoice({ invoiceId, reason: 'No' }))).toBe('We could not find that bill.')
    expect(await message(rival.api.billing.decide({ paymentId, decision: 'confirm' }))).toBe('We could not find that payment.')
    expect(await message(rival.api.billing.record({ unitId: flat(0), amountPaise: 1_00, method: 'cash' }))).toBe('We could not find that flat.')
    expect(await message(rival.api.billing.account({ unitId: flat(0) }))).toBe('We could not find that flat.')
    expect(await message(rival.api.billing.addCharge({ unitId: flat(0), label: 'Tap', amountPaise: 1_00 }))).toBe('We could not find that flat.')
    expect(await message(rival.api.billing.waiveCharge({ chargeId, reason: 'No' }))).toBe('We could not find that charge.')
    expect((await rival.api.billing.invoices({})).items).toHaveLength(0)
    expect((await rival.api.billing.payments({})).items).toHaveLength(0)
    expect((await rival.api.billing.dues({})).items).toHaveLength(0)
    expect((await rival.api.billing.charges({})).items).toHaveLength(0)
    expect(await rival.api.billing.remind({ unitIds: [flat(0)] })).toEqual({ reminded: [], alreadyToday: [], checking: [], notReached: [] })
    // Each society numbers its own bills.
    await rival.api.billing.issue({ month: '2026-12' })
    expect((await rival.api.billing.invoices({})).items[0]!.number).toBe('NEE/26-27/00001')
  })

  it('has nothing to show a resident who is still waiting for approval', async () => {
    const { billing, expenses } = (await w.person('resident', soc.id, { unitIds: [flat(0)], status: 'pending' })).api
    for (const t of [() => billing.myBills({}), () => billing.rates(), () => billing.claim({ amountPaise: 1_00, method: 'upi', reference: String(++utr), paidOn: day() }), () => expenses.whereItGoes({})])
      expect(await message(t())).toBe('The office has to confirm your flat first.')
  })
})
