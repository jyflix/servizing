import { alias, type AnyPgColumn } from 'drizzle-orm/pg-core'
import { and, asc, count, desc, eq, gte, ilike, inArray, isNull, like, lte, or, sql, type SQL } from 'drizzle-orm'
import { z } from 'zod'
import { expenseLabels } from '@shared/billing'
import * as f from '@shared/forms'
import { newId } from '@shared/ids'
import { rupees, type Paise } from '@shared/money'
import { addMonths, daysInMonth, fmtMonth, istDay } from '@shared/time'
import { audit } from '../core/audit'
import { notify, touch } from '../core/notify'
import { allow, conflict, notFound, refuse, router, type InSociety } from '../core/trpc'
import { schema, type Db } from '../db/client'
import { checkPastDay, sumOf } from './billing.books'
import { monthInput } from './billing.monthly'

const { expenses, files, memberships, payments, units, users, vendors } = schema
const decider = alias(users, 'decider')
const PAGE = 60

type Expense = typeof expenses.$inferSelect
/** Money the society has agreed to spend. Waiting and refused requests are not spending. */
const SPENT: Expense['status'][] = ['approved', 'paid']

const selectExpenses = (db: Db) =>
  db
    .select({
      id: expenses.id, category: expenses.category, title: expenses.title, vendorId: expenses.vendorId, vendor: vendors.name, amountPaise: expenses.amountPaise, on: expenses.on, status: expenses.status,
      billFileId: expenses.billFileId, note: expenses.note, createdBy: expenses.createdBy, by: users.name, decidedById: expenses.decidedBy, decidedBy: decider.name, decidedAt: expenses.decidedAt, createdAt: expenses.createdAt,
    })
    .from(expenses)
    .innerJoin(users, eq(users.id, expenses.createdBy))
    .leftJoin(vendors, eq(vendors.id, expenses.vendorId))
    .leftJoin(decider, eq(decider.id, expenses.decidedBy))

async function findExpense(ctx: InSociety, id: string) {
  const [e] = await selectExpenses(ctx.db).where(and(eq(expenses.id, id), eq(expenses.societyId, ctx.society.id)))
  if (!e) throw notFound('expense')
  return e
}

/** Residents only ever see totals by category, so only a decision that changes those reaches them. */
/** The committee looks over the society's money, and any of them may say yes to a bill. */
const committeeOf = async (ctx: InSociety) =>
  (await ctx.db.select({ userId: memberships.userId }).from(memberships).where(and(eq(memberships.societyId, ctx.society.id), eq(memberships.status, 'active'), eq(memberships.committee, true)))).map((m) => m.userId)
const tell = async (ctx: InSociety, residentsToo = false) =>
  touch(ctx, ctx.society.orgId, ctx.society.id, ['expenses'], { roles: ['accountant', 'supervisor', 'admin', 'hq', ...(residentsToo ? (['resident'] as const) : [])], userIds: await committeeOf(ctx) })
const addNote = (note: string, more: string) => [note, more].filter(Boolean).join('. ')

const sumWhen = (amount: AnyPgColumn, when: SQL) => sql<number>`coalesce(sum(${amount}) filter (where ${when}), 0)::float8`
const oneDecimal = (n: number) => Math.round(n * 10) / 10
const changePct = (before: Paise, after: Paise) => (before ? oneDecimal((after / before - 1) * 100) : null)

/** Three months of the financial year, and the same stretch of the three before, so half a quarter is never held against a whole one. */
export function quarters(today: string, back: number) {
  const month = today.slice(0, 7)
  const start = addMonths(month, -((Number(month.slice(5)) - 1) % 3) - 3 * back)
  const lastDay = (m: string) => `${m}-${daysInMonth(m)}`
  const label = (m: string) => `${fmtMonth(m).split(' ')[0]} to ${fmtMonth(addMonths(m, 2))}`
  const before = addMonths(start, -3)
  const end = lastDay(addMonths(start, 2))
  if (back || today === end) return { now: { label: label(start), from: `${start}-01`, to: end, running: false }, last: { label: label(before), from: `${before}-01`, to: lastDay(addMonths(before, 2)) } }
  // The end of a month answers to the end of the other month, because salaries and bills are booked then.
  const then = addMonths(month, -3)
  const to = today === lastDay(month) || Number(today.slice(8)) > daysInMonth(then) ? lastDay(then) : `${then}${today.slice(7)}`
  return { now: { label: label(start), from: `${start}-01`, to: today, running: true }, last: { label: label(before), from: `${before}-01`, to } }
}

