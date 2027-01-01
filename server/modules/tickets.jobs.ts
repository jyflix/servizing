import { and, asc, eq, inArray, isNull, lt, lte, or, sql } from 'drizzle-orm'
import { SLA } from '@shared/catalog'
import { newId } from '@shared/ids'
import { say } from '@shared/say'
import { serviceMinutesBetween } from '@shared/sla'
import { clockOf } from '@shared/ticketClock'
import { HOUR } from '@shared/time'
import { ESCALATION, OPEN_STATUSES, type Priority, type TicketStatus } from '@shared/tickets'
import type { Services, Society } from '../core/context'
import { liveSocieties, type Job } from '../core/jobs'
import { notify } from '../core/notify'
import { schema } from '../db/client'
import { jobOf, linkTo, refreshScreens } from './tickets.create'
import { belongs, dueAt, itemColumns, ownersOf } from './tickets.view'

const { tickets, ticketEvents, units, societies } = schema
/** Open work whose clock is running. */
const RUNNING: TicketStatus[] = OPEN_STATUSES.filter((s) => s !== 'on_hold')

interface Lateness {
  status: TicketStatus
  priority: Priority
  clockFrom: Date
  respondBy: Date
  respondedAt: Date | null
  resolveBy: Date
  heldAt: Date | null
  heldMs: number
  resolvedAt: Date | null
}
const unanswered = (t: Lateness, now: Date) => !t.respondedAt && t.respondBy < now

/**
 * How far up the ladder a complaint belongs right now: 1 when nobody took it up in time or three quarters of the time is gone,
 * 2 past the deadline, 3 at one and a half times the time allowed. 0 while all is well. All of it is counted on the clock the
 * promise was made on, so an ordinary job does not run late over night.
 */
export function lateLevel(t: Lateness, now: Date): number {
  const clock = clockOf(t, now.getTime())
  if (clock.state === 'paused' || clock.state === 'done') return 0
  if (clock.leftMs < 0) {
    const { always } = SLA[t.priority]
    const over = serviceMinutesBetween(new Date(now.getTime() + clock.leftMs), now, always)
    return over >= serviceMinutesBetween(t.clockFrom, t.resolveBy, always) / 2 ? 3 : 2
  }
  return clock.used >= 0.75 || unanswered(t, now) ? 1 : 0
}
const WHY = {
  nobody: say('Nobody has taken it up in time', 'समय पर किसी ने काम नहीं उठाया'),
  nearly: say('Three quarters of its time is gone', 'तीन चौथाई समय निकल चुका है'),
  past: say('It is past its deadline', 'समय सीमा निकल चुकी है'),
  half: say('It has taken one and a half times as long as promised', 'तय समय से डेढ़ गुना समय लग चुका है'),
}
export const why = (level: number, t: Lateness, now: Date): string =>
  level === 3 ? WHY.half : level === 2 ? WHY.past : unanswered(t, now) ? WHY.nobody : WHY.nearly

