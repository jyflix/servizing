import { TRPCError } from '@trpc/server'
import { alias } from 'drizzle-orm/pg-core'
import { and, asc, count, desc, eq, gt, gte, ilike, inArray, isNotNull, isNull, lt, lte, ne, notInArray, or, sql, type SQL } from 'drizzle-orm'
import { z } from 'zod'
import type { BillingRules } from '@shared/billing'
import { looksLikeAccount, looksLikeIfsc } from '@shared/billing'
import { CATEGORIES, categoryOf, HOLD_REASONS } from '@shared/catalog'
import { currentDuty, dutyState, type Duty } from '@shared/duty'
import { plainLabel } from '@shared/flats'
import * as f from '@shared/forms'
import { plural, rupees, share } from '@shared/money'
import { mayDecideLeave, roleInfo, STAFF_ROLES, type Permission } from '@shared/roles'
import { say } from '@shared/say'
import type { SocietySettings } from '@shared/settings'
import { PULSE_COUNTS_FROM, quarterOf } from '@shared/sla'
import { lateInterestCap } from '@shared/states'
import { addDays, addMonths, DAY, daysBetween, daysInMonth, endOfDay, fmtDate, istDay, istMonth, startOfDay } from '@shared/time'
import { OPEN_STATUSES } from '@shared/tickets'
import { together } from '@shared/together'
import { audit } from '../core/audit'
import type { Me, Society } from '../core/context'
import { touch } from '../core/notify'
import { allow, notAllowed, refuse, router, type InSociety } from '../core/trpc'
import { schema, type Db } from '../db/client'
import { meantForMe } from './community'
import { billsInArrears, flatsOwing, settleLate, standing, unpaidPart } from './billing.books'
import { ratesLocked } from './billing.monthly'
import { ofWaits } from './tickets.view'

const { societies, towers, units, users, memberships, residents, auditLog, roster, attendance, workOrders, compliances, tickets, ticketEvents, visits, parcels, sosAlerts, notices, pulses, invoices, payments, expenses, leaves, bookings } = schema
const responder = alias(users, 'responder')

// ── Counting ─────────────────────────────────────────────────────────
/** A day that exists. The pattern alone would let the 31st of February through. */
export const realDay = f.day.refine((d) => addDays(d, 0) === d, f.PICK_A_DATE)
/** An instant inside hand-written SQL, where no column is there to encode it. */
export const instant = (at: Date) => sql`${at.toISOString()}::timestamptz`
/** Counts the rows that meet a condition, beside other counts over the same rows. */
export const countIf = (condition: SQL | undefined) => sql<number>`count(*) filter (where ${condition})`.mapWith(Number)
const sumIf = (value: SQL, condition: SQL | undefined) => sql<number>`coalesce(sum(${value}) filter (where ${condition}), 0)`.mapWith(Number)

/** When a complaint has to be fixed by, with the time it spent on hold given back. */
export const deadline = sql`(${tickets.resolveBy} + ${tickets.heldMs} * interval '1 millisecond')`
const isOpen = inArray(tickets.status, [...OPEN_STATUSES])
/** Open, not on hold, and past its deadline: the same rule as `resolveClock`. */
const isLate = (now: Date) => and(isOpen, isNull(tickets.heldAt), sql`${deadline} < ${instant(now)}`)
export const inTime = sql`${tickets.resolvedAt} <= ${deadline}`
export const inOneVisit = and(eq(tickets.visits, 1), eq(tickets.reopens, 0))
const fixedBetween = (from: Date, to: Date) => and(inArray(tickets.status, ['resolved', 'closed']), gt(tickets.resolvedAt, from), lte(tickets.resolvedAt, to))
/** The guard rang the flat and the matter is settled one way or another. Passes and standing rules never ring. Whoever left before the answer does not count, and whoever left after it does. */
export const rang = and(gt(visits.rings, 0), or(notInArray(visits.status, ['waiting', 'cancelled']), isNotNull(visits.decidedAt)))
/** The flat's own word, given on its phone or read out to the guard. */
export const flatAnswered = and(rang, inArray(visits.decidedVia, ['app', 'call']))
/** A guard let them through without the flat's word. The reason is the mark of it: in older entries a "no" that came later may stand as the answer. */
export const overridden = ne(visits.overrideReason, '')
/** A child who goes out alone is asked about at the gate as well, and is nobody's visitor. */
export const visitor = ne(visits.kind, 'child_exit')

/** Everything the dashboards add up. Counts and not shares, so that societies can be put together before a share is taken. */
const NOTHING = {
  open: 0, late: 0, dueToday: 0, unassigned: 0, emergencies: 0, lateEmergencies: 0, lateWeekAgo: 0, openBefore: 0, lateBefore: 0,
  fixed: 0, onTime: 0, firstVisit: 0, fixedBefore: 0, onTimeBefore: 0, firstVisitBefore: 0,
  rung: 0, answered: 0, overrides: 0, rungBefore: 0, answeredBefore: 0, overridesBefore: 0,
  billed: 0, billedPaid: 0, billedBefore: 0, billedPaidBefore: 0, collected: 0, collectedBefore: 0, overdue: 0, flatsOverdue: 0, overdueBefore: 0,
  scores: 0, happy: 0, unhappy: 0, scores1: 0, happy1: 0, unhappy1: 0, scores2: 0, happy2: 0, unhappy2: 0,
}
type Tally = typeof NOTHING

export function addUp(list: Iterable<Tally>): Tally {
  const sum = { ...NOTHING }
  for (const t of list) for (const key of Object.keys(sum) as (keyof Tally)[]) sum[key] += t[key]
  return sum
}

const quarterBefore = (q: string): string => (q.endsWith('Q1') ? `${Number(q.slice(0, 4)) - 1}-Q4` : `${q.slice(0, 6)}${Number(q.slice(6)) - 1}`)

/**
 * Counts for any number of societies at once: a handful of queries, however many societies there are.
 * Head office and a society's own dashboard both read from here, so the two never show different numbers. What is overdue is
 * worked out by the bills' own sums, with interest up to today, so it is also what Accounts and the flats themselves see.
 */
