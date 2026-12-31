import { alias } from 'drizzle-orm/pg-core'
import { and, asc, count, desc, eq, exists, gt, gte, ilike, inArray, isNotNull, isNull, like, lt, lte, max, min, ne, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import { AGE_BUCKETS, ageBucket, GST_PCT, paymentLabels, upiLink, YEARLY_RISE_CAP_PCT, type PaymentMethod } from '@shared/billing'
import * as f from '@shared/forms'
import { newId } from '@shared/ids'
import { plural, rupees, rupeesInWords, type Paise } from '@shared/money'
import type { Permission } from '@shared/roles'
import { addDays, addMonths, daysBetween, fmtDate, fmtMonth, istDay, startOfDay } from '@shared/time'
import { audit } from '../core/audit'
import type { Society } from '../core/context'
import { liveSocieties, type Job } from '../core/jobs'
import { limit } from '../core/limit'
import { notify, touch } from '../core/notify'
import { allow, conflict, notFound, refuse, router, type InSociety } from '../core/trpc'
import { schema, type Db } from '../db/client'
import { advances, asShown, checkPastDay, chunks, flatsOwing, groupBy, lockFlats, lockSociety, looseMoney, OPEN_BILL, openBills, selectBills, settle, spread, standing, sumOf, takeNumbers, withMoney } from './billing.books'
import { chargeBasis, checkMonth, firstMonthFrom, issueMonth, monthInput, previewMonth, rateHistory, rateOn, waitingCharges } from './billing.monthly'

const { allocations, auditLog, charges, invoices, notifications, payments, rateChanges, residents, societies, towers, units, users } = schema
const claimant = alias(users, 'claimant')
const decider = alias(users, 'decider')
const waiver = alias(users, 'waiver')
const PAGE = 60
const HISTORY = 24

// ── Finding and showing ──────────────────────────────────────────────
const selectPayments = (db: Db) =>
  db
    .select({
      id: payments.id, unitId: payments.unitId, unit: units.label, amountPaise: payments.amountPaise, method: payments.method, reference: payments.reference, status: payments.status, receiptNo: payments.receiptNo,
      paidOn: payments.paidOn, note: payments.note, claimedBy: claimant.name, decidedBy: decider.name, decidedAt: payments.decidedAt, createdAt: payments.createdAt,
    })
    .from(payments)
    .innerJoin(units, eq(units.id, payments.unitId))
    .leftJoin(claimant, eq(claimant.id, payments.submittedBy))
    .leftJoin(decider, eq(decider.id, payments.decidedBy))
type PaymentRow = Awaited<ReturnType<typeof selectPayments>>[number]

/** `reversed` is money we had receipted and then lost: a cheque that came back, or an entry made by mistake. */
const asPayment = (p: PaymentRow) => ({ ...p, methodLabel: paymentLabels[p.method], reversed: p.status === 'rejected' && p.receiptNo !== null })

const mayOpen = (ctx: InSociety, unitId: string, ...staff: Permission[]) => ctx.me.unitIds.includes(unitId) || staff.some((p) => ctx.me.can(p))

/**
 * The day from which a flat's bills are this person's business. A tenant's household never sees what the last one paid;
 * an owner answers for the flat, so they see it all, as the office does. Empty when there is no limit.
 */
async function sinceFor(ctx: InSociety, unitId: string): Promise<string> {
  const { db, me } = ctx
  const home = me.lives.find((h) => h.unitId === unitId)
  if (!home || me.can('bill.view')) return ''
  const [as] = await db
    .select({ relation: residents.relation, occupancy: units.occupancy })
    .from(residents)
    .innerJoin(units, eq(units.id, residents.unitId))
    .where(and(eq(residents.userId, me.userId), eq(residents.unitId, unitId), eq(residents.status, 'active')))
  return as?.relation === 'tenant' || (as?.relation === 'family' && as.occupancy === 'tenant') ? istDay(home.since) : ''
}
/** What a household that moved in on `since` was sent, helped to pay, or can still see owing. */
const billsSince = (db: Db, since: string) =>
  since
    ? or(
        inArray(invoices.status, OPEN_BILL),
        gte(invoices.issuedOn, since),
        exists(db.select({ id: allocations.id }).from(allocations).innerJoin(payments, eq(payments.id, allocations.paymentId)).where(and(eq(allocations.invoiceId, invoices.id), gte(payments.paidOn, since)))),
      )
    : undefined

async function findPayment(ctx: InSociety, id: string): Promise<PaymentRow> {
  const [p] = await selectPayments(ctx.db).where(and(eq(payments.id, id), eq(payments.societyId, ctx.society.id)))
  if (!p || !mayOpen(ctx, p.unitId, 'bill.view', 'payment.record') || p.paidOn < (await sinceFor(ctx, p.unitId))) throw notFound('payment')
  return p
}

async function findBill(ctx: InSociety, id: string) {
  const one = and(eq(invoices.id, id), eq(invoices.societyId, ctx.society.id))
  const [b] = await selectBills(ctx.db).where(one)
  if (!b || !mayOpen(ctx, b.unitId, 'bill.view')) throw notFound('bill')
  const since = await sinceFor(ctx, b.unitId)
  if (since && !(await selectBills(ctx.db).where(and(one, billsSince(ctx.db, since)))).length) throw notFound('bill')
  return { ...b, since }
}

async function findFlat(ctx: InSociety, unitId: string) {
  const [flat] = await ctx.db
    .select({ unitId: units.id, unit: units.label, tower: towers.name, layout: units.layout, areaSqft: units.areaSqft })
    .from(units)
    .innerJoin(towers, eq(towers.id, units.towerId))
    .where(and(eq(units.id, unitId), eq(units.societyId, ctx.society.id)))
  if (!flat) throw notFound('flat')
  return flat
}

/** Who each flat's bills are addressed to: its owner, even one who has let it, or else whoever heads the home. */
async function contacts(db: Db, societyId: string, unitIds: string[]) {
  if (!unitIds.length) return new Map<string, { name: string; phone: string | null }>()
  const list = await db
    .selectDistinctOn([residents.unitId], { unitId: residents.unitId, name: residents.name, phone: residents.phone })
    .from(residents)
    .where(and(eq(residents.societyId, societyId), inArray(residents.unitId, unitIds), eq(residents.status, 'active'), eq(residents.child, false)))
    .orderBy(residents.unitId, desc(sql`${residents.relation} = 'owner'`), desc(residents.primary), asc(residents.createdAt), asc(residents.id))
  return new Map(list.map((r) => [r.unitId, r]))
}

const letterhead = (s: Society) => ({ name: s.name, address: s.address, city: s.city, state: s.state, pincode: s.pincode })

/** How to pay by UPI, or null when the society has not set it up. */
function payBy(society: Society, amountPaise: Paise, unit: string, numbers: string[]) {
  const { upiId, payee, upiMerchant } = society.settings.billing
  if (!upiId) return null
  // The note carries the flat and as many bill numbers as a payment app will show, so the money can be matched in the bank.
  return { upiId, payee, link: amountPaise > 0 ? upiLink({ upiId, payee, upiMerchant }, amountPaise, [unit, ...numbers.slice(0, 2)].join(' '), numbers[0] ?? unit) : null }
}

/** Everything about one flat's money, for the people who answer for it and the office that serves them. */
async function accountOf(ctx: InSociety, unitId: string) {
  const { db, society, platform } = ctx
  const today = istDay(platform.now())
  const pct = society.settings.billing.lateMonthlyPct
  const flat = await findFlat(ctx, unitId)
  const since = await sinceFor(ctx, unitId)
  const unpaid = await openBills(db, society.id, [unitId])
  const closed = await selectBills(db).where(and(eq(invoices.unitId, unitId), inArray(invoices.status, ['paid', 'void']), billsSince(db, since))).orderBy(desc(invoices.issuedOn), desc(invoices.number)).limit(HISTORY + 1)
  const settled = await selectPayments(db).where(and(eq(payments.unitId, unitId), ne(payments.status, 'submitted'), gte(payments.paidOn, since))).orderBy(desc(payments.paidOn), desc(payments.createdAt)).limit(HISTORY + 1)
  const claims = await selectPayments(db).where(and(eq(payments.unitId, unitId), eq(payments.status, 'submitted'))).orderBy(asc(payments.paidOn), asc(payments.createdAt))
  const waiting = await waitingCharges(db, society.id, [unitId])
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
    billedTo: (await contacts(db, society.id, [unitId])).get(unitId)?.name ?? null,
    today,
    outstandingPaise,
    overduePaise: sumOf(owing, (b) => (b.daysLate > 0 ? b.outstandingPaise : 0)),
    /** The part of the outstanding that is interest. */
    latePaise: sumOf(owing, (b) => b.lateOwedPaise),
    dueOn: owing[0]?.dueOn ?? null,
    daysLate: owing[0]?.daysLate ?? 0,
    advancePaise: advance.get(unitId) ?? 0,
    checkingPaise: sumOf(claims, (c) => c.amountPaise),
    toPayPaise,
    bills: [...owing, ...closed.slice(0, HISTORY).map((b) => asShown({ ...b, applied: [] }, today, pct))].sort((a, b) => b.issuedOn.localeCompare(a.issuedOn) || b.number.localeCompare(a.number)),
    moreBills: closed.length > HISTORY,
    payments: settled.slice(0, HISTORY).map(asPayment),
    morePayments: settled.length > HISTORY,
    claims: claims.filter((c) => c.paidOn >= since).map(asPayment),
    /** One-off amounts that will be on the next bill. */
    nextBill: waiting.map((c) => ({ ...c, basis: chargeBasis(c) })),
    upi: payBy(society, toPayPaise, flat.unit, unpaid.map((b) => b.number)),
  }
}

