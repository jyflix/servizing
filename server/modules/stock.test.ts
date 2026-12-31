import { eq, sql } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { schema } from '../db/client'
import { message } from '../test/harness'
import { audits, meanwhile, meera, priya, raise, raju, ramesh, refusesAll, setUp, soc, start, w } from './tickets.testkit'

beforeEach(setUp)

const { stockItems, stockMoves } = schema
type Save = Parameters<typeof ramesh.api.stock.save>[0]
const add = (name: string, over: Partial<Save> = {}) => ramesh.api.stock.save({ name, reorderAt: 5, pricePaise: 30_00, openingQty: 10, ...over })
/** The number on the shelf is always the sum of everything that came and went. */
const ledger = async (itemId: string) => (await w.db.select({ n: sql`coalesce(sum(${stockMoves.delta}), 0)`.mapWith(Number) }).from(stockMoves).where(eq(stockMoves.itemId, itemId)))[0]!.n

describe('the store list', () => {
  it('lets an empty shelf go, keeps its history, and offers it back', async () => {
    const washer = await add('Tap washer', { openingQty: 2 })
    expect(await message(ramesh.api.stock.archive({ itemId: washer.id }))).toBe('There are still 2 pc of Tap washer on the shelf. Record where they went first.')
    await ramesh.api.stock.move({ itemId: washer.id, reason: 'corrected', qty: 0, note: 'Thrown away' })
    await ramesh.api.stock.archive({ itemId: washer.id })
    expect((await ramesh.api.stock.items()).items).toEqual([])
    expect((await ramesh.api.stock.low()).items).toEqual([])
    expect((await ramesh.api.stock.items({ archived: true })).items.map((i) => i.name)).toEqual(['Tap washer'])
    expect((await ramesh.api.stock.history({ itemId: washer.id })).items).toHaveLength(2)
    expect(await message(add('tap washer'))).toBe('Tap washer was taken off the list earlier. Bring it back instead of adding it again.')
    await ramesh.api.stock.archive({ itemId: washer.id, archived: false })
    expect((await ramesh.api.stock.items()).items.map((i) => i.name)).toEqual(['Tap washer'])
  })

  it('takes an item with what is on the shelf, and shows it to the crew', async () => {
    const washer = await add('Tap washer', { category: 'plumbing' })
    expect(washer).toMatchObject({ name: 'Tap washer', category: 'plumbing', unit: 'pc', qty: 10, reorderAt: 5, pricePaise: 30_00, low: false })
    await add('ball valve', { openingQty: 0, category: '' })
    const { items, more } = await raju.api.stock.items()
    expect(items.map((i) => [i.name, i.qty, i.category])).toEqual([['ball valve', 0, 'general'], ['Tap washer', 10, 'plumbing']])
    expect(more).toBe(false)
    expect(await ledger(washer.id)).toBe(10)
  })

  it('keeps one entry for each thing, whatever the capitals', async () => {
    const washer = await add('Tap washer')
    const valve = await add('Ball valve')
    expect(await message(add('TAP WASHER'))).toBe('Tap washer is already in the store list.')
    expect(await message(ramesh.api.stock.save({ id: valve.id, name: 'tap washer' }))).toBe('Tap washer is already in the store list.')
    meanwhile(() => add('Fan regulator'))
    expect(await message(add('Fan regulator'))).toBe('Fan regulator is already in the store list.')
    expect(await ramesh.api.stock.save({ id: washer.id, name: 'Tap Washer', reorderAt: 10, pricePaise: 35_00 })).toMatchObject({ name: 'Tap Washer', qty: 10, pricePaise: 35_00, low: true })
    expect(await message(ramesh.api.stock.save({ id: washer.id, name: 'Tap washer', openingQty: 50 }))).toBe('To change the count, correct the stock instead.')
    expect(await message(add(' '))).toContain('Enter the item name.')
    expect(await message(add('Pipe', { pricePaise: -1 }))).toContain('Enter zero or more.')
  })

  it('lists what is running out, emptiest first', async () => {
    await add('Plenty', { openingQty: 6 })
    await add('At the line', { openingQty: 5 })
    await add('All gone', { openingQty: 0 })
    await add('Not watched', { openingQty: 1, reorderAt: 0 })
    expect((await raju.api.stock.low()).items.map((i) => i.name)).toEqual(['All gone', 'At the line'])
  })
})

