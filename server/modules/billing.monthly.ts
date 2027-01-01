import { and, asc, eq, inArray, isNull, ne } from 'drizzle-orm'
import { z } from 'zod'
import { buildBill, type BillingRules, type InvoiceLine } from '@shared/billing'
import { newId } from '@shared/ids'
import { rupees, type Paise } from '@shared/money'
import { say, type Pair } from '@shared/say'
import { addDays, addMonths, daysInMonth, fmtDate, fmtMonth, istDay } from '@shared/time'
import type { Society } from '../core/context'
import { refuse } from '../core/trpc'
import { schema, type Db } from '../db/client'
import { advances, chunks, contacts, groupBy, lockFlats, lockSociety, settle, sumOf, takeNumbers } from './billing.books'
import { keepWaived } from './tickets.parts'

const { bookings, charges, invoices, rateChanges, tickets, towers, units, users } = schema

export const monthInput = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, say('Pick a month.', 'महीना चुनें।'))

/** Whether the rates are out in the open: bills have gone out at them, or a change has been announced. Until then they are only being set up. */
export async function ratesLocked(db: Db, societyId: string): Promise<boolean> {
  const [bill] = await db.select({ id: invoices.id }).from(invoices).where(eq(invoices.societyId, societyId)).limit(1)
  const [change] = await db.select({ id: rateChanges.id }).from(rateChanges).where(eq(rateChanges.societyId, societyId)).limit(1)
  return Boolean(bill ?? change)
}
/** Every change to the upkeep rate, oldest first. */
export const rateHistory = (db: Db, societyId: string) =>
  db
    .select({
      id: rateChanges.id, effectiveOn: rateChanges.effectiveOn, beforePaisePerSqft: rateChanges.beforePaisePerSqft, afterPaisePerSqft: rateChanges.afterPaisePerSqft,
      reason: rateChanges.reason, consentNote: rateChanges.consentNote, by: users.name, createdAt: rateChanges.createdAt,
    })
    .from(rateChanges)
    .leftJoin(users, eq(users.id, rateChanges.createdBy))
    .where(eq(rateChanges.societyId, societyId))
    .orderBy(asc(rateChanges.effectiveOn), asc(rateChanges.createdAt), asc(rateChanges.id))

/**
 * The upkeep rate in force on a day. Settings hold the newest rate agreed, which may only start next month;
 * the history says what it was before each change.
 */
export const rateOn = (history: readonly { effectiveOn: string; beforePaisePerSqft: Paise }[], newest: Paise, day: string): Paise =>
  history.find((c) => c.effectiveOn > day)?.beforePaisePerSqft ?? newest

/** A month is billed at the rate in force on its first day, so nobody has to work out part of a month. */
export const firstMonthFrom = (day: string): string => (day.endsWith('-01') ? day.slice(0, 7) : addMonths(day.slice(0, 7), 1))

/** One-off amounts waiting for a flat's next bill. */
export const waitingCharges = (db: Db, societyId: string, unitIds?: readonly string[]) =>
  db
    .select({ id: charges.id, unitId: charges.unitId, source: charges.source, sourceId: charges.sourceId, label: charges.label, amountPaise: charges.amountPaise, taxable: charges.taxable, createdAt: charges.createdAt })
    .from(charges)
    .where(and(eq(charges.societyId, societyId), isNull(charges.invoiceId), isNull(charges.waivedAt), unitIds ? inArray(charges.unitId, [...unitIds]) : undefined))
    .orderBy(asc(charges.createdAt), asc(charges.id))

/**
 * Puts the one-off amounts of a cancelled bill back in line for the next one. What was called off after that bill went out is let
 * go instead, and returned: a booking that was cancelled, and work that turned out to be the builder's to pay for.
 */
export async function freeCharges(tx: Db, invoiceId: string, byUserId: string, now: Date) {
  const on = await tx.select({ id: charges.id, source: charges.source, sourceId: charges.sourceId, label: charges.label, amountPaise: charges.amountPaise }).from(charges).where(eq(charges.invoiceId, invoiceId)).orderBy(asc(charges.createdAt), asc(charges.id))
  const from = (source: 'booking' | 'ticket') => on.flatMap((c) => (c.source === source && c.sourceId ? [c.sourceId] : []))
  // Held still before the charges are free, so a booking being cancelled right now is either seen here, or finds its charge and drops it itself.
  const booked = await tx.select({ id: bookings.id, status: bookings.status }).from(bookings).where(inArray(bookings.id, from('booking'))).orderBy(asc(bookings.id)).for('update')
  const jobs = await tx.select({ id: tickets.id, defect: tickets.defect }).from(tickets).where(inArray(tickets.id, from('ticket'))).orderBy(asc(tickets.id)).for('update')
  const calledOff = new Set([...booked.filter((b) => b.status === 'cancelled' || b.status === 'rejected'), ...jobs.filter((t) => t.defect)].map((x) => x.id))
  const off = on.filter((c) => c.sourceId && calledOff.has(c.sourceId))
  await tx.update(charges).set({ invoiceId: null }).where(eq(charges.invoiceId, invoiceId))
  if (off.length) await tx.update(charges).set({ waivedAt: now, waivedBy: byUserId }).where(inArray(charges.id, off.map((c) => c.id)))
  for (const [ticketId, theirs] of groupBy(off.filter((c) => c.source === 'ticket'), (c) => c.sourceId!)) await keepWaived(tx, ticketId, theirs.map((c) => c.id))
  return off
}