export async function tally(db: Db, societyIds: string[], now: Date): Promise<Map<string, Tally>> {
  const out = new Map(societyIds.map((id) => [id, { ...NOTHING }]))
  if (!societyIds.length) return out
  const ago = (days: number) => new Date(now.getTime() - days * DAY)
  const today = istDay(now)
  const monthAgo = addDays(today, -30)
  const month = istMonth(now)
  const lastMonth = addMonths(month, -1)
  // Last month's bills are compared as they stood on this day of that month. Ten days against a whole month would always look like a disaster.
  const sameDay = `${lastMonth}-${String(Math.min(Number(today.slice(8)), daysInMonth(lastMonth))).padStart(2, '0')}`

  const ended = sql`(case when ${tickets.status} in ('resolved', 'closed', 'cancelled') then coalesce(${tickets.resolvedAt}, ${tickets.closedAt}, ${tickets.updatedAt}) end)`
  // How a complaint stood at a moment gone by is in its story. The row has been changed since by every hold, reopening and new priority.
  const lastStep = (at: Date, which: SQL) => sql`coalesce((select e.kind from ticket_events e where e.ticket_id = tickets.id and e.created_at <= ${instant(at)} and ${which} order by e.created_at desc, e.id desc limit 1), '')`
  // Few are ever reopened, and for the others the row still knows when they ended. That spares a look into thousands of stories.
  const openAt = (at: Date) =>
    and(
      lte(tickets.createdAt, at),
      or(isOpen, sql`${ended} > ${instant(at)}`),
      or(and(eq(tickets.reopens, 0), ne(tickets.status, 'cancelled')), sql`${lastStep(at, sql`e.kind in ('resolved', 'cancelled', 'reopened')`)} in ('', 'reopened')`),
    )
  // It was late once the office had been told so, until it got a new promise. On hold the clock stands still.
  const lateAt = (at: Date) =>
    and(openAt(at), sql`${lastStep(at, sql`(e.kind = 'reopened' or (e.kind = 'escalated' and e.data ->> 'level' = '2') or (e.kind = 'priority' and e.data ->> 'late' = 'false'))`)} = 'escalated'`, sql`${lastStep(at, ofWaits('e'))} <> 'held'`)
  const fixed = fixedBetween(ago(30), now)
  const fixedBefore = fixedBetween(ago(60), ago(30))
  const complaints = db
    .select({
      societyId: tickets.societyId,
      open: countIf(isOpen),
      late: countIf(isLate(now)),
      dueToday: countIf(and(isOpen, isNull(tickets.heldAt), sql`${deadline} >= ${instant(now)}`, sql`${deadline} < ${instant(endOfDay(today))}`)),
      unassigned: countIf(eq(tickets.status, 'new')),
      emergencies: countIf(and(isOpen, eq(tickets.priority, 'emergency'))),
      lateEmergencies: countIf(and(isLate(now), eq(tickets.priority, 'emergency'))),
      lateWeekAgo: countIf(lateAt(ago(7))),
      openBefore: countIf(openAt(ago(30))),
      lateBefore: countIf(lateAt(ago(30))),
      fixed: countIf(fixed),
      onTime: countIf(and(fixed, inTime)),
      firstVisit: countIf(and(fixed, inOneVisit)),
      fixedBefore: countIf(fixedBefore),
      onTimeBefore: countIf(and(fixedBefore, inTime)),
      firstVisitBefore: countIf(and(fixedBefore, inOneVisit)),
    })
    .from(tickets)
    .where(and(inArray(tickets.societyId, societyIds), or(isOpen, sql`${ended} > ${instant(ago(60))}`)))
    .groupBy(tickets.societyId)

  const lately = gt(visits.createdAt, ago(30))
  const earlier = lte(visits.createdAt, ago(30))
  const gate = db
    .select({
      societyId: visits.societyId,
      rung: countIf(and(rang, lately)),
      answered: countIf(and(flatAnswered, lately)),
      overrides: countIf(and(overridden, visitor, lately)),
      rungBefore: countIf(and(rang, earlier)),
      answeredBefore: countIf(and(flatAnswered, earlier)),
      overridesBefore: countIf(and(overridden, visitor, earlier)),
    })
    .from(visits)
    .where(and(inArray(visits.societyId, societyIds), gt(visits.createdAt, ago(60))))
    .groupBy(visits.societyId)

  const confirmed = and(inArray(payments.societyId, societyIds), eq(payments.status, 'confirmed'))
  // What came in for a bill after the day being compared with, taken off it bill by bill: some of it was interest. Written so that the
  // database can only go from a bill to its own payments. Given a join it starts from all payments whenever it misjudges how many bills
  // there are, as it does early in every month, and that takes seconds.
  const later = sql`(select coalesce(sum(a.amount_paise), 0) from allocations a where a.invoice_id = invoices.id and (select p.status = 'confirmed' and p.paid_on > ${sameDay} from payments p where p.id = a.payment_id))`
  const outBySameDay = and(eq(invoices.period, lastMonth), lte(invoices.issuedOn, sameDay))
  const bills = db
    .select({
      societyId: invoices.societyId,
      billed: sumIf(sql`${invoices.totalPaise}`, eq(invoices.period, month)),
      // Interest is not part of what was billed. The bills paid in part are added below.
      billedPaid: sumIf(sql`${invoices.totalPaise}`, and(eq(invoices.period, month), eq(invoices.status, 'paid'))),
      billedBefore: sumIf(sql`${invoices.totalPaise}`, outBySameDay),
      billedPaidBefore: sumIf(sql`least(${invoices.totalPaise}, ${invoices.paidPaise} - ${later})`, outBySameDay),
    })
    .from(invoices)
    .where(and(inArray(invoices.societyId, societyIds), ne(invoices.status, 'void'), inArray(invoices.period, [month, lastMonth])))
    .groupBy(invoices.societyId)
  const money = db
    .select({
      societyId: payments.societyId,
      collected: sumIf(sql`${payments.amountPaise}`, gte(payments.paidOn, `${month}-01`)),
      collectedBefore: sumIf(sql`${payments.amountPaise}`, lte(payments.paidOn, sameDay)),
    })
    .from(payments)
    .where(and(confirmed, gte(payments.paidOn, `${lastMonth}-01`)))
    .groupBy(payments.societyId)

  const quarter = quarterOf(now)
  const quarter1 = quarterBefore(quarter)
  const quarter2 = quarterBefore(quarter1)
  const answersIn = (q: string, score?: SQL) => countIf(and(eq(pulses.quarter, q), score))
  const happy = gte(pulses.score, 9)
  const unhappy = lte(pulses.score, 6)
  const answers = db
    .select({
      societyId: pulses.societyId,
      scores: answersIn(quarter), happy: answersIn(quarter, happy), unhappy: answersIn(quarter, unhappy),
      scores1: answersIn(quarter1), happy1: answersIn(quarter1, happy), unhappy1: answersIn(quarter1, unhappy),
      scores2: answersIn(quarter2), happy2: answersIn(quarter2, happy), unhappy2: answersIn(quarter2, unhappy),
    })
    .from(pulses)
    .where(and(inArray(pulses.societyId, societyIds), inArray(pulses.quarter, [quarter, quarter1, quarter2])))
    .groupBy(pulses.societyId)

  const found: ({ societyId: string } & Partial<Tally>)[][] = await Promise.all([complaints, gate, bills, money, answers])
  for (const { societyId, ...counts } of found.flat()) Object.assign(out.get(societyId)!, counts)

  const flatsOverdue = new Set<string>()
  for (const b of await billsInArrears(db, societyIds, today, monthAgo)) {
    const t = out.get(b.societyId)!
    if (b.dueOn < monthAgo) t.overdueBefore += Math.max(0, standing({ ...b, applied: b.applied.filter((a) => a.paidOn <= monthAgo) }, monthAgo, b.currentPct).owedPaise)
    if (b.status === 'paid') continue
    const { owedPaise, lateOwedPaise } = standing(b, today, b.currentPct)
    const outstandingPaise = Math.max(0, owedPaise)
    if (b.period === month) t.billedPaid += b.totalPaise - unpaidPart({ outstandingPaise, lateOwedPaise })
    if (b.dueOn >= today || !outstandingPaise) continue
    t.overdue += outstandingPaise
    if (!flatsOverdue.has(b.unitId)) t.flatsOverdue++
    flatsOverdue.add(b.unitId)
  }
  return out
}

/** A quarter counts from its fifth answer. Until then a society stands where the last one left it, by itself and in the sum of all of them. */
export const pulseThatCounts = (t: Tally): Tally =>
  t.scores >= PULSE_COUNTS_FROM || !t.scores1 ? t : { ...t, scores: t.scores1, happy: t.happy1, unhappy: t.unhappy1, scores1: t.scores2, happy1: t.happy2, unhappy1: t.unhappy2 }

/**
 * The counts as people read them, with a month earlier beside each. Complaints and gate look back thirty days; bills compare this month
 * with last. `chosen` is for a sum of what `pulseThatCounts` gave: each society has had its quarter chosen, and the sum has none of its own.
 */
export function figures(t: Tally, now: Date, chosen = false) {
  const nps = (happy: number, unhappy: number, scores: number) => (scores ? Math.round(((happy - unhappy) / scores) * 100) : null)
  const quarter = quarterOf(now)
  const settled = chosen || t.scores >= PULSE_COUNTS_FROM || !t.scores1
  return {
    open: t.open, late: t.late, dueToday: t.dueToday, unassigned: t.unassigned, emergencies: t.emergencies, lateEmergencies: t.lateEmergencies, lateLastWeek: t.lateWeekAgo,
    fixed: t.fixed, onTimePct: share(t.onTime, t.fixed), firstVisitPct: share(t.firstVisit, t.fixed),
    gateRung: t.rung, gateAnsweredPct: share(t.answered, t.rung), gateOverrides: t.overrides,
    billedPaise: t.billed, billedPaidPaise: t.billedPaid, collectionPct: share(t.billedPaid, t.billed), collectedPaise: t.collected, overduePaise: t.overdue, flatsOverdue: t.flatsOverdue,
    nps: settled ? nps(t.happy, t.unhappy, t.scores) : nps(t.happy1, t.unhappy1, t.scores1),
    npsAnswers: settled ? t.scores : t.scores1,
    npsQuarter: settled ? quarter : quarterBefore(quarter),
    before: {
      open: t.openBefore, late: t.lateBefore,
      fixed: t.fixedBefore, onTimePct: share(t.onTimeBefore, t.fixedBefore), firstVisitPct: share(t.firstVisitBefore, t.fixedBefore),
      gateAnsweredPct: share(t.answeredBefore, t.rungBefore), gateOverrides: t.overridesBefore,
      collectionPct: share(t.billedPaidBefore, t.billedBefore), collectedPaise: t.collectedBefore, overduePaise: t.overdueBefore,
      nps: settled ? nps(t.happy1, t.unhappy1, t.scores1) : nps(t.happy2, t.unhappy2, t.scores2),
    },
  }
}

