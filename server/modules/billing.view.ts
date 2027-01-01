import { alias } from 'drizzle-orm/pg-core'
import { and, asc, desc, eq, exists, gte, inArray, lt, ne, or } from 'drizzle-orm'
import { paymentLabels, upiLink, type InvoiceLine } from '@shared/billing'
import { rupeesInWords, type Paise } from '@shared/money'
import { maskPhone } from '@shared/forms'
import type { Permission } from '@shared/roles'
import { fmtDate, istDay } from '@shared/time'
import type { Society } from '../core/context'
import { notFound, refuse, type InSociety } from '../core/trpc'
import { schema, type Db } from '../db/client'
import { advances, asShown, looseMoney, OPEN_BILL, openBills, selectBills, spread, standing, sumOf, whoOwes } from './billing.books'
import { chargeBasis, waitingCharges } from './billing.monthly'

const { allocations, charges, invoices, payments, residents, towers, units, users } = schema
const claimant = alias(users, 'claimant')
const decider = alias(users, 'decider')
const HISTORY = 24

export const selectPayments = (db: Db) =>
  db
    .select({
      id: payments.id, unitId: payments.unitId, unit: units.label, amountPaise: payments.amountPaise, method: payments.method, reference: payments.reference, status: payments.status, receiptNo: payments.receiptNo,
      paidOn: payments.paidOn, paidBy: payments.paidBy, note: payments.note, claimedBy: claimant.name, decidedBy: decider.name, decidedAt: payments.decidedAt, createdAt: payments.createdAt, photoId: payments.photoId,
    })
    .from(payments)
    .innerJoin(units, eq(units.id, payments.unitId))
    .leftJoin(claimant, eq(claimant.id, payments.submittedBy))
    .leftJoin(decider, eq(decider.id, payments.decidedBy))
export type PaymentRow = Awaited<ReturnType<typeof selectPayments>>[number]

/** `reversed` is money we had receipted and then lost: a cheque that came back, or an entry made by mistake. */
export const asPayment = (p: PaymentRow) => ({ ...p, paidBy: p.paidBy || null, methodLabel: paymentLabels[p.method], reversed: p.status === 'rejected' && p.receiptNo !== null })

const mayOpen = (ctx: InSociety, unitId: string, ...staff: Permission[]) => ctx.me.unitIds.includes(unitId) || staff.some((p) => ctx.me.can(p))

/**
 * From when on a flat's bills are this person's business. A tenant's household never sees what the last one paid; an owner
 * answers for the flat, so they see it all, as the office does. Null when there is no limit.
 */
async function sinceFor(ctx: InSociety, unitId: string): Promise<Date | null> {
  const { db, me } = ctx
  const home = me.lives.find((h) => h.unitId === unitId)
  if (!home || me.can('bill.view')) return null
  const [as] = await db
    .select({ relation: residents.relation, occupancy: units.occupancy })
    .from(residents)
    .innerJoin(units, eq(units.id, residents.unitId))
    .where(and(eq(residents.userId, me.userId), eq(residents.unitId, unitId), eq(residents.status, 'active')))
  return as?.relation === 'tenant' || (as?.relation === 'family' && as.occupancy === 'tenant') ? home.since : null
}
/** Paid in the time of this household. The last one may have paid on the very day it left, so the day alone does not say. */
export const isPaidBefore = (since: Date | null, p: { paidOn: string; createdAt: Date }): boolean => since !== null && (p.paidOn < istDay(since) || p.createdAt < since)
const paidSince = (since: Date | null) => (since ? and(gte(payments.paidOn, istDay(since)), gte(payments.createdAt, since)) : undefined)
/** What a household that moved in at `since` was sent, helped to pay, or can still see owing. */
const billsSince = (db: Db, since: Date | null) =>
  since
    ? or(
        inArray(invoices.status, OPEN_BILL),
        and(gte(invoices.issuedOn, istDay(since)), gte(invoices.createdAt, since)),
        exists(db.select({ id: allocations.id }).from(allocations).innerJoin(payments, eq(payments.id, allocations.paymentId)).where(and(eq(allocations.invoiceId, invoices.id), paidSince(since)))),
      )
    : undefined
