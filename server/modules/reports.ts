import { alias, type AnyPgColumn } from 'drizzle-orm/pg-core'
import { and, asc, eq, gte, inArray, isNotNull, lt, lte, ne, not, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import { expenseLabels, paymentLabels } from '@shared/billing'
import { categoryOf, subOf } from '@shared/catalog'
import * as f from '@shared/forms'
import { share } from '@shared/money'
import type { Permission } from '@shared/roles'
import { say } from '@shared/say'
import { addDays, DAY, daysBetween, endOfDay, hhmmOf, istDay, istMinutes, startOfDay } from '@shared/time'
import { OPEN_STATUSES, statusShort } from '@shared/tickets'
import { audit } from '../core/audit'
import { allow, notAllowed, router, type InSociety } from '../core/trpc'
import { schema } from '../db/client'
import { asShown, withMoney } from './billing.books'
import { countIf, deadline, flatAnswered, inOneVisit, instant, inTime, overridden, rang, realDay, shortDay, visitor } from './society'
import { waitedMs } from './tickets.view'

const { tickets, ticketEvents, memberships, users, units, visits, helperLogs, invoices, payments, expenses, vendors } = schema
const assignee = alias(users, 'assignee')
const decider = alias(users, 'decider')
const guard = alias(users, 'guard')

const MOST_DAYS = 366
/** Two days, first and last, both counted. */
const period = z
  .object({ from: realDay, to: realDay })
  .refine((p) => p.from <= p.to, say('The first day has to come before the last.', 'पहला दिन आखिरी दिन से पहले का होना चाहिए।'))
  .refine((p) => daysBetween(p.from, p.to) < MOST_DAYS, say('Choose a year at most.', 'एक साल तक ही चुन सकते हैं।'))
type Period = z.output<typeof period>
/** From the first moment of the first day to the last moment of the last, in India. */
const span = (p: Period) => ({ from: startOfDay(p.from), to: endOfDay(p.to) })
const daysOf = (p: Period) => Array.from({ length: daysBetween(p.from, p.to) + 1 }, (_, i) => addDays(p.from, i))

const rows = sql<number>`count(*)`.mapWith(Number)
const indianDay = (at: AnyPgColumn) => sql<string>`(${at} at time zone 'Asia/Kolkata')::date::text`
const indianHour = (at: AnyPgColumn) => sql<number>`extract(hour from ${at} at time zone 'Asia/Kolkata')::int`

// ── Complaints ───────────────────────────────────────────────────────
/** Nobody is judged by an average of fewer than five ratings. */
const FAIR = 5

/** What is counted alike for the whole society, for each kind of complaint and for each person. */
function deskCounts({ from, to }: { from: Date; to: Date }, now: Date) {
  const raised = and(gte(tickets.createdAt, from), lt(tickets.createdAt, to))
  const fixed = and(inArray(tickets.status, ['resolved', 'closed']), gte(tickets.resolvedAt, from), lt(tickets.resolvedAt, to))
  const closed = and(eq(tickets.status, 'closed'), gte(tickets.closedAt, from), lt(tickets.closedAt, to))
  // A deadline is missed in the period it falls in, whether the complaint was fixed after it or is open still. On hold, the clock stands still.
  const missed = and(
    ne(tickets.status, 'cancelled'),
    sql`${deadline} >= ${instant(from)}`,
    sql`${deadline} < ${instant(to < now ? to : now)}`,
    sql`(${tickets.resolvedAt} is null or ${tickets.resolvedAt} > ${deadline})`,
    sql`(${tickets.heldAt} is null or ${tickets.heldAt} > ${deadline})`,
  )
  return {
    raised,
    fixed,
    any: or(raised, fixed, closed, missed),
    /** How complaints came and went. */
    flow: { raised: countIf(raised), stillOpen: countIf(and(raised, inArray(tickets.status, [...OPEN_STATUSES]))), closed: countIf(closed), late: countIf(missed) },
    /** How the ones fixed in this period were fixed. */
    work: {
      fixed: countIf(fixed),
      onTime: countIf(and(fixed, inTime)),
      firstVisit: countIf(and(fixed, inOneVisit)),
      // From raised to fixed, without the time it stood on hold.
      medianMs: sql<number | null>`percentile_cont(0.5) within group (order by (extract(epoch from (${tickets.resolvedAt} - ${tickets.createdAt})) * 1000 - ${waitedMs})::float8) filter (where ${fixed})`.mapWith(Number),
      ratings: countIf(and(fixed, isNotNull(tickets.rating))),
      stars: sql<number>`coalesce(sum(${tickets.rating}) filter (where ${fixed}), 0)`.mapWith(Number),
    },
    starsGiven: (n: number) => countIf(and(fixed, eq(tickets.rating, n))),
  }
}
type Work = Record<'fixed' | 'onTime' | 'firstVisit' | 'ratings' | 'stars', number> & { medianMs: number | null }
const howWell = (w: Work) => ({
  fixed: w.fixed, onTimePct: share(w.onTime, w.fixed), firstVisitPct: share(w.firstVisit, w.fixed), medianMs: w.medianMs === null ? null : Math.round(w.medianMs),
  ratings: w.ratings, rating: w.ratings >= FAIR ? Math.round((w.stars / w.ratings) * 10) / 10 : null,
})

// ── Files for a spreadsheet ──────────────────────────────────────────
type Cell = string | number | null

/**
 * One cell of a CSV file. A spreadsheet runs whatever starts with = + - or @ as a formula, and visitors and residents type
 * what they like, so those get an apostrophe in front, which shows them as plain text. A plain negative number is left alone.
 */
export function cell(value: Cell): string {
  let text = value === null ? '' : String(value)
  if (/^[=+\-@\t\r\n＝＋－＠]/.test(text) && !/^-\d+(\.\d+)?$/.test(text)) text = `'${text}`
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}
/** The mark at the start tells Excel the file is UTF-8. Without it Hindi names turn into noise. */
export const toCsv = (head: string[], rows: Cell[][]): string => `\uFEFF${[head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`

const rs = (paise: number) => (paise / 100).toFixed(2)
const at = (d: Date | null) => (d ? `${istDay(d)} ${hhmmOf(istMinutes(d))}` : null)
const words = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1).replace(/_/g, ' ')}`
type Standing = Pick<typeof visits.$inferSelect, 'kind' | 'status' | 'dropAt' | 'leftAt' | 'leftVia'>
/** For a child "inside" would say the opposite of where it is. */
const OUT_AND_BACK: Partial<Record<Standing['status'], string>> = { approved: 'May go out', denied: 'Kept in', inside: 'Out', left: 'Back', cancelled: 'Did not go' }
/** How a visit ended, in the words the app has for it. What the night closed says no more than what nobody saw. */
function ended({ kind, status, dropAt, leftAt, leftVia }: Standing): string {
  const child = kind === 'child_exit'
  if (leftVia === 'system') {
    if (status !== 'cancelled') return child ? 'Not seen coming back' : 'Not seen leaving'
    return dropAt === 'gate' ? 'No parcel written down' : child ? 'Not seen going out' : 'Not seen coming in'
  }
  if (status === 'leave_at_gate') return leftAt ? 'Kept at the gate' : 'To be kept at the gate'
  return (child && OUT_AND_BACK[status]) || words(status)
}

const MOST_ROWS = 20_000
interface Table {
  needs: Permission
  head: string[]
  /** One row more than the limit, when there are that many. */
  read: (ctx: InSociety, p: Period) => Promise<Cell[][]>
}
const TABLES = {
  tickets: {
    needs: 'ticket.viewAll',
    head: ['Number', 'Raised on', 'Flat or place', 'Type', 'Problem', 'Title', 'Priority', 'Status', 'Assigned to', 'Fix by', 'Fixed on', 'Closed on', 'On time', 'Visits', 'Times reopened', 'Rating', 'What was done'],
    read: async ({ db, society }, p) => {
      const { from, to } = span(p)
      const found = await db
        .select({
          number: tickets.number, createdAt: tickets.createdAt, unit: units.label, place: tickets.place, category: tickets.category, sub: tickets.sub, title: tickets.title, priority: tickets.priority, status: tickets.status, crew: assignee.name,
          resolveBy: tickets.resolveBy, heldMs: tickets.heldMs, resolvedAt: tickets.resolvedAt, closedAt: tickets.closedAt, visits: tickets.visits, reopens: tickets.reopens, rating: tickets.rating, fixNote: tickets.fixNote,
        })
        .from(tickets)
        .leftJoin(units, eq(units.id, tickets.unitId))
        .leftJoin(assignee, eq(assignee.id, tickets.assigneeId))
        .where(and(eq(tickets.societyId, society.id), gte(tickets.createdAt, from), lt(tickets.createdAt, to)))
        .orderBy(asc(tickets.number))
        .limit(MOST_ROWS + 1)
      return found.map((t) => {
        const fixBy = new Date(t.resolveBy.getTime() + t.heldMs)
        return [
          t.number, at(t.createdAt), t.unit ?? (t.place || 'Common area'), categoryOf(t.category).en, subOf(t.category, t.sub)?.en ?? '', t.title, words(t.priority), statusShort[t.status], t.crew, at(fixBy), at(t.resolvedAt), at(t.closedAt),
          t.resolvedAt ? (t.resolvedAt <= fixBy ? 'Yes' : 'No') : null, t.visits, t.reopens, t.rating, t.fixNote,
        ]
      })
    },
  },
  invoices: {
    needs: 'bill.view',
    head: ['Bill number', 'For', 'Flat', 'Billed to', 'Issued on', 'Due on', 'Before GST (₹)', 'GST (₹)', 'Total (₹)', 'Late interest (₹)', 'Paid (₹)', 'Balance (₹)', 'Status'],
    read: async ({ db, society, platform }, p) => {
      const found = await db
        .select({
          id: invoices.id, unitId: invoices.unitId, unit: units.label, number: invoices.number, title: invoices.title, period: invoices.period, issuedOn: invoices.issuedOn, dueOn: invoices.dueOn, subtotalPaise: invoices.subtotalPaise, gstPaise: invoices.gstPaise,
          totalPaise: invoices.totalPaise, latePaise: invoices.latePaise, paidPaise: invoices.paidPaise, status: invoices.status, lateMonthlyPct: invoices.lateMonthlyPct, billedTo: invoices.billedTo, createdAt: invoices.createdAt,
        })
        .from(invoices)
        .innerJoin(units, eq(units.id, invoices.unitId))
        .where(and(eq(invoices.societyId, society.id), gte(invoices.issuedOn, p.from), lte(invoices.issuedOn, p.to)))
        .orderBy(asc(invoices.issuedOn), asc(invoices.number))
        .limit(MOST_ROWS + 1)
      // The same sums as on the screens, interest up to today included.
      const today = istDay(platform.now())
      return (await withMoney(db, found)).map((b) => {
        const i = asShown(b, today, society.settings.billing.lateMonthlyPct)
        return [i.number, i.title, i.unit, i.billedTo, i.issuedOn, i.dueOn, rs(b.subtotalPaise), rs(b.gstPaise), rs(i.totalPaise), rs(i.latePaise), rs(i.paidPaise), rs(i.outstandingPaise), i.status === 'void' ? 'Cancelled' : words(i.status)]
      })
    },
  },
  payments: {
    needs: 'bill.view',
    head: ['Receipt', 'Paid on', 'Flat', 'Paid by', 'Amount (₹)', 'How', 'Reference', 'Status', 'Checked by', 'Checked on', 'Note'],
    read: async ({ db, society }, p) => {
      const found = await db
        .select({ receipt: payments.receiptNo, paidOn: payments.paidOn, unit: units.label, from: payments.paidBy, amount: payments.amountPaise, method: payments.method, reference: payments.reference, status: payments.status, by: decider.name, decidedAt: payments.decidedAt, note: payments.note })
        .from(payments)
        .innerJoin(units, eq(units.id, payments.unitId))
        .leftJoin(decider, eq(decider.id, payments.decidedBy))
        .where(and(eq(payments.societyId, society.id), gte(payments.paidOn, p.from), lte(payments.paidOn, p.to)))
        .orderBy(asc(payments.paidOn), asc(payments.createdAt))
        .limit(MOST_ROWS + 1)
      // With a receipt it had been accepted once: a cheque that came back, or an entry made by mistake.
      const state = { submitted: 'To be checked', confirmed: 'Confirmed', rejected: 'Not matched' }
      return found.map((x) => [x.receipt, x.paidOn, x.unit, x.from, rs(x.amount), paymentLabels[x.method], x.reference, x.status === 'rejected' && x.receipt ? 'Taken back' : state[x.status], x.by, at(x.decidedAt), x.note])
    },
  },
  visits: {
    needs: 'gate.log',
    head: ['Asked on', 'Flat', 'Kind', 'Name', 'Company', 'Phone', 'Vehicle', 'People', 'Gate', 'Status', 'Answered by', 'How', 'Reason without an answer', 'Came in', 'Went out', 'Guard'],
    read: async ({ db, society, me }, p) => {
      const { from, to } = span(p)
      const found = await db
        .select({
          createdAt: visits.createdAt, unit: units.label, kind: visits.kind, name: visits.name, company: visits.company, phone: visits.phone, vehicleNo: visits.vehicleNo, people: visits.people, gate: visits.gate, status: visits.status,
          by: decider.name, via: visits.decidedVia, reason: visits.overrideReason, dropAt: visits.dropAt, enteredAt: visits.enteredAt, leftAt: visits.leftAt, leftVia: visits.leftVia, guard: guard.name,
        })
        .from(visits)
        .innerJoin(units, eq(units.id, visits.unitId))
        .leftJoin(decider, eq(decider.id, visits.decidedBy))
        .leftJoin(guard, eq(guard.id, visits.guardId))
        .where(and(eq(visits.societyId, society.id), gte(visits.createdAt, from), lt(visits.createdAt, to)))
        .orderBy(asc(visits.createdAt))
        .limit(MOST_ROWS + 1)
      const phone = (s: string | null) => (s && !me.can('people.manage') ? f.maskPhone(s) : s)
      return found.map((v) => {
        // Three in the morning is when the entry was closed, and not when anybody was seen. And who only left a parcel never went out.
        const left = v.enteredAt && v.leftVia !== 'system' ? v.leftAt : null
        // A child goes out first and comes back after that.
        const [cameIn, wentOut] = v.kind === 'child_exit' ? [left, v.enteredAt] : [v.enteredAt, left]
        return [
          at(v.createdAt), v.unit, words(v.kind), v.name, v.company, phone(v.phone), f.fmtVehicle(v.vehicleNo), v.people, v.gate, ended(v), v.by, v.via && { app: 'In the app', call: 'By phone', pass: 'Pass or standing rule', override: 'Guard decided' }[v.via], v.reason, at(cameIn), at(wentOut), v.guard,
        ]
      })
    },
  },
  expenses: {
    needs: 'expense.view',
    head: ['Date', 'Type', 'For', 'Vendor', 'Amount (₹)', 'Status', 'Approved by', 'Note'],
    read: async ({ db, society }, p) => {
      const found = await db
        .select({ on: expenses.on, category: expenses.category, title: expenses.title, vendor: vendors.name, amount: expenses.amountPaise, status: expenses.status, by: decider.name, note: expenses.note })
        .from(expenses)
        .leftJoin(vendors, eq(vendors.id, expenses.vendorId))
        .leftJoin(decider, eq(decider.id, expenses.decidedBy))
        .where(and(eq(expenses.societyId, society.id), gte(expenses.on, p.from), lte(expenses.on, p.to)))
        .orderBy(asc(expenses.on), asc(expenses.createdAt))
        .limit(MOST_ROWS + 1)
      return found.map((e) => [e.on, expenseLabels[e.category], e.title, e.vendor, rs(e.amount), words(e.status), e.by, e.note])
    },
  },
} satisfies Record<string, Table>
type TableName = keyof typeof TABLES

const CAME_FOR = { guest: 'Guests', delivery: 'Deliveries', cab: 'Cabs', service: 'Service visits', helper: 'House help' }
type CameFor = keyof typeof CAME_FOR
const total = (list: { n: number }[]) => list.reduce((sum, e) => sum + e.n, 0)

export const reportsRouter = router({
  /** How complaints went between two days: in all, by type, by person and day by day. */
  desk: allow('society.dashboard').input(period).query(async ({ ctx, input }) => {
    const { db, society, platform } = ctx
    const { from, to } = span(input)
    const { raised, fixed, any, flow, work, starsGiven } = deskCounts({ from, to }, platform.now())
    const here = eq(tickets.societyId, society.id)
    // The person who had the job when it came back, not whoever has it now.
    const was = sql<string | null>`${ticketEvents.data} ->> 'wasUserId'`
    const [[all], byCategory, byCrew, titles, raisedOn, fixedOn, reopened] = await Promise.all([
      db.select({ ...flow, ...work, one: starsGiven(1), two: starsGiven(2), three: starsGiven(3), four: starsGiven(4), five: starsGiven(5) }).from(tickets).where(and(here, any)),
      db.select({ category: tickets.category, ...flow, ...work }).from(tickets).where(and(here, any)).groupBy(tickets.category),
      db.select({ userId: users.id, name: users.name, ...work }).from(tickets).innerJoin(users, eq(users.id, tickets.assigneeId)).where(and(here, fixed)).groupBy(users.id),
      db.select({ userId: memberships.userId, title: memberships.title }).from(memberships).where(and(eq(memberships.societyId, society.id), inArray(memberships.role, ['technician', 'supervisor']))),
      db.select({ day: indianDay(tickets.createdAt), n: rows }).from(tickets).where(and(here, raised)).groupBy(sql`1`),
      db.select({ day: indianDay(tickets.resolvedAt), n: rows }).from(tickets).where(and(here, fixed)).groupBy(sql`1`),
      db
        .select({ category: tickets.category, userId: was, n: rows })
        .from(ticketEvents)
        .innerJoin(tickets, eq(tickets.id, ticketEvents.ticketId))
        .where(and(here, eq(ticketEvents.kind, 'reopened'), gte(ticketEvents.createdAt, from), lt(ticketEvents.createdAt, to)))
        .groupBy(tickets.category, sql`2`),
    ])
    const { one, two, three, four, five, ...n } = all!
    const howMany = ({ raised, stillOpen, closed, late }: typeof n) => ({ raised, stillOpen, closed, late })
    return {
      ...input,
      ...howMany(n),
      ...howWell(n),
      /** Times somebody said a job was not fixed after all. */
      reopened: total(reopened),
      starsGiven: [one, two, three, four, five],
      byCategory: byCategory
        .map(({ category, ...c }) => ({ category, label: categoryOf(category).en, ...howMany(c), ...howWell(c), reopened: total(reopened.filter((r) => r.category === category)) }))
        .sort((a, b) => b.raised - a.raised || a.label.localeCompare(b.label)),
      byCrew: byCrew
        .map(({ userId, name, ...c }) => ({ userId, name, title: titles.find((t) => t.userId === userId)?.title ?? '', ...howWell(c), reopened: total(reopened.filter((r) => r.userId === userId)) }))
        .sort((a, b) => b.fixed - a.fixed || a.name.localeCompare(b.name)),
      byDay: daysOf(input).map((day) => ({ day, raised: total(raisedOn.filter((r) => r.day === day)), fixed: total(fixedOn.filter((r) => r.day === day)) })),
    }
  }),

  /** How the gate went between two days: who came and when, and whether the flats answered. House help is counted from their own check-ins. */
  gate: allow('society.dashboard').input(period).query(async ({ ctx, input }) => {
    const { db, society } = ctx
    const { from, to } = span(input)
    const here = eq(visits.societyId, society.id)
    // The asking has the index, and it comes shortly before the entry.
    const cameIn = and(here, gte(visits.createdAt, new Date(from.getTime() - DAY)), lt(visits.createdAt, to), gte(visits.enteredAt, from), lt(visits.enteredAt, to))
    const helped = and(eq(helperLogs.societyId, society.id), gte(helperLogs.day, input.from), lte(helperLogs.day, input.to))
    const [visitors, visitorDays, help, helpDays, [answers]] = await Promise.all([
      db.select({ kind: visits.kind, gate: visits.gate, hour: indianHour(visits.enteredAt), n: rows }).from(visits).where(cameIn).groupBy(visits.kind, visits.gate, sql`3`),
      db.select({ day: indianDay(visits.enteredAt), n: rows }).from(visits).where(and(cameIn, visitor)).groupBy(sql`1`),
      db.select({ gate: helperLogs.gate, hour: indianHour(helperLogs.inAt), n: rows }).from(helperLogs).where(helped).groupBy(helperLogs.gate, sql`2`),
      db.select({ day: helperLogs.day, n: rows }).from(helperLogs).where(helped).groupBy(helperLogs.day),
      db
        .select({
          asked: countIf(rang),
          answered: countIf(flatAnswered),
          inApp: countIf(and(rang, eq(visits.decidedVia, 'app'))),
          byPhone: countIf(and(rang, eq(visits.decidedVia, 'call'))),
          overrides: countIf(and(overridden, visitor)),
          noReply: countIf(and(rang, eq(visits.status, 'no_reply'))),
          turnedAway: countIf(and(eq(visits.status, 'denied'), visitor)),
          childrenUnasked: countIf(and(overridden, not(visitor))),
          childrenKept: countIf(and(eq(visits.status, 'denied'), not(visitor))),
          onPass: countIf(isNotNull(visits.passId)),
          flagged: countIf(isNotNull(visits.flaggedAt)),
          medianMs: sql<number | null>`percentile_cont(0.5) within group (order by (extract(epoch from (${visits.decidedAt} - ${visits.askedAt})) * 1000)::float8) filter (where ${flatAnswered})`.mapWith(Number),
        })
        .from(visits)
        .where(and(here, gte(visits.createdAt, from), lt(visits.createdAt, to))),
    ])
    const entries = [...visitors, ...help.map((h) => ({ ...h, kind: 'helper' as const }))].filter((e) => e.kind !== 'child_exit')
    const kinds = Object.keys(CAME_FOR) as CameFor[]
    const byHour = Array.from({ length: 24 }, (_, hour) => {
      const then = entries.filter((e) => e.hour === hour)
      const counts = Object.fromEntries(kinds.map((k) => [k, total(then.filter((e) => e.kind === k))])) as Record<CameFor, number>
      return { hour, ...counts, total: total(then) }
    })
    const busiest = byHour.reduce((a, b) => (b.total > a.total ? b : a))
    const { medianMs, childrenUnasked, childrenKept, ...a } = answers!
    return {
      ...input,
      entries: total(entries),
      childrenOut: total(visitors.filter((v) => v.kind === 'child_exit')),
      /** Of the children who wanted to go out alone: let out without an answer from home, and kept in because home said no. */
      childrenUnasked,
      childrenKept,
      byKind: kinds.map((kind) => ({ kind, label: CAME_FOR[kind], n: total(entries.filter((e) => e.kind === kind)) })),
      byHour,
      busiestHour: busiest.total ? busiest.hour : null,
      byDay: daysOf(input).map((day) => ({ day, n: total([...visitorDays, ...helpDays].filter((d) => d.day === day)) })),
      byGate: [...new Set(entries.map((e) => e.gate))].map((gate) => ({ gate, n: total(entries.filter((e) => e.gate === gate)) })).sort((x, y) => y.n - x.n),
      /** `asked` is how often a flat was rung. Passes and standing rules never ring. */
      answers: { ...a, answeredPct: share(a.answered, a.asked), medianMs: medianMs === null ? null : Math.round(medianMs) },
    }
  }),

  /** A table to open in a spreadsheet. Who took which one is kept on record, because these files leave the building. */
  csv: allow('society.dashboard').input(period.safeExtend({ report: z.enum(Object.keys(TABLES) as [TableName, ...TableName[]]) })).mutation(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
    const { report, from, to } = input
    const { needs, head, read }: Table = TABLES[report]
    if (!me.can(needs)) throw notAllowed()
    const found = await read(ctx, input)
    const kept = found.slice(0, MOST_ROWS)
    const today = istDay(platform.now())
    await audit(db, me, 'report.download', 'report', null, `${me.name} downloaded ${report} from ${shortDay(from, today)} to ${shortDay(to, today)}`, { report, from, to, rows: kept.length })
    return { filename: `${society.code}-${report}-${from}-to-${to}.csv`, text: toCsv(head, kept), rows: kept.length, more: found.length > kept.length }
  }),
})