/** Tells the next person up when a complaint is running late. Every level speaks once. */
async function escalate(s: Services): Promise<void> {
  const now = s.platform.now()
  const stamp = sql`${now.toISOString()}::timestamptz`
  const found = await s.db
    .select({
      id: tickets.id, number: tickets.number, title: tickets.title, category: tickets.category, sub: tickets.sub, place: tickets.place, unit: units.label, unitId: tickets.unitId, raisedBy: tickets.raisedBy, assigneeId: tickets.assigneeId, priority: tickets.priority, status: tickets.status, escalation: tickets.escalation,
      clockFrom: itemColumns.clockFrom, respondBy: tickets.respondBy, respondedAt: tickets.respondedAt, resolveBy: tickets.resolveBy, heldAt: tickets.heldAt, heldMs: tickets.heldMs, resolvedAt: tickets.resolvedAt, societyId: tickets.societyId, orgId: societies.orgId,
    })
    .from(tickets)
    .innerJoin(societies, eq(societies.id, tickets.societyId))
    .leftJoin(units, eq(units.id, tickets.unitId))
    .where(
      and(
        inArray(tickets.status, RUNNING),
        lt(tickets.escalation, ESCALATION.length),
        // Leaves out everything that is clearly on time; `lateLevel` has the last word. The last quarter of the working time can
        // begin up to fifteen hours before three quarters of the hours have gone, because the nights do not count.
        or(and(isNull(tickets.respondedAt), lt(tickets.respondBy, now)), sql`${stamp} >= ${tickets.createdAt} + (${dueAt} - ${tickets.createdAt}) * 0.75 - interval '15 hours'`),
      ),
    )
    .orderBy(asc(tickets.escalation), asc(tickets.resolveBy))
    .limit(2000)

  for (const t of found) {
    const level = lateLevel(t, now)
    const steps = ESCALATION.filter((e) => e.level > t.escalation && e.level <= level)
    if (!steps.length) continue
    const claimed = await s.db.transaction(async (tx) => {
      // Not when it has just been given another promise: the next round looks at that one.
      const [row] = await tx.update(tickets).set({ escalation: level }).where(and(eq(tickets.id, t.id), eq(tickets.escalation, t.escalation), eq(tickets.priority, t.priority), inArray(tickets.status, RUNNING))).returning({ id: tickets.id })
      if (!row) return false
      await tx.insert(ticketEvents).values(steps.map((e, i) => ({ id: newId('evt'), ticketId: t.id, actorRole: 'system' as const, kind: 'escalated' as const, note: why(e.level, t, now), data: { level: e.level, tell: e.tell }, createdAt: new Date(now.getTime() + i) })))
      return true
    })
    if (!claimed) continue
    for (const e of steps)
      await notify(s, { orgId: t.orgId, societyId: t.societyId, to: { roles: [e.tell] }, kind: 'ticket_late', params: { ...jobOf(t), why: why(e.level, t, now) }, link: linkTo(t.id), tag: `ticket-${t.id}`, urgent: t.priority === 'emergency' })
    refreshScreens(s, { id: t.societyId, orgId: t.orgId }, t, [t.assigneeId])
  }
}

/** Silence is taken as "yes, it is fixed" once the society's waiting time is over. The resident can still reopen it. */
async function closeQuietOnes(s: Services, society: Society): Promise<void> {
  const now = s.platform.now()
  const { autoCloseHours, reopenDays } = society.settings.helpdesk
  if (!autoCloseHours) return
  const closed = await s.db.transaction(async (tx) => {
    const ids = await tx
      .update(tickets)
      .set({ status: 'closed', closedAt: now, updatedAt: now })
      .where(and(eq(tickets.societyId, society.id), eq(tickets.status, 'resolved'), lte(tickets.resolvedAt, new Date(now.getTime() - autoCloseHours * HOUR))))
      .returning({ id: tickets.id })
    if (!ids.length) return []
    const done = await tx
      .select({ id: tickets.id, title: tickets.title, unitId: tickets.unitId, raisedBy: tickets.raisedBy, ...belongs })
      .from(tickets)
      .innerJoin(societies, eq(societies.id, tickets.societyId))
      .where(inArray(tickets.id, ids.map((t) => t.id)))
    await tx.insert(ticketEvents).values(done.map((t) => ({ id: newId('evt'), ticketId: t.id, actorRole: 'system' as const, kind: 'closed' as const, note: `Closed by itself after ${autoCloseHours} hours without an answer.`, data: { silence: true }, createdAt: now })))
    return done
  })
  for (const t of closed) await notify(s, { orgId: society.orgId, societyId: society.id, to: ownersOf(t), kind: 'ticket_closed', params: { title: t.title, how: 'silence', days: reopenDays }, link: linkTo(t.id), tag: `ticket-${t.id}`, topic: 'tickets' })
  for (const t of closed) refreshScreens(s, society, t)
}

export const ticketJobs: Job[] = [
  { name: 'tickets.escalate', every: { seconds: 60 }, run: escalate },
  {
    name: 'tickets.autoclose',
    every: { seconds: 3600 },
    run: async (s) => {
      for (const society of await liveSocieties(s)) await closeQuietOnes(s, society)
    },
  },
]
