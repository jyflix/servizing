import { and, desc, eq, gte, inArray, isNull, sql } from 'drizzle-orm'
import { subOf } from '@shared/catalog'
import { newId } from '@shared/ids'
import { rupees } from '@shared/money'
import { isOpen } from '@shared/tickets'
import { itemHi, unitHi } from '@shared/storeWords'
import { audit } from '../core/audit'
import { touch } from '../core/notify'
import { conflict, forbid, notFound, refuse, type InSociety } from '../core/trpc'
import { schema, type Db } from '../db/client'
import { addEvent, CHANGED } from './tickets.act'
import { refreshScreens } from './tickets.create'
import { actorsOf, canCharge, findTicket, labourFor, type Ticket } from './tickets.view'

const { tickets, ticketEvents, stockItems, stockMoves, charges } = schema
/** Parts and labour that have not been taken back. */
const standing = sql`coalesce(${ticketEvents.data} ->> 'undone', '') <> 'true'`

async function findWork(ctx: InSociety, id: string): Promise<Ticket> {
  const t = await findTicket(ctx, id)
  if (!actorsOf(ctx, t).some((a) => a !== 'owner')) throw forbid('This job is not with you.', 'यह काम आपके पास नहीं है।')
  if (!canCharge(ctx, t)) throw isOpen(t.status) ? refuse('Start the job first, then add what you use.', 'पहले काम शुरू करें, फिर जो लगे वह जोड़ें।') : refuse('This job is finished, so its parts and labour cannot change.', 'यह काम पूरा हो चुका है, इसलिए पुर्ज़े और मज़दूरी अब नहीं बदल सकते।')
  return t
}

/** Holds the complaint still while stock and money move, so it cannot be finished, given away or marked as a defect halfway through. */
async function holdStill(tx: Db, t: Ticket): Promise<{ defect: boolean }> {
  const [row] = await tx.select({ status: tickets.status, assigneeId: tickets.assigneeId, defect: tickets.defect }).from(tickets).where(eq(tickets.id, t.id)).for('update')
  if (!row || row.assigneeId !== t.assigneeId || (row.status !== 'in_progress' && row.status !== 'on_hold')) throw conflict(...CHANGED)
  return { defect: row.defect }
}

function refresh(ctx: InSociety, t: Ticket, stock: boolean) {
  const { orgId, id } = ctx.society
  refreshScreens(ctx, ctx.society, t, [t.assigneeId])
  if (stock) touch(ctx, orgId, id, ['stock'], { roles: ['technician', 'supervisor', 'admin'] })
  if (t.unitId) touch(ctx, orgId, id, ['billing'], { unitIds: [t.unitId], roles: ['accountant', 'admin'] })
}

/**
 * Takes a part from the store for this job. In a flat it is also put down for the next bill, at today's price.
 * The stock move, the charge and the line in the story share one id, so all three can be taken back together.
 */
export async function addPart(ctx: InSociety, input: { ticketId: string; itemId: string; qty: number }): Promise<void> {
  const { me, society, platform } = ctx
  const t = await findWork(ctx, input.ticketId)
  const now = platform.now()
  const id = newId('evt')
  await ctx.db.transaction(async (tx) => {
    const { defect } = await holdStill(tx, t)
    const mine = and(eq(stockItems.id, input.itemId), eq(stockItems.societyId, society.id))
    const [item] = await tx.update(stockItems).set({ qty: sql`${stockItems.qty} - ${input.qty}` }).where(and(mine, gte(stockItems.qty, input.qty))).returning()
    if (!item) {
      const [short] = await tx.select().from(stockItems).where(mine)
      if (!short) throw notFound('part')
      throw short.qty ? refuse(`Only ${short.qty} ${short.unit} of ${short.name} left in the store.`, `स्टोर में ${itemHi(short.name)} बस ${short.qty} ${unitHi(short.unit)} है।`) : refuse(`${short.name} is out of stock. Ask your supervisor.`, `स्टोर में ${itemHi(short.name)} खत्म है। सुपरवाइज़र से कहें।`)
    }
    const amountPaise = t.unitId && !defect ? item.pricePaise * input.qty : 0
    const words = `${item.name}, ${input.qty} ${item.unit}`
    await tx.insert(stockMoves).values({ id, societyId: society.id, itemId: item.id, delta: -input.qty, reason: 'used', ticketId: t.id, byUserId: me.userId, createdAt: now })
    if (amountPaise) await tx.insert(charges).values({ id, societyId: society.id, unitId: t.unitId!, source: 'ticket', sourceId: t.id, label: `${words} × ${rupees(item.pricePaise)}, complaint #${t.number}`, amountPaise, createdBy: me.userId, createdAt: now })
    await addEvent(ctx, tx, t.id, 'part', { id, note: words, data: { itemId: item.id, name: item.name, qty: input.qty, unit: item.unit, amountPaise } })
  })
  refresh(ctx, t, true)
}