describe('coming and going', () => {
  it('adds what is bought or brought back, and sets what is counted', async () => {
    const { id } = await add('Tap washer')
    expect(await ramesh.api.stock.move({ itemId: id, reason: 'bought', qty: 20, note: 'Sharma Traders' })).toMatchObject({ qty: 30, delta: 20 })
    expect(await ramesh.api.stock.move({ itemId: id, reason: 'returned', qty: 2 })).toMatchObject({ qty: 32, delta: 2 })
    expect(await message(ramesh.api.stock.move({ itemId: id, reason: 'bought', qty: 0 }))).toBe('Enter how many came in.')
    expect(await message(ramesh.api.stock.move({ itemId: id, reason: 'corrected', qty: 28 }))).toContain('Say why the count is different')
    expect(await ramesh.api.stock.move({ itemId: id, reason: 'corrected', qty: 28, note: 'Four were broken' })).toMatchObject({ qty: 28, delta: -4 })
    expect(await ramesh.api.stock.move({ itemId: id, reason: 'corrected', qty: 28, note: 'Checked again' })).toMatchObject({ qty: 28, delta: 0, moveId: null })
    expect(await audits('stock.corrected')).toEqual(['Ramesh Yadav corrected Tap washer from 32 to 28 pc: Four were broken'])
    expect(await ledger(id)).toBe(28)
  })

  it('takes what is given out off the shelf, with or without a word about it', async () => {
    const { id } = await add('Floor cleaner', { unit: 'litre' })
    const given = await ramesh.api.stock.move({ itemId: id, reason: 'given', qty: 3, note: 'Daily use' })
    expect(given).toMatchObject({ qty: 7, delta: -3, low: false })
    expect((await ramesh.api.stock.history({ itemId: id })).items[0]).toMatchObject({ id: given.moveId, delta: -3 })
    expect(await ramesh.api.stock.move({ itemId: id, reason: 'given', qty: 2 })).toMatchObject({ qty: 5, delta: -2, low: true })
    expect(await message(ramesh.api.stock.move({ itemId: id, reason: 'given', qty: 0 }))).toBe('Enter how many went out.')
    expect(await message(ramesh.api.stock.move({ itemId: id, reason: 'given', qty: 6 }))).toBe('Only 5 litre of Floor cleaner left in the store.')
    await ramesh.api.stock.move({ itemId: id, reason: 'given', qty: 5 })
    expect(await message(ramesh.api.stock.move({ itemId: id, reason: 'given', qty: 1 }))).toBe('There is no Floor cleaner left in the store.')
    expect((await ramesh.api.stock.history({ itemId: id })).items.map((m) => [m.reason, m.delta, m.note, m.by])).toEqual([['given', -5, '', 'Ramesh Yadav'], ['given', -2, '', 'Ramesh Yadav'], ['given', -3, 'Daily use', 'Ramesh Yadav'], ['corrected', 10, 'Opening count', 'Ramesh Yadav']])
    // It is no correction: nobody has to explain a litre of floor cleaner to the auditor.
    expect(await audits('stock.corrected')).toEqual([])
    expect(await ledger(id)).toBe(0)
  })

  it('tells the whole story, down to the job and the flat', async () => {
    const { id } = await add('Tap washer')
    const other = await add('Ball valve')
    w.later(60_000)
    const t = await raise()
    await start(t.id)
    await raju.api.tickets.addPart({ ticketId: t.id, itemId: id, qty: 3 })
    const { items, more } = await ramesh.api.stock.history({ itemId: id })
    expect(items).toMatchObject([
      { item: 'Tap washer', unit: 'pc', delta: -3, reason: 'used', by: 'Raju Kumar', ticketId: t.id, ticketNumber: 1, ticketTitle: 'Leaking tap or pipe', flat: 'A-101' },
      { delta: 10, reason: 'corrected', note: 'Opening count', by: 'Ramesh Yadav', ticketNumber: null, flat: null },
    ])
    expect(more).toBe(false)
    expect((await ramesh.api.stock.history({})).items.map((m) => m.itemId)).toContain(other.id)
    for (let i = 0; i < 40; i++) await w.db.insert(stockMoves).values({ id: `mov_${id}_${i}`, societyId: soc.id, itemId: id, delta: 0, reason: 'returned', createdAt: w.clock })
    const first = await ramesh.api.stock.history({ itemId: id })
    const second = await ramesh.api.stock.history({ itemId: id, page: 1 })
    expect([first.items.length, first.more, second.items.length, second.more]).toEqual([40, true, 2, false])
  })

  it('loses nothing when a delivery, a count and a job collide', async () => {
    const { id } = await add('Tap washer')
    const t = await raise()
    await start(t.id)
    meanwhile(() => ramesh.api.stock.move({ itemId: id, reason: 'bought', qty: 5 }))
    expect((await ramesh.api.stock.move({ itemId: id, reason: 'bought', qty: 5 })).qty).toBe(20)
    meanwhile(() => raju.api.tickets.addPart({ ticketId: t.id, itemId: id, qty: 2 }))
    expect(await ramesh.api.stock.move({ itemId: id, reason: 'corrected', qty: 15, note: 'Counted' })).toMatchObject({ qty: 15, delta: -3 })
    await Promise.all(Array.from({ length: 6 }, () => ramesh.api.stock.move({ itemId: id, reason: 'bought', qty: 1 })))
    expect((await w.db.select().from(stockItems).where(eq(stockItems.id, id)))[0]!.qty).toBe(21)
    expect(await ledger(id)).toBe(21)
  })

  it('counts what both give out when two people do it at the same moment', async () => {
    const { id } = await add('Tap washer', { openingQty: 11 })
    const admin = await w.person('admin', soc.id)
    const give = (who: typeof admin, qty = 1) => who.api.stock.move({ itemId: id, reason: 'given', qty })
    // Both had eleven on their screen. The admin is quicker by a hair.
    meanwhile(() => give(admin))
    expect(await give(ramesh)).toMatchObject({ qty: 9, delta: -1 })
    await Promise.all([give(ramesh), give(admin)])
    expect((await ramesh.api.stock.items()).items[0]!.qty).toBe(7)
    // Five and four of the last seven: the second one is told, and nothing has been taken twice.
    meanwhile(() => give(admin, 5))
    expect(await message(give(ramesh, 4))).toBe('Only 2 pc of Tap washer left in the store.')
    expect((await ramesh.api.stock.items()).items[0]!.qty).toBe(2)
    expect(await ledger(id)).toBe(2)
  })
})