/** Licences are talked about from sixty days before they lapse, when the first warning goes out. */
export const LICENCE_NOTICE_DAYS = 60

/** Who should have come by now, and who did. A day is read the way the team page reads it, and a shift that has not begun is missing nobody. */
async function turnout(db: Db, societyId: string, now: Date) {
  const today = istDay(now)
  const yesterday = addDays(today, -1)
  const [staff, planned, written] = await Promise.all([
    db
      .selectDistinctOn([memberships.userId], { userId: memberships.userId, shift: memberships.shift, since: memberships.createdAt })
      .from(memberships)
      .where(and(eq(memberships.societyId, societyId), eq(memberships.status, 'active'), inArray(memberships.role, [...STAFF_ROLES])))
      .orderBy(memberships.userId, memberships.createdAt),
    db.select({ userId: roster.userId, day: roster.day, shift: roster.shift }).from(roster).where(and(eq(roster.societyId, societyId), inArray(roster.day, [yesterday, today]))),
    db.select({ userId: attendance.userId, day: attendance.day, status: attendance.status, inAt: attendance.inAt, outAt: attendance.outAt }).from(attendance).where(and(eq(attendance.societyId, societyId), inArray(attendance.day, [yesterday, today]))),
  ])
  const states = staff.map(({ userId, shift, since }) => {
    const on = (day: string): Duty => {
      const plan = planned.find((r) => r.userId === userId && r.day === day)
      const book = written.find((a) => a.userId === userId && a.day === day)
      return { day, shift: plan?.shift ?? shift, usual: shift, rostered: Boolean(plan), status: book?.status ?? null, inAt: book?.inAt ?? null, outAt: book?.outAt ?? null }
    }
    return dutyState(currentDuty(now, on(yesterday), on(today)), now, istDay(since))
  })
  const n = (...of: ReturnType<typeof dutyState>[]) => states.filter((s) => of.includes(s)).length
  return { expected: n('on_duty', 'finished', 'missing', 'absent'), present: n('on_duty', 'finished'), onDuty: n('on_duty'), onLeave: n('leave') }
}

// ── The building picture ─────────────────────────────────────────────
const LENSES = ['complaints', 'dues', 'occupancy', 'visitors'] as const
type Lens = (typeof LENSES)[number]
/** What a level means, from 0 to 4. A blank is a level this lens never uses. */
const LEVELS: Record<Lens, readonly string[]> = {
  complaints: ['None open', 'One open', 'Two or more open', 'Past the deadline', 'Emergency'],
  dues: ['Paid up', 'Not due yet', 'Up to 30 days overdue', 'Up to 60 days overdue', 'More than 60 days overdue'],
  occupancy: ['Vacant', '', 'Rented', '', 'Owner lives here'],
  visitors: ['None today', 'One today', 'Two today', 'Three today', 'Four or more today'],
}
/** Some lenses show what only certain roles may know about a flat that is not theirs. */
const LENS_NEEDS: Partial<Record<Lens, Permission>> = { dues: 'bill.view', visitors: 'gate.log' }
const lensesFor = (me: Me): Lens[] => LENSES.filter((l) => !LENS_NEEDS[l] || me.can(LENS_NEEDS[l]))

interface Shade {
  level: number
  reason: string
}
const complaintShade = (c: { open: number; late: number; emergencies: number }): Shade =>
  c.emergencies
    ? { level: 4, reason: c.open > 1 ? `Emergency open, and ${c.open - 1} more` : 'Emergency open' }
    : c.late
      ? { level: 3, reason: `${plural(c.late, 'complaint')} past ${c.late === 1 ? 'its' : 'their'} deadline` }
      : { level: Math.min(2, c.open), reason: c.open ? plural(c.open, 'open complaint') : 'No open complaints' }

/** One shade per flat that has something to show. Flats left out are at level 0. The empty key is the common areas. */
const shades: Record<Exclude<Lens, 'occupancy'>, (db: Db, society: Society, now: Date) => Promise<Map<string, Shade>>> = {
  complaints: async (db, { id: societyId }, now) => {
    const found = await db
      .select({ unitId: tickets.unitId, open: count(), late: countIf(isLate(now)), emergencies: countIf(eq(tickets.priority, 'emergency')) })
      .from(tickets)
      .where(and(eq(tickets.societyId, societyId), isOpen))
      .groupBy(tickets.unitId)
    return new Map(found.map((c) => [c.unitId ?? '', complaintShade(c)]))
  },
  dues: async (db, society, now) => {
    const today = istDay(now)
    return new Map(
      (await flatsOwing(db, society, today)).map((d) => [
        d.unitId,
        d.overduePaise > 0
          ? { level: Math.min(4, d.bucket + 1), reason: `${rupees(d.overduePaise)} overdue since ${shortDay(d.oldestDueOn, today)}` }
          : { level: 1, reason: `${rupees(d.outstandingPaise)} due by ${shortDay(d.oldestDueOn, today)}` },
      ]),
    )
  },
  visitors: async (db, { id: societyId }, now) => {
    const morning = startOfDay(istDay(now))
    const found = await db
      .select({ unitId: visits.unitId, n: count() })
      .from(visits)
      // Somebody who rang just before midnight and came in after it belongs to today.
      .where(and(eq(visits.societyId, societyId), gte(visits.createdAt, new Date(morning.getTime() - DAY)), gte(visits.enteredAt, morning), ne(visits.kind, 'child_exit')))
      .groupBy(visits.unitId)
    return new Map(found.map((v) => [v.unitId, { level: Math.min(4, v.n), reason: `${plural(v.n, 'visitor')} today` }]))
  },
}
const CLEAR: Record<Exclude<Lens, 'occupancy'>, string> = { complaints: 'No open complaints', dues: 'Nothing to pay', visitors: 'No visitors today' }
const LIVED_IN: Record<(typeof units.$inferSelect)['occupancy'], Shade> = { vacant: { level: 0, reason: 'Vacant' }, tenant: { level: 2, reason: 'Rented' }, owner: { level: 4, reason: 'Owner lives here' } }

/** `10 Jan`, with the year only when it is another one. Goes by the server's clock, which `fmtDate` alone does not. */
export const shortDay = (day: string, today: string): string => fmtDate(day, { year: day.slice(0, 4) !== today.slice(0, 4) })