export const expensesRouter = router({
  /** Spending, newest first. People who may only add see what they added themselves, and what became of it. */
  list: allow('expense.view', 'expense.create')
    .input(z.object({ status: z.enum(expenses.status.enumValues).optional(), category: z.enum(expenses.category.enumValues).optional(), month: monthInput.optional(), search: z.string().trim().max(60).default(''), offset: z.number().int().min(0).default(0) }))
    .query(async ({ ctx, input }) => {
      const { db, society, me } = ctx
      const q = `%${input.search.replace(/[%_\\]/g, '')}%`
      const chosen = and(
        eq(expenses.societyId, society.id),
        me.can('expense.view') ? undefined : eq(expenses.createdBy, me.userId),
        input.category ? eq(expenses.category, input.category) : undefined,
        input.month ? like(expenses.on, `${input.month}-%`) : undefined,
        input.search ? or(ilike(expenses.title, q), ilike(vendors.name, q)) : undefined,
      )
      const page = await selectExpenses(db)
        .where(and(chosen, input.status ? eq(expenses.status, input.status) : undefined))
        .orderBy(desc(expenses.on), desc(expenses.createdAt), desc(expenses.id))
        .limit(PAGE + 1)
        .offset(input.offset)
      const counts = await db
        .select({ status: expenses.status, count: count(), amountPaise: sql<number>`sum(${expenses.amountPaise})::float8` })
        .from(expenses)
        .leftJoin(vendors, eq(vendors.id, expenses.vendorId))
        .where(chosen)
        .groupBy(expenses.status)
      const total = (status: Expense['status']) => ({ count: counts.find((c) => c.status === status)?.count ?? 0, amountPaise: counts.find((c) => c.status === status)?.amountPaise ?? 0 })
      return {
        items: page.slice(0, PAGE).map(({ createdBy, decidedById, ...e }) => ({
          ...e,
          categoryLabel: expenseLabels[e.category],
          mine: createdBy === me.userId,
          /** Approved by the person who asked for it. Allowed, but never quietly. */
          ownApproval: createdBy === decidedById && SPENT.includes(e.status),
        })),
        more: page.length > PAGE,
        /** For the tabs: everything that matches, by status. */
        totals: { pending: total('pending'), approved: total('approved'), paid: total('paid'), rejected: total('rejected') },
      }
    }),

  /** Vendors to choose from when adding an expense. Past ones stay on the expenses they already have. */
  vendors: allow('expense.view', 'expense.create').query(({ ctx }) =>
    ctx.db.select({ id: vendors.id, name: vendors.name, service: vendors.service }).from(vendors).where(and(eq(vendors.societyId, ctx.society.id), isNull(vendors.archivedAt))).orderBy(asc(vendors.name)).limit(500),
  ),

  add: allow('expense.create')
    .input(z.object({ category: z.enum(expenses.category.enumValues), title: f.need('what it was for', 'लिखें कि यह किस लिए था।'), vendorId: f.id.optional(), amountPaise: f.money, on: f.day, billFileId: f.id.optional(), note: f.line(300).default('') }))
    .mutation(async ({ ctx, input }) => {
      const { db, society, me, platform } = ctx
      const now = platform.now()
      checkPastDay(input.on, istDay(now))
      if (input.vendorId) {
        const [vendor] = await db.select({ id: vendors.id }).from(vendors).where(and(eq(vendors.id, input.vendorId), eq(vendors.societyId, society.id)))
        if (!vendor) throw notFound('vendor')
      }
      if (input.billFileId) {
        const [file] = await db.select({ id: files.id }).from(files).where(and(eq(files.id, input.billFileId), eq(files.societyId, society.id), eq(files.kind, 'bill')))
        if (!file) throw notFound('bill photo')
      }
      const id = newId('exp')
      await db.transaction(async (tx) => {
        await tx.insert(expenses).values({ ...input, id, societyId: society.id, createdBy: me.userId, createdAt: now })
        await audit(tx, me, 'expense.add', 'expense', id, `${me.name} added ${rupees(input.amountPaise)} for ${input.title} (${expenseLabels[input.category]})`)
      })
      // Both the admin and the committee may say yes, so both hear that something waits.
      await notify(ctx, { orgId: society.orgId, societyId: society.id, to: { roles: ['admin'], residentIds: await committeeOf(ctx), except: me.userId }, kind: 'expense_waiting', params: { title: input.title, amount: input.amountPaise }, link: `/expenses?id=${id}`, data: { expenseId: id } })
      await tell(ctx)
      return { id }
    }),

  decide: allow('expense.approve').input(z.object({ expenseId: f.id, decision: z.enum(['approve', 'reject']), reason: f.line(200).default('') })).mutation(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
    const e = await findExpense(ctx, input.expenseId)
    const ok = input.decision === 'approve'
    if (!ok && !input.reason) throw refuse('Say why, so they can put it right.', 'कारण लिखें, ताकि वे इसे ठीक कर सकें।')
    const what = `${rupees(e.amountPaise)} for ${e.title}`
    await db.transaction(async (tx) => {
      const [done] = await tx
        .update(expenses)
        .set({ status: ok ? 'approved' : 'rejected', decidedBy: me.userId, decidedAt: platform.now(), note: ok ? e.note : addNote(e.note, `Not approved: ${input.reason}`) })
        .where(and(eq(expenses.id, e.id), eq(expenses.status, 'pending')))
        .returning({ id: expenses.id })
      if (!done) throw e.decidedBy ? conflict(`${e.decidedBy} has already decided this.`, `${e.decidedBy} ने इसका जवाब पहले ही दे दिया है।`) : conflict('Someone else has just decided this.', 'किसी और ने अभी इसका जवाब दे दिया है।')
      if (ok) await audit(tx, me, 'expense.approve', 'expense', e.id, `${me.name} approved ${what}${e.createdBy === me.userId ? ', which they had added themselves' : ''}`)
      else await audit(tx, me, 'expense.reject', 'expense', e.id, `${me.name} did not approve ${what}: ${input.reason}`)
    })
    await notify(ctx, { orgId: society.orgId, societyId: society.id, to: { staffIds: [e.createdBy], except: me.userId }, kind: 'expense_decided', params: { title: e.title, amount: e.amountPaise, ok, reason: input.reason }, link: `/expenses?id=${e.id}`, data: { expenseId: e.id } })
    await tell(ctx, ok)
    return { status: ok ? ('approved' as const) : ('rejected' as const) }
  }),

  /** The vendor has been paid. `note` is for the cheque number or bank reference. */
  markPaid: allow('bill.manage').input(z.object({ expenseId: f.id, note: f.line(120).default('') })).mutation(async ({ ctx, input }) => {
    const { db, me } = ctx
    const e = await findExpense(ctx, input.expenseId)
    if (e.status === 'pending') throw refuse('This has not been approved yet.', 'यह अभी मंज़ूर नहीं हुआ है।')
    if (e.status === 'rejected') throw refuse('This was not approved, so it cannot be paid.', 'यह मंज़ूर नहीं हुआ था, इसलिए इसका भुगतान नहीं हो सकता।')
    await db.transaction(async (tx) => {
      const [done] = await tx.update(expenses).set({ status: 'paid', note: addNote(e.note, input.note) }).where(and(eq(expenses.id, e.id), eq(expenses.status, 'approved'))).returning({ id: expenses.id })
      if (!done) throw conflict('This is already marked as paid.', 'इसका भुगतान पहले ही दर्ज है।')
      await audit(tx, me, 'expense.paid', 'expense', e.id, `${me.name} paid ${rupees(e.amountPaise)} for ${e.title}${e.vendor ? ` to ${e.vendor}` : ''}${input.note ? ` (${input.note})` : ''}`)
    })
    await tell(ctx)
    return { status: 'paid' as const }
  }),

  /** Spending by category and month beside what was collected, for the office. */
  summary: allow('expense.view').input(z.object({ to: monthInput.optional(), months: z.number().int().min(1).max(24).default(12) })).query(async ({ ctx, input }) => {
    const { db, society, platform } = ctx
    const to = input.to ?? istDay(platform.now()).slice(0, 7)
    const months = Array.from({ length: input.months }, (_, i) => addMonths(to, i - input.months + 1))
    const [from, until] = [`${months[0]}-01`, `${to}-31`]
    const spentIn = sql<string>`substr(${expenses.on}, 1, 7)`
    const spent = await db
      .select({ month: spentIn, category: expenses.category, paise: sql<number>`sum(${expenses.amountPaise})::float8` })
      .from(expenses)
      .where(and(eq(expenses.societyId, society.id), inArray(expenses.status, SPENT), gte(expenses.on, from), lte(expenses.on, until)))
      .groupBy(spentIn, expenses.category)
    const paidIn = sql<string>`substr(${payments.paidOn}, 1, 7)`
    const collected = await db
      .select({ month: paidIn, paise: sql<number>`sum(${payments.amountPaise})::float8` })
      .from(payments)
      .where(and(eq(payments.societyId, society.id), eq(payments.status, 'confirmed'), gte(payments.paidOn, from), lte(payments.paidOn, until)))
      .groupBy(paidIn)
    const [open] = await db
      .select({
        waiting: sql<number>`(count(*) filter (where ${expenses.status} = 'pending'))::int`, waitingPaise: sumWhen(expenses.amountPaise, eq(expenses.status, 'pending')),
        unpaid: sql<number>`(count(*) filter (where ${expenses.status} = 'approved'))::int`, unpaidPaise: sumWhen(expenses.amountPaise, eq(expenses.status, 'approved')),
      })
      .from(expenses)
      .where(and(eq(expenses.societyId, society.id), inArray(expenses.status, ['pending', 'approved'])))
    const spentPaise = sumOf(spent, (s) => s.paise)
    const categories = expenses.category.enumValues
      .map((category) => {
        const mine = spent.filter((s) => s.category === category)
        const totalPaise = sumOf(mine, (s) => s.paise)
        return { category, label: expenseLabels[category], totalPaise, sharePct: spentPaise ? oneDecimal((totalPaise / spentPaise) * 100) : 0, byMonth: months.map((m) => mine.find((s) => s.month === m)?.paise ?? 0) }
      })
      .filter((c) => c.totalPaise > 0)
      .sort((a, b) => b.totalPaise - a.totalPaise)
    return {
      months: months.map((m) => ({ month: m, label: fmtMonth(m, false), spentPaise: sumOf(spent.filter((s) => s.month === m), (s) => s.paise), collectedPaise: collected.find((c) => c.month === m)?.paise ?? 0 })),
      /** Biggest first. `byMonth` lines up with `months`. */
      categories,
      spentPaise,
      collectedPaise: sumOf(collected, (c) => c.paise),
      /** Whatever the month: requests still to decide, and approved bills still to pay. */
      waiting: { count: open?.waiting ?? 0, amountPaise: open?.waitingPaise ?? 0 },
      unpaid: { count: open?.unpaid ?? 0, amountPaise: open?.unpaidPaise ?? 0 },
    }
  }),

  /** Where the society's money goes, for everyone who pays into it. Totals only: no vendors, no bills, no titles. */
  whereItGoes: allow('bill.own', 'expense.view').input(z.object({ back: z.number().int().min(0).max(7).default(0) })).query(async ({ ctx, input }) => {
    const { db, society, platform } = ctx
    const { now, last } = quarters(istDay(platform.now()), input.back)
    const [size] = await db.select({ flats: count(), areaSqft: sql<number>`coalesce(sum(${units.areaSqft}), 0)::float8` }).from(units).where(eq(units.societyId, society.id))
    const areaSqft = size?.areaSqft ?? 0
    const spent = await db
      .select({ category: expenses.category, amountPaise: sumWhen(expenses.amountPaise, gte(expenses.on, now.from)), lastPaise: sumWhen(expenses.amountPaise, lte(expenses.on, last.to)) })
      .from(expenses)
      .where(and(eq(expenses.societyId, society.id), inArray(expenses.status, SPENT), gte(expenses.on, last.from), lte(expenses.on, now.to)))
      .groupBy(expenses.category)
    const [collected] = await db
      .select({ amountPaise: sumWhen(payments.amountPaise, gte(payments.paidOn, now.from)), lastPaise: sumWhen(payments.amountPaise, lte(payments.paidOn, last.to)) })
      .from(payments)
      .where(and(eq(payments.societyId, society.id), eq(payments.status, 'confirmed'), gte(payments.paidOn, last.from), lte(payments.paidOn, now.to)))
    const spentPaise = sumOf(spent, (s) => s.amountPaise)
    const lastSpentPaise = sumOf(spent, (s) => s.lastPaise)
    const perSqft = (paise: Paise) => (areaSqft ? oneDecimal(paise / areaSqft) : 0)
    return {
      /** `running` when the quarter is not over; `last` is then the same stretch of the quarter before. */
      quarter: now,
      last,
      flats: size?.flats ?? 0,
      areaSqft,
      collectedPaise: collected?.amountPaise ?? 0,
      lastCollectedPaise: collected?.lastPaise ?? 0,
      spentPaise,
      lastSpentPaise,
      perSqftPaise: perSqft(spentPaise),
      changePct: changePct(lastSpentPaise, spentPaise),
      categories: spent
        .filter((s) => s.amountPaise || s.lastPaise)
        .map((s) => ({
          category: s.category,
          label: expenseLabels[s.category],
          amountPaise: s.amountPaise,
          /** Paise for each square foot in the society, over the whole stretch. */
          perSqftPaise: perSqft(s.amountPaise),
          sharePct: spentPaise ? oneDecimal((s.amountPaise / spentPaise) * 100) : 0,
          lastPaise: s.lastPaise,
          lastPerSqftPaise: perSqft(s.lastPaise),
          /** Null when nothing was spent on it before. */
          changePct: changePct(s.lastPaise, s.amountPaise),
        }))
        .sort((a, b) => b.amountPaise - a.amountPaise),
    }
  }),
})