/** How a one-off amount came to be on the bill. The label already says what it is for. */
export const chargeBasis = (c: { source: (typeof charges.$inferSelect)['source']; createdAt: Date }): string =>
  `${{ ticket: 'Work done on', booking: 'Booked on', fine: 'Added on', other: 'Added on' }[c.source]} ${fmtDate(c.createdAt)}`

export function checkMonth(month: string, today: string): void {
  const now = today.slice(0, 7)
  if (month > addMonths(now, 1) || month < addMonths(now, -12)) throw refuse('Bills can be made for next month and for the last twelve months.', 'बिल अगले महीने के और पिछले बारह महीनों के बन सकते हैं।')
}

/** People get the full time to pay, whether the bills go out early or late. */
function dueDate(rules: BillingRules, month: string, today: string): string {
  const billDay = `${month}-${String(Math.min(Math.max(rules.issueDay, 1), daysInMonth(month))).padStart(2, '0')}`
  return addDays(today > billDay ? today : billDay, rules.dueDays)
}

/**
 * Every flat with its bill for a month: the one it has, or the one it would get. `preview` shows this and `issue` writes it,
 * so what the accountant approves is what goes out. `lock` keeps waiting charges from being dropped while they go onto a bill.
 */
async function planMonth(db: Db, society: Society, month: string, today: string, lock = false) {
  const { billing } = society.settings
  const flats = await db
    .select({ unitId: units.id, unit: units.label, tower: towers.name, areaSqft: units.areaSqft, occupancy: units.occupancy })
    .from(units)
    .innerJoin(towers, eq(towers.id, units.towerId))
    .where(eq(units.societyId, society.id))
    .orderBy(asc(towers.sort), asc(towers.name), asc(units.floor), asc(units.place))
  const bills = await db
    .select({ unitId: invoices.unitId, id: invoices.id, number: invoices.number, lines: invoices.lines, subtotalPaise: invoices.subtotalPaise, gstPaise: invoices.gstPaise, totalPaise: invoices.totalPaise })
    .from(invoices)
    .where(and(eq(invoices.societyId, society.id), eq(invoices.period, month)))
  const waiting = waitingCharges(db, society.id)
  const extras = groupBy(lock ? await waiting.for('update') : await waiting, (c) => c.unitId)
  const history = await rateHistory(db, society.id)
  const rate = (m: string) => rateOn(history, billing.fixedPaisePerSqft, `${m}-01`)
  const rules = { ...billing, fixedPaisePerSqft: rate(month) }

  const issued = new Map(bills.map((b) => [b.unitId, b]))
  return {
    title: fmtMonth(month),
    issuedOn: today,
    dueOn: dueDate(rules, month, today),
    perSqftPaise: rules.fixedPaisePerSqft,
    lastPerSqftPaise: rate(addMonths(month, -1)),
    flats: flats.map((u) => {
      const bill = issued.get(u.unitId) ?? null
      const added = bill ? [] : (extras.get(u.unitId) ?? [])
      const lines: InvoiceLine[] = added.map((c) => ({ key: c.id, label: c.label, basis: chargeBasis(c), amountPaise: c.amountPaise, taxable: c.taxable }))
      const draft = bill ? null : { ...buildBill(rules, u.areaSqft, lines), chargeIds: added.map((c) => c.id) }
      // A flat with nothing to pay gets no bill.
      return { ...u, bill, draft: draft && draft.totalPaise > 0 ? draft : null }
    }),
  }
}

const notLive = (society: Society): Pair | null => (society.status === 'live' ? null : [`${society.name} is still being set up. Bills can go out once it is live.`, `${society.name} की तैयारी अभी चल रही है। चालू होने के बाद बिल जा सकेंगे।`])
const MOST_FLATS = 2000
/** Two crore. The database cannot hold much more than that. */
const LARGEST_BILL = 2_00_00_000_00