// ── What just happened ───────────────────────────────────────────────
const FEED_SIZE = 40
const FEED_DAYS = 7
type Tone = 'good' | 'bad' | 'plain'
interface FeedItem {
  id: string
  at: Date
  kind: 'ticket' | 'visit' | 'payment' | 'parcel' | 'sos' | 'notice'
  tone: Tone
  text: string
  /** The page to open, from the reader's own home. */
  link: string
}
type TicketEventKind = Exclude<(typeof ticketEvents.$inferSelect)['kind'], 'photo' | 'part'>
interface TicketLine {
  /** Blank when the app did it by itself. */
  who: string
  /** `#142 at B-904` */
  job: string
  title: string
  note: string
  /** What the step wrote down about itself: who a job went to, why it waits, how it was closed, how many stars it got. */
  data: Record<string, unknown>
}
const crewOf = (l: TicketLine) => l.data.to ?? 'the crew'
const TICKET_SAYS: Record<TicketEventKind, (l: TicketLine) => string> = {
  created: (l) => `${l.who} raised ${l.job}: ${l.title}`,
  assigned: (l) => (l.who ? `${l.who} gave ${l.job} to ${crewOf(l)}: ${l.title}` : `${l.job} went to ${crewOf(l)}: ${l.title}`),
  accepted: (l) => `${l.who} accepted ${l.job}`,
  declined: (l) => `${l.who} could not take ${l.job}: ${l.title}`,
  on_the_way: (l) => `${l.who} is on the way for ${l.job}`,
  started: (l) => `${l.who} started on ${l.job}: ${l.title}`,
  held: (l) => `${l.who} put ${l.job} on hold: ${HOLD_REASONS.find((r) => r.id === l.data.reason)?.en ?? l.title}`,
  resumed: (l) => `${l.who} is back at work on ${l.job}`,
  resolved: (l) => `${l.who} fixed ${l.job}: ${l.title}`,
  closed: (l) => (!l.who ? `${l.job} closed on its own after no reply` : l.data.withCode ? `${l.who} closed ${l.job} with the resident's code` : l.data.byOffice ? `${l.who} closed ${l.job} for the resident` : `${l.who} confirmed that ${l.job} is fixed`),
  reopened: (l) => `${l.who} reopened ${l.job}: ${l.title}`,
  cancelled: (l) => `${l.who} cancelled ${l.job}`,
  comment: (l) => (l.who ? `${l.who} wrote about ${l.job}` : `${l.job}: ${l.note}`),
  priority: (l) => `${l.who} changed ${l.job} to ${l.data.to ?? 'another'} priority`,
  escalated: (l) => `${l.job} is running late: ${l.title}`,
  rated: (l) => (typeof l.data.stars === 'number' ? `${l.who} gave ${plural(l.data.stars, 'star')} for ${l.job}` : `${l.who} rated the work on ${l.job}`),
  reminded: (l) => `${l.who} asked for news of ${l.job}`,
}
const TICKET_TONE: Partial<Record<TicketEventKind, Tone>> = { resolved: 'good', closed: 'good', held: 'bad', declined: 'bad', reopened: 'bad', escalated: 'bad' }
interface VisitLine {
  kind: (typeof visits.$inferSelect)['kind']
  status: (typeof visits.$inferSelect)['status']
  via: (typeof visits.$inferSelect)['decidedVia']
  name: string
  company: string
  unit: string
  gate: string
  by: string | null
  reason: string
  passId: string | null
  enteredAt: Date | null
}
function visitSays(v: VisitLine): [text: string, tone: Tone] {
  const who = v.company && v.company !== v.name ? `${v.name} from ${v.company}` : v.name
  const child = v.kind === 'child_exit'
  const byGuard = v.via === 'override' && (v.by ?? 'The guard')
  if (v.enteredAt && byGuard) return [`${byGuard} let ${who} ${child ? 'out of' : 'in to'} ${v.unit} without an answer: ${v.reason}`, 'bad']
  // From before a guard's own decision took them straight through. Nobody wrote down that they went.
  if (v.status === 'approved' && byGuard) return [`${byGuard} said yes to ${who} for ${v.unit} without an answer: ${v.reason}`, 'bad']
  if (v.enteredAt && child) return [`${who} went out from ${v.unit}`, 'plain']
  if (v.enteredAt) return [`${who} came in for ${v.unit}${v.passId ? ' with a pass' : ''}`, 'plain']
  if (v.status === 'no_reply') return [`Nobody at ${v.unit} has answered for ${who}`, 'bad']
  if (v.status === 'denied') return [child ? `${v.unit} did not let ${who} go out` : `${v.unit} turned ${who} away`, 'plain']
  if (v.status === 'leave_at_gate') return [`${who} is leaving a delivery for ${v.unit} at the gate`, 'plain']
  if (v.status === 'approved') return [`${v.unit} said yes to ${who}`, 'plain']
  return [`${who} is at ${v.gate} for ${v.unit}`, 'plain']
}
const PAID_BY = { upi: 'by UPI', bank: 'by bank transfer', card: 'by card', cash: 'in cash', cheque: 'by cheque' }
const SOS_FOR = { medical: 'medical help', fire: 'a fire', security: 'a security problem', lift: 'a stuck lift', other: 'help' }

/** Starts with a capital and ends with one stop, whatever people typed into the middle of it. */
const sentence = (text: string): string => {
  const s = text.trim().replace(/[.\s]+$/, '')
  return `${s.charAt(0).toUpperCase()}${s.slice(1)}${/[?!]$/.test(s) ? '' : '.'}`
}