async function receiptOf(ctx: InSociety, paymentId: string) {
  const { db, society } = ctx
  const p = await findPayment(ctx, paymentId)
  if (p.status === 'submitted') throw refuse('The office is still checking this payment. The receipt will be here once it is confirmed.')
  if (p.status === 'rejected') throw refuse(p.receiptNo ? `Receipt ${p.receiptNo} was cancelled: ${p.note}` : `This payment was not accepted: ${p.note}`)
  const appliedTo = await db
    .select({ invoiceId: invoices.id, number: invoices.number, title: invoices.title, amountPaise: allocations.amountPaise })
    .from(allocations)
    .innerJoin(invoices, eq(invoices.id, allocations.invoiceId))
    .where(eq(allocations.paymentId, p.id))
    .orderBy(asc(invoices.dueOn), asc(invoices.number))
  const billed = (await contacts(db, society.id, [p.unitId])).get(p.unitId)
  return {
    paymentId: p.id, receiptNo: p.receiptNo!, unitId: p.unitId, unit: p.unit, from: p.claimedBy ?? billed?.name ?? p.unit,
    amountPaise: p.amountPaise, inWords: rupeesInWords(p.amountPaise), method: p.method, methodLabel: paymentLabels[p.method], reference: p.reference, paidOn: p.paidOn, note: p.note,
    confirmedBy: p.decidedBy, confirmedAt: p.decidedAt, appliedTo, advancePaise: p.amountPaise - sumOf(appliedTo, (a) => a.amountPaise), society: letterhead(society),
  }
}

// ── Taking money ─────────────────────────────────────────────────────
const METHODS = ['upi', 'bank', 'card', 'cash', 'cheque'] as const satisfies readonly PaymentMethod[]
const paying = { amountPaise: f.money, method: z.enum(METHODS), reference: f.line(60).default('') }
/** `₹5,000 by cheque from A-101, paid on 9 Jan`, for the audit trail. The day matters: interest is counted to it. */
const inWords = (p: { amountPaise: Paise; method: PaymentMethod; unit: string; paidOn: string }) => `${rupees(p.amountPaise)} by ${p.method === 'upi' ? 'UPI' : paymentLabels[p.method].toLowerCase()} from ${p.unit}, paid on ${fmtDate(p.paidOn)}`

/** What each way of paying leaves behind, for us to match with the bank. */
const REFERENCE: Record<Exclude<PaymentMethod, 'cash'>, { looks: RegExp; ask: string }> = {
  upi: { looks: /^\d{12}$/, ask: 'A UPI reference has 12 digits. Look for "UTR" or "UPI transaction ID" in your payment app.' },
  bank: { looks: /^[A-Z0-9]{6,30}$/, ask: 'Enter the reference (UTR) the bank gave for this transfer.' },
  card: { looks: /^[A-Z0-9]{4,30}$/, ask: 'Enter the approval code from the card slip.' },
  cheque: { looks: /^(?=.*\d{6})[A-Z0-9]{6,30}$/, ask: 'Enter the six-digit cheque number.' },
}
/** References are kept without spaces or dashes, so the same one typed two ways is still the same. */
function cleanReference(method: PaymentMethod, typed: string): string {
  const reference = typed.toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (method !== 'cash' && !REFERENCE[method].looks.test(reference)) throw refuse(REFERENCE[method].ask)
  return reference
}

/** One reference is one payment, anywhere in the society. Rejected payments give theirs back. Holds the society's lock, so two people cannot use one at the same moment. */
async function refuseRepeat(tx: Db, ctx: InSociety, method: PaymentMethod, reference: string) {
  await lockSociety(tx, ctx.society.id)
  if (!reference) return
  const [used] = await tx
    .select({ unitId: payments.unitId, unit: units.label, amountPaise: payments.amountPaise, paidOn: payments.paidOn, status: payments.status })
    .from(payments)
    .innerJoin(units, eq(units.id, payments.unitId))
    .where(and(eq(payments.societyId, ctx.society.id), eq(payments.reference, reference), ne(payments.status, 'rejected')))
    .limit(1)
  if (!used) return
  if (ctx.me.can('payment.record')) throw conflict(`This reference is already on ${rupees(used.amountPaise)} from ${used.unit}, paid ${fmtDate(used.paidOn)}.${method === 'cheque' || method === 'card' ? " If this is another bank's, add the bank's name to it." : ''}`)
  if (!ctx.me.unitIds.includes(used.unitId)) throw conflict('This reference has already been used. Check the number, or ask the office.')
  throw conflict(used.status === 'submitted' ? 'You have already told us about this payment. We are checking it.' : 'This payment is already on your account.')
}

