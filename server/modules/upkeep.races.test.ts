import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { newId, secretToken } from '@shared/ids'
import { istDay } from '@shared/time'
import { migrate, schema } from '../db/client'
import { openDatabase, type Database } from '../host/database'
import { freshPostgres, TEST_DATABASE_URL } from '../host/testdb'
import { World } from '../test/harness'

type Person = Awaited<ReturnType<World['person']>>
const { notifications, stockItems, stockMoves, workOrders } = schema

/** The tests on PGlite take turns on one connection. Here the calls really run at the same time. */
describe.skipIf(!TEST_DATABASE_URL)('the store and the checks at the same moment, on a real Postgres', () => {
  let pgdb: Awaited<ReturnType<typeof freshPostgres>>
  let database: Database
  const w = new World()
  let [anil, farah, raju, asha]: Person[] = []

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
    const soc = await w.society(secretToken(5).toUpperCase())
    ;[anil, farah] = [await w.person('supervisor', soc.id), await w.person('admin', soc.id)]
    ;[raju, asha] = [await w.person('technician', soc.id, { skills: ['plumber'] }), await w.person('technician', soc.id, { skills: ['plumber'] })]
  })

  /** What each of them was told: the answer, or the sentence of a refusal. */
  const together = async <T>(calls: Promise<T>[]) => (await Promise.allSettled(calls)).map((r) => (r.status === 'fulfilled' ? r.value : (r.reason as Error).message))
  const onShelf = async (itemId: string) => {
    const [item] = await w.db.select({ qty: stockItems.qty }).from(stockItems).where(eq(stockItems.id, itemId))
    const moves = await w.db.select({ delta: stockMoves.delta }).from(stockMoves).where(eq(stockMoves.itemId, itemId))
    expect(moves.reduce((n, m) => n + m.delta, 0)).toBe(item!.qty)
    return item!.qty
  }

  it('leaves nine of eleven when two people each give out one', async () => {
    for (let round = 0; round < 5; round++) {
      const { id: itemId } = await anil!.api.stock.save({ name: `Tap washer ${round}`, openingQty: 11 })
      await together([anil!, farah!].map((p) => p.api.stock.move({ itemId, reason: 'given', qty: 1 })))
      expect(await onShelf(itemId)).toBe(9)
    }
  })

  it('never gives out more than there is, however many ask', async () => {
    const { id: itemId } = await anil!.api.stock.save({ name: 'Mixer cartridge', openingQty: 5 })
    const said = await together(Array.from({ length: 8 }, (_, i) => [anil!, farah!][i % 2]!.api.stock.move({ itemId, reason: 'given', qty: 2 })))
    expect(said.filter((x) => typeof x === 'object')).toHaveLength(2)
    expect(new Set(said.filter((x) => typeof x === 'string'))).toEqual(new Set(['Only 1 pc of Mixer cartridge left in the store.']))
    expect(await onShelf(itemId)).toBe(1)
  })

  const checkDue = async () => {
    const { id: planId } = await anil!.api.assets.savePlan({ title: 'Pump check', everyDays: 7, checklist: [{ id: 'c1', label: 'Runs without noise', kind: 'tick' }], nextOn: istDay(w.clock), skill: 'plumber' })
    return (await w.db.select({ id: workOrders.id }).from(workOrders).where(eq(workOrders.planId, planId)))[0]!.id
  }
  const messages = async (who: Person, kind: string) => (await w.db.select().from(notifications).where(and(eq(notifications.userId, who.userId), eq(notifications.kind, kind)))).length

  it('takes a check back once, and tells the supervisor once', async () => {
    const workId = await checkDue()
    const said = await together([raju!, raju!, raju!, asha!].map((p) => p.api.assets.handBack({ workId, reason: 'The room is locked' })))
    expect(said.every((x) => typeof x === 'object' && x.back !== null)).toBe(true)
    expect([await messages(anil!, 'upkeep_back'), await messages(farah!, 'upkeep_back')]).toEqual([1, 1])
  })

  it('hands it in or takes it back, never both', async () => {
    for (let round = 0; round < 6; round++) {
      const workId = await checkDue()
      const [done, back] = await together([raju!.api.assets.finishWork({ workId, results: [{ id: 'c1', ok: true }] }), asha!.api.assets.handBack({ workId, reason: 'The room is locked' })])
      expect(done).toMatchObject({ status: 'done', back: null })
      // Either it was in already, or it came back first and was done after all.
      if (typeof back === 'string') expect(back).toBe(`${raju!.name} has already finished this.`)
      expect(await anil!.api.assets.workOrder({ workId })).toMatchObject({ status: 'done', assignee: raju!.name, back: null })
    }
  })
})