/** Each source asks for one more than the whole feed can hold, because the newest forty may all come from one of them. */
const feedSources: { needs?: Permission; read: (db: Db, society: { id: string; orgId: string }, me: Me, since: Date, now: Date, meant: SQL | undefined) => Promise<FeedItem[]> }[] = [
  {
    needs: 'ticket.viewAll',
    read: async (db, society, me, since) => {
      const list = await db
        .select({ id: ticketEvents.id, at: ticketEvents.createdAt, kind: ticketEvents.kind, note: ticketEvents.note, data: ticketEvents.data, role: ticketEvents.actorRole, who: users.name, ticketId: tickets.id, number: tickets.number, title: tickets.title, place: tickets.place, unit: units.label })
        .from(ticketEvents)
        .innerJoin(tickets, eq(tickets.id, ticketEvents.ticketId))
        .leftJoin(units, eq(units.id, tickets.unitId))
        .leftJoin(users, eq(users.id, ticketEvents.actorId))
        .where(and(eq(tickets.societyId, society.id), gte(ticketEvents.createdAt, since), notInArray(ticketEvents.kind, ['photo', 'part']), me.role === 'resident' ? eq(ticketEvents.internal, false) : undefined))
        // Ids grow with time, which settles the order of two steps taken in the same instant.
        .orderBy(desc(ticketEvents.createdAt), desc(ticketEvents.id))
        .limit(FEED_SIZE + 1)
      return list.map((e) => {
        const kind = e.kind as TicketEventKind
        const where = e.unit ?? (e.place || 'the common area')
        // A committee member looks after complaints, not after who among the neighbours made them.
        const who = me.role === 'resident' && e.role === 'resident' ? 'A resident' : (e.who ?? '')
        const line = { who, job: `#${e.number} at ${where}`, title: e.title, note: e.note, data: e.data ?? {} }
        return { id: e.id, at: e.at, kind: 'ticket', tone: TICKET_TONE[kind] ?? 'plain', text: sentence(TICKET_SAYS[kind](line)), link: `/complaints/${e.ticketId}` }
      })
    },
  },
  {
    needs: 'gate.log',
    read: async (db, society, _me, since, now) => {
      const list = await db
        .select({ id: visits.id, kind: visits.kind, name: visits.name, company: visits.company, gate: visits.gate, status: visits.status, via: visits.decidedVia, reason: visits.overrideReason, passId: visits.passId, unit: units.label, by: users.name, askedAt: visits.askedAt, ringUntil: visits.ringUntil, decidedAt: visits.decidedAt, enteredAt: visits.enteredAt, createdAt: visits.createdAt })
        .from(visits)
        .innerJoin(units, eq(units.id, visits.unitId))
        .leftJoin(users, eq(users.id, visits.decidedBy))
        .where(and(eq(visits.societyId, society.id), gte(visits.createdAt, since), ne(visits.status, 'cancelled')))
        .orderBy(desc(sql`coalesce(${visits.enteredAt}, ${visits.decidedAt}, ${visits.askedAt}, ${visits.createdAt})`))
        .limit(FEED_SIZE + 1)
      return list.map((v) => {
        // A ring that has run out reads as "no reply" at once, as it does at the gate.
        const status = v.status === 'waiting' && v.ringUntil && v.ringUntil < now ? 'no_reply' : v.status
        const [text, tone] = visitSays({ ...v, status })
        const at = v.enteredAt ?? v.decidedAt ?? (status === 'no_reply' ? v.ringUntil : null) ?? v.askedAt ?? v.createdAt
        return { id: `${v.id}-${status}`, at, kind: 'visit', tone, text: sentence(text), link: `/gate-log?visit=${v.id}` }
      })
    },
  },
  {
    needs: 'bill.view',
    read: async (db, society, _me, since) => {
      const at = sql`coalesce(${payments.decidedAt}, ${payments.createdAt})`
      const list = await db
        .select({ id: payments.id, amount: payments.amountPaise, method: payments.method, status: payments.status, receiptNo: payments.receiptNo, decidedAt: payments.decidedAt, createdAt: payments.createdAt, unit: units.label })
        .from(payments)
        .innerJoin(units, eq(units.id, payments.unitId))
        .where(and(eq(payments.societyId, society.id), sql`${at} >= ${instant(since)}`))
        .orderBy(desc(at))
        .limit(FEED_SIZE + 1)
      return list.map((p) => {
        const [text, tone]: [string, Tone] =
          p.status === 'confirmed'
            ? [`${p.unit} paid ${rupees(p.amount)} ${PAID_BY[p.method]}`, 'good']
            : p.status === 'submitted'
              ? [`${p.unit} says it has paid ${rupees(p.amount)} ${PAID_BY[p.method]}. Please check it`, 'plain']
              : // A receipt means that it had been accepted once: a cheque that came back, or an entry made by mistake.
                [p.receiptNo ? `${rupees(p.amount)} from ${p.unit} was taken off its account again` : `${rupees(p.amount)} from ${p.unit} could not be matched`, 'bad']
        return { id: `${p.id}-${p.status}`, at: p.decidedAt ?? p.createdAt, kind: 'payment', tone, text: sentence(text), link: `/payments?id=${p.id}` }
      })
    },
  },
  {
    needs: 'gate.log',
    read: async (db, society, _me, since) => {
      const at = sql`coalesce(${parcels.collectedAt}, ${parcels.receivedAt})`
      const list = await db
        .select({ id: parcels.id, courier: parcels.courier, pieces: parcels.pieces, status: parcels.status, by: parcels.collectedBy, receivedAt: parcels.receivedAt, collectedAt: parcels.collectedAt, unit: units.label })
        .from(parcels)
        .innerJoin(units, eq(units.id, parcels.unitId))
        .where(and(eq(parcels.societyId, society.id), sql`${at} >= ${instant(since)}`))
        .orderBy(desc(at))
        .limit(FEED_SIZE + 1)
      return list.map((p) => {
        const what = `${plural(p.pieces, `${p.courier} parcel`)} for ${p.unit}`
        const are = p.pieces === 1 ? 'is' : 'are'
        const text = p.status === 'collected' ? `${p.by || 'Someone'} collected ${what}` : p.status === 'returned' ? `${what} went back` : `${what} ${are} at the gate`
        return { id: `${p.id}-${p.status}`, at: p.collectedAt ?? p.receivedAt, kind: 'parcel', tone: 'plain', text: sentence(text), link: '/gate-log' }
      })
    },
  },
  {
    needs: 'sos.respond',
    read: async (db, society, _me, since) => {
      const list = await db
        .select({ id: sosAlerts.id, kind: sosAlerts.kind, drill: sosAlerts.drill, status: sosAlerts.status, outcome: sosAlerts.outcome, who: users.name, responder: responder.name, place: sosAlerts.place, createdAt: sosAlerts.createdAt, ackAt: sosAlerts.ackAt, endedAt: sosAlerts.endedAt })
        .from(sosAlerts)
        .innerJoin(users, eq(users.id, sosAlerts.userId))
        .leftJoin(responder, eq(responder.id, sosAlerts.ackBy))
        .where(and(eq(sosAlerts.societyId, society.id), gte(sosAlerts.createdAt, since)))
        .orderBy(desc(sosAlerts.createdAt))
        .limit(FEED_SIZE + 1)
      return list.map((s) => {
        const from = s.place ? `${s.who} at ${s.place}` : s.who
        const says = {
          active: `${from} pressed SOS for ${SOS_FOR[s.kind]}`,
          acknowledged: `${s.responder ?? 'Someone'} is answering the SOS from ${from}`,
          resolved: `The SOS from ${from} is over${s.outcome ? `: ${s.outcome}` : ''}`,
          false_alarm: `The SOS from ${from} was a false alarm`,
        }[s.status]
        const over = s.status === 'resolved' || s.status === 'false_alarm'
        return { id: `${s.id}-${s.status}`, at: s.endedAt ?? s.ackAt ?? s.createdAt, kind: 'sos', tone: over ? 'good' : 'bad', text: sentence(s.drill ? `Drill: ${says}` : says), link: '/sos-history' }
      })
    },
  },
  {
    read: async (db, society, _me, since, _now, meant) => {
      const list = await db
        .select({ id: notices.id, title: notices.title, at: notices.createdAt, societyId: notices.societyId, who: users.name })
        .from(notices)
        .innerJoin(users, eq(users.id, notices.createdBy))
        .where(and(eq(notices.orgId, society.orgId), or(eq(notices.societyId, society.id), isNull(notices.societyId)), gte(notices.createdAt, since), meant))
        .orderBy(desc(notices.createdAt))
        .limit(FEED_SIZE + 1)
      return list.map((n) => ({ id: n.id, at: n.at, kind: 'notice', tone: 'plain', text: sentence(`${n.societyId ? n.who : 'Head office'} posted a notice: ${n.title}`), link: `/notices/${n.id}` }))
    },
  },
]

// ── The audit trail ──────────────────────────────────────────────────
export const auditInput = z.object({ search: f.line(60).default(''), before: z.date().optional() })

/** Who did what, newest first. Head office reads the whole organisation with it, an admin one society. */
export async function auditTrail(db: Db, scope: SQL | undefined, input: z.output<typeof auditInput>) {
  const q = `%${input.search.replace(/[%_\\]/g, '')}%`
  const flat = plainLabel(input.search)
  const items = await db
    .select({ id: auditLog.id, at: auditLog.createdAt, who: users.name, role: auditLog.actorRole, action: auditLog.action, entity: auditLog.entity, entityId: auditLog.entityId, summary: auditLog.summary, societyId: auditLog.societyId, society: societies.name })
    .from(auditLog)
    .leftJoin(users, eq(users.id, auditLog.actorId))
    .leftJoin(societies, eq(societies.id, auditLog.societyId))
    .where(and(scope, input.search ? or(ilike(auditLog.summary, q), flat ? ilike(sql`replace(${auditLog.summary}, '-', '')`, `%${flat}%`) : undefined, ilike(users.name, q)) : undefined, input.before ? lt(auditLog.createdAt, input.before) : undefined))
    .orderBy(desc(auditLog.createdAt))
    .limit(60)
  return { items: items.map((i) => ({ ...i, who: i.who ?? 'The app', role: i.role === 'system' ? 'Automatic' : roleInfo[i.role].label })), more: items.length === 60 }
}

// ── Settings ─────────────────────────────────────────────────────────
const between = (min: number, max: number, message: string) => z.number(message).int(message).min(min, message).max(max, message)
const digits = (s: string) => s.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '')
/** A mobile, a landline with its STD code, a toll-free number, or nothing. */
const OFFICE_PHONE = say('Enter a 10-digit mobile, or a landline with its STD code.', '10 अंकों का मोबाइल नंबर लिखें, या STD कोड के साथ लैंडलाइन।')
const officePhone = z
  .string()
  .max(40, OFFICE_PHONE)
  .transform(digits)
  .refine((s) => /^([5-9]\d{9}|0\d{9,10}|1800\d{6,7})?$/.test(s), OFFICE_PHONE)
const OFF_THE_MAP = say('That place is not on the map. Mark it again.', 'यह जगह नक्शे पर नहीं है। फिर से चुनें।')
const UPI_ID = say('A UPI ID looks like name@bank.', 'UPI ID कुछ ऐसी होती है: name@bank।')
const EMERGENCY = say('Check the emergency numbers. Each needs 3 to 12 digits.', 'इमरजेंसी नंबर फिर से देखें। हर नंबर में 3 से 12 अंक होने चाहिए।')
const perFlat = between(0, 50_000_00, say('Enter an amount up to ₹50,000 a flat.', 'हर फ्लैट के लिए ₹50,000 तक की रकम लिखें।'))
const perSqft = between(0, 100_00, say('Enter a rate up to ₹100 a square foot.', '₹100 प्रति वर्ग फुट तक का रेट लिखें।'))