/** What pressing "issue" would do. Writes nothing. */
export async function previewMonth(db: Db, society: Society, month: string, today: string) {
  const plan = await planMonth(db, society, month, today)
  const last = new Map(
    (
      await db
        .select({ unitId: invoices.unitId, totalPaise: invoices.totalPaise })
        .from(invoices)
        .where(and(eq(invoices.societyId, society.id), eq(invoices.period, addMonths(month, -1)), ne(invoices.status, 'void')))
    ).map((i) => [i.unitId, i.totalPaise]),
  )
  const advance = await advances(db, society.id)
  const flats = plan.flats.flatMap(({ bill, draft, ...u }) => {
    const shown = bill ?? draft
    if (!shown) return []
    const lastPaise = last.get(u.unitId) ?? null
    return {
      ...u,
      isNew: !bill,
      invoiceId: bill?.id ?? null,
      number: bill?.number ?? null,
      lines: shown.lines,
      subtotalPaise: shown.subtotalPaise,
      gstPaise: shown.gstPaise,
      totalPaise: shown.totalPaise,
      /** One-off amounts on top of the monthly heads. */
      extras: draft?.chargeIds.length ?? 0,
      fromAdvancePaise: bill ? 0 : Math.min(advance.get(u.unitId) ?? 0, shown.totalPaise),
      lastPaise,
      changePaise: lastPaise === null ? null : shown.totalPaise - lastPaise,
    }
  })
  const fresh = flats.filter((x) => x.isNew)
  const sent = flats.filter((x) => !x.isNew)
  const added = plan.flats.flatMap((x) => (x.draft ? x.draft.lines.filter((l) => x.draft!.chargeIds.includes(l.key)) : []))
  return {
    month,
    title: plan.title,
    issuedOn: plan.issuedOn,
    dueOn: plan.dueOn,
    /** Why bills cannot go out yet, or null when they can. */
    blocked: notLive(society),
    perSqftPaise: plan.perSqftPaise,
    lastPerSqftPaise: plan.lastPerSqftPaise,
    totals: {
      newBills: fresh.length,
      newPaise: sumOf(fresh, (x) => x.totalPaise),
      gstPaise: sumOf(fresh, (x) => x.gstPaise),
      alreadyIssued: sent.length,
      alreadyPaise: sumOf(sent, (x) => x.totalPaise),
      extras: added.length,
      extrasPaise: sumOf(added, (l) => l.amountPaise),
      fromAdvancePaise: sumOf(fresh, (x) => x.fromAdvancePaise),
      lastMonthPaise: sumOf([...last.values()], (x) => x),
    },
    flats: flats.slice(0, MOST_FLATS),
    more: flats.length > MOST_FLATS,
  }
}

/** Creates the bills that are missing, takes in waiting charges and uses up advances. Runs inside the caller's transaction. */
export async function issueMonth(tx: Db, societyId: string, month: string, now: Date, byUserId: string | null) {
  const today = istDay(now)
  const society = await lockSociety(tx, societyId)
  const problem = notLive(society)
  if (problem) throw refuse(...problem)
  await lockFlats(tx, societyId)
  const plan = await planMonth(tx, society, month, today, true)
  const names = await contacts(tx, societyId)
  const missing = plan.flats.flatMap(({ unitId, unit, draft }) => {
    if (!draft) return []
    // One slip of the finger would otherwise stop everybody's bills with an error that names no flat.
    if (draft.totalPaise > LARGEST_BILL) throw refuse(`The bill for ${unit} would come to ${rupees(draft.totalPaise)}. Check the one-off amounts for this flat first.`, `${unit} का बिल ${rupees(draft.totalPaise)} का बनेगा। पहले इस फ्लैट में अलग से जोड़ी गई रकम देखें।`)
    const { chargeIds, ...bill } = draft
    return [{ chargeIds, bill: { ...bill, id: newId('inv'), unitId, billedTo: names.get(unitId)?.name ?? '' } }]
  })
  if (missing.length) {
    const numbers = await takeNumbers(tx, society, 'invoice', today, missing.length)
    const about = { societyId, period: month, title: plan.title, issuedOn: plan.issuedOn, dueOn: plan.dueOn, lateMonthlyPct: society.settings.billing.lateMonthlyPct, createdBy: byUserId, createdAt: now }
    for (const part of chunks(missing.map(({ bill }, i) => ({ ...bill, ...about, number: numbers[i]! })))) await tx.insert(invoices).values(part)
    for (const part of chunks(missing.flatMap((m) => m.chargeIds)))
      await tx
        .update(charges)
        .set({ invoiceId: invoices.id })
        .from(invoices)
        .where(and(inArray(charges.id, part), eq(invoices.societyId, societyId), eq(invoices.period, month), eq(invoices.unitId, charges.unitId)))
    await settle(tx, society, now, missing.map((m) => m.bill.unitId))
  }
  return { title: plan.title, dueOn: plan.dueOn, invoiceIds: missing.map((m) => m.bill.id), totalPaise: sumOf(missing, (m) => m.bill.totalPaise), alreadyIssued: plan.flats.filter((u) => u.bill).length }
}