/** The usual labour charge for this kind of job, once per complaint and only inside a flat. */
export async function addLabour(ctx: InSociety, input: { ticketId: string }): Promise<void> {
  const { me, society, platform } = ctx
  const t = await findWork(ctx, input.ticketId)
  if (!t.unitId) throw refuse('Work in shared areas is not charged to anyone.', 'साझा जगहों के काम का पैसा किसी से नहीं लिया जाता।')
  if (t.defect) throw refuse('The builder pays for this job, so there is no labour to charge.', 'इस काम का खर्च बिल्डर देगा, इसलिए मज़दूरी नहीं जुड़ेगी।')
  const amountPaise = labourFor(t)
  if (!amountPaise) throw refuse('There is no labour charge for this kind of job.', 'इस तरह के काम की मज़दूरी नहीं लगती।')
  const id = newId('evt')
  const what = subOf(t.category, t.sub)!.en
  await ctx.db.transaction(async (tx) => {
    const { defect } = await holdStill(tx, t)
    if (defect) throw conflict(...CHANGED)
    const [already] = await tx.select({ id: ticketEvents.id }).from(ticketEvents).where(and(eq(ticketEvents.ticketId, t.id), eq(ticketEvents.kind, 'part'), sql`${ticketEvents.data} ->> 'labour' = 'true'`, standing)).limit(1)
    if (already) throw conflict('Labour has already been added to this job.', 'इस काम में मज़दूरी पहले ही जुड़ चुकी है।')
    await tx.insert(charges).values({ id, societyId: society.id, unitId: t.unitId!, source: 'ticket', sourceId: t.id, label: `Labour for "${what}", complaint #${t.number}`, amountPaise, createdBy: me.userId, createdAt: platform.now() })
    await addEvent(ctx, tx, t.id, 'part', { id, note: `Labour, ${rupees(amountPaise)}`, data: { labour: true, amountPaise } })
  })
  refresh(ctx, t, false)
}

/** Takes back a part or labour added by mistake: the stock returns and the charge goes, as long as it is not on a bill yet. */
export async function removePart(ctx: InSociety, input: { ticketId: string; id: string }): Promise<void> {
  const { me, society, platform } = ctx
  const t = await findWork(ctx, input.ticketId)
  await ctx.db.transaction(async (tx) => {
    await holdStill(tx, t)
    const [entry] = await tx.select().from(ticketEvents).where(and(eq(ticketEvents.id, input.id), eq(ticketEvents.ticketId, t.id), eq(ticketEvents.kind, 'part'), standing))
    if (!entry) throw notFound('part')
    const [charge] = await tx.select({ id: charges.id }).from(charges).where(eq(charges.id, entry.id))
    if (charge) {
      const [gone] = await tx.delete(charges).where(and(eq(charges.id, entry.id), isNull(charges.invoiceId))).returning({ id: charges.id })
      if (!gone) throw refuse('This is already on a bill. Ask Accounts to take it off.', 'यह बिल में जुड़ चुका है। हटवाने के लिए अकाउंट्स में कहें।')
    }
    const { itemId, qty, name, unit } = (entry.data ?? {}) as { itemId?: string; qty?: number; name?: string; unit?: string }
    if (itemId && qty) {
      await tx.update(stockItems).set({ qty: sql`${stockItems.qty} + ${qty}` }).where(and(eq(stockItems.id, itemId), eq(stockItems.societyId, society.id)))
      await tx.insert(stockMoves).values({ id: newId('mov'), societyId: society.id, itemId, delta: qty, reason: 'returned', ticketId: t.id, byUserId: me.userId, note: 'Added to a job by mistake', createdAt: platform.now() })
    }
    await tx.update(ticketEvents).set({ data: { ...entry.data, undone: true } }).where(eq(ticketEvents.id, entry.id))
    await addEvent(ctx, tx, t.id, 'part', { note: itemId ? `Took back ${name}, ${qty} ${unit}` : 'Took back the labour charge', data: { undone: true, removed: entry.id, hi: itemId ? `वापस किया: ${name}, ${qty} ${unit}` : 'मज़दूरी हटाई' } })
  })
  refresh(ctx, t, true)
}