/** A bill from before a tenant's time does not tell them who lived there. `now` is whoever the bills go to today. */
export const asSeen = <B extends { billedTo: string; createdAt: Date }>(since: Date | null, b: B, now: string | null | undefined): B => (since && b.createdAt < since && b.billedTo !== now ? { ...b, billedTo: '' } : b)
/** What the flat still has to pay from the time of the household before, as one sum. What they did is not told. */
const fromBefore = (old: readonly { amountPaise: Paise; createdAt: Date }[]) => ({
  label: 'From before you moved in', amountPaise: sumOf(old, (c) => c.amountPaise), basis: `Added on ${[...new Set(old.map((c) => fmtDate(c.createdAt)))].join(', ')}`,
})
/** The lines of a bill as this household may read them. */
export async function linesFor(db: Db, invoiceId: string, lines: InvoiceLine[], since: Date | null): Promise<InvoiceLine[]> {
  if (!since) return lines
  const old = await db.select({ id: charges.id, createdAt: charges.createdAt }).from(charges).where(and(eq(charges.invoiceId, invoiceId), lt(charges.createdAt, since)))
  const theirs = lines.flatMap((l) => old.filter((c) => c.id === l.key).map((c) => ({ ...l, createdAt: c.createdAt })))
  return theirs.length ? [...lines.filter((l) => !theirs.some((t) => t.key === l.key)), { key: 'before', taxable: theirs.every((t) => t.taxable), ...fromBefore(theirs) }] : lines
}

export async function findPayment(ctx: InSociety, id: string): Promise<PaymentRow> {
  const [p] = await selectPayments(ctx.db).where(and(eq(payments.id, id), eq(payments.societyId, ctx.society.id)))
  if (!p || !mayOpen(ctx, p.unitId, 'bill.view', 'payment.record') || isPaidBefore(await sinceFor(ctx, p.unitId), p)) throw notFound('payment')
  return p
}

export async function findBill(ctx: InSociety, id: string) {
  const one = and(eq(invoices.id, id), eq(invoices.societyId, ctx.society.id))
  const [b] = await selectBills(ctx.db).where(one)
  if (!b || !mayOpen(ctx, b.unitId, 'bill.view')) throw notFound('bill')
  const since = await sinceFor(ctx, b.unitId)
  if (since && !(await selectBills(ctx.db).where(and(one, billsSince(ctx.db, since)))).length) throw notFound('bill')
  return { ...b, since }
}

export async function findFlat(ctx: InSociety, unitId: string) {
  const [flat] = await ctx.db
    .select({ unitId: units.id, unit: units.label, tower: towers.name, layout: units.layout, areaSqft: units.areaSqft })
    .from(units)
    .innerJoin(towers, eq(towers.id, units.towerId))
    .where(and(eq(units.id, unitId), eq(units.societyId, ctx.society.id)))
  if (!flat) throw notFound('flat')
  return flat
}

/** Committee members are neighbours: they see what is owed, not each other's numbers. */
export const forDesk = <P extends { phone: string | null }>(ctx: InSociety, who: P): P => (ctx.me.role === 'resident' && who.phone ? { ...who, phone: maskPhone(who.phone) } : who)

export const letterhead = (s: Society) => ({ name: s.name, address: s.address, city: s.city, state: s.state, pincode: s.pincode })

/** How to pay by UPI, or null when the society has not set it up. */
export function payBy(society: Society, amountPaise: Paise, unit: string, numbers: string[]) {
  const { upiId, payee, upiMerchant } = society.settings.billing
  if (!upiId) return null
  // The note carries the flat and as many bill numbers as a payment app will show, so the money can be matched in the bank.
  return { upiId, payee, link: amountPaise > 0 ? upiLink({ upiId, payee, upiMerchant }, amountPaise, [unit, ...numbers.slice(0, 2)].join(' '), numbers[0] ?? unit) : null }
}