const sections = {
  gate: z.object({
    ringSeconds: between(20, 180, say('Let a flat ring for 20 to 180 seconds.', 'घंटी 20 से 180 सेकंड के बीच रखें।')),
    gates: z
      .array(f.need('a name for each gate', 'हर गेट का नाम लिखें।', 40))
      .min(1, say('Keep at least one gate.', 'कम से कम एक गेट रखें।'))
      .max(12, say('Twelve gates at most.', 'बारह गेट तक जोड़ सकते हैं।'))
      .refine((g) => new Set(g.map((x) => x.toLowerCase())).size === g.length, say('Two gates have the same name.', 'दो गेट का नाम एक ही है।')),
    phone: officePhone,
    overstay: z.object({
      delivery: between(0, 1440, say('Enter minutes for deliveries, up to a day. Use 0 to never flag them.', 'डिलीवरी के लिए मिनट लिखें, एक दिन तक। कभी न बताना हो तो 0 लिखें।')),
      cab: between(0, 1440, say('Enter minutes for cabs, up to a day. Use 0 to never flag them.', 'कैब के लिए मिनट लिखें, एक दिन तक। कभी न बताना हो तो 0 लिखें।')),
      service: between(0, 1440, say('Enter minutes for service visits, up to a day. Use 0 to never flag them.', 'सर्विस वालों के लिए मिनट लिखें, एक दिन तक। कभी न बताना हो तो 0 लिखें।')),
    }),
  }),
  helpdesk: z.object({
    phone: officePhone,
    hours: f.need('the helpdesk hours', 'हेल्पडेस्क का समय लिखें।', 60),
    autoCloseHours: between(12, 240, say('Give people 12 to 240 hours to confirm that a job is done.', 'काम की पुष्टि के लिए लोगों को 12 से 240 घंटे दें।')),
    reopenDays: between(1, 30, say('Let people reopen a complaint for 1 to 30 days.', 'शिकायत दोबारा खोलने के लिए 1 से 30 दिन दें।')),
    sla: z
      .record(z.string(), z.object({ respond: between(5, 2880, say('Respond within 5 minutes to 48 working hours.', 'जवाब का समय 5 मिनट से 48 काम के घंटों के बीच रखें।')), resolve: between(30, 14_400, say('Fix within 30 minutes to 240 working hours.', 'ठीक करने का समय 30 मिनट से 240 काम के घंटों के बीच रखें।')) }))
      .refine((s) => Object.keys(s).every((k) => CATEGORIES.some((c) => c.id === k)), say('One of the complaint types is not known.', 'शिकायत का एक प्रकार पहचाना नहीं गया।'))
      .refine((s) => Object.values(s).every((v) => v.respond <= v.resolve), say('The time to respond cannot be longer than the time to fix.', 'जवाब का समय ठीक करने के समय से ज़्यादा नहीं हो सकता।')),
  }),
  billing: z
    .object({
      fixedPaisePerSqft: perSqft,
      servicePct: z.number().min(0, say('The management fee cannot be below 0%.', 'मैनेजमेंट फ़ीस 0% से कम नहीं हो सकती।')).max(50, say('The management fee can be 50% at most.', 'मैनेजमेंट फ़ीस 50% तक ही हो सकती है।')),
      capitalPaisePerSqft: perSqft,
      commonPowerPaise: perFlat,
      waterPaise: perFlat,
      gst: z.enum(['always', 'above_7500', 'none']),
      issueDay: between(1, 28, say('Bills can go out on any day from the 1st to the 28th.', 'बिल 1 से 28 तारीख के बीच किसी भी दिन भेज सकते हैं।')),
      dueDays: between(1, 60, say('Give people 1 to 60 days to pay.', 'भुगतान के लिए लोगों को 1 से 60 दिन दें।')),
      lateMonthlyPct: z.number().min(0, say('Late interest cannot be below 0%.', 'देरी का ब्याज 0% से कम नहीं हो सकता।')).max(100, say('That late interest is too high.', 'देरी का यह ब्याज बहुत ज़्यादा है।')),
      // A GST invoice number may have sixteen characters, and `/26-27/00042` takes twelve of them.
      prefix: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,4}$/, say('Use 2 to 4 letters or digits before the bill number.', 'बिल नंबर से पहले 2 से 4 अक्षर या अंक रखें।')),
      upiId: z.string().trim().max(130, UPI_ID).refine((s) => s === '' || /^[\w.-]{2,64}@[a-z][a-z0-9]{1,63}$/i.test(s), UPI_ID),
      payee: f.line(60),
      bank: z
        .object({
          account: z.string().max(40, say('Check the account number.', 'अकाउंट नंबर फिर से देखें।')).transform((s) => s.replace(/\D/g, '')).refine(looksLikeAccount, say('An account number has 9 to 18 digits.', 'अकाउंट नंबर में 9 से 18 अंक होते हैं।')),
          ifsc: z.string().trim().toUpperCase().max(20, say('Check the IFSC.', 'IFSC फिर से देखें।')).refine(looksLikeIfsc, say('An IFSC has 11 characters, such as SBIN0001234.', 'IFSC में 11 अक्षर और अंक होते हैं, जैसे SBIN0001234।')),
        })
        .nullish(),
    })
    .refine((b) => !(b.upiId || b.bank) || b.payee, { message: say('Enter the name on the account, so people know who they are paying.', 'अकाउंट का नाम लिखें, ताकि लोगों को पता हो कि पैसा किसे जा रहा है।'), path: ['payee'] }),
  emergency: z
    .array(z.object({ label: f.need('a name for each emergency number', 'हर इमरजेंसी नंबर का नाम लिखें।', 40), phone: z.string().max(40, EMERGENCY).transform(digits).refine((s) => /^\d{3,12}$/.test(s), EMERGENCY) }))
    .min(1, say('Keep at least one emergency number.', 'कम से कम एक इमरजेंसी नंबर रखें।'))
    .max(12, say('Twelve emergency numbers at most.', 'बारह इमरजेंसी नंबर तक जोड़ सकते हैं।')),
  site: z
    .object({ lat: z.number().min(-90, OFF_THE_MAP).max(90, OFF_THE_MAP), lng: z.number().min(-180, OFF_THE_MAP).max(180, OFF_THE_MAP), radiusMetres: between(0, 5000, say('Enter a distance up to 5,000 metres. Use 0 to turn the check off.', '5,000 मीटर तक की दूरी लिखें। जांच बंद करने के लिए 0 लिखें।')) })
    .refine((s) => !s.radiusMetres || s.lat !== 0 || s.lng !== 0, say('Mark where the society is before turning on the attendance check.', 'हाज़िरी की जांच चालू करने से पहले नक्शे पर सोसाइटी की जगह चुनें।')),
  features: z.object({ wellbeing: z.boolean(), childExit: z.boolean() }),
  retention: z
    .object({ visitorPhotoDays: between(7, 180, say('Keep visitor photos for 7 to 180 days.', 'मेहमानों की फ़ोटो 7 से 180 दिन तक रखें।')), visitorLogDays: between(30, 365, say('Keep visitor names for 30 to 365 days.', 'मेहमानों के नाम 30 से 365 दिन तक रखें।')) })
    .refine((r) => r.visitorPhotoDays <= r.visitorLogDays, say('Photos cannot be kept longer than the names they belong to.', 'फ़ोटो को नाम से ज़्यादा दिन नहीं रख सकते।')),
  holdBookingsAfterDays: between(0, 365, say('Enter days up to a year. Use 0 to never pause bookings.', 'एक साल तक के दिन लिखें। बुकिंग कभी न रोकनी हो तो 0 लिखें।')).refine((d) => d === 0 || d >= 15, say('Wait at least 15 days before pausing bookings.', 'बुकिंग रोकने से पहले कम से कम 15 दिन रुकें।')),
} satisfies { [K in keyof SocietySettings]: z.ZodType<SocietySettings[K]> }

