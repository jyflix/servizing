import { and, asc, desc, eq, isNotNull, isNull, lte, ne, sql } from 'drizzle-orm'
import { z } from 'zod'
import * as f from '@shared/forms'
import { newId } from '@shared/ids'
import { audit } from '../core/audit'
import { touch } from '../core/notify'
import type { InSociety } from '../core/trpc'
import { allow, conflict, notFound, refuse, router } from '../core/trpc'
import { schema, type Db } from '../db/client'

const { stockItems, stockMoves, tickets, units, users } = schema
const ITEMS = 500
const PAGE = 40
const MOST = 100_000

const isLow = lte(stockItems.qty, stockItems.reorderAt)
const itemColumns = { id: stockItems.id, name: stockItems.name, category: stockItems.category, unit: stockItems.unit, qty: stockItems.qty, reorderAt: stockItems.reorderAt, pricePaise: stockItems.pricePaise, low: sql<boolean>`${isLow}` }

const refresh = (ctx: InSociety) => touch(ctx, ctx.society.orgId, ctx.society.id, ['stock'], { roles: ['technician', 'supervisor', 'admin'] })
const quantity = z.number().int('Enter a whole number.').min(0, 'Enter zero or more.').max(MOST, 'That number is too large.')

/** Names differ by more than capitals, so nobody has to guess which "washer" is meant. */
async function nameIsFree(ctx: InSociety, db: Db, name: string, except?: string): Promise<void> {
  const [same] = await db
    .select({ name: stockItems.name, archivedAt: stockItems.archivedAt })
    .from(stockItems)
    .where(and(eq(stockItems.societyId, ctx.society.id), eq(sql`lower(${stockItems.name})`, name.toLowerCase()), except ? ne(stockItems.id, except) : undefined))
    .limit(1)
  if (same) throw conflict(same.archivedAt ? `${same.name} was taken off the list earlier. Bring it back instead of adding it again.` : `${same.name} is already in the store list.`)
}

