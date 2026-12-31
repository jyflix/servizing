import { asc, eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { newId } from '@shared/ids'
import { DAY } from '@shared/time'
import { schema } from '../db/client'
import { message, World } from '../test/harness'
import { quarters } from './expenses'

type Person = Awaited<ReturnType<World['person']>>
type NewExpense = Parameters<Person['api']['expenses']['add']>[0]
const { auditLog, expenses, files, notifications, vendors } = schema

let w: World
let soc: Awaited<ReturnType<World['society']>>
let vikram: Person // accounts
let farah: Person // admin
let anil: Person // supervisor
let meera: Person // resident, A-101
let chair: Person // resident on the committee, A-102

beforeEach(async () => {
  w = await World.create()
  soc = await w.society()
  vikram = await w.person('accountant', soc.id, { name: 'Vikram' })
  farah = await w.person('admin', soc.id, { name: 'Farah' })
  anil = await w.person('supervisor', soc.id, { name: 'Anil' })
  meera = await w.person('resident', soc.id, { name: 'Meera', unitIds: [soc.units[0]!.id] })
  chair = await w.person('resident', soc.id, { name: 'Chitra', unitIds: [soc.units[1]!.id], committee: true })
  w.events.length = 0
})

const add = async (over: Partial<NewExpense> = {}, by = vikram) => (await by.api.expenses.add({ category: 'repairs', title: 'New pump seal', amountPaise: 12_000_00, on: '2026-12-20', ...over })).id
const approve = (expenseId: string, by = farah) => by.api.expenses.decide({ expenseId, decision: 'approve' })
const vendor = async (name = 'Kirloskar Service', societyId = soc.id) => {
  const id = newId('ven')
  await w.db.insert(vendors).values({ id, societyId, name, service: 'Pumps' })
  return id
}
/** Spending already agreed, put straight in the books. */
const spent = async (category: NewExpense['category'], rupees: number, on: string, status: 'pending' | 'approved' | 'rejected' | 'paid' = 'paid', societyId = soc.id) =>
  w.db.insert(expenses).values({ id: newId('exp'), societyId, category, title: `Secret: ${category}`, amountPaise: rupees * 100, on, status, createdBy: vikram.userId })
const inbox = async (p: Person, kind: string) => (await w.db.select().from(notifications).where(eq(notifications.userId, p.userId)).orderBy(asc(notifications.createdAt))).filter((n) => n.kind === kind)
const trail = async (id: string) => (await w.db.select({ summary: auditLog.summary }).from(auditLog).where(eq(auditLog.entityId, id)).orderBy(asc(auditLog.createdAt))).map((a) => a.summary)

describe('spending', () => {
  it('is asked for, approved and paid, with a trail', async () => {
    const vendorId = await vendor()
    const id = await add({ vendorId, note: 'Three quotes taken' })
    // The admin and the committee may both say yes. Other residents hear nothing.
    for (const p of [farah, chair]) expect(await inbox(p, 'expense_waiting')).toMatchObject([{ title: 'Approve ₹12,000?', body: 'New pump seal', link: `/expenses?id=${id}` }])
    expect(await inbox(meera, 'expense_waiting')).toEqual([])
    expect(await message(vikram.api.expenses.markPaid({ expenseId: id }))).toBe('This has not been approved yet.')
    expect(await approve(id)).toEqual({ status: 'approved' })
    expect((await inbox(vikram, 'expense_decided'))[0]!.title).toBe('₹12,000 approved')
    expect(await vikram.api.expenses.markPaid({ expenseId: id, note: 'Cheque 000871' })).toEqual({ status: 'paid' })
    expect(await message(vikram.api.expenses.markPaid({ expenseId: id }))).toBe('This is already marked as paid.')
    expect((await vikram.api.expenses.list({})).items).toMatchObject([{ id, category: 'repairs', categoryLabel: 'Repairs', title: 'New pump seal', vendor: 'Kirloskar Service', amountPaise: 12_000_00, status: 'paid', note: 'Three quotes taken. Cheque 000871', by: 'Vikram', mine: true, decidedBy: 'Farah', ownApproval: false }])
    expect(await trail(id)).toEqual(['Vikram added ₹12,000 for New pump seal (Repairs)', 'Farah approved ₹12,000 for New pump seal', 'Vikram paid ₹12,000 for New pump seal to Kirloskar Service (Cheque 000871)'])
  })

  it('is refused with a reason, and then cannot be paid', async () => {
    const id = await add({}, anil)
    expect(await message(farah.api.expenses.decide({ expenseId: id, decision: 'reject' }))).toBe('Say why, so they can put it right.')
    await farah.api.expenses.decide({ expenseId: id, decision: 'reject', reason: 'Under warranty' })
    expect((await inbox(anil, 'expense_decided'))[0]).toMatchObject({ title: '₹12,000 not approved', body: 'New pump seal. Under warranty' })
    expect(await message(vikram.api.expenses.markPaid({ expenseId: id }))).toBe('This was not approved, so it cannot be paid.')
    expect(await message(approve(id))).toBe('Farah has already decided this.')
    expect((await anil.api.expenses.list({})).items).toMatchObject([{ status: 'rejected', note: 'Not approved: Under warranty' }])
  })

  it('is decided once when two people decide together', async () => {
    const id = await add()
    const both = await Promise.allSettled([approve(id), chair.api.expenses.decide({ expenseId: id, decision: 'reject', reason: 'Too much' })])
    expect(both.filter((b) => b.status === 'fulfilled')).toHaveLength(1)
    const paid = await Promise.allSettled([vikram, farah].map((p) => p.api.expenses.markPaid({ expenseId: id })))
    expect(paid.filter((b) => b.status === 'fulfilled').length).toBe(both[0]!.status === 'fulfilled' ? 1 : 0)
  })

  it('shows plainly when someone approves what they added themselves', async () => {
    const id = await add({}, farah)
    expect(await inbox(farah, 'expense_waiting')).toHaveLength(0)
    await approve(id)
    expect((await vikram.api.expenses.list({})).items[0]).toMatchObject({ ownApproval: true, by: 'Farah', decidedBy: 'Farah' })
    expect((await trail(id)).at(-1)).toBe('Farah approved ₹12,000 for New pump seal, which they had added themselves')
  })

  it('checks the date, the vendor and the bill photo', async () => {
    expect(await message(add({ on: '2026-12-31' }))).toBe('That date has not come yet.')
    expect(await message(add({ on: '2025-12-01' }))).toContain('more than a year ago')
    expect(await message(add({ amountPaise: 0 }))).toContain('Enter an amount.')
    expect(await message(add({ title: ' ' }))).toContain('Enter what it was for.')
    const other = await w.society('NEE')
    expect(await message(add({ vendorId: await vendor('Far Pumps', other.id) }))).toBe('We could not find that vendor.')
    const photo = async (kind: 'bill' | 'visitor', societyId: string) => {
      const id = newId('fil')
      await w.db.insert(files).values({ id, orgId: w.orgId, societyId, kind, mime: 'image/png', size: 1, bytes: new Uint8Array([1]) })
      return id
    }
    expect(await message(add({ billFileId: await photo('bill', other.id) }))).toBe('We could not find that bill photo.')
    expect(await message(add({ billFileId: await photo('visitor', soc.id) }))).toBe('We could not find that bill photo.')
    const billFileId = await photo('bill', soc.id)
    await add({ billFileId })
    expect((await vikram.api.expenses.list({})).items[0]!.billFileId).toBe(billFileId)
  })

  it('offers the vendors in use, and keeps the names of past ones on old bills', async () => {
    const [now, past] = [await vendor(), await vendor('Old Pumps')]
    await add({ vendorId: past })
    await w.db.update(vendors).set({ archivedAt: w.clock }).where(eq(vendors.id, past))
    await vendor('Far Pumps', (await w.society('NEE')).id)
    expect(await vikram.api.expenses.vendors()).toEqual([{ id: now, name: 'Kirloskar Service', service: 'Pumps' }])
    expect((await vikram.api.expenses.list({})).items[0]!.vendor).toBe('Old Pumps')
  })

  it('is found by status, category, month and words, with totals for each tab', async () => {
    await add({ vendorId: await vendor() })
    await approve(await add({ category: 'diesel', title: 'Diesel, 200 litres', amountPaise: 18_000_00, on: '2026-11-15' }))
    const find = async (q: Parameters<typeof vikram.api.expenses.list>[0]) => (await vikram.api.expenses.list(q)).items.map((e) => e.title)
    expect(await find({})).toEqual(['New pump seal', 'Diesel, 200 litres'])
    expect(await find({ status: 'approved' })).toEqual(['Diesel, 200 litres'])
    expect(await find({ category: 'repairs' })).toEqual(['New pump seal'])
    expect(await find({ month: '2026-11' })).toEqual(['Diesel, 200 litres'])
    expect(await find({ search: 'kirlos' })).toEqual(['New pump seal'])
    expect((await vikram.api.expenses.list({ status: 'paid' })).totals).toEqual({ pending: { count: 1, amountPaise: 12_000_00 }, approved: { count: 1, amountPaise: 18_000_00 }, paid: { count: 0, amountPaise: 0 }, rejected: { count: 0, amountPaise: 0 } })
    for (let i = 0; i < 60; i++) await spent('garden', 10 + i, '2026-10-01')
    const [one, two] = [await vikram.api.expenses.list({}), await vikram.api.expenses.list({ offset: 60 })]
    expect([one.items.length, one.more, two.items.length, two.more]).toEqual([60, true, 2, false])
    expect(new Set([...one.items, ...two.items].map((e) => e.id)).size).toBe(62)
  })

  it('adds up by category and month beside what was collected', async () => {
    await spent('security', 90_000, '2026-11-30')
    await spent('security', 95_000, '2026-12-29', 'approved')
    await spent('garden', 15_000, '2026-12-05')
    await spent('garden', 99_000, '2026-12-06', 'rejected')
    await spent('events', 5_000, '2026-12-07', 'pending')
    await spent('garden', 7_000, '2025-12-31')
    await vikram.api.billing.record({ unitId: soc.units[0]!.id, amountPaise: 4189_00, method: 'cash' })
    const s = await vikram.api.expenses.summary({})
    expect(s.months).toHaveLength(12)
    expect(s.months.slice(-2)).toEqual([{ month: '2026-11', label: 'Nov 2026', spentPaise: 90_000_00, collectedPaise: 0 }, { month: '2026-12', label: 'Dec 2026', spentPaise: 110_000_00, collectedPaise: 4189_00 }])
    expect(s.categories.map((c) => [c.label, c.totalPaise, c.sharePct, c.byMonth.slice(-2)])).toEqual([['Security', 185_000_00, 92.5, [90_000_00, 95_000_00]], ['Gardens', 15_000_00, 7.5, [0, 15_000_00]]])
    expect(s).toMatchObject({ spentPaise: 200_000_00, collectedPaise: 4189_00, waiting: { count: 1, amountPaise: 5_000_00 }, unpaid: { count: 1, amountPaise: 95_000_00 } })
    expect((await vikram.api.expenses.summary({ to: '2026-11', months: 1 })).spentPaise).toBe(90_000_00)
  })
})

describe('where the money goes', () => {
  it('tells every resident what each part costs, and what changed, without names or bills', async () => {
    await spent('security', 60_000, '2026-10-31')
    await spent('security', 60_000, '2026-11-30', 'approved')
    await spent('diesel', 30_000, '2026-12-15')
    await spent('diesel', 50_000, '2026-12-16', 'pending')
    await spent('garden', 50_000, '2026-12-16', 'rejected')
    await spent('security', 100_000, '2026-07-31')
    await spent('water', 20_000, '2026-09-30')
    await spent('water', 70_000, '2026-06-30') // two quarters ago
    await vikram.api.billing.record({ unitId: soc.units[0]!.id, amountPaise: 160_000_00, method: 'cash' })
    const w1 = await meera.api.expenses.whereItGoes({})
    expect(w1).toMatchObject({
      quarter: { label: 'October to December 2026', from: '2026-10-01', to: '2026-12-30', running: true }, last: { label: 'July to September 2026', from: '2026-07-01', to: '2026-09-30' },
      flats: 6, areaSqft: 6000, collectedPaise: 160_000_00, lastCollectedPaise: 0, spentPaise: 150_000_00, lastSpentPaise: 120_000_00, perSqftPaise: 25_00, changePct: 25,
    })
    // ₹1,20,000 over 6,000 sq ft is ₹20 a sq ft.
    expect(w1.categories).toEqual([
      { category: 'security', label: 'Security', amountPaise: 120_000_00, perSqftPaise: 20_00, sharePct: 80, lastPaise: 100_000_00, lastPerSqftPaise: 1666.7, changePct: 20 },
      { category: 'diesel', label: 'Diesel', amountPaise: 30_000_00, perSqftPaise: 5_00, sharePct: 20, lastPaise: 0, lastPerSqftPaise: 0, changePct: null },
      { category: 'water', label: 'Water', amountPaise: 0, perSqftPaise: 0, sharePct: 0, lastPaise: 20_000_00, lastPerSqftPaise: 333.3, changePct: -100 },
    ])
    expect(JSON.stringify(w1)).not.toMatch(/Secret|vendor|bill/i)
    const before = await meera.api.expenses.whereItGoes({ back: 1 })
    expect(before).toMatchObject({ quarter: { label: 'July to September 2026', running: false }, spentPaise: 120_000_00, lastSpentPaise: 70_000_00 })
  })

  it('has an answer for a society that has spent nothing yet', async () => {
    expect(await meera.api.expenses.whereItGoes({})).toMatchObject({ spentPaise: 0, collectedPaise: 0, changePct: null, categories: [] })
  })

  it('holds part of a quarter against the same part of the one before', () => {
    const last = (day: string, back = 0) => quarters(day, back).last
    expect(quarters('2026-11-10', 0)).toEqual({ now: { label: 'October to December 2026', from: '2026-10-01', to: '2026-11-10', running: true }, last: { label: 'July to September 2026', from: '2026-07-01', to: '2026-08-10' } })
    expect(last('2026-04-30').to).toBe('2026-01-31') // month end to month end
    expect(last('2026-05-30').to).toBe('2026-02-28') // no 30 February
    expect(last('2026-12-31').to).toBe('2026-09-30')
    expect(quarters('2027-02-10', 1)).toEqual({ now: { label: 'October to December 2026', from: '2026-10-01', to: '2026-12-31', running: false }, last: { label: 'July to September 2026', from: '2026-07-01', to: '2026-09-30' } })
    expect(quarters('2027-01-01', 0).now).toMatchObject({ label: 'January to March 2027', from: '2027-01-01', to: '2027-01-01' })
  })
})

describe('who may see and do what', () => {
  const refused = async (...tries: (() => Promise<unknown>)[]) => {
    for (const t of tries) expect(await message(t())).toBe('Your role does not allow this.')
  }

  it('lets a supervisor add, and see only what they added', async () => {
    await add({ title: 'Office rent' })
    const id = await add({ title: 'Ladder' }, anil)
    const mine = await anil.api.expenses.list({})
    expect(mine.items.map((e) => e.title)).toEqual(['Ladder'])
    expect(mine.totals.pending).toEqual({ count: 1, amountPaise: 12_000_00 })
    await refused(() => approve(id, anil), () => anil.api.expenses.markPaid({ expenseId: id }), () => anil.api.expenses.summary({}), () => anil.api.expenses.whereItGoes({}))
  })

  it('shows residents totals, the committee the details, and guards and crew nothing', async () => {
    const id = await add({ vendorId: await vendor() })
    await refused(() => meera.api.expenses.list({}), () => meera.api.expenses.summary({}), () => meera.api.expenses.vendors(), () => meera.api.expenses.add({ category: 'other', title: 'Tea', amountPaise: 1_00, on: '2026-12-20' }), () => approve(id, meera))
    expect((await chair.api.expenses.list({})).items[0]!.vendor).toBe('Kirloskar Service')
    expect(await approve(id, chair)).toEqual({ status: 'approved' })
    await refused(() => chair.api.expenses.markPaid({ expenseId: id }))
    for (const role of ['guard', 'technician', 'helpdesk'] as const) {
      const p = await w.person(role, soc.id)
      await refused(() => p.api.expenses.list({}), () => p.api.expenses.whereItGoes({}), () => p.api.expenses.summary({}))
    }
  })

  it('keeps one society’s spending from another, and lets head office approve in each', async () => {
    const id = await add()
    const other = await w.society('NEE')
    const rival = await w.person('admin', other.id)
    expect((await rival.api.expenses.list({})).items).toHaveLength(0)
    expect(await message(approve(id, rival))).toBe('We could not find that expense.')
    expect(await message(rival.api.expenses.markPaid({ expenseId: id }))).toBe('We could not find that expense.')
    const hq = await w.person('hq', null)
    expect(await message(hq.api.expenses.list({}))).toBe('Choose a society first.')
    const here = await w.as(hq.token, soc.id)
    expect(await here.expenses.decide({ expenseId: id, decision: 'approve' })).toEqual({ status: 'approved' })
    await spent('garden', 9_000, '2026-12-01', 'paid', other.id)
    expect((await meera.api.expenses.whereItGoes({})).spentPaise).toBe(12_000_00)
  })

  it('refreshes residents only when their totals change', async () => {
    const id = await add()
    const heard = () => w.events.filter((e) => e.touch.includes('expenses')).map((e) => e.to!.roles!.includes('resident'))
    expect(heard()).toEqual([false])
    await approve(id)
    expect(heard()).toEqual([false, true])
    w.later(DAY)
    await vikram.api.expenses.markPaid({ expenseId: id })
    expect(heard()).toEqual([false, true, false])
  })
})