const onOff = (v: boolean) => (v ? 'on' : 'off')
const pct = (v: number) => `${v}%`
const minutes = (v: number) => (v ? `${v} minutes` : 'never')
/** Every setting in words. A change in any of these is what the audit trail reports. */
const IN_WORDS: [label: string, show: (s: SocietySettings) => string][] = [
  ['ring time', (s) => `${s.gate.ringSeconds} seconds`],
  ['gates', (s) => s.gate.gates.join(', ')],
  ['gate phone', (s) => s.gate.phone || 'none'],
  ['delivery overstay', (s) => minutes(s.gate.overstay.delivery)],
  ['cab overstay', (s) => minutes(s.gate.overstay.cab)],
  ['service overstay', (s) => minutes(s.gate.overstay.service)],
  ['helpdesk phone', (s) => s.helpdesk.phone || 'none'],
  ['helpdesk hours', (s) => s.helpdesk.hours],
  ['closing without a reply', (s) => `${s.helpdesk.autoCloseHours} hours`],
  ['time to reopen', (s) => plural(s.helpdesk.reopenDays, 'day')],
  ['complaint deadlines', (s) => Object.entries(s.helpdesk.sla).map(([k, v]) => `${categoryOf(k).en} ${v.respond}/${v.resolve} minutes`).sort().join(', ') || 'standard'],
  ['upkeep rate', (s) => `${rupees(s.billing.fixedPaisePerSqft, { always2: true })} a sq ft`],
  ['management fee', (s) => pct(s.billing.servicePct)],
  ['repairs reserve', (s) => `${rupees(s.billing.capitalPaisePerSqft, { always2: true })} a sq ft`],
  ['shared electricity', (s) => `${rupees(s.billing.commonPowerPaise)} a flat`],
  ['water', (s) => `${rupees(s.billing.waterPaise)} a flat`],
  ['GST', (s) => ({ always: 'always', above_7500: 'above ₹7,500 a month', none: 'not charged' })[s.billing.gst]],
  ['billing day', (s) => String(s.billing.issueDay)],
  ['days to pay', (s) => String(s.billing.dueDays)],
  ['late interest', (s) => `${pct(s.billing.lateMonthlyPct)} a month`],
  ['bill number prefix', (s) => s.billing.prefix],
  ['UPI ID', (s) => s.billing.upiId || 'none'],
  ['name on the account', (s) => s.billing.payee || 'none'],
  ['bank account', (s) => (s.billing.bank ? `${s.billing.bank.account}, ${s.billing.bank.ifsc}` : 'none')],
  ['emergency numbers', (s) => s.emergency.map((e) => `${e.label} ${e.phone}`).join(', ')],
  ['society location', (s) => `${s.site.lat}, ${s.site.lng}`],
  ['attendance distance', (s) => (s.site.radiusMetres ? `${s.site.radiusMetres} metres` : 'off')],
  ['morning check-in', (s) => onOff(s.features.wellbeing)],
  ['asking before a child leaves', (s) => onOff(s.features.childExit)],
  ['visitor photos kept', (s) => `${s.retention.visitorPhotoDays} days`],
  ['visitor names kept', (s) => `${s.retention.visitorLogDays} days`],
  ['pausing bookings', (s) => (s.holdBookingsAfterDays ? `${s.holdBookingsAfterDays} days overdue` : 'never')],
]
export const settingChanges = (before: SocietySettings, after: SocietySettings) =>
  IN_WORDS.map(([label, show]) => ({ label, from: show(before), to: show(after) })).filter((c) => c.from !== c.to)

/** How far down the parts of a section stand on their own. Each kind of visitor and of complaint has its own time. A bank account is one thing. */
const DEPTH: Partial<Record<keyof SocietySettings, number>> = { gate: 2, helpdesk: 2 }

/** What a form asks for, put together with what others have saved since it was opened. `was` is what it began with. Without that, all of it is meant. */
function besideOthers(before: SocietySettings, given: Partial<SocietySettings>, was: Partial<SocietySettings> = before): SocietySettings {
  const after: Record<string, unknown> = { ...before }
  const asked = (Object.keys(given) as (keyof typeof sections)[]).filter((key) => given[key] !== undefined)
  for (const key of asked) {
    // Read by the same rules as what came with it, or a number that was written with spaces would look like a change.
    const began = sections[key].safeParse(was[key])
    const next = together<unknown>(began.success ? began.data : was[key], given[key], before[key], DEPTH[key] ?? 1)
    // A form that does not know of a field does not take it away. A merchant's account is one of those.
    after[key] = typeof next === 'object' && !Array.isArray(next) ? { ...(before[key] as object), ...next } : next
  }
  // Each was right by itself, and together they may not be: one keeps photos for longer while another forgets the names sooner.
  const wrong = z.object(sections).partial().safeParse(Object.fromEntries(asked.map((key) => [key, after[key]]))).error
  if (wrong) throw new TRPCError({ code: 'BAD_REQUEST', cause: wrong })
  return after as unknown as SocietySettings
}

/** What the law and the agreement allow. Once people are being billed, a rise has to leave a trace they can read. */
function checkBilling(before: BillingRules, after: BillingRules, state: string, locked: boolean, consent: string) {
  const cap = lateInterestCap(state)
  if (after.lateMonthlyPct > cap) throw cap === 1 ? refuse('In Maharashtra, late interest can be 1% a month at most, which is 12% a year.', 'महाराष्ट्र में देरी का ब्याज महीने का 1% तक ही हो सकता है, यानी साल का 12%।') : refuse('Late interest can be 1.5% a month at most, which is 18% a year.', 'देरी का ब्याज महीने का 1.5% तक ही हो सकता है, यानी साल का 18%।')
  if (!locked) return
  if (after.fixedPaisePerSqft !== before.fixedPaisePerSqft) throw refuse('Change the upkeep rate from Bills, under Rates. Residents are shown the reason there.', 'रखरखाव का रेट "बिल" के अंदर "रेट" में बदलें। वहां निवासियों को कारण भी दिखता है।')
  if ((after.servicePct > before.servicePct || after.capitalPaisePerSqft > before.capitalPaisePerSqft) && !consent)
    throw refuse("A higher management fee or repairs reserve needs the committee's consent. Note when they agreed.", 'मैनेजमेंट फ़ीस या मरम्मत फंड बढ़ाने के लिए कमेटी की सहमति चाहिए। लिखें कि वे कब माने।')
}

/** What waits for a yes or a no that this person can give. */
async function toDecide({ db, me, society }: InSociety, now: Date) {
  const [[spending], asked, [places]] = await Promise.all([
    me.can('expense.approve')
      ? db.select({ count: count(), paise: sql<number>`coalesce(sum(${expenses.amountPaise}), 0)`.mapWith(Number) }).from(expenses).where(and(eq(expenses.societyId, society.id), eq(expenses.status, 'pending')))
      : [],
    me.can('leave.decide')
      ? db
          .select({ id: leaves.id, userId: leaves.userId, role: memberships.role })
          .from(leaves)
          .innerJoin(memberships, and(eq(memberships.societyId, leaves.societyId), eq(memberships.userId, leaves.userId), eq(memberships.status, 'active'), inArray(memberships.role, [...STAFF_ROLES])))
          .where(and(eq(leaves.societyId, society.id), eq(leaves.status, 'pending')))
      : [],
    me.can('booking.manage') ? db.select({ n: count() }).from(bookings).where(and(eq(bookings.societyId, society.id), eq(bookings.status, 'pending'), gt(bookings.startsAt, now))) : [],
  ])
  return { spending: spending ?? { count: 0, paise: 0 }, leave: new Set(asked.filter((l) => mayDecideLeave(me, l)).map((l) => l.id)).size, bookings: places?.n ?? 0 }
}