/** The screens that show this flat's money, and the offices that look after it. */
const tellFlat = (ctx: InSociety, unitId: string) => touch(ctx, ctx.society.orgId, ctx.society.id, ['billing', 'society', 'people'], { unitIds: [unitId], roles: ['accountant', 'helpdesk', 'admin', 'hq'] })
const tellEveryone = (ctx: InSociety) => touch(ctx, ctx.society.orgId, ctx.society.id, ['billing', 'society'], { roles: ['resident', 'accountant', 'helpdesk', 'admin', 'hq'] })
const toFlat = (ctx: InSociety, unitId: string) => ({ orgId: ctx.society.orgId, societyId: ctx.society.id, to: { unitIds: [unitId] }, data: { unitId } })

/** The money is gone again. Its receipt is cancelled, the bills it paid are open again, and interest runs as if it had never come. */
async function takeBack(ctx: InSociety, p: PaymentRow, reason: string, { bounced, chargePaise = 0 }: { bounced: boolean; chargePaise?: Paise }) {
  const { db, society, me, platform } = ctx
  const now = platform.now()
  if (p.status === 'submitted') throw refuse('This payment has not been confirmed yet. Reject it instead.')
  if (!p.receiptNo) throw refuse('This payment was never accepted, so there is nothing to take back.')
  await db.transaction(async (tx) => {
    await lockFlats(tx, society.id, [p.unitId])
    const [done] = await tx
      .update(payments)
      .set({ status: 'rejected', decidedBy: me.userId, decidedAt: now, note: [p.note, reason].filter(Boolean).join('. ') })
      .where(and(eq(payments.id, p.id), eq(payments.status, 'confirmed')))
      .returning({ id: payments.id })
    if (!done) throw conflict('This payment has already been taken back.')
    await tx
      .update(invoices)
      .set({ status: 'part_paid' })
      .where(and(eq(invoices.status, 'paid'), inArray(invoices.id, tx.select({ id: allocations.invoiceId }).from(allocations).where(eq(allocations.paymentId, p.id)))))
    await tx.delete(allocations).where(eq(allocations.paymentId, p.id))
    // Like any fine, this carries no GST.
    if (chargePaise) await tx.insert(charges).values({ id: newId('chg'), societyId: society.id, unitId: p.unitId, source: 'fine', sourceId: p.id, label: `Bank charge for returned cheque ${p.reference}`, amountPaise: chargePaise, taxable: false, createdBy: me.userId, createdAt: now })
    await settle(tx, society, now, [p.unitId])
    await audit(tx, me, bounced ? 'payment.bounce' : 'payment.cancel', 'payment', p.id, `${me.name} ${bounced ? 'returned' : 'cancelled'} ${inWords(p)}, receipt ${p.receiptNo}: ${reason}`, { reason, chargePaise })
  })
  await notify(ctx, { ...toFlat(ctx, p.unitId), kind: 'payment_reversed', params: { amount: p.amountPaise, cheque: bounced, reason }, link: '/resident/bills' })
  tellFlat(ctx, p.unitId)
  const [owes] = await flatsOwing(db, society, istDay(now), [p.unitId])
  return { outstandingPaise: owes?.outstandingPaise ?? 0, chargePaise }
}

/** When each flat was last reminded. Read from the inbox, so it is what people really received. */
async function lastReminded(db: Db, societyId: string, unitIds: string[]) {
  if (!unitIds.length) return new Map<string, Date | null>()
  const list = await db
    .select({ unitId: residents.unitId, at: max(notifications.createdAt) })
    .from(residents)
    .innerJoin(notifications, and(eq(notifications.userId, residents.userId), eq(notifications.kind, 'bill_reminder'), sql`${notifications.data}->>'unitId' = ${residents.unitId}`))
    .where(and(eq(residents.societyId, societyId), inArray(residents.unitId, unitIds)))
    .groupBy(residents.unitId)
  return new Map(list.map((r) => [r.unitId, r.at]))
}

/** What each flat says it has paid and we have not checked yet. */
async function claimed(db: Db, societyId: string, unitIds: string[]) {
  if (!unitIds.length) return new Map<string, Paise>()
  const list = await db
    .select({ unitId: payments.unitId, paise: sql<number>`sum(${payments.amountPaise})::float8` })
    .from(payments)
    .where(and(eq(payments.societyId, societyId), eq(payments.status, 'submitted'), inArray(payments.unitId, unitIds)))
    .groupBy(payments.unitId)
  return new Map(list.map((c) => [c.unitId, c.paise]))
}

/** The same date last year. Compared as text, so 29 February needs no special care. */
const aYearBefore = (day: string) => `${addMonths(day.slice(0, 7), -12)}${day.slice(7)}`
const risePct = (before: Paise, after: Paise) => (before ? Math.round((after / before - 1) * 1000) / 10 : 100)