/** Everything about one flat's money, for the people who answer for it and the office that serves them. */
export async function accountOf(ctx: InSociety, unitId: string) {
  const { db, society, me, platform } = ctx
  const today = istDay(platform.now())
  const pct = society.settings.billing.lateMonthlyPct
  const flat = await findFlat(ctx, unitId)
  const since = await sinceFor(ctx, unitId)
  const { billedTo, left } = (await whoOwes(db, society.id, [unitId]))(unitId)
  const unpaid = (await openBills(db, society.id, [unitId])).map((b) => asSeen(since, b, billedTo))
  const closed = await selectBills(db).where(and(eq(invoices.unitId, unitId), inArray(invoices.status, ['paid', 'void']), billsSince(db, since))).orderBy(desc(invoices.issuedOn), desc(invoices.number)).limit(HISTORY + 1)
  const settled = await selectPayments(db).where(and(eq(payments.unitId, unitId), ne(payments.status, 'submitted'), paidSince(since))).orderBy(desc(payments.paidOn), desc(payments.createdAt)).limit(HISTORY + 1)
  const claims = await selectPayments(db).where(and(eq(payments.unitId, unitId), eq(payments.status, 'submitted'))).orderBy(asc(payments.paidOn), asc(payments.createdAt))
  const waiting = await waitingCharges(db, society.id, [unitId])
  const old = waiting.filter((c) => since && c.createdAt < since)
  const advance = await advances(db, society.id, [unitId])

  const owing = unpaid.map((b) => asShown(b, today, pct))
  const outstandingPaise = sumOf(owing, (b) => b.outstandingPaise)
  // What is left once the payments we are still checking are counted, so nobody pays twice while they wait.
  let toPayPaise = outstandingPaise
  if (claims.length) {
    const money = [...(await looseMoney(db, society.id, [unitId])), ...claims.map((c) => ({ ...c, paymentId: c.id }))].sort((a, b) => a.paidOn.localeCompare(b.paidOn))
    toPayPaise = sumOf(spread(unpaid, money, pct), (b) => standing(b, today, pct).owedPaise)
  }
  return {
    ...flat,
    /** Who the next bill goes to. Each bill says for itself whose it was. */
    billedTo,
    /** For the office alone: whoever has moved out with a bill of their own unpaid. */
    left: left && (me.can('bill.view') || me.can('payment.record')) ? forDesk(ctx, left) : null,
    today,
    outstandingPaise,
    overduePaise: sumOf(owing, (b) => (b.daysLate > 0 ? b.outstandingPaise : 0)),
    /** The part of the outstanding that is interest. */
    latePaise: sumOf(owing, (b) => b.lateOwedPaise),
    /** The oldest unpaid bill's last day, or null when nothing is owed. */
    dueOn: owing.length ? owing[0]!.dueOn : null,
    daysLate: owing.length ? owing[0]!.daysLate : 0,
    advancePaise: advance.get(unitId) ?? 0,
    checkingPaise: sumOf(claims, (c) => c.amountPaise),
    toPayPaise,
    bills: [...owing, ...closed.slice(0, HISTORY).map((b) => asShown({ ...asSeen(since, b, billedTo), applied: [] }, today, pct))].sort((a, b) => b.issuedOn.localeCompare(a.issuedOn) || b.number.localeCompare(a.number)),
    moreBills: closed.length > HISTORY,
    payments: settled.slice(0, HISTORY).map(asPayment),
    morePayments: settled.length > HISTORY,
    claims: claims.filter((c) => !isPaidBefore(since, c)).map(asPayment),
    /** Whether tax comes on top of what follows. */
    gst: society.settings.billing.gst,
    /** One-off amounts that will be on the next bill. */
    nextBill: [...(old.length ? [{ ...old[0]!, source: 'other' as const, sourceId: null, ...fromBefore(old) }] : []), ...waiting.filter((c) => !old.includes(c)).map((c) => ({ ...c, basis: chargeBasis(c) }))],
    upi: payBy(society, toPayPaise, flat.unit, unpaid.map((b) => b.number)),
    /** For a transfer from the bank. The name has to be there, or people cannot tell whom they pay. */
    bank: society.settings.billing.bank && society.settings.billing.payee ? { ...society.settings.billing.bank, payee: society.settings.billing.payee } : null,
  }
}

export async function receiptOf(ctx: InSociety, paymentId: string) {
  const { db, society } = ctx
  const p = await findPayment(ctx, paymentId)
  if (p.status === 'submitted') throw refuse('The office is still checking this payment. The receipt will be here once it is confirmed.', 'ऑफिस अभी यह भुगतान जांच रहा है। पुष्टि होते ही रसीद यहां मिल जाएगी।')
  if (p.status === 'rejected') throw p.receiptNo ? refuse(`Receipt ${p.receiptNo} was cancelled: ${p.note}`, `रसीद ${p.receiptNo} रद्द हो गई थी: ${p.note}`) : refuse(`This payment was not accepted: ${p.note}`, `यह भुगतान नहीं माना गया: ${p.note}`)
  const appliedTo = await db
    .select({ invoiceId: invoices.id, number: invoices.number, title: invoices.title, amountPaise: allocations.amountPaise })
    .from(allocations)
    .innerJoin(invoices, eq(invoices.id, allocations.invoiceId))
    .where(eq(allocations.paymentId, p.id))
    .orderBy(asc(invoices.dueOn), asc(invoices.number))
  return {
    paymentId: p.id, receiptNo: p.receiptNo!, unitId: p.unitId, unit: p.unit, from: p.paidBy || p.unit,
    amountPaise: p.amountPaise, inWords: rupeesInWords(p.amountPaise), method: p.method, methodLabel: paymentLabels[p.method], reference: p.reference, paidOn: p.paidOn, note: p.note,
    confirmedBy: p.decidedBy, confirmedAt: p.decidedAt, appliedTo, advancePaise: p.amountPaise - sumOf(appliedTo, (a) => a.amountPaise), society: letterhead(society),
  }
}
