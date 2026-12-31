import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { newId } from '@shared/ids'
import { schema } from '../db/client'
import { message } from '../test/harness'
import { act, give, meanwhile, meera, photo, priya, raise, raiseCommon, raju, ramesh, setUp, soc, start, TOO_LATE, w, type Person } from './tickets.testkit'

beforeEach(setUp)

const { stockItems, stockMoves, charges, invoices } = schema
const inStore = async (qty: number, over: Partial<typeof stockItems.$inferInsert> = {}) => {
  const id = newId('itm')
  await w.db.insert(stockItems).values({ id, societyId: soc.id, name: `Washer ${id}`, unit: 'pc', qty, pricePaise: 30_00, ...over })
  return id
}
const left = async (itemId: string) => (await w.db.select({ qty: stockItems.qty }).from(stockItems).where(eq(stockItems.id, itemId)))[0]!.qty
const take = (who: Person, ticketId: string, itemId: string, qty = 1) => who.api.tickets.addPart({ ticketId, itemId, qty })

describe('parts and labour', () => {
  it('leave the store and go on the flat’s next bill, showing how they were worked out', async () => {
    const itemId = await inStore(10, { name: 'Tap washer' })
    const t = await raise()
    await give(t.id)
    expect(await message(take(raju, t.id, itemId))).toBe('Start the job first, then add what you use.')
    await act(raju, t.id, 'start')
    const after = await take(raju, t.id, itemId, 2)
    expect(after.parts).toMatchObject([{ itemId, name: 'Tap washer', qty: 2, unit: 'pc', by: 'Raju Kumar' }])
    expect(after.charges).toMatchObject([{ label: 'Tap washer, 2 pc × ₹30, complaint #1', amountPaise: 60_00, state: 'next_bill' }])
    expect(await left(itemId)).toBe(8)
    expect(after.labourPaise).toBe(120_00)
    const both = await raju.api.tickets.addLabour({ ticketId: t.id })
    expect(both.charges[1]).toMatchObject({ label: 'Labour for "Leaking tap or pipe", complaint #1', amountPaise: 120_00 })
    expect(both.labourPaise).toBeNull()
    const row = (await w.db.select().from(charges).where(eq(charges.sourceId, t.id)))[0]!
    expect(row).toMatchObject({ societyId: soc.id, unitId: soc.units[0]!.id, source: 'ticket', invoiceId: null })
    expect((await meera.api.tickets.get({ ticketId: t.id })).charges).toHaveLength(2)
  })

  it('cost nobody anything in shared areas', async () => {
    const itemId = await inStore(5)
    const t = await raiseCommon()
    await start(t.id)
    const after = await take(raju, t.id, itemId)
    expect(after.parts).toHaveLength(1)
    expect(after.charges).toEqual([])
    expect(await message(raju.api.tickets.addLabour({ ticketId: t.id }))).toBe('Work in shared areas is not charged to anyone.')
  })

  it('never hand out more than the store has', async () => {
    const itemId = await inStore(3, { name: 'Ball valve' })
    const t = await raise()
    await start(t.id)
    const tries = await Promise.allSettled(Array.from({ length: 5 }, () => take(raju, t.id, itemId)))
    expect(tries.filter((r) => r.status === 'fulfilled')).toHaveLength(3)
    expect(await left(itemId)).toBe(0)
    expect(await message(take(raju, t.id, itemId))).toBe('Ball valve is out of stock. Ask your supervisor.')
    await w.db.update(stockItems).set({ qty: 2 }).where(eq(stockItems.id, itemId))
    expect(await message(take(raju, t.id, itemId, 5))).toBe('Only 2 pc of Ball valve left in the store.')
    expect(await w.db.select().from(charges).where(eq(charges.sourceId, t.id))).toHaveLength(3)
  })

  it('add labour once, even with two quick taps', async () => {
    const t = await raise()
    await start(t.id)
    meanwhile(() => raju.api.tickets.addLabour({ ticketId: t.id }))
    expect(await message(ramesh.api.tickets.addLabour({ ticketId: t.id }))).toBe('Labour has already been added to this job.')
    expect(await w.db.select().from(charges).where(eq(charges.sourceId, t.id))).toHaveLength(1)
    const free = await raise({ category: 'civil', sub: 'seepage' })
    await start(free.id)
    expect(await message(raju.api.tickets.addLabour({ ticketId: free.id }))).toBe('There is no labour charge for this kind of job.')
  })

  it('can be taken back until they are on a bill', async () => {
    const itemId = await inStore(10, { name: 'Tap washer' })
    const t = await raise()
    await start(t.id)
    const [part] = (await take(raju, t.id, itemId, 9)).parts
    expect(await raju.api.tickets.removePart({ ticketId: t.id, id: part!.id })).toMatchObject({ parts: [], charges: [] })
    expect(await left(itemId)).toBe(10)
    expect((await w.db.select().from(stockMoves).where(eq(stockMoves.itemId, itemId))).map((m) => [m.reason, m.delta]).sort()).toEqual([['returned', 9], ['used', -9]])
    expect(await message(raju.api.tickets.removePart({ ticketId: t.id, id: part!.id }))).toBe('We could not find that part.')
    const [labour] = (await raju.api.tickets.addLabour({ ticketId: t.id })).charges
    expect((await raju.api.tickets.removePart({ ticketId: t.id, id: labour!.id })).labourPaise).toBe(120_00)
    const [billed] = (await raju.api.tickets.addLabour({ ticketId: t.id })).charges
    const invoiceId = newId('inv')
    await w.db.insert(invoices).values({ id: invoiceId, societyId: soc.id, unitId: soc.units[0]!.id, number: 'GUL/1', period: '2026-12', title: 'December', issuedOn: '2026-12-01', dueOn: '2026-12-10', lines: [], subtotalPaise: 0, totalPaise: 0 })
    await w.db.update(charges).set({ invoiceId }).where(eq(charges.id, billed!.id))
    expect(await message(raju.api.tickets.removePart({ ticketId: t.id, id: billed!.id }))).toBe('This is already on a bill. Ask Accounts to take it off.')
  })

  it('belong to whoever has the job, and to this society’s store', async () => {
    const vijay = await w.person('technician', soc.id, { name: 'Vijay', skills: ['plumber'] })
    const itemId = await inStore(5)
    const t = await raise()
    await start(t.id)
    expect(await message(take(vijay, t.id, itemId))).toBe('This job is not with you.')
    expect(await message(take(priya, t.id, itemId))).toBe('Your role does not allow this.')
    expect((await take(ramesh, t.id, itemId)).parts).toHaveLength(1)
    const elsewhere = await w.society('NEE')
    const foreign = await inStore(5, { societyId: elsewhere.id })
    expect(await message(take(raju, t.id, foreign))).toBe('We could not find that part.')
    // The job is finished in the instant between looking and taking: the washer stays in the store.
    const picture = await photo(raju)
    meanwhile(() => act(raju, t.id, 'resolve', { note: 'Done', photoIds: [picture] }))
    expect(await message(take(ramesh, t.id, itemId))).toBe(TOO_LATE)
    expect(await left(itemId)).toBe(4)
    expect(await message(take(raju, t.id, itemId))).toContain('This job is finished')
  })

  it('are the builder’s to pay for when it is a defect', async () => {
    const itemId = await inStore(5)
    const t = await raise()
    await start(t.id)
    await take(raju, t.id, itemId)
    await raju.api.tickets.addLabour({ ticketId: t.id })
    expect((await ramesh.api.tickets.setDefect({ ticketId: t.id, defect: true })).charges.map((c) => c.state)).toEqual(['waived', 'waived'])
    expect((await take(raju, t.id, itemId)).charges).toHaveLength(2)
    expect((await meera.api.tickets.get({ ticketId: t.id })).events.at(-2)?.note).toContain('Nothing is charged to the flat')
    expect((await ramesh.api.tickets.setDefect({ ticketId: t.id, defect: false })).charges.map((c) => c.state)).toEqual(['next_bill', 'next_bill'])
    // Two people marking it together must not lose track of what to put back.
    meanwhile(() => priya.api.tickets.setDefect({ ticketId: t.id, defect: true }))
    expect(await message(ramesh.api.tickets.setDefect({ ticketId: t.id, defect: true }))).toBe(TOO_LATE)
    expect((await ramesh.api.tickets.setDefect({ ticketId: t.id, defect: false })).charges.map((c) => c.state)).toEqual(['next_bill', 'next_bill'])
    expect(await message(raju.api.tickets.setDefect({ ticketId: t.id, defect: true }))).toBe('Your role does not allow this.')
    const fresh = await raise()
    await ramesh.api.tickets.setDefect({ ticketId: fresh.id, defect: true })
    await start(fresh.id)
    expect(await message(raju.api.tickets.addLabour({ ticketId: fresh.id }))).toContain('The builder pays for this job')
  })
})