export const billingRouter = router({
  // ── The flat ───────────────────────────────────────────────────────
  /** What I owe, what I have paid, and how to pay. */
  myBills: allow('bill.own').input(z.object({ unitId: f.id.optional() })).query(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
    if (!me.unitIds.length) throw refuse('Your bills will show here once the office has linked your flat.')
    if (input.unitId && !me.unitIds.includes(input.unitId)) throw notFound('flat')
    const mine = await db.select({ unitId: units.id, unit: units.label }).from(units).where(and(eq(units.societyId, society.id), inArray(units.id, me.unitIds))).orderBy(asc(units.label))
    const owed = new Map((await flatsOwing(db, society, istDay(platform.now()), me.unitIds)).map((u) => [u.unitId, u.outstandingPaise]))
    return {
      ...(await accountOf(ctx, input.unitId ?? mine[0]!.unitId)),
      /** All my flats, for people who have more than one. */
      flats: mine.map((u) => ({ ...u, outstandingPaise: owed.get(u.unitId) ?? 0 })),
    }
  }),

  /** One bill in full: how each amount was worked out, and every payment that went towards it. */
  invoice: allow('bill.own', 'bill.view').input(z.object({ invoiceId: f.id })).query(async ({ ctx, input }) => {
    const { db, society, platform } = ctx
    const today = istDay(platform.now())
    const { gst, lateMonthlyPct } = society.settings.billing
    const { since, ...row } = await findBill(ctx, input.invoiceId)
    const [detail] = await db.select({ lines: invoices.lines, subtotalPaise: invoices.subtotalPaise, gstPaise: invoices.gstPaise }).from(invoices).where(eq(invoices.id, row.id))
    const { lines, subtotalPaise, gstPaise } = detail!
    const applied = await db
      .select({ paymentId: payments.id, receiptNo: payments.receiptNo, paidOn: payments.paidOn, method: payments.method, reference: payments.reference, amountPaise: allocations.amountPaise })
      .from(allocations)
      .innerJoin(payments, eq(payments.id, allocations.paymentId))
      .where(eq(allocations.invoiceId, row.id))
      .orderBy(asc(payments.paidOn), asc(payments.createdAt))
    const bill = asShown({ ...row, applied }, today, lateMonthlyPct)
    const flat = await findFlat(ctx, row.unitId)
    const billed = (await contacts(db, society.id, [row.unitId])).get(row.unitId)

    const until = bill.outstandingPaise > 0 ? today : (applied.at(-1)?.paidOn ?? row.dueOn)
    const worked = standing({ ...row, applied }, until, lateMonthlyPct)
    // When the society changes its interest after a bill was paid, the steps can no longer be worked out, only the sum.
    const known = worked.latePaise === bill.latePaise
    const late = known
      ? worked.stretches.map((s) => ({ ...s, basis: `${lateMonthlyPct}% a month on ${rupees(s.onPaise)} for ${plural(s.days, 'day')}` }))
      : [{ from: addDays(row.dueOn, 1), to: until, days: daysBetween(row.dueOn, until), onPaise: row.totalPaise, amountPaise: bill.latePaise, basis: 'For paying after the due date' }]
    const [cancelled] =
      row.status === 'void'
        ? await db
            .select({ data: auditLog.data, by: users.name })
            .from(auditLog)
            .leftJoin(users, eq(users.id, auditLog.actorId))
            .where(and(eq(auditLog.societyId, society.id), eq(auditLog.action, 'bill.void'), eq(auditLog.entityId, row.id)))
            .limit(1)
        : []
    return {
      ...bill,
      flat,
      billedTo: billed?.name ?? null,
      lines,
      subtotalPaise,
      gstPaise,
      gstBasis: gstPaise ? `${GST_PCT}% of ${rupees(sumOf(lines, (l) => (l.taxable ? l.amountPaise : 0)))}` : gst === 'above_7500' ? 'None: the month is within ₹7,500' : '',
      /** How the interest came about, stretch by stretch. */
      late,
      /** `toInterestPaise` is the part that went to interest, or null when it can no longer be told. */
      payments: applied.map((p, i) => ({ ...p, reference: p.paidOn < since ? '' : p.reference, methodLabel: paymentLabels[p.method], fromAdvance: p.paidOn < row.issuedOn, toInterestPaise: known ? worked.toInterestPaise[i]! : null })),
      cancelled: cancelled ? { reason: String(cancelled.data?.reason ?? ''), on: String(cancelled.data?.on ?? ''), by: cancelled.by } : null,
      upi: payBy(society, bill.outstandingPaise, bill.unit, [bill.number]),
      society: letterhead(society),
    }
  }),

  /** "I have paid." It counts once the office has matched it with the bank. */
  claim: allow('bill.own').input(z.object({ unitId: f.id.optional(), ...paying, paidOn: f.day })).mutation(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
    limit(`claim:${me.userId}`, 20, 3600, 'That is a lot of payments in one hour. Please wait a while, or call the office.')
    const now = platform.now()
    if (!input.unitId && me.unitIds.length > 1) throw refuse('Choose which flat this payment is for.')
    const unitId = input.unitId ?? me.unitIds[0]
    if (!unitId || !me.unitIds.includes(unitId)) throw notFound('flat')
    if (input.method === 'cash') throw refuse('Cash is recorded at the office when you pay it there. Ask for your receipt.')
    checkPastDay(input.paidOn, istDay(now))
    const reference = cleanReference(input.method, input.reference)
    const id = newId('pay')
    await db.transaction(async (tx) => {
      await refuseRepeat(tx, ctx, input.method, reference)
      await tx.insert(payments).values({ id, societyId: society.id, unitId, amountPaise: input.amountPaise, method: input.method, reference, status: 'submitted', paidOn: input.paidOn, submittedBy: me.userId, createdAt: now })
    })
    const { unit } = await findFlat(ctx, unitId)
    await notify(ctx, { orgId: society.orgId, societyId: society.id, to: { roles: ['accountant', 'admin'] }, kind: 'payment_to_check', params: { amount: input.amountPaise, unit }, link: `/billing/payments?id=${id}`, data: { paymentId: id } })
    tellFlat(ctx, unitId)
    return { paymentId: id }
  }),

  receipt: allow('bill.own', 'bill.view', 'payment.record').input(z.object({ paymentId: f.id })).query(({ ctx, input }) => receiptOf(ctx, input.paymentId)),

  /** Today's rates, what is agreed for later, and every change before it. */
  rates: allow('bill.own', 'bill.view').query(async ({ ctx }) => {
    const { db, society, platform } = ctx
    const today = istDay(platform.now())
    const { fixedPaisePerSqft: newest, servicePct, capitalPaisePerSqft, commonPowerPaise, waterPaise, gst, lateMonthlyPct, issueDay, dueDays } = society.settings.billing
    const history = await rateHistory(db, society.id)
    const later = history.find((c) => c.effectiveOn > today)
    const yearAgoPaise = rateOn(history, newest, aYearBefore(today))
    return {
      perSqftPaise: rateOn(history, newest, today),
      next: later ? { perSqftPaise: later.afterPaisePerSqft, effectiveOn: later.effectiveOn, firstBill: fmtMonth(firstMonthFrom(later.effectiveOn)) } : null,
      yearAgoPaise,
      capPct: YEARLY_RISE_CAP_PCT,
      /** The highest rate that needs no consent, measured from today. */
      withoutConsentPaise: Math.floor((yearAgoPaise * (100 + YEARLY_RISE_CAP_PCT)) / 100),
      servicePct, capitalPaisePerSqft, commonPowerPaise, waterPaise, gst, gstPct: GST_PCT, lateMonthlyPct, issueDay, dueDays,
      history: history.map((c) => ({ ...c, risePct: risePct(c.beforePaisePerSqft, c.afterPaisePerSqft) })).toReversed(),
    }
  }),

  // ── The accounts desk ──────────────────────────────────────────────
  overview: allow('bill.view').query(async ({ ctx }) => {
    const { db, society, platform } = ctx
    const today = istDay(platform.now())
    const month = today.slice(0, 7)
    const months = Array.from({ length: 12 }, (_, i) => addMonths(month, i - 11))
    const billed = new Map(
      (
        await db
          .select({ month: invoices.period, bills: count(), paidBills: sql<number>`(count(*) filter (where ${invoices.status} = 'paid'))::int`, billedPaise: sql<number>`sum(${invoices.totalPaise})::float8`, paidPaise: sql<number>`sum(${invoices.paidPaise})::float8` })
          .from(invoices)
          .where(and(eq(invoices.societyId, society.id), ne(invoices.status, 'void'), gte(invoices.period, months[0]!), lte(invoices.period, month)))
          .groupBy(invoices.period)
      ).map((b) => [b.month, b]),
    )
    const paidIn = sql<string>`substr(${payments.paidOn}, 1, 7)`
    const collected = new Map(
      (
        await db
          .select({ month: paidIn, paise: sql<number>`sum(${payments.amountPaise})::float8` })
          .from(payments)
          .where(and(eq(payments.societyId, society.id), eq(payments.status, 'confirmed'), gte(payments.paidOn, `${months[0]}-01`)))
          .groupBy(paidIn)
      ).map((c) => [c.month, c.paise]),
    )
    const open = (await openBills(db, society.id)).map((b) => ({ ...asShown(b, today, society.settings.billing.lateMonthlyPct), bucket: ageBucket(b.dueOn, today) }))
    const owe = open.filter((b) => b.outstandingPaise > 0)
    const [claims] = await db.select({ count: count(), paise: sql<number>`coalesce(sum(${payments.amountPaise}), 0)::float8`, oldest: min(payments.createdAt) }).from(payments).where(and(eq(payments.societyId, society.id), eq(payments.status, 'submitted')))
    const flatsIn = (list: typeof owe) => new Set(list.map((b) => b.unitId)).size
    const now = billed.get(month)
    return {
      month,
      title: fmtMonth(month),
      /** This month: what was billed for it, how much of that is paid, and all money that came in. */
      bills: now?.bills ?? 0,
      paidBills: now?.paidBills ?? 0,
      billedPaise: now?.billedPaise ?? 0,
      billedPaidPaise: now?.paidPaise ?? 0,
      collectedPaise: collected.get(month) ?? 0,
      /** Everything unpaid, with interest up to today. */
      outstandingPaise: sumOf(owe, (b) => b.outstandingPaise),
      overduePaise: sumOf(owe, (b) => (b.daysLate > 0 ? b.outstandingPaise : 0)),
      latePaise: sumOf(owe, (b) => b.lateOwedPaise),
      advancePaise: sumOf([...(await advances(db, society.id)).values()], (a) => a),
      flatsOwing: flatsIn(owe),
      flatsOverdue: flatsIn(owe.filter((b) => b.daysLate > 0)),
      ageing: AGE_BUCKETS.map((label, bucket) => {
        const here = owe.filter((b) => b.bucket === bucket)
        return { bucket, label, amountPaise: sumOf(here, (b) => b.outstandingPaise), bills: here.length, flats: flatsIn(here) }
      }),
      trend: months.map((m) => ({ month: m, label: fmtMonth(m, false), billedPaise: billed.get(m)?.billedPaise ?? 0, collectedPaise: collected.get(m) ?? 0 })),
      toCheck: { count: claims?.count ?? 0, amountPaise: claims?.paise ?? 0, oldestAt: claims?.oldest ?? null },
    }
  }),

  invoices: allow('bill.view')
    .input(z.object({ month: monthInput.optional(), status: z.enum(['all', 'open', 'overdue', 'paid', 'void']).default('all'), unitId: f.id.optional(), search: z.string().trim().max(60).default(''), offset: z.number().int().min(0).default(0) }))
    .query(async ({ ctx, input }) => {
      const { db, society, platform } = ctx
      const today = istDay(platform.now())
      const q = `%${input.search.replace(/[%_\\]/g, '')}%`
      const where = and(
        eq(invoices.societyId, society.id),
        input.month ? like(invoices.period, `${input.month}%`) : undefined,
        input.unitId ? eq(invoices.unitId, input.unitId) : undefined,
        input.status === 'open' || input.status === 'overdue' ? inArray(invoices.status, OPEN_BILL) : input.status === 'all' ? undefined : eq(invoices.status, input.status),
        input.status === 'overdue' ? lt(invoices.dueOn, today) : undefined,
        input.search ? or(ilike(units.label, q), ilike(invoices.number, q)) : undefined,
      )
      // Newest first, and each batch in the order of the building.
      const page = await selectBills(db).where(where).orderBy(desc(invoices.issuedOn), asc(invoices.number)).limit(PAGE + 1).offset(input.offset)
      const bills = await withMoney(db, page.slice(0, PAGE))
      const billed = await contacts(db, society.id, bills.map((b) => b.unitId))
      const [all] = await db
        .select({ count: count(), totalPaise: sql<number>`coalesce(sum(${invoices.totalPaise}) filter (where ${invoices.status} <> 'void'), 0)::float8`, paidPaise: sql<number>`coalesce(sum(${invoices.paidPaise}), 0)::float8` })
        .from(invoices)
        .innerJoin(units, eq(units.id, invoices.unitId))
        .where(where)
      return {
        items: bills.map((b) => ({ ...asShown(b, today, society.settings.billing.lateMonthlyPct), billedTo: billed.get(b.unitId)?.name ?? null })),
        more: page.length > PAGE,
        /** Over everything that matches, not only this page. Cancelled bills are left out of the amount. */
        count: all?.count ?? 0,
        totalPaise: all?.totalPaise ?? 0,
        paidPaise: all?.paidPaise ?? 0,
      }
    }),

  payments: allow('bill.view')
    .input(z.object({ status: z.enum(['all', 'submitted', 'confirmed', 'rejected']).default('all'), method: z.enum(METHODS).optional(), month: monthInput.optional(), unitId: f.id.optional(), search: z.string().trim().max(60).default(''), offset: z.number().int().min(0).default(0) }))
    .query(async ({ ctx, input }) => {
      const { db, society, platform } = ctx
      const words = input.search.replace(/[%_\\]/g, '')
      const where = and(
        eq(payments.societyId, society.id),
        input.status === 'all' ? undefined : eq(payments.status, input.status),
        input.method ? eq(payments.method, input.method) : undefined,
        input.month ? like(payments.paidOn, `${input.month}-%`) : undefined,
        input.unitId ? eq(payments.unitId, input.unitId) : undefined,
        words ? or(ilike(units.label, `%${words}%`), ilike(payments.receiptNo, `%${words}%`), ilike(payments.reference, `%${words.replace(/[^a-zA-Z0-9]/g, '') || words}%`)) : undefined,
      )
      // Whoever has waited longest is checked first.
      const order = input.status === 'submitted' ? [asc(payments.createdAt), asc(payments.id)] : [desc(payments.createdAt), desc(payments.id)]
      const page = await selectPayments(db).where(where).orderBy(...order).limit(PAGE + 1).offset(input.offset)
      const items = page.slice(0, PAGE)
      const billed = await contacts(db, society.id, items.map((p) => p.unitId))
      const waiting = items.filter((p) => p.status === 'submitted').map((p) => p.unitId)
      const owed = new Map(waiting.length ? (await flatsOwing(db, society, istDay(platform.now()), waiting)).map((u) => [u.unitId, u.outstandingPaise]) : [])
      const [all] = await db.select({ count: count(), paise: sql<number>`coalesce(sum(${payments.amountPaise}), 0)::float8` }).from(payments).innerJoin(units, eq(units.id, payments.unitId)).where(where)
      return {
        /** `owesPaise` is what the flat owes today, to compare with a claim before confirming it. */
        items: items.map((p) => ({ ...asPayment(p), billedTo: billed.get(p.unitId)?.name ?? null, owesPaise: p.status === 'submitted' ? (owed.get(p.unitId) ?? 0) : null })),
        more: page.length > PAGE,
        count: all?.count ?? 0,
        amountPaise: all?.paise ?? 0,
      }
    }),

  /** Flats that owe something, the longest overdue first. */
  dues: allow('bill.view')
    .input(z.object({ bucket: z.number().int().min(0).max(AGE_BUCKETS.length - 1).optional(), search: z.string().trim().max(60).default('') }))
    .query(async ({ ctx, input }) => {
      const { db, society, me, platform } = ctx
      const words = input.search.toLowerCase()
      const list = (await flatsOwing(db, society, istDay(platform.now()))).filter((u) => (input.bucket === undefined || u.bucket === input.bucket) && u.unit.toLowerCase().includes(words))
      const page = list.slice(0, 300)
      const ids = page.map((u) => u.unitId)
      const billed = await contacts(db, society.id, ids)
      const reminded = await lastReminded(db, society.id, ids)
      const checking = await claimed(db, society.id, ids)
      return {
        items: page.map((u) => {
          const phone = billed.get(u.unitId)?.phone ?? null
          // Committee members are neighbours: they see what is owed, not each other's numbers.
          return { ...u, bucketLabel: AGE_BUCKETS[u.bucket]!, billedTo: billed.get(u.unitId)?.name ?? null, phone: phone && me.role === 'resident' ? f.maskPhone(phone) : phone, checkingPaise: checking.get(u.unitId) ?? 0, remindedAt: reminded.get(u.unitId) ?? null }
        }),
        more: list.length > page.length,
        flats: list.length,
        outstandingPaise: sumOf(list, (u) => u.outstandingPaise),
        overduePaise: sumOf(list, (u) => u.overduePaise),
      }
    }),

  /** One flat's account, for the desk taking a payment. */
  account: allow('bill.view', 'payment.record').input(z.object({ unitId: f.id })).query(({ ctx, input }) => accountOf(ctx, input.unitId)),

  preview: allow('bill.manage').input(z.object({ month: monthInput })).query(({ ctx, input }) => {
    const today = istDay(ctx.platform.now())
    checkMonth(input.month, today)
    return previewMonth(ctx.db, ctx.society, input.month, today)
  }),

  /** Sends out a month's bills. Running it again only adds flats that have none. */
  issue: allow('bill.manage').input(z.object({ month: monthInput })).mutation(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
    const now = platform.now()
    checkMonth(input.month, istDay(now))
    const done = await db.transaction(async (tx) => {
      const made = await issueMonth(tx, society.id, input.month, now, me.userId)
      if (made.invoiceIds.length) await audit(tx, me, 'bill.issue', 'society', society.id, `${me.name} issued ${plural(made.invoiceIds.length, 'bill')} for ${made.title}, ${rupees(made.totalPaise)} in all`, { month: input.month, bills: made.invoiceIds.length, totalPaise: made.totalPaise })
      return made
    })
    const result = { title: done.title, dueOn: done.dueOn, created: done.invoiceIds.length, alreadyIssued: done.alreadyIssued, totalPaise: done.totalPaise }
    if (!result.created) return { ...result, fromAdvancePaise: 0 }

    const made = new Set(done.invoiceIds)
    const sent = (await db.select({ id: invoices.id, unitId: invoices.unitId, totalPaise: invoices.totalPaise, latePaise: invoices.latePaise, paidPaise: invoices.paidPaise }).from(invoices).where(and(eq(invoices.societyId, society.id), eq(invoices.period, input.month)))).filter((b) => made.has(b.id))
    // Flats with the same amount to pay get the same message, so a thousand flats need a handful of sends.
    for (const same of groupBy(sent, (b) => `${b.totalPaise + b.latePaise - b.paidPaise}:${b.totalPaise}`).values()) {
      const left = same[0]!.totalPaise + same[0]!.latePaise - same[0]!.paidPaise
      const post = { orgId: society.orgId, societyId: society.id, to: { unitIds: same.map((b) => b.unitId) }, link: '/resident/bills', topic: 'bills' as const }
      if (left > 0) await notify(ctx, { ...post, kind: 'bill_new', params: { month: done.title, amount: left, due: fmtDate(done.dueOn) } })
      else await notify(ctx, { ...post, kind: 'bill_covered', params: { month: done.title, amount: same[0]!.totalPaise } })
    }
    tellEveryone(ctx)
    return { ...result, fromAdvancePaise: sumOf(sent, (b) => b.paidPaise) }
  }),

  /** Bills are never edited. A wrong one is cancelled, its money goes back to the flat, and the month can be billed again. */
  voidInvoice: allow('bill.manage').input(z.object({ invoiceId: f.id, reason: f.need('the reason', 200) })).mutation(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
    const now = platform.now()
    const bill = await findBill(ctx, input.invoiceId)
    const returnedPaise = await db.transaction(async (tx) => {
      await lockFlats(tx, society.id, [bill.unitId])
      const [done] = await tx
        .update(invoices)
        // The number stays used. The month is freed, so a right bill can take its place.
        .set({ status: 'void', paidPaise: 0, latePaise: 0, period: sql`${invoices.period} || '-void-' || ${invoices.id}` })
        .where(and(eq(invoices.id, bill.id), ne(invoices.status, 'void')))
        .returning({ id: invoices.id })
      if (!done) throw conflict('This bill is already cancelled.')
      const back = await tx.delete(allocations).where(eq(allocations.invoiceId, bill.id)).returning({ amountPaise: allocations.amountPaise })
      await tx.update(charges).set({ invoiceId: null }).where(eq(charges.invoiceId, bill.id))
      await settle(tx, society, now, [bill.unitId])
      await audit(tx, me, 'bill.void', 'invoice', bill.id, `${me.name} cancelled bill ${bill.number} of ${rupees(bill.totalPaise)} for ${bill.unit}: ${input.reason}`, { reason: input.reason, on: istDay(now) })
      return sumOf(back, (a) => a.amountPaise)
    })
    await notify(ctx, { ...toFlat(ctx, bill.unitId), kind: 'bill_cancelled', params: { month: bill.title, amount: bill.totalPaise, reason: input.reason }, link: `/resident/bills?bill=${bill.id}` })
    tellFlat(ctx, bill.unitId)
    /** `returnedPaise` went back to the flat; `advancePaise` is what is still free after its other bills took their share. */
    return { returnedPaise, advancePaise: (await advances(db, society.id, [bill.unitId])).get(bill.unitId) ?? 0 }
  }),

  /** Money handed over at the desk. It counts at once, and the answer is the receipt to print. */
  record: allow('payment.record').input(z.object({ unitId: f.id, ...paying, paidOn: f.day.optional(), note: f.line(160).default('') })).mutation(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
    const now = platform.now()
    const today = istDay(now)
    const paidOn = checkPastDay(input.paidOn ?? today, today)
    const reference = cleanReference(input.method, input.reference)
    const { unitId, unit } = await findFlat(ctx, input.unitId)
    const id = newId('pay')
    await db.transaction(async (tx) => {
      await refuseRepeat(tx, ctx, input.method, reference)
      await lockFlats(tx, society.id, [unitId])
      if (input.method === 'cash') {
        // Cash has no reference to tell a second payment from a second tap.
        const [twin] = await tx
          .select({ id: payments.id })
          .from(payments)
          .where(and(eq(payments.unitId, unitId), eq(payments.method, 'cash'), eq(payments.amountPaise, input.amountPaise), eq(payments.status, 'confirmed'), eq(payments.decidedBy, me.userId), gt(payments.createdAt, new Date(now.getTime() - 30_000))))
          .limit(1)
        if (twin) throw conflict(`You have just recorded ${rupees(input.amountPaise)} in cash from ${unit}. If they paid twice, wait half a minute and record it again.`)
      }
      const [receiptNo] = await takeNumbers(tx, society, 'receipt', today)
      await tx.insert(payments).values({ id, societyId: society.id, unitId, amountPaise: input.amountPaise, method: input.method, reference, status: 'confirmed', receiptNo: receiptNo!, paidOn, decidedBy: me.userId, decidedAt: now, note: input.note, createdAt: now })
      await settle(tx, society, now, [unitId])
      await audit(tx, me, 'payment.record', 'payment', id, `${me.name} recorded ${inWords({ ...input, unit, paidOn })}, receipt ${receiptNo}`)
    })
    const receipt = await receiptOf(ctx, id)
    await notify(ctx, { ...toFlat(ctx, unitId), kind: 'payment_confirmed', params: { amount: input.amountPaise, receipt: receipt.receiptNo }, link: `/resident/bills?payment=${id}`, topic: 'bills' })
    tellFlat(ctx, unitId)
    return receipt
  }),

  /** The accountant has looked for a resident's payment in the bank, and found it or not. */
  decide: allow('bill.manage').input(z.object({ paymentId: f.id, decision: z.enum(['confirm', 'reject']), reason: f.line(200).default('') })).mutation(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
    const now = platform.now()
    const p = await findPayment(ctx, input.paymentId)
    if (input.decision === 'reject' && !input.reason) throw refuse('Say what is wrong, so the resident can put it right.')
    const receiptNo = await db.transaction(async (tx) => {
      await lockFlats(tx, society.id, [p.unitId])
      const ok = input.decision === 'confirm'
      const [receipt] = ok ? await takeNumbers(tx, society, 'receipt', istDay(now)) : []
      const [done] = await tx
        .update(payments)
        .set({ status: ok ? 'confirmed' : 'rejected', receiptNo: receipt ?? null, decidedBy: me.userId, decidedAt: now, note: input.reason })
        .where(and(eq(payments.id, p.id), eq(payments.status, 'submitted')))
        .returning({ id: payments.id })
      if (!done) throw conflict(p.decidedBy ? `${p.decidedBy} has already checked this payment.` : 'Someone else has just checked this payment.')
      if (ok) await settle(tx, society, now, [p.unitId])
      await audit(tx, me, ok ? 'payment.confirm' : 'payment.reject', 'payment', p.id, ok ? `${me.name} confirmed ${inWords(p)}, receipt ${receipt}` : `${me.name} did not accept ${inWords(p)}: ${input.reason}`)
      return receipt ?? null
    })
    if (receiptNo) await notify(ctx, { ...toFlat(ctx, p.unitId), kind: 'payment_confirmed', params: { amount: p.amountPaise, receipt: receiptNo }, link: `/resident/bills?payment=${p.id}`, topic: 'bills' })
    else await notify(ctx, { ...toFlat(ctx, p.unitId), kind: 'payment_rejected', params: { amount: p.amountPaise, reason: input.reason }, link: `/resident/bills?payment=${p.id}` })
    tellFlat(ctx, p.unitId)
    return { status: receiptNo ? ('confirmed' as const) : ('rejected' as const), receipt: receiptNo ? await receiptOf(ctx, p.id) : null }
  }),

  /** A cheque came back from the bank. */
  bounce: allow('bill.manage').input(z.object({ paymentId: f.id, reason: f.need('what the bank said', 160), chargePaise: f.money.optional() })).mutation(async ({ ctx, input }) => {
    const p = await findPayment(ctx, input.paymentId)
    if (p.method !== 'cheque') throw refuse('Only a cheque can come back. To undo another payment, cancel its receipt.')
    return takeBack(ctx, p, input.reason, { bounced: true, chargePaise: input.chargePaise })
  }),
  /** A payment that was recorded by mistake: the wrong flat, the wrong amount. */
  cancelPayment: allow('bill.manage').input(z.object({ paymentId: f.id, reason: f.need('the reason', 160) })).mutation(async ({ ctx, input }) => {
    return takeBack(ctx, await findPayment(ctx, input.paymentId), input.reason, { bounced: false })
  }),

  /** Reminds the flats named, or every flat that is overdue. Nobody hears twice in a day, or while we are still checking what they paid. */
  remind: allow('bill.manage').input(z.object({ unitIds: z.array(f.id).min(1, 'Choose a flat.').max(500).optional() })).mutation(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
    const today = istDay(platform.now())
    const late = (await flatsOwing(db, society, today, input.unitIds)).filter((u) => u.overduePaise > 0)
    const ids = late.map((u) => u.unitId)
    const last = await lastReminded(db, society.id, ids)
    const checking = await claimed(db, society.id, ids)
    const result = { reminded: [] as string[], alreadyToday: [] as string[], checking: [] as string[], notReached: [] as string[] }
    const due = late.filter((u) => {
      const heardToday = (last.get(u.unitId)?.getTime() ?? 0) >= startOfDay(today).getTime()
      if (checking.has(u.unitId)) result.checking.push(u.unit)
      else if (heardToday) result.alreadyToday.push(u.unit)
      return !checking.has(u.unitId) && !heardToday
    })
    for (const part of chunks(due, 20)) {
      const reached = await Promise.all(part.map((u) => notify(ctx, { ...toFlat(ctx, u.unitId), kind: 'bill_reminder', params: { amount: u.overduePaise, unit: u.unit }, link: '/resident/bills', topic: 'bills' })))
      for (const [i, u] of part.entries()) (reached[i] ? result.reminded : result.notReached).push(u.unit)
    }
    if (result.reminded.length) await audit(db, me, 'bill.remind', 'society', society.id, `${me.name} reminded ${plural(result.reminded.length, 'flat')} about overdue bills`, { flats: result.reminded })
    touch(ctx, society.orgId, society.id, ['billing'], { roles: ['accountant', 'admin'] })
    return result
  }),

  /** One-off amounts: waiting for a bill, already on one, or let go. */
  charges: allow('bill.view').input(z.object({ unitId: f.id.optional(), state: z.enum(['waiting', 'billed', 'waived']).default('waiting'), offset: z.number().int().min(0).default(0) })).query(async ({ ctx, input }) => {
    const list = await ctx.db
      .select({
        id: charges.id, unitId: charges.unitId, unit: units.label, source: charges.source, sourceId: charges.sourceId, label: charges.label, amountPaise: charges.amountPaise, taxable: charges.taxable, by: users.name, createdAt: charges.createdAt,
        invoiceId: charges.invoiceId, number: invoices.number, waivedAt: charges.waivedAt, waivedBy: waiver.name,
      })
      .from(charges)
      .innerJoin(units, eq(units.id, charges.unitId))
      .leftJoin(invoices, eq(invoices.id, charges.invoiceId))
      .leftJoin(users, eq(users.id, charges.createdBy))
      .leftJoin(waiver, eq(waiver.id, charges.waivedBy))
      .where(
        and(
          eq(charges.societyId, ctx.society.id),
          input.unitId ? eq(charges.unitId, input.unitId) : undefined,
          input.state === 'waived' ? isNotNull(charges.waivedAt) : and(isNull(charges.waivedAt), input.state === 'billed' ? isNotNull(charges.invoiceId) : isNull(charges.invoiceId)),
        ),
      )
      .orderBy(desc(charges.createdAt), desc(charges.id))
      .limit(PAGE + 1)
      .offset(input.offset)
    return { items: list.slice(0, PAGE).map((c) => ({ ...c, basis: chargeBasis(c) })), more: list.length > PAGE }
  }),
  addCharge: allow('bill.manage')
    .input(z.object({ unitId: f.id, label: f.need('what it is for', 80), amountPaise: f.money, source: z.enum(['fine', 'other']).default('other'), taxable: z.boolean().optional() }))
    .mutation(async ({ ctx, input }) => {
      const { db, society, me, platform } = ctx
      const { unitId, unit } = await findFlat(ctx, input.unitId)
      const id = newId('chg')
      await db.transaction(async (tx) => {
        // A fine is a penalty, not a service, so it carries no GST unless the accountant says so.
        await tx.insert(charges).values({ ...input, taxable: input.taxable ?? input.source !== 'fine', id, societyId: society.id, createdBy: me.userId, createdAt: platform.now() })
        await audit(tx, me, 'charge.add', 'charge', id, `${me.name} added ${rupees(input.amountPaise)} to ${unit}'s next bill: ${input.label}`)
      })
      await notify(ctx, { ...toFlat(ctx, unitId), kind: 'charge_added', params: { label: input.label, amount: input.amountPaise }, link: '/resident/bills', topic: 'bills' })
      tellFlat(ctx, unitId)
      return { id }
    }),
  waiveCharge: allow('bill.manage').input(z.object({ chargeId: f.id, reason: f.need('the reason', 160) })).mutation(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
    const [c] = await db
      .select({ unitId: charges.unitId, unit: units.label, label: charges.label, amountPaise: charges.amountPaise, waivedAt: charges.waivedAt, number: invoices.number })
      .from(charges)
      .innerJoin(units, eq(units.id, charges.unitId))
      .leftJoin(invoices, eq(invoices.id, charges.invoiceId))
      .where(and(eq(charges.id, input.chargeId), eq(charges.societyId, society.id)))
    if (!c) throw notFound('charge')
    if (c.number) throw refuse(`This is already on bill ${c.number}. Cancel that bill first, then let this go.`)
    await db.transaction(async (tx) => {
      const [done] = await tx.update(charges).set({ waivedAt: platform.now(), waivedBy: me.userId }).where(and(eq(charges.id, input.chargeId), isNull(charges.invoiceId), isNull(charges.waivedAt))).returning({ id: charges.id })
      if (!done) throw conflict(c.waivedAt ? 'This has already been let go.' : 'This has just gone onto a bill. Please look again.')
      await audit(tx, me, 'charge.waive', 'charge', input.chargeId, `${me.name} let go ${rupees(c.amountPaise)} from ${c.unit} (${c.label}): ${input.reason}`)
    })
    tellFlat(ctx, c.unitId)
    return { ok: true }
  }),

  /** A new upkeep rate, on the record. A rise above the yearly cap needs the committee's consent in writing. */
  changeRates: allow('bill.manage')
    .input(z.object({ perSqftPaise: z.number().int('Enter the rate in whole paise.').min(1, 'Enter the new rate.').max(100_00, 'Enter a rate up to ₹100 a square foot.'), effectiveOn: f.day, reason: f.need('the reason', 300), consentNote: f.line(500).default('') }))
    .mutation(async ({ ctx, input }) => {
      const { db, me, platform } = ctx
      const now = platform.now()
      const today = istDay(now)
      const { perSqftPaise: after, effectiveOn } = input
      if (addDays(effectiveOn, 0) !== effectiveOn) throw refuse('Pick a date.')
      if (effectiveOn < `${today.slice(0, 7)}-01`) throw refuse('Choose a date from this month on. Bills that have gone out do not change.')
      if (daysBetween(today, effectiveOn) > 366) throw refuse('Choose a date within a year.')
      const month = firstMonthFrom(effectiveOn)
      const change = await db.transaction(async (tx) => {
        // The same lock as issuing bills, so a month is billed either wholly before a change or wholly after it.
        const society = await lockSociety(tx, ctx.society.id)
        const newest = society.settings.billing.fixedPaisePerSqft
        const history = await rateHistory(tx, society.id)
        const last = history.at(-1)
        if (last && effectiveOn < last.effectiveOn) throw refuse(`A change from ${fmtDate(last.effectiveOn)} is already agreed. Choose that day or a later one.`)
        if (after === newest) throw refuse(`The rate is already ${rupees(newest)} a sq ft.`)
        const [sent] = await tx.select({ month: max(invoices.period) }).from(invoices).where(and(eq(invoices.societyId, society.id), ne(invoices.status, 'void'), gte(invoices.period, month), lt(invoices.period, 'a')))
        if (sent?.month) throw refuse(`Bills for ${fmtMonth(sent.month)} have already gone out at the old rate. Choose ${fmtDate(`${addMonths(sent.month, 1)}-01`)} or later.`)
        const yearAgo = rateOn(history, newest, aYearBefore(effectiveOn))
        const rise = risePct(yearAgo, after)
        if (after * 100 > yearAgo * (100 + YEARLY_RISE_CAP_PCT) && !input.consentNote)
          throw refuse(`This is ${rise}% above the ${rupees(yearAgo)} charged a year earlier. A rise above ${YEARLY_RISE_CAP_PCT}% needs the committee's consent. Write down when and how they agreed.`)
        await tx.insert(rateChanges).values({ id: newId('rat'), societyId: society.id, effectiveOn, beforePaisePerSqft: newest, afterPaisePerSqft: after, reason: input.reason, consentNote: input.consentNote, createdBy: me.userId, createdAt: now })
        await tx.update(societies).set({ settings: sql`jsonb_set(${societies.settings}, '{billing,fixedPaisePerSqft}', to_jsonb(${after}::int))` }).where(eq(societies.id, society.id))
        await audit(tx, me, 'rates.change', 'society', society.id, `${me.name} changed the upkeep rate from ${rupees(newest)} to ${rupees(after)} a sq ft from ${fmtDate(effectiveOn, { year: true })}: ${input.reason}`, { before: newest, after, effectiveOn, consentNote: input.consentNote })
        return { rise, inForce: rateOn(history, newest, today) }
      })
      await notify(ctx, { orgId: ctx.society.orgId, societyId: ctx.society.id, to: { roles: ['resident'] }, kind: 'rate_change', params: { month: fmtMonth(month), before: rupees(change.inForce), after: rupees(after), reason: input.reason }, link: '/resident/bills', topic: 'bills' })
      tellEveryone(ctx)
      return { firstBill: fmtMonth(month), risePct: change.rise }
    }),
})

export const billingJobs: Job[] = [
  {
    /** Writes down the interest that screens already show, for reports and for anyone reading the bills directly. */
    name: 'billing.interest',
    every: { dailyAt: '02:00' },
    run: async (s) => {
      const now = s.platform.now()
      for (const society of await liveSocieties(s)) {
        const late = await s.db.selectDistinct({ unitId: invoices.unitId }).from(invoices).where(and(eq(invoices.societyId, society.id), inArray(invoices.status, OPEN_BILL), lt(invoices.dueOn, istDay(now))))
        const unitIds = late.map((u) => u.unitId)
        if (!unitIds.length) continue
        await s.db.transaction(async (tx) => {
          await lockFlats(tx, society.id, unitIds)
          await settle(tx, society, now, unitIds)
        })
      }
    },
  },
]