export const societyRouter = router({
  /** One society at a glance. Counts and shares come from `tally`, as head office's do. */
  overview: allow('society.dashboard').query(async ({ ctx }) => {
    const { db, society, me, platform } = ctx
    const now = platform.now()
    const today = istDay(now)
    const [tallies, [gate], [held], staff, [upkeep], licences, [waiting], [claims], decide] = await Promise.all([
      tally(db, [society.id], now),
      db
        .select({ inside: countIf(and(eq(visits.status, 'inside'), ne(visits.kind, 'child_exit'))), ringing: countIf(and(eq(visits.status, 'waiting'), gte(visits.ringUntil, now))) })
        .from(visits)
        .where(and(eq(visits.societyId, society.id), inArray(visits.status, ['inside', 'waiting']))),
      db.select({ n: count() }).from(parcels).where(and(eq(parcels.societyId, society.id), eq(parcels.status, 'held'))),
      turnout(db, society.id, now),
      db
        .select({ today: countIf(eq(workOrders.dueOn, today)), overdue: countIf(lt(workOrders.dueOn, today)) })
        .from(workOrders)
        .where(and(eq(workOrders.societyId, society.id), inArray(workOrders.status, ['due', 'in_progress']), lte(workOrders.dueOn, today))),
      db
        .select({ id: compliances.id, title: compliances.title, expiresOn: compliances.expiresOn })
        .from(compliances)
        .where(and(eq(compliances.societyId, society.id), isNull(compliances.archivedAt), lte(compliances.expiresOn, addDays(today, LICENCE_NOTICE_DAYS))))
        .orderBy(asc(compliances.expiresOn))
        .limit(20),
      db.select({ n: count() }).from(residents).where(and(eq(residents.societyId, society.id), eq(residents.status, 'pending'))),
      db.select({ n: count() }).from(payments).where(and(eq(payments.societyId, society.id), eq(payments.status, 'submitted'))),
      toDecide(ctx, now),
    ])
    const n = figures(tallies.get(society.id)!, now)
    const b = n.before
    return {
      now,
      complaints: {
        open: n.open, late: n.late, dueToday: n.dueToday, unassigned: n.unassigned, emergencies: n.emergencies, lateLastWeek: n.lateLastWeek,
        fixed: n.fixed, onTimePct: n.onTimePct, firstVisitPct: n.firstVisitPct, before: { open: b.open, late: b.late, fixed: b.fixed, onTimePct: b.onTimePct, firstVisitPct: b.firstVisitPct },
      },
      gate: { inside: gate!.inside, ringing: gate!.ringing, parcelsHeld: held!.n, answeredPct: n.gateAnsweredPct, overrides: n.gateOverrides, before: { answeredPct: b.gateAnsweredPct, overrides: b.gateOverrides } },
      staff,
      upkeep: upkeep!,
      licences: licences.map((l) => ({ ...l, daysLeft: daysBetween(today, l.expiresOn) })),
      requests: waiting!.n,
      decide,
      nps: { score: n.nps, answers: n.npsAnswers, quarter: n.npsQuarter, before: b.nps },
      money: me.can('bill.view')
        ? {
            month: istMonth(now), billedPaise: n.billedPaise, billedPaidPaise: n.billedPaidPaise, collectionPct: n.collectionPct, collectedPaise: n.collectedPaise, overduePaise: n.overduePaise, flatsOverdue: n.flatsOverdue, toCheck: claims!.n,
            before: { collectionPct: b.collectionPct, collectedPaise: b.collectedPaise, overduePaise: b.overduePaise },
          }
        : null,
    }
  }),

  /** Every flat with a level from 0 to 4 and a short reason, to paint on the building. */
  facade: allow('society.dashboard').input(z.object({ lens: z.enum(LENSES) })).query(async ({ ctx, input: { lens } }) => {
    const { db, society, me, platform } = ctx
    const lenses = lensesFor(me)
    if (!lenses.includes(lens)) throw notAllowed()
    const [list, flats, shade] = await Promise.all([
      db.select({ id: towers.id, name: towers.name, floors: towers.floors, perFloor: towers.perFloor }).from(towers).where(eq(towers.societyId, society.id)).orderBy(asc(towers.sort), asc(towers.name)),
      db
        .select({ id: units.id, towerId: units.towerId, floor: units.floor, place: units.place, number: units.number, label: units.label, occupancy: units.occupancy })
        .from(units)
        .where(eq(units.societyId, society.id))
        .orderBy(asc(units.floor), asc(units.place)),
      lens === 'occupancy' ? null : shades[lens](db, society, platform.now()),
    ])
    const clear: Shade = { level: 0, reason: lens === 'occupancy' ? '' : CLEAR[lens] }
    const painted = flats.map(({ occupancy, ...u }) => ({ ...u, ...(shade ? (shade.get(u.id) ?? clear) : LIVED_IN[occupancy]) }))
    return {
      lens,
      lenses,
      legend: LEVELS[lens].map((label, level) => ({ level, label, flats: painted.filter((u) => u.level === level).length })).filter((l) => l.label),
      towers: list.map((t) => ({ ...t, flats: painted.filter((u) => u.towerId === t.id) })),
      /** Complaints that belong to no flat: lifts, gardens, lobbies. */
      common: lens === 'complaints' ? (shade?.get('') ?? clear) : null,
    }
  }),

  /** The last week, newest first, in sentences. Each part shows only to roles that may open that part of the app. */
  feed: allow('society.dashboard').query(async ({ ctx }) => {
    const { db, society, me, platform } = ctx
    const now = platform.now()
    const since = new Date(now.getTime() - FEED_DAYS * DAY)
    // Whoever writes notices sees them all. Everyone else is told of the ones they may open: a notice for staff is not news for the committee.
    const meant = me.can('notice.publish') ? undefined : await meantForMe(ctx)
    const parts = await Promise.all(feedSources.filter((s) => !s.needs || me.can(s.needs)).map((s) => s.read(db, society, me, since, now, meant)))
    const all = parts.flat().sort((a, b) => b.at.getTime() - a.at.getTime())
    return { items: all.slice(0, FEED_SIZE), more: all.length > FEED_SIZE }
  }),

  settings: allow('society.settings').query(async ({ ctx }) => {
    const { settings, id, name, code, kind, tree, city, state, address, pincode, status, liveOn } = ctx.society
    return {
      society: { id, name, code, kind, tree, city, state, address, pincode, status, liveOn },
      settings,
      /** The most late interest this society may charge, in percent a month. */
      lateInterestCap: lateInterestCap(state),
      /** Once bills have gone out, the upkeep rate moves to `billing.changeRates`, and a higher fee or reserve needs a consent note. */
      ratesLocked: await ratesLocked(ctx.db, id),
    }
  }),

  /**
   * Saves one or more sections. Sections left out stay as they are. With `was`, the settings the form began with, only what differs from that
   * counts, so two people can change the same page at the same time. It is compared and never saved.
   */
  saveSettings: allow('society.settings')
    .input(z.object({ ...sections, consentNote: f.line(200), was: z.custom<Partial<SocietySettings>>((x) => typeof x === 'object' && x !== null) }).partial())
    .mutation(async ({ ctx, input }) => {
      const { db, society, me, platform } = ctx
      const { consentNote = '', was, ...given } = input
      const saved = await db.transaction(async (tx) => {
        const [row] = await tx.select({ settings: societies.settings }).from(societies).where(eq(societies.id, society.id)).for('no key update')
        const before = row!.settings
        const after = besideOthers(before, given, was)
        if (given.billing) checkBilling(before.billing, after.billing, society.state, await ratesLocked(tx, society.id), consentNote)
        const changes = settingChanges(before, after)
        if (!changes.length) return { changes, settings: before }
        await tx.update(societies).set({ settings: after }).where(eq(societies.id, society.id))
        // Lower interest reaches back to bills that are already late, and what somebody has paid above it moves to their next bill.
        if (after.billing.lateMonthlyPct < before.billing.lateMonthlyPct) await settleLate(tx, society, platform.now())
        const words = changes.map((c) => `${c.label} from ${c.from} to ${c.to}`).join('; ')
        await audit(tx, me, 'settings.save', 'society', society.id, `${me.name} changed ${words}${consentNote ? `. Consent: ${consentNote}` : ''}`, { changes, consentNote })
        return { changes, settings: after }
      })
      if (saved.changes.length) touch(ctx, society.orgId, society.id, ['society', 'me', 'gate', 'tickets', 'billing', 'amenities', 'care'])
      return saved
    }),

  audit: allow('audit.view').input(auditInput).query(({ ctx, input }) => auditTrail(ctx.db, eq(auditLog.societyId, ctx.society.id), input)),
})