describe('who may do what', () => {
  it('lets the crew look, and only the supervisor and admin change things', async () => {
    const { id } = await add('Tap washer')
    const guard = await w.person('guard', soc.id)
    const admin = await w.person('admin', soc.id)
    await refusesAll('Your role does not allow this.', [
      () => raju.api.stock.save({ name: 'Mine' }),
      () => raju.api.stock.move({ itemId: id, reason: 'bought', qty: 1 }),
      () => raju.api.stock.move({ itemId: id, reason: 'given', qty: 1 }),
      () => raju.api.stock.history({}),
      () => meera.api.stock.items(),
      () => guard.api.stock.items(),
      () => priya.api.stock.low(),
    ])
    expect((await admin.api.stock.move({ itemId: id, reason: 'bought', qty: 1 })).qty).toBe(11)
  })

  it('keeps each society’s store to itself', async () => {
    const { id } = await add('Tap washer')
    const elsewhere = await w.society('NEE')
    const outsider = await w.person('supervisor', elsewhere.id)
    expect((await outsider.api.stock.items()).items).toEqual([])
    expect((await outsider.api.stock.history({})).items).toEqual([])
    expect((await outsider.api.stock.history({ itemId: id })).items).toEqual([])
    for (const reason of ['bought', 'given'] as const) expect(await message(outsider.api.stock.move({ itemId: id, reason, qty: 1 }))).toBe('We could not find that item.')
    expect(await message(outsider.api.stock.save({ id, name: 'Mine now' }))).toBe('We could not find that item.')
    expect((await raju.api.stock.items()).items).toMatchObject([{ name: 'Tap washer', qty: 10 }])
    expect((await outsider.api.stock.save({ name: 'Tap washer' })).qty).toBe(0)
  })
})