export const stockRouter = router({
  /** Everything in the store, for the store screen and for picking a part on a job. */
  items: allow('stock.use').input(z.object({ archived: z.boolean().default(false) }).optional()).query(async ({ ctx, input }) => {
    const rows = await ctx.db.select(itemColumns).from(stockItems).where(and(eq(stockItems.societyId, ctx.society.id), input?.archived ? isNotNull(stockItems.archivedAt) : isNull(stockItems.archivedAt))).orderBy(asc(sql`lower(${stockItems.name})`)).limit(ITEMS + 1)
    return { items: rows.slice(0, ITEMS), more: rows.length > ITEMS }
  }),

  /** At or under the level where more should be bought, emptiest first. */
  low: allow('stock.use').query(async ({ ctx }) => {
    const rows = await ctx.db
      .select(itemColumns)
      .from(stockItems)
      .where(and(eq(stockItems.societyId, ctx.society.id), isLow, isNull(stockItems.archivedAt)))
      .orderBy(asc(sql`${stockItems.qty} - ${stockItems.reorderAt}`), asc(sql`lower(${stockItems.name})`))
      .limit(ITEMS + 1)
    return { items: rows.slice(0, ITEMS), more: rows.length > ITEMS }
  }),

  /** Takes an item off the lists for good, or brings it back. Only an empty shelf can go, so that nothing disappears with it. */
  archive: allow('stock.manage').input(z.object({ itemId: f.id, archived: z.boolean().default(true) })).mutation(async ({ ctx, input }) => {
    const { db, me, society, platform } = ctx
    const mine = and(eq(stockItems.id, input.itemId), eq(stockItems.societyId, society.id))
    const [item] = await db.update(stockItems).set({ archivedAt: input.archived ? platform.now() : null }).where(input.archived ? and(mine, eq(stockItems.qty, 0)) : mine).returning({ name: stockItems.name })
    if (!item) {
      const [left] = await db.select({ name: stockItems.name, qty: stockItems.qty, unit: stockItems.unit }).from(stockItems).where(mine)
      throw left ? refuse(`There are still ${left.qty} ${left.unit} of ${left.name} on the shelf. Record where they went first.`) : notFound('item')
    }
    await audit(db, me, input.archived ? 'stock.archive' : 'stock.restore', 'stock_item', input.itemId, input.archived ? `${me.name} took ${item.name} off the store list` : `${me.name} put ${item.name} back on the store list`)
    refresh(ctx)
    return { ok: true }
  }),

  /** Adds an item, with what is on the shelf today, or changes how one is described. Counts change only through `move`, so every piece is accounted for. */
  save: allow('stock.manage')
    .input(
      z.object({
        id: f.id.optional(),
        name: f.need('the item name', 80),
        category: f.line(40).default('general'),
        unit: f.need('how it is counted, such as pc or metre', 20).default('pc'),
        reorderAt: quantity.default(0),
        pricePaise: z.number().int('Enter a whole amount.').min(0, 'Enter zero or more.').max(1_00_000_00, 'That price is too large.').default(0),
        openingQty: quantity.default(0),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { db, me, society, platform } = ctx
      const { id, openingQty, ...rest } = input
      if (id && openingQty) throw refuse('To change the count, correct the stock instead.')
      const values = { ...rest, category: rest.category || 'general' }
      const saved = await db.transaction(async (tx) => {
        await nameIsFree(ctx, tx, values.name, id)
        if (id) {
          const [row] = await tx.update(stockItems).set(values).where(and(eq(stockItems.id, id), eq(stockItems.societyId, society.id))).returning({ id: stockItems.id })
          if (!row) throw notFound('item')
          return row.id
        }
        const itemId = newId('itm')
        const [row] = await tx.insert(stockItems).values({ ...values, id: itemId, societyId: society.id, qty: openingQty, createdAt: platform.now() }).onConflictDoNothing().returning({ id: stockItems.id })
        if (!row) throw conflict(`${values.name} is already in the store list.`)
        if (openingQty) await tx.insert(stockMoves).values({ id: newId('mov'), societyId: society.id, itemId, delta: openingQty, reason: 'corrected', byUserId: me.userId, note: 'Opening count', createdAt: platform.now() })
        return itemId
      })
      refresh(ctx)
      return findItem(ctx, saved)
    }),

  /**
   * Stock bought, brought back unused, given out, or counted again. For `corrected`, `qty` is what is really on the shelf. For the
   * others it is how many came or went, worked out on the count as it is that very moment, so two people at the counter cannot undo each other.
   */
  move: allow('stock.manage')
    .input(z.object({ itemId: f.id, reason: z.enum(['bought', 'returned', 'given', 'corrected']), qty: quantity, note: f.line(200).default('') }))
    .mutation(async ({ ctx, input }) => {
      const { db, me, society, platform } = ctx
      const { itemId, reason, qty, note } = input
      if (reason !== 'corrected' && qty === 0) throw refuse(reason === 'given' ? 'Enter how many went out.' : 'Enter how many came in.')
      if (reason === 'corrected' && !note) throw refuse('Say why the count is different, such as broken or miscounted.')
      const delta = await db.transaction(async (tx) => {
        const [item] = await tx.select().from(stockItems).where(and(eq(stockItems.id, itemId), eq(stockItems.societyId, society.id))).for('update')
        if (!item) throw notFound('item')
        if (reason === 'given' && item.qty < qty) throw refuse(item.qty ? `Only ${item.qty} ${item.unit} of ${item.name} left in the store.` : `There is no ${item.name} left in the store.`)
        const change = reason === 'corrected' ? qty - item.qty : reason === 'given' ? -qty : qty
        if (change === 0) return 0
        await tx.update(stockItems).set({ qty: item.qty + change }).where(eq(stockItems.id, item.id))
        await tx.insert(stockMoves).values({ id: newId('mov'), societyId: society.id, itemId, delta: change, reason, byUserId: me.userId, note, createdAt: platform.now() })
        if (reason === 'corrected') await audit(tx, me, 'stock.corrected', 'stock', item.id, `${me.name} corrected ${item.name} from ${item.qty} to ${qty} ${item.unit}: ${note}`)
        return change
      })
      refresh(ctx)
      return { ...(await findItem(ctx, itemId)), delta }
    }),

  /** Who took or brought what, newest first. Leave out the item to see the whole store. */
  history: allow('stock.manage')
    .input(z.object({ itemId: f.id.optional(), page: z.number().int().min(0).max(1000).default(0) }))
    .query(async ({ ctx, input }) => {
      const rows = await ctx.db
        .select({
          id: stockMoves.id, itemId: stockItems.id, item: stockItems.name, unit: stockItems.unit, delta: stockMoves.delta, reason: stockMoves.reason, note: stockMoves.note, by: users.name,
          ticketId: tickets.id, ticketNumber: tickets.number, ticketTitle: tickets.title, flat: units.label, createdAt: stockMoves.createdAt,
        })
        .from(stockMoves)
        .innerJoin(stockItems, eq(stockItems.id, stockMoves.itemId))
        .leftJoin(users, eq(users.id, stockMoves.byUserId))
        .leftJoin(tickets, eq(tickets.id, stockMoves.ticketId))
        .leftJoin(units, eq(units.id, tickets.unitId))
        .where(and(eq(stockMoves.societyId, ctx.society.id), input.itemId ? eq(stockMoves.itemId, input.itemId) : undefined))
        .orderBy(desc(stockMoves.createdAt), desc(stockMoves.id))
        .limit(PAGE + 1)
        .offset(input.page * PAGE)
      return { items: rows.slice(0, PAGE), more: rows.length > PAGE }
    }),
})

async function findItem(ctx: InSociety, id: string) {
  const [item] = await ctx.db.select(itemColumns).from(stockItems).where(and(eq(stockItems.id, id), eq(stockItems.societyId, ctx.society.id)))
  if (!item) throw notFound('item')
  return item
}
