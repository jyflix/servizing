import { alias } from 'drizzle-orm/pg-core'
import { and, asc, count, desc, eq, gt, gte, ilike, inArray, isNotNull, isNull, like, lt, lte, max, min, ne, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import { AGE_BUCKETS, ageBucket, GST_PCT, paymentLabels, YEARLY_RISE_CAP_PCT, type PaymentMethod } from '@shared/billing'
import * as f from '@shared/forms'
import { newId } from '@shared/ids'
import { plural, rupees, type Paise } from '@shared/money'
import { say, type Pair } from '@shared/say'
import { addDays, addMonths, dateHi, daysBetween, fmtDate, fmtMonth, istDay, MINUTE, startOfDay } from '@shared/time'
import { audit } from '../core/audit'
import { liveSocieties, type Job } from '../core/jobs'
import { limit } from '../core/limit'
import { notify, touch } from '../core/notify'
import { allow, conflict, mustBeGrown, notFound, refuse, router, type InSociety } from '../core/trpc'
import { schema, type Db } from '../db/client'
import { flatLike } from '../db/flatLike'
import { advances, asShown, checkPastDay, chunks, contacts, flatsOwing, groupBy, keepLowerInterest, lockFlats, lockSociety, OPEN_BILL, openBills, selectBills, settle, settleLate, standing, sumOf, takeNumbers, unpaidPart, whoOwes, withMoney } from './billing.books'
import { chargeBasis, checkMonth, firstMonthFrom, freeCharges, issueMonth, monthInput, previewMonth, rateHistory, rateOn, ratesLocked } from './billing.monthly'
import { accountOf, asPayment, asSeen, findBill, findFlat, findPayment, forDesk, isPaidBefore, letterhead, linesFor, payBy, receiptOf, selectPayments, type PaymentRow } from './billing.view'

const { allocations, appState, auditLog, charges, files, invoices, notifications, payments, rateChanges, residents, societies, units, users } = schema
const waiver = alias(users, 'waiver')
const PAGE = 60

// ── Taking money ─────────────────────────────────────────────────────
const METHODS = ['upi', 'bank', 'card', 'cash', 'cheque'] as const satisfies readonly PaymentMethod[]
const paying = { amountPaise: f.money, method: z.enum(METHODS), reference: f.line(60).default('') }
/** `₹5,000 by cheque from A-101, paid on 9 Jan`, for the audit trail. The day matters: interest is counted to it. */
const inWords = (p: { amountPaise: Paise; method: PaymentMethod; unit: string; paidOn: string }) => `${rupees(p.amountPaise)} by ${p.method === 'upi' ? 'UPI' : paymentLabels[p.method].toLowerCase()} from ${p.unit}, paid on ${fmtDate(p.paidOn)}`

/** What each way of paying leaves behind, for us to match with the bank. */
const REFERENCE: Record<Exclude<PaymentMethod, 'cash'>, { looks: RegExp; ask: Pair }> = {
  upi: { looks: /^\d{12}$/, ask: ['A UPI reference has 12 digits. Look for "UTR" or "UPI transaction ID" in your payment app.', 'UPI रेफ़रेंस में 12 अंक होते हैं। अपने पेमेंट ऐप में "UTR" या "UPI transaction ID" देखें।'] },
  bank: { looks: /^[A-Z0-9]{6,30}$/, ask: ['Enter the reference (UTR) the bank gave for this transfer.', 'इस ट्रांसफ़र पर बैंक से मिला रेफ़रेंस (UTR) लिखें।'] },
  card: { looks: /^[A-Z0-9]{4,30}$/, ask: ['Enter the approval code from the card slip.', 'कार्ड की पर्ची पर छपा अप्रूवल कोड लिखें।'] },
  cheque: { looks: /^(?=.*\d{6})[A-Z0-9]{6,30}$/, ask: ['Enter the six-digit cheque number.', 'छह अंकों का चेक नंबर लिखें।'] },
}
/** References are kept without spaces or dashes, so the same one typed two ways is still the same. */
function cleanReference(method: PaymentMethod, typed: string): string {
  const reference = typed.toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (method !== 'cash' && !REFERENCE[method].looks.test(reference)) throw refuse(...REFERENCE[method].ask)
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
  if (ctx.me.can('payment.record')) {
    const [bank, bankHi] = method === 'cheque' || method === 'card' ? [" If this is another bank's, add the bank's name to it.", ' यह किसी और बैंक का है तो साथ में बैंक का नाम भी लिखें।'] : ['', '']
    throw conflict(`This reference is already on ${rupees(used.amountPaise)} from ${used.unit}, paid ${fmtDate(used.paidOn)}.${bank}`, `यह रेफ़रेंस ${used.unit} के ${rupees(used.amountPaise)} पर पहले से है, जो ${dateHi(fmtDate(used.paidOn))} को दिए गए थे।${bankHi}`)
  }
  if (!ctx.me.unitIds.includes(used.unitId)) throw conflict('This reference has already been used. Check the number, or ask the office.', 'यह नंबर पहले इस्तेमाल हो चुका है। नंबर जांचें, या ऑफिस से पूछें।')
  throw used.status === 'submitted' ? conflict('You have already told us about this payment. We are checking it.', 'यह भुगतान आप पहले ही बता चुके हैं। हम जांच रहे हैं।') : conflict('This payment is already on your account.', 'यह भुगतान आपके खाते में पहले से है।')
}

/** The screens that show this flat's money, and the offices that look after it. */
const tellFlat = (ctx: InSociety, unitId: string) => touch(ctx, ctx.society.orgId, ctx.society.id, ['billing', 'society', 'people'], { unitIds: [unitId], roles: ['accountant', 'helpdesk', 'admin', 'hq'] })
const tellEveryone = (ctx: InSociety) => touch(ctx, ctx.society.orgId, ctx.society.id, ['billing', 'society'], { roles: ['resident', 'accountant', 'helpdesk', 'admin', 'hq'] })
const toFlat = (ctx: InSociety, unitId: string) => ({ orgId: ctx.society.orgId, societyId: ctx.society.id, to: { unitIds: [unitId] }, data: { unitId } })

/** The money is gone again. Its receipt is cancelled, the bills it paid are open again, and interest runs as if it had never come. */
async function takeBack(ctx: InSociety, p: PaymentRow, reason: string, { bounced, chargePaise = 0 }: { bounced: boolean; chargePaise?: Paise }) {
  const { db, society, me, platform } = ctx
  const now = platform.now()
  if (p.status === 'submitted') throw refuse('This payment has not been confirmed yet. Reject it instead.', 'इस भुगतान की अभी पुष्टि नहीं हुई है। इसे नामंज़ूर करें।')
  if (!p.receiptNo) throw refuse('This payment was never accepted, so there is nothing to take back.', 'यह भुगतान कभी मंज़ूर नहीं हुआ था, इसलिए वापस लेने को कुछ नहीं है।')
  await db.transaction(async (tx) => {
    await lockFlats(tx, society.id, [p.unitId])
    const [done] = await tx
      .update(payments)
      .set({ status: 'rejected', decidedBy: me.userId, decidedAt: now, note: [p.note, reason].filter(Boolean).join('. ') })
      .where(and(eq(payments.id, p.id), eq(payments.status, 'confirmed')))
      .returning({ id: payments.id })
    if (!done) throw conflict('This payment has already been taken back.', 'यह भुगतान पहले ही वापस लिया जा चुका है।')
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
  await notify(ctx, { ...toFlat(ctx, p.unitId), kind: 'payment_reversed', params: { amount: p.amountPaise, cheque: bounced, reason }, link: `/resident/bills?payment=${p.id}` })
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
const withRate = (paise: Paise) => sql`jsonb_set(${societies.settings}, '{billing,fixedPaisePerSqft}', to_jsonb(${paise}::int))`
const aRate = z.number().int(say('Enter the rate in whole paise.', 'रेट पूरे पैसों में लिखें।')).min(1, say('Enter the new rate.', 'नया रेट लिखें।')).max(100_00, say('Enter a rate up to ₹100 a square foot.', '₹100 प्रति वर्ग फुट तक का रेट लिखें।'))
const aYearBefore = (day: string) => `${addMonths(day.slice(0, 7), -12)}${day.slice(7)}`
const risePct = (before: Paise, after: Paise) => (before ? Math.round((after / before - 1) * 1000) / 10 : 100)

export const billingRouter = router({
  // ── The flat ───────────────────────────────────────────────────────
  /** What I owe, what I have paid, and how to pay. */
  myBills: allow('bill.own').input(z.object({ unitId: f.id.optional() })).query(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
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
      .select({ paymentId: payments.id, receiptNo: payments.receiptNo, paidOn: payments.paidOn, createdAt: payments.createdAt, method: payments.method, reference: payments.reference, amountPaise: allocations.amountPaise })
      .from(allocations)
      .innerJoin(payments, eq(payments.id, allocations.paymentId))
      .where(eq(allocations.invoiceId, row.id))
      .orderBy(asc(payments.paidOn), asc(payments.createdAt))
    const now = since && (await contacts(db, society.id, [row.unitId])).get(row.unitId)?.name
    const bill = asShown({ ...asSeen(since, row, now), applied }, today, lateMonthlyPct)
    const flat = await findFlat(ctx, row.unitId)

    const until = bill.outstandingPaise > 0 ? today : (applied.at(-1)?.paidOn ?? row.dueOn)
    // A paid bill was worked out at the interest of its time, which may since have been lowered.
    const ways = [lateMonthlyPct, row.lateMonthlyPct ?? lateMonthlyPct].map((pct) => standing({ ...row, applied }, until, pct))
    const worked = ways.find((w) => w.latePaise === bill.latePaise) ?? ways[0]!
    // Without a match the steps can no longer be worked out, only the sum.
    const known = worked.latePaise === bill.latePaise
    const late = known
      ? worked.stretches.map((s) => ({ ...s, basis: `${worked.monthlyPct}% a month on ${rupees(s.onPaise)} for ${plural(s.days, 'day')}` }))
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
      lines: await linesFor(db, row.id, lines, since),
      subtotalPaise,
      gstPaise,
      gstBasis: gstPaise ? `${GST_PCT}% of ${rupees(sumOf(lines, (l) => (l.taxable ? l.amountPaise : 0)))}` : gst === 'above_7500' ? 'None: the month is within ₹7,500' : '',
      /** How the interest came about, stretch by stretch. */
      late,
      /** `toInterestPaise` is the part that went to interest, or null when it can no longer be told. */
      payments: applied.map(({ createdAt, ...p }, i) => ({ ...p, reference: isPaidBefore(since, { ...p, createdAt }) ? '' : p.reference, methodLabel: paymentLabels[p.method], fromAdvance: p.paidOn < row.issuedOn, toInterestPaise: known ? worked.toInterestPaise[i]! : null })),
      cancelled: cancelled ? { reason: String(cancelled.data?.reason ?? ''), on: String(cancelled.data?.on ?? ''), by: cancelled.by } : null,
      upi: payBy(society, bill.outstandingPaise, bill.unit, [bill.number]),
      society: letterhead(society),
    }
  }),

  /** "I have paid." It counts once the office has matched it with the bank. */
  claim: allow('bill.own').input(z.object({ unitId: f.id.optional(), ...paying, paidOn: f.day, photoId: f.id.nullable().default(null) })).mutation(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
    mustBeGrown(me)
    limit(`claim:${me.userId}`, 20, 3600, 'That is a lot of payments in one hour. Please wait a while, or call the office.', 'एक घंटे में बहुत सारे भुगतान हो गए। थोड़ी देर बाद कोशिश करें, या ऑफिस को फ़ोन करें।')
    const now = platform.now()
    if (!input.unitId && me.unitIds.length > 1) throw refuse('Choose which flat this payment is for.', 'चुनें कि यह भुगतान किस फ्लैट का है।')
    const unitId = input.unitId ?? me.unitIds[0]!
    if (!me.unitIds.includes(unitId)) throw notFound('flat')
    if (input.method === 'cash') throw refuse('Cash is recorded at the office when you pay it there. Ask for your receipt.', 'नकद ऑफिस में देने पर वहीं दर्ज होता है। अपनी रसीद मांग लें।')
    checkPastDay(input.paidOn, istDay(now))
    const reference = cleanReference(input.method, input.reference)
    if (input.photoId) {
      const [photo] = await db.select({ id: files.id }).from(files).where(and(eq(files.id, input.photoId), eq(files.ownerId, me.userId), eq(files.kind, 'payment')))
      if (!photo) throw refuse('We could not find that picture. Please add it again.', 'वह फ़ोटो नहीं मिली। दोबारा जोड़ें।')
    }
    const id = newId('pay')
    await db.transaction(async (tx) => {
      await refuseRepeat(tx, ctx, input.method, reference)
      await tx.insert(payments).values({ id, societyId: society.id, unitId, amountPaise: input.amountPaise, method: input.method, reference, status: 'submitted', paidOn: input.paidOn, paidBy: me.name, submittedBy: me.userId, photoId: input.photoId, createdAt: now })
      // They paid what the app asked for. It must still be enough when we get round to checking it.
      await lockFlats(tx, society.id, [unitId])
      await keepLowerInterest(tx, society.id, [unitId])
    })
    const { unit } = await findFlat(ctx, unitId)
    await notify(ctx, { orgId: society.orgId, societyId: society.id, to: { roles: ['accountant', 'admin'] }, kind: 'payment_to_check', params: { amount: input.amountPaise, unit }, link: `/payments?id=${id}`, data: { paymentId: id } })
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
    const later = history.find((c) => c.effectiveOn > today)?.effectiveOn
    const yearAgoPaise = rateOn(history, newest, aYearBefore(today))
    return {
      perSqftPaise: rateOn(history, newest, today),
      /** Nothing has gone out yet, so the rate is still being set up. */
      first: !(await ratesLocked(db, society.id)),
      next: later ? { perSqftPaise: rateOn(history, newest, later), effectiveOn: later, firstBill: fmtMonth(firstMonthFrom(later)) } : null,
      yearAgoPaise,
      capPct: YEARLY_RISE_CAP_PCT,
      /** The highest rate that needs no consent, measured from today. */
      withoutConsentPaise: Math.floor((yearAgoPaise * (100 + YEARLY_RISE_CAP_PCT)) / 100),
      servicePct, capitalPaisePerSqft, commonPowerPaise, waterPaise, gst, gstPct: GST_PCT, lateMonthlyPct, issueDay, dueDays,
      // A slip that was put right for the same day never came into force, so it is no part of the story. The audit trail keeps it.
      history: history
        .filter((c, i) => history[i + 1]?.effectiveOn !== c.effectiveOn)
        .map((c) => {
          const beforePaisePerSqft = rateOn(history, newest, addDays(c.effectiveOn, -1))
          return { ...c, beforePaisePerSqft, risePct: risePct(beforePaisePerSqft, c.afterPaisePerSqft) }
        })
        .toReversed(),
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
          .select({ month: invoices.period, bills: count(), paidBills: sql<number>`(count(*) filter (where ${invoices.status} = 'paid'))::int`, billedPaise: sql<number>`sum(${invoices.totalPaise})::float8` })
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
    const open = (await openBills(db, society.id)).map((b) => ({ ...asShown(b, today, society.settings.billing.lateMonthlyPct), period: b.period, bucket: ageBucket(b.dueOn, today) }))
    const owe = open.filter((b) => b.outstandingPaise > 0)
    const [claims] = await db.select({ count: count(), paise: sql<number>`coalesce(sum(${payments.amountPaise}), 0)::float8`, oldest: min(payments.createdAt) }).from(payments).where(and(eq(payments.societyId, society.id), eq(payments.status, 'submitted')))
    const flatsIn = (list: typeof owe) => new Set(list.map((b) => b.unitId)).size
    const now = billed.get(month)
    return {
      month,
      title: fmtMonth(month),
      /** This month: what was billed for it, how much of that is paid, and all money that came in. Interest is not part of what was billed. */
      bills: now?.bills ?? 0,
      paidBills: now?.paidBills ?? 0,
      billedPaise: now?.billedPaise ?? 0,
      billedPaidPaise: (now?.billedPaise ?? 0) - sumOf(open.filter((b) => b.period === month), unpaidPart),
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
        input.search ? or(flatLike(input.search), ilike(invoices.number, q), ilike(invoices.billedTo, q)) : undefined,
      )
      // Newest first, and each batch in the order of the building.
      const page = await selectBills(db).where(where).orderBy(desc(invoices.issuedOn), asc(invoices.number)).limit(PAGE + 1).offset(input.offset)
      const bills = await withMoney(db, page.slice(0, PAGE))
      const shown = (b: (typeof bills)[number]) => asShown(b, today, society.settings.billing.lateMonthlyPct)
      const [all] = await db
        .select({ count: count(), totalPaise: sql<number>`coalesce(sum(${invoices.totalPaise}) filter (where ${invoices.status} <> 'void'), 0)::float8`, paidPaise: sql<number>`coalesce(sum(${invoices.totalPaise}) filter (where ${invoices.status} = 'paid'), 0)::float8` })
        .from(invoices)
        .innerJoin(units, eq(units.id, invoices.unitId))
        .where(where)
      const partly = await withMoney(db, await selectBills(db).where(and(where, eq(invoices.status, 'part_paid'))))
      return {
        items: bills.map(shown),
        more: page.length > PAGE,
        /** Over everything that matches, not only this page. Cancelled bills are left out of the amount, and interest out of what is paid of it. */
        count: all?.count ?? 0,
        totalPaise: all?.totalPaise ?? 0,
        paidPaise: (all?.paidPaise ?? 0) + sumOf(partly, (b) => b.totalPaise - unpaidPart(shown(b))),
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
        words ? or(flatLike(words), ilike(payments.paidBy, `%${words}%`), ilike(payments.receiptNo, `%${words}%`), ilike(payments.reference, `%${words.replace(/[^a-zA-Z0-9]/g, '') || words}%`)) : undefined,
      )
      // Whoever has waited longest is checked first.
      const order = input.status === 'submitted' ? [asc(payments.createdAt), asc(payments.id)] : [desc(payments.createdAt), desc(payments.id)]
      const page = await selectPayments(db).where(where).orderBy(...order).limit(PAGE + 1).offset(input.offset)
      const items = page.slice(0, PAGE)
      const waiting = items.filter((p) => p.status === 'submitted').map((p) => p.unitId)
      const owed = new Map(waiting.length ? (await flatsOwing(db, society, istDay(platform.now()), waiting)).map((u) => [u.unitId, u.outstandingPaise]) : [])
      const [all] = await db.select({ count: count(), paise: sql<number>`coalesce(sum(${payments.amountPaise}), 0)::float8` }).from(payments).innerJoin(units, eq(units.id, payments.unitId)).where(where)
      return {
        /** `owesPaise` is what the flat owes today, to compare with a claim before confirming it. */
        items: items.map((p) => ({ ...asPayment(p), owesPaise: p.status === 'submitted' ? (owed.get(p.unitId) ?? 0) : null })),
        more: page.length > PAGE,
        count: all?.count ?? 0,
        amountPaise: all?.paise ?? 0,
      }
    }),

  /** Flats that owe something, the longest overdue first. */
  dues: allow('bill.view')
    .input(z.object({ bucket: z.number().int().min(0).max(AGE_BUCKETS.length - 1).optional(), search: z.string().trim().max(60).default('') }))
    .query(async ({ ctx, input }) => {
      const { db, society, platform } = ctx
      const words = input.search.toLowerCase()
      const list = (await flatsOwing(db, society, istDay(platform.now()))).filter((u) => (input.bucket === undefined || u.bucket === input.bucket) && u.unit.toLowerCase().includes(words))
      const page = list.slice(0, 300)
      const ids = page.map((u) => u.unitId)
      const who = await whoOwes(db, society.id, ids)
      const reminded = await lastReminded(db, society.id, ids)
      const checking = await claimed(db, society.id, ids)
      return {
        items: page.map((u) => {
          const { left, ...now } = who(u.unitId)
          /** `left` has moved out with a bill of their own unpaid. */
          return { ...u, bucketLabel: AGE_BUCKETS[u.bucket]!, ...forDesk(ctx, now), left: left && forDesk(ctx, left), checkingPaise: checking.get(u.unitId) ?? 0, remindedAt: reminded.get(u.unitId) ?? null }
        }),
        more: list.length > page.length,
        flats: list.length,
        outstandingPaise: sumOf(list, (u) => u.outstandingPaise),
        overduePaise: sumOf(list, (u) => u.overduePaise),
      }
    }),

  /** One flat's account, for the desk taking a payment. */
  account: allow('bill.view', 'payment.record').input(z.object({ unitId: f.id })).query(({ ctx, input }) => accountOf(ctx, input.unitId)),

  preview: allow('bill.manage').input(z.object({ month: monthInput })).query(async ({ ctx, input }) => {
    const today = istDay(ctx.platform.now())
    checkMonth(input.month, today)
    const plan = await previewMonth(ctx.db, ctx.society, input.month, today)
    return { ...plan, blocked: plan.blocked && ctx.t(...plan.blocked) }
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

  /** Bills are never edited. A wrong one is cancelled, its money goes back to the flat, and the month can be billed again, without what was called off since. */
  voidInvoice: allow('bill.manage').input(z.object({ invoiceId: f.id, reason: f.need('the reason', 'कारण लिखें।', 200) })).mutation(async ({ ctx, input }) => {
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
      if (!done) throw conflict('This bill is already cancelled.', 'यह बिल पहले ही रद्द हो चुका है।')
      const back = await tx.delete(allocations).where(eq(allocations.invoiceId, bill.id)).returning({ amountPaise: allocations.amountPaise })
      const off = await freeCharges(tx, bill.id, me.userId, now)
      await settle(tx, society, now, [bill.unitId])
      const words = off.map((c) => `. ${c.label} (${rupees(c.amountPaise)}) was called off, so it will not be billed again`).join('')
      await audit(tx, me, 'bill.void', 'invoice', bill.id, `${me.name} cancelled bill ${bill.number} of ${rupees(bill.totalPaise)} for ${bill.unit}: ${input.reason}${words}`, { reason: input.reason, on: istDay(now) })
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
        if (twin) throw conflict(`You have just recorded ${rupees(input.amountPaise)} in cash from ${unit}. If they paid twice, wait half a minute and record it again.`, `आपने अभी ${unit} के ${rupees(input.amountPaise)} नकद दर्ज किए हैं। उन्होंने दो बार दिए हैं तो आधा मिनट रुककर फिर दर्ज करें।`)
      }
      const [receiptNo] = await takeNumbers(tx, society, 'receipt', today)
      // In an empty flat it is the last family that still pays.
      const { billedTo, left } = (await whoOwes(tx, society.id, [unitId]))(unitId)
      await tx.insert(payments).values({ id, societyId: society.id, unitId, amountPaise: input.amountPaise, method: input.method, reference, status: 'confirmed', receiptNo: receiptNo!, paidOn, paidBy: billedTo ?? left?.name ?? '', decidedBy: me.userId, decidedAt: now, note: input.note, createdAt: now })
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
    if (input.decision === 'reject' && !input.reason) throw refuse('Say what is wrong, so the resident can put it right.', 'लिखें कि क्या गलत है, ताकि निवासी उसे ठीक कर सकें।')
    const receiptNo = await db.transaction(async (tx) => {
      await lockFlats(tx, society.id, [p.unitId])
      const ok = input.decision === 'confirm'
      const [receipt] = ok ? await takeNumbers(tx, society, 'receipt', istDay(now)) : []
      const [done] = await tx
        .update(payments)
        .set({ status: ok ? 'confirmed' : 'rejected', receiptNo: receipt ?? null, decidedBy: me.userId, decidedAt: now, note: input.reason })
        .where(and(eq(payments.id, p.id), eq(payments.status, 'submitted')))
        .returning({ claimedBy: payments.submittedBy })
      if (!done) throw p.decidedBy ? conflict(`${p.decidedBy} has already checked this payment.`, `${p.decidedBy} ने यह भुगतान पहले ही जांच लिया है।`) : conflict('Someone else has just checked this payment.', 'किसी और ने अभी यह भुगतान जांच लिया है।')
      if (ok) await settle(tx, society, now, [p.unitId])
      await audit(tx, me, ok ? 'payment.confirm' : 'payment.reject', 'payment', p.id, ok ? `${me.name} confirmed ${inWords(p)}, receipt ${receipt}${done.claimedBy === me.userId ? ', which they had claimed themselves' : ''}` : `${me.name} did not accept ${inWords(p)}: ${input.reason}`)
      return receipt ?? null
    })
    if (receiptNo) await notify(ctx, { ...toFlat(ctx, p.unitId), kind: 'payment_confirmed', params: { amount: p.amountPaise, receipt: receiptNo }, link: `/resident/bills?payment=${p.id}`, topic: 'bills' })
    else await notify(ctx, { ...toFlat(ctx, p.unitId), kind: 'payment_rejected', params: { amount: p.amountPaise, reason: input.reason }, link: `/resident/bills?payment=${p.id}` })
    tellFlat(ctx, p.unitId)
    return { status: receiptNo ? ('confirmed' as const) : ('rejected' as const), receipt: receiptNo ? await receiptOf(ctx, p.id) : null }
  }),

  /** A cheque came back from the bank. */
  bounce: allow('bill.manage').input(z.object({ paymentId: f.id, reason: f.need('what the bank said', 'लिखें कि बैंक ने क्या कहा।', 160), chargePaise: f.money.optional() })).mutation(async ({ ctx, input }) => {
    const p = await findPayment(ctx, input.paymentId)
    if (p.method !== 'cheque') throw refuse('Only a cheque can come back. To undo another payment, cancel its receipt.', 'सिर्फ़ चेक वापस आ सकता है। किसी और भुगतान को हटाना हो तो उसकी रसीद रद्द करें।')
    return takeBack(ctx, p, input.reason, { bounced: true, chargePaise: input.chargePaise })
  }),
  /** A payment that was recorded by mistake: the wrong flat, the wrong amount. */
  cancelPayment: allow('bill.manage').input(z.object({ paymentId: f.id, reason: f.need('the reason', 'कारण लिखें।', 160) })).mutation(async ({ ctx, input }) => {
    return takeBack(ctx, await findPayment(ctx, input.paymentId), input.reason, { bounced: false })
  }),

  /** Reminds the flats named, or every flat that is overdue. Nobody hears twice in a day, or while we are still checking what they paid. */
  remind: allow('bill.manage').input(z.object({ unitIds: z.array(f.id).min(1, say('Choose a flat.', 'फ्लैट चुनें।')).max(500).optional() })).mutation(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
    const now = platform.now()
    const today = istDay(now)
    // Who has heard today is read from the inbox, which is only full at the end. So one person sends at a time.
    const sending = `remind:${society.id}`
    const [mine] = await db.insert(appState).values({ key: sending, value: me.userId, updatedAt: now }).onConflictDoUpdate({ target: appState.key, set: { value: me.userId, updatedAt: now }, setWhere: lt(appState.updatedAt, new Date(now.getTime() - 2 * MINUTE)) }).returning({ key: appState.key })
    if (!mine) throw conflict('Reminders are going out right now. Please look again in a moment.', 'याद दिलाने के संदेश अभी जा रहे हैं। थोड़ी देर में फिर देखें।')
    try {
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
    } finally {
      await db.delete(appState).where(eq(appState.key, sending))
    }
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
    .input(z.object({ unitId: f.id, label: f.need('what it is for', 'लिखें कि यह किस लिए है।', 80), amountPaise: f.money, source: z.enum(['fine', 'other']).default('other'), taxable: z.boolean().optional() }))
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
  waiveCharge: allow('bill.manage').input(z.object({ chargeId: f.id, reason: f.need('the reason', 'कारण लिखें।', 160) })).mutation(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
    const [c] = await db
      .select({ unitId: charges.unitId, unit: units.label, label: charges.label, amountPaise: charges.amountPaise, waivedAt: charges.waivedAt, number: invoices.number })
      .from(charges)
      .innerJoin(units, eq(units.id, charges.unitId))
      .leftJoin(invoices, eq(invoices.id, charges.invoiceId))
      .where(and(eq(charges.id, input.chargeId), eq(charges.societyId, society.id)))
    if (!c) throw notFound('charge')
    if (c.number) throw refuse(`This is already on bill ${c.number}. Cancel that bill first, then let this go.`, `यह बिल ${c.number} में जुड़ चुका है। पहले वह बिल रद्द करें, फिर इसे माफ़ करें।`)
    await db.transaction(async (tx) => {
      const [done] = await tx.update(charges).set({ waivedAt: platform.now(), waivedBy: me.userId }).where(and(eq(charges.id, input.chargeId), isNull(charges.invoiceId), isNull(charges.waivedAt))).returning({ id: charges.id })
      if (!done) throw c.waivedAt ? conflict('This has already been let go.', 'यह पहले ही माफ़ हो चुका है।') : conflict('This has just gone onto a bill. Please look again.', 'यह अभी एक बिल में जुड़ गया है। कृपया फिर से देखें।')
      await audit(tx, me, 'charge.waive', 'charge', input.chargeId, `${me.name} let go ${rupees(c.amountPaise)} from ${c.unit} (${c.label}): ${input.reason}`)
    })
    tellFlat(ctx, c.unitId)
    return { ok: true }
  }),

  /** The upkeep rate that the first bills go out at. Nobody has been charged anything yet, so there is nothing to compare it with and nobody to tell. */
  setFirstRate: allow('bill.manage').input(z.object({ perSqftPaise: aRate })).mutation(async ({ ctx, input: { perSqftPaise } }) => {
    await ctx.db.transaction(async (tx) => {
      // The same lock as issuing bills: the first month goes out wholly at this rate, or has gone out already.
      const society = await lockSociety(tx, ctx.society.id)
      if (await ratesLocked(tx, society.id)) throw conflict('Bills have gone out at this rate by now. To change it from a later month, give the reason.', 'इस रेट पर बिल जा चुके हैं। आगे के महीने से बदलने के लिए कारण लिखें।')
      const before = society.settings.billing.fixedPaisePerSqft
      if (perSqftPaise === before) return
      await tx.update(societies).set({ settings: withRate(perSqftPaise) }).where(eq(societies.id, society.id))
      await audit(tx, ctx.me, 'rates.first', 'society', society.id, `${ctx.me.name} set the upkeep rate for the first bills to ${rupees(perSqftPaise, { always2: true })} a sq ft`, { before, after: perSqftPaise })
    })
    tellEveryone(ctx)
    return { perSqftPaise }
  }),

  /** A new upkeep rate, on the record. A rise above the yearly cap needs the committee's consent in writing. */
  changeRates: allow('bill.manage')
    .input(z.object({ perSqftPaise: aRate, effectiveOn: f.day, reason: f.need('the reason', 'कारण लिखें।', 300), consentNote: f.line(500).default('') }))
    .mutation(async ({ ctx, input }) => {
      const { db, me, platform } = ctx
      const now = platform.now()
      const today = istDay(now)
      const { perSqftPaise: after, effectiveOn } = input
      if (effectiveOn < `${today.slice(0, 7)}-01`) throw refuse('Choose a date from this month on. Bills that have gone out do not change.', 'इसी महीने की या आगे की तारीख चुनें। जो बिल जा चुके हैं वे नहीं बदलते।')
      if (daysBetween(today, effectiveOn) > 366) throw refuse('Choose a date within a year.', 'एक साल के अंदर की तारीख चुनें।')
      const month = firstMonthFrom(effectiveOn)
      const change = await db.transaction(async (tx) => {
        // The same lock as issuing bills, so a month is billed either wholly before a change or wholly after it.
        const society = await lockSociety(tx, ctx.society.id)
        const newest = society.settings.billing.fixedPaisePerSqft
        const history = await rateHistory(tx, society.id)
        const last = history.at(-1)
        if (last && effectiveOn < last.effectiveOn) throw refuse(`A change from ${fmtDate(last.effectiveOn)} is already agreed. Choose that day or a later one.`, `${dateHi(fmtDate(last.effectiveOn))} से बदलाव पहले ही तय है। वही दिन या उसके बाद का दिन चुनें।`)
        if (after === newest) throw refuse(`The rate is already ${rupees(newest)} a sq ft.`, `रेट पहले से ${rupees(newest)} प्रति वर्ग फुट है।`)
        const [sent] = await tx.select({ month: max(invoices.period) }).from(invoices).where(and(eq(invoices.societyId, society.id), ne(invoices.status, 'void'), gte(invoices.period, month), lt(invoices.period, 'a')))
        if (sent?.month) {
          const free = fmtDate(`${addMonths(sent.month, 1)}-01`)
          throw refuse(`Bills for ${fmtMonth(sent.month)} have already gone out at the old rate. Choose ${free} or later.`, `${dateHi(fmtMonth(sent.month))} के बिल पुराने रेट पर जा चुके हैं। ${dateHi(free)} या उसके बाद की तारीख चुनें।`)
        }
        const yearAgo = rateOn(history, newest, aYearBefore(effectiveOn))
        const rise = risePct(yearAgo, after)
        if (after * 100 > yearAgo * (100 + YEARLY_RISE_CAP_PCT) && !input.consentNote)
          throw refuse(
            `This is ${rise}% above the ${rupees(yearAgo, { always2: true })} charged a year earlier. A rise above ${YEARLY_RISE_CAP_PCT}% needs the committee's consent. Write down when and how they agreed.`,
            `यह एक साल पहले के ${rupees(yearAgo, { always2: true })} से ${rise}% ज़्यादा है। ${YEARLY_RISE_CAP_PCT}% से ज़्यादा बढ़ाने के लिए कमेटी की सहमति चाहिए। लिखें कि वे कब और कैसे माने।`,
          )
        await tx.insert(rateChanges).values({ id: newId('rat'), societyId: society.id, effectiveOn, beforePaisePerSqft: newest, afterPaisePerSqft: after, reason: input.reason, consentNote: input.consentNote, createdBy: me.userId, createdAt: now })
        await tx.update(societies).set({ settings: withRate(after) }).where(eq(societies.id, society.id))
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
      for (const society of await liveSocieties(s)) await s.db.transaction((tx) => settleLate(tx, society, s.platform.now(), { overnight: true }))
    },
  },
]