/** The last time a job was marked as the builder's. It names the charges that were let go, so that they can come back. */
async function lastDefect(tx: Db, ticketId: string) {
  const [mark] = await tx.select({ id: ticketEvents.id, data: ticketEvents.data }).from(ticketEvents).where(and(eq(ticketEvents.ticketId, ticketId), sql`${ticketEvents.data} ->> 'defect' = 'true'`)).orderBy(desc(ticketEvents.createdAt), desc(ticketEvents.id)).limit(1)
  return { id: mark?.id ?? '-', data: mark?.data ?? {}, waived: (mark?.data?.waived as string[] | undefined) ?? [] }
}
/** Charges that were let go later, when the bill they were on was cancelled, come back with the others. */
export async function keepWaived(tx: Db, ticketId: string, chargeIds: string[]): Promise<void> {
  const { id, data, waived } = await lastDefect(tx, ticketId)
  await tx.update(ticketEvents).set({ data: { ...data, waived: [...waived, ...chargeIds] } }).where(eq(ticketEvents.id, id))
}

/**
 * Marks work as the builder's to pay for, under the five-year defect period. What was put down for the flat's next bill is
 * taken off, and comes back if this turns out to be a mistake. Anything already billed is for Accounts to credit.
 */
export async function setDefect(ctx: InSociety, input: { ticketId: string; defect: boolean }): Promise<void> {
  const { me, platform } = ctx
  const t = await findTicket(ctx, input.ticketId)
  if (t.defect === input.defect) return
  const now = platform.now()
  await ctx.db.transaction(async (tx) => {
    const [changed] = await tx.update(tickets).set({ defect: input.defect, updatedAt: now }).where(and(eq(tickets.id, t.id), eq(tickets.defect, t.defect))).returning({ id: tickets.id })
    if (!changed) throw conflict(...CHANGED)
    const open = and(eq(charges.source, 'ticket'), eq(charges.sourceId, t.id), isNull(charges.invoiceId))
    let waived: string[] = []
    if (input.defect) waived = (await tx.update(charges).set({ waivedAt: now, waivedBy: me.userId }).where(and(open, isNull(charges.waivedAt))).returning({ id: charges.id })).map((c) => c.id)
    else {
      const ids = (await lastDefect(tx, t.id)).waived
      if (ids.length) await tx.update(charges).set({ waivedAt: null, waivedBy: null }).where(and(open, inArray(charges.id, ids)))
    }
    await addEvent(ctx, tx, t.id, 'comment', {
      note: input.defect ? 'The builder pays for this one under the defect period. Nothing is charged to the flat.' : 'This is ordinary maintenance after all, not a builder defect.',
      data: { defect: input.defect, waived, hi: input.defect ? 'यह निर्माण की खराबी है, इसका खर्च बिल्डर देगा। फ्लैट से कुछ नहीं लिया जाएगा।' : 'यह निर्माण की खराबी नहीं, सामान्य मेंटेनेंस है।' },
    })
    await audit(tx, me, 'ticket.defect', 'ticket', t.id, `${me.name} ${input.defect ? 'marked' : 'unmarked'} complaint #${t.number} (${t.title}) as a builder defect`)
  })
  refresh(ctx, t, false)
}
