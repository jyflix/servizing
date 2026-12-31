import { and, asc, count, desc, eq, gt, gte, inArray, isNotNull, isNull, lte, ne, or, sql, type SQL } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { z } from 'zod'
import { SKILLS, type Skill } from '@shared/catalog'
import { AWAY, currentDuty, DAY_LABELS, dayStatus, dutyState, fmtMetres, fmtSpan, metresBetween, minutesLate, punchOpens, shiftHours, SHIFTS, shiftSpan, spanHi, weekOf, type DayStatus, type Duty, type RosterShift } from '@shared/duty'
import * as f from '@shared/forms'
import { newId, secretToken, sha256 } from '@shared/ids'
import { plural, share } from '@shared/money'
import { can, roleInfo, STAFF_ROLES, type Role } from '@shared/roles'
import { inEnglish, inHindi, say } from '@shared/say'
import { heldAfterResume } from '@shared/sla'
import { addDays, atTime, DAY, daysBetween, daysInMonth, fmtTime, HOUR, istDay, istMonth, MINUTE, startOfDay } from '@shared/time'
import { OPEN_STATUSES } from '@shared/tickets'
import { audit } from '../core/audit'
import type { Services, Society } from '../core/context'
import type { Job } from '../core/jobs'
import { notify, touch } from '../core/notify'
import { signOutEverywhere } from '../core/session'
import type { InSociety } from '../core/trpc'
import { allow, conflict, notFound, refuse, router } from '../core/trpc'
import { schema, type Db } from '../db/client'
import { countIf, inOneVisit, inTime } from './society'
import { heldFor } from './tickets.act'

const { users, memberships, societies, sessions, invites, units, tickets, ticketEvents, attendance, roster, leaves, kudos, patrols, upkeepPlans, workOrders } = schema
const decider = alias(users, 'decider')

const LINK_DAYS = 7
/** An average of fewer ratings than this says more about luck than about the person. */
const RATINGS_NEEDED = 5
const MAX_STAFF = 500
const OPEN = [...OPEN_STATUSES]
const AWAY_STATUSES = [...AWAY]
const OFFICE: Role[] = ['supervisor', 'helpdesk', 'admin', 'hq']

const { day } = f
const skillList = z.array(z.enum(Object.keys(SKILLS) as [Skill, ...Skill[]])).max(10)

// ── People ───────────────────────────────────────────────────────────

/** A staff member as every list shows them. Someone with two roles here has two rows, one for each. */
const staffColumns = {
  id: memberships.id, userId: users.id, name: users.name, phone: users.phone, photoId: users.photoId, role: memberships.role, title: memberships.title, skills: memberships.skills, shift: memberships.shift, post: memberships.post,
  status: memberships.status, since: memberships.createdAt, lastSeenAt: users.lastSeenAt,
  /** False until they open their joining link or sign in some other way. */
  joined: sql<boolean>`(${users.lastSeenAt} is not null or exists (select 1 from ${sessions} where ${sessions.userId} = ${users.id}))`,
}
const selectStaff = (ctx: InSociety, where?: SQL) =>
  ctx.db
    .select(staffColumns)
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.societyId, ctx.society.id), inArray(memberships.role, [...STAFF_ROLES]), where))
    .orderBy(asc(memberships.status), asc(users.name), asc(memberships.createdAt))
    .limit(MAX_STAFF)
type Staff = Awaited<ReturnType<typeof selectStaff>>[number]

async function findStaff(ctx: InSociety, id: string): Promise<Staff> {
  const [p] = await selectStaff(ctx, eq(memberships.id, id))
  if (!p) throw notFound('person')
  return p
}

/** The roster and the attendance book have one line per person, however many roles they hold. */
const once = (people: Staff[]) => people.filter((p, i) => people.findIndex((q) => q.userId === p.userId) === i)

/** What the grids show beside a person's days. */
const brief = (p: Staff) => ({ id: p.id, userId: p.userId, name: p.name, photoId: p.photoId, role: p.role, title: p.title })

/** Everyone who watches the team, and the people it is about. */
const tellTeam = (ctx: InSociety, userIds: string[] = []) => touch(ctx, ctx.society.orgId, ctx.society.id, ['team', 'society'], { roles: OFFICE, userIds })

// ── Days ─────────────────────────────────────────────────────────────

interface DayRow extends Duty {
  post: string
  metres: number | null
  note: string
  markedBy: string | null
}
type Worker = Pick<Staff, 'userId' | 'shift' | 'post'> & { since?: Date }

/** What the app itself notes when somebody comes in. */
const PUNCH_NOTES = {
  dayOff: say('Came in on a day off', 'छुट्टी के दिन आए'),
  onLeave: say('Came in while on leave', 'छुट्टी पर थे, फिर भी आए'),
  nowhere: say('Location not shared', 'लोकेशन नहीं मिली'),
}
/** A note from the book for this reader: the app's own in their language, anybody else's as it was written. */
function readNote(ctx: InSociety, note: string): string {
  const hi = note.split('. ').map(inHindi)
  return ctx.t(note, hi.every(Boolean) ? hi.join('। ') : note)
}
/** The other way round: the sheet for a day sends the note back as it was read, and the book keeps the app's own words in English. */
function keepNote(note: string): string {
  const en = note.split('। ').map(inEnglish)
  return en.every(Boolean) ? en.join('. ') : note
}

/** What was planned and what happened for these people, first day to last. Where nothing is rostered, their normal shift stands. */
async function dutiesOf(ctx: InSociety, people: Worker[], from: string, to: string) {
  const { db, society } = ctx
  const ids = ['-', ...people.map((p) => p.userId)]
  const planned = await db
    .select({ userId: roster.userId, day: roster.day, shift: roster.shift, post: roster.post })
    .from(roster)
    .where(and(eq(roster.societyId, society.id), inArray(roster.userId, ids), gte(roster.day, from), lte(roster.day, to)))
  const written = await db
    .select({ userId: attendance.userId, day: attendance.day, status: attendance.status, inAt: attendance.inAt, outAt: attendance.outAt, metres: attendance.metres, note: attendance.note, markedBy: users.name })
    .from(attendance)
    .leftJoin(users, eq(users.id, attendance.byUserId))
    .where(and(eq(attendance.societyId, society.id), inArray(attendance.userId, ids), gte(attendance.day, from), lte(attendance.day, to)))
  const plan = new Map(planned.map((r) => [`${r.userId} ${r.day}`, r]))
  const book = new Map(written.map((a) => [`${a.userId} ${a.day}`, a]))
  const usual = new Map(people.map((p) => [p.userId, p]))
  return (userId: string, day: string): DayRow => {
    const p = usual.get(userId)!
    const r = plan.get(`${userId} ${day}`)
    const a = book.get(`${userId} ${day}`)
    return {
      day, shift: r?.shift ?? p.shift, usual: p.shift, rostered: Boolean(r), post: r?.post || p.post,
      status: a?.status ?? null, inAt: a?.inAt ?? null, outAt: a?.outAt ?? null, metres: a?.metres ?? null, note: readNote(ctx, a?.note ?? ''), markedBy: a?.markedBy ?? null,
    }
  }
}
type Duties = Awaited<ReturnType<typeof dutiesOf>>

const rightNow = (duties: Duties, userId: string, now: Date): DayRow => currentDuty(now, duties(userId, addDays(istDay(now), -1)), duties(userId, istDay(now)))

/** A day as screens show it. `status` is what counts; `marked` says whether somebody recorded it or it follows from the roster. */
const showDay = (d: DayRow, now: Date, since?: Date) => ({
  day: d.day, shift: d.shift, post: d.post, rostered: d.rostered, state: dutyState(d, now, since && istDay(since)), status: dayStatus(d, now), marked: d.status !== null, inAt: d.inAt, outAt: d.outAt,
  lateBy: d.status === 'late' && d.inAt ? minutesLate(d, d.inAt) : 0,
  minutes: d.inAt && d.outAt ? Math.round((d.outAt.getTime() - d.inAt.getTime()) / MINUTE) : 0,
  metres: d.metres, note: d.note, markedBy: d.markedBy,
})

function totalsOf(days: { status: DayStatus | null; minutes: number }[]) {
  const n = (s: DayStatus) => days.filter((d) => d.status === s).length
  return { present: n('present'), late: n('late'), halfDay: n('half_day'), leave: n('leave'), absent: n('absent'), weekOff: n('week_off'), minutes: days.reduce((sum, d) => sum + d.minutes, 0) }
}

/** An operation or a death in the family is for those who decide on leave, not for everyone who may look up a phone number. */
const seesWhy = (ctx: InSociety): boolean => ctx.me.can('attendance.manage') || ctx.me.can('staff.manage')
/** A day in the book for whoever looks on. The note on a day of leave is the reason that was given for it. */
const withWhy = <D extends { note: string }>(ctx: InSociety, d: D): D => (seesWhy(ctx) ? d : { ...d, note: '' })

const daysOfMonth = (month: string) => Array.from({ length: daysInMonth(month) }, (_, i) => addDays(`${month}-01`, i))

/** One person's day, week and month, the same for them as for their supervisor. */
async function bookOf(ctx: InSociety, p: Worker) {
  const now = ctx.platform.now()
  const month = istMonth(now)
  const days = [...daysOfMonth(month), ...weekOf(addDays(istDay(now), -1)), ...weekOf(istDay(now))].sort()
  const duties = await dutiesOf(ctx, [p], days[0]!, days.at(-1)!)
  const duty = rightNow(duties, p.userId, now)
  const shown = daysOfMonth(month).map((d) => showDay(duties(p.userId, d), now, p.since))
  return { duty, today: showDay(duty, now, p.since), week: weekOf(duty.day).map((d) => showDay(duties(p.userId, d), now, p.since)), month: { month, days: shown, totals: totalsOf(shown) } }
}

const myself = (ctx: InSociety): Worker => ({ userId: ctx.me.userId, shift: ctx.member.shift, post: ctx.member.post, since: ctx.member.createdAt })

async function myDuty(ctx: InSociety): Promise<DayRow> {
  const now = ctx.platform.now()
  return rightNow(await dutiesOf(ctx, [myself(ctx)], addDays(istDay(now), -1), istDay(now)), ctx.me.userId, now)
}

const oneDayEach = [attendance.societyId, attendance.userId, attendance.day]

// ── Work ─────────────────────────────────────────────────────────────

/** Open jobs, this month's results and ratings, for each person. */
async function workOf(ctx: InSociety, userIds: string[]) {
  const doneThisMonth = and(inArray(tickets.status, ['resolved', 'closed']), gte(tickets.resolvedAt, startOfDay(`${istMonth(ctx.platform.now())}-01`)))
  const found = await ctx.db
    .select({
      userId: tickets.assigneeId, openJobs: countIf(inArray(tickets.status, OPEN)), done: countIf(doneThisMonth), onTime: countIf(and(doneThisMonth, inTime)), firstVisit: countIf(and(doneThisMonth, inOneVisit)),
      ratings: count(tickets.rating), average: sql<number | null>`avg(${tickets.rating})::float8`,
    })
    .from(tickets)
    .where(and(eq(tickets.societyId, ctx.society.id), inArray(tickets.assigneeId, ['-', ...userIds])))
    .groupBy(tickets.assigneeId)
  const byUser = new Map(found.map((w) => [w.userId, w]))
  return (userId: string) => {
    const w = byUser.get(userId)
    return {
      openJobs: w?.openJobs ?? 0, done: w?.done ?? 0, onTimePct: share(w?.onTime ?? 0, w?.done ?? 0), firstVisitPct: share(w?.firstVisit ?? 0, w?.done ?? 0), ratings: w?.ratings ?? 0,
      rating: w && w.ratings >= RATINGS_NEEDED && w.average !== null ? Math.round(w.average * 10) / 10 : null,
    }
  }
}

/** Thank-you cards for one person, with who sent them and for which job. */
const kudosFor = (ctx: InSociety, userId: string, limit: number) =>
  ctx.db
    .select({ id: kudos.id, kind: kudos.kind, note: kudos.note, from: users.name, unit: units.label, ticketId: tickets.id, number: tickets.number, title: tickets.title, createdAt: kudos.createdAt })
    .from(kudos)
    .innerJoin(users, eq(users.id, kudos.fromUserId))
    .leftJoin(tickets, and(eq(tickets.id, kudos.ticketId), eq(tickets.societyId, kudos.societyId)))
    .leftJoin(units, eq(units.id, tickets.unitId))
    .where(and(eq(kudos.societyId, ctx.society.id), eq(kudos.toUserId, userId)))
    .orderBy(desc(kudos.createdAt))
    .limit(limit)

/**
 * Gives up every open job of somebody who is away, so no flat waits for a person who is not coming. Nobody has answered
 * for these jobs any more, so they climb the escalation ladder again until someone does.
 */
async function returnJobs(db: Db, p: { userId: string; name: string; societyId: string }, by: { userId: string | null; role: Role | 'system' }, now: Date) {
  const theirs = await db
    .select({ id: tickets.id, unitId: tickets.unitId, priority: tickets.priority, resolveBy: tickets.resolveBy, heldMs: tickets.heldMs, heldAt: tickets.heldAt })
    .from(tickets)
    .where(and(eq(tickets.societyId, p.societyId), eq(tickets.assigneeId, p.userId), inArray(tickets.status, OPEN)))
    .for('update')
  if (!theirs.length) return []
  await db.update(tickets).set({ status: 'new', assigneeId: null, respondedAt: null, heldAt: null, holdReason: '', updatedAt: now }).where(inArray(tickets.id, theirs.map((t) => t.id)))
  for (const t of theirs) {
    if (!t.heldAt) continue
    await db.update(tickets).set(heldFor(heldAfterResume({ ...t, heldAt: t.heldAt }, now), t.resolveBy)).where(eq(tickets.id, t.id))
  }
  // `offHold` marks where a wait ended, for whoever adds up how long the job really stood still.
  await db.insert(ticketEvents).values(theirs.map((t) => ({ id: newId('evt'), ticketId: t.id, actorId: by.userId, actorRole: by.role, kind: 'comment' as const, note: `${p.name} is not available, so this job is waiting for someone else.`, data: { offHold: t.heldAt !== null, hi: `${p.name} उपलब्ध नहीं हैं, इसलिए यह काम किसी और को मिलेगा।` }, createdAt: now })))
  return theirs
}

/** Tells the people who hand out work that these jobs need someone new, and refreshes every screen that shows them. */
async function announceReturned(services: Services, society: Pick<Society, 'id' | 'orgId'>, name: string, jobs: { unitId: string | null }[], except?: string) {
  if (!jobs.length) return
  await notify(services, { orgId: society.orgId, societyId: society.id, to: { roles: ['supervisor', 'helpdesk'], except }, kind: 'jobs_returned', params: { name, count: jobs.length }, link: '/complaints?status=new' })
  // A job in a shared area may be on anybody's screen.
  const everyone = jobs.some((t) => !t.unitId)
  touch(services, society.orgId, society.id, ['tickets', 'society'], everyone ? undefined : { roles: ['technician', ...OFFICE], unitIds: jobs.flatMap((t) => t.unitId ?? []) })
}

/** Takes a name off the plans and the open checks. From then on those are for anybody of the trade. */
async function leaveUpkeep(db: Db, societyId: string, userId: string) {
  await db.update(upkeepPlans).set({ assigneeId: null }).where(and(eq(upkeepPlans.societyId, societyId), eq(upkeepPlans.assigneeId, userId)))
  await db.update(workOrders).set({ assigneeId: null, status: 'due', startedAt: null }).where(and(eq(workOrders.societyId, societyId), eq(workOrders.assigneeId, userId), inArray(workOrders.status, ['due', 'in_progress'])))
}

// ── Joining links ────────────────────────────────────────────────────

/**
 * Whether this person has a role somewhere the caller has no say. A joining link signs in as the whole person, and a new
 * number decides who can sign in as them, so neither may be handed out from here: it would open the other door too.
 */
async function hasOtherRoles(db: Db, ctx: InSociety, userId: string): Promise<boolean> {
  const { society, me } = ctx
  const hats = await db.select({ orgId: memberships.orgId, societyId: memberships.societyId }).from(memberships).where(and(eq(memberships.userId, userId), eq(memberships.status, 'active')))
  return hats.some((h) => h.orgId !== society.orgId || h.societyId === null || (me.role !== 'hq' && h.societyId !== society.id))
}

const openLinks = (membershipId: string, now: Date) => and(eq(invites.membershipId, membershipId), isNull(invites.usedAt), gt(invites.expiresAt, now))

/** A link that signs one person in, once. Any earlier link for the same role stops working. */
async function makeLink(db: Db, ctx: InSociety, userId: string, membershipId: string) {
  const now = ctx.platform.now()
  const token = secretToken()
  const expiresAt = new Date(now.getTime() + LINK_DAYS * DAY)
  await db.update(invites).set({ expiresAt: now }).where(openLinks(membershipId, now))
  await db.insert(invites).values({ id: newId('inv'), tokenHash: await sha256(token), userId, membershipId, createdBy: ctx.me.userId, expiresAt, createdAt: now })
  return { token, expiresAt }
}

const requireSkill = (role: Role, skills: string[]) => {
  if (role === 'technician' && !skills.length) throw refuse('Choose at least one skill, so the right jobs reach them.', 'कम से कम एक हुनर चुनें, ताकि सही काम उन तक पहुंचे।')
}

// ── Roster ───────────────────────────────────────────────────────────

const shiftWords = (shift: RosterShift, lang: 'en' | 'hi') => (shift === 'OFF' ? DAY_LABELS.week_off[lang] : `${SHIFTS[shift][lang]}, ${shiftHours(shift, lang)}`)

/** One message per person, however many of their days changed. People whose message reads the same get it in one go. */
async function tellShifts(ctx: InSociety, changed: { userId: string; day: string; shift: RosterShift }[]) {
  const groups = new Map<string, { when: string; whenHi: string; userIds: string[] }>()
  for (const userId of new Set(changed.map((c) => c.userId))) {
    const theirs = changed.filter((c) => c.userId === userId).sort((a, b) => (a.day < b.day ? -1 : 1))
    const [first, last] = [theirs[0]!, theirs.at(-1)!]
    const words = (lang: 'en' | 'hi') => (theirs.length === 1 ? `${fmtSpan(first.day, first.day)}: ${shiftWords(first.shift, lang)}` : fmtSpan(first.day, last.day, lang))
    const group = groups.get(words('en')) ?? { when: words('en'), whenHi: words('hi'), userIds: [] }
    group.userIds.push(userId)
    groups.set(group.when, group)
  }
  for (const { userIds, ...params } of groups.values())
    await notify(ctx, { orgId: ctx.society.orgId, societyId: ctx.society.id, to: { userIds, except: ctx.me.userId }, kind: 'shifts_changed', params, link: '/duty' })
}

// ── Leave ────────────────────────────────────────────────────────────

const selectLeaves = (ctx: InSociety, where?: SQL) =>
  ctx.db
    .select({ id: leaves.id, userId: leaves.userId, name: users.name, photoId: users.photoId, fromDay: leaves.fromDay, toDay: leaves.toDay, reason: leaves.reason, status: leaves.status, decidedBy: decider.name, decidedAt: leaves.decidedAt, decisionNote: leaves.decisionNote, createdAt: leaves.createdAt })
    .from(leaves)
    .innerJoin(users, eq(users.id, leaves.userId))
    .leftJoin(decider, eq(decider.id, leaves.decidedBy))
    .where(and(eq(leaves.societyId, ctx.society.id), where))
    // What still needs an answer comes first.
    .orderBy(sql`${leaves.status} <> 'pending'`, desc(leaves.fromDay))
    .limit(100)
type LeaveRow = Awaited<ReturnType<typeof selectLeaves>>[number]
const showLeave = (l: LeaveRow) => ({ ...l, days: daysBetween(l.fromDay, l.toDay) + 1 })

/** Supervisors lead the crew and the guards. The leave of other supervisors and of the office is for the admin, and an admin's for a second one or for head office. */
const LED: readonly Role[] = ['technician', 'guard']
function mayDecideLeave({ me }: InSociety, userId: string, role: Role | null | undefined): boolean {
  if (userId === me.userId) return false
  if (me.role === 'admin') return true
  return role != null && (me.role === 'hq' ? role === 'admin' : LED.includes(role))
}
/** Who hears of my own request, and where they find it. */
async function whoAnswers({ db, me, member, society }: InSociety): Promise<{ roles: Role[]; at: string }> {
  if (LED.includes(me.role)) return { roles: ['supervisor', 'admin'], at: '' }
  if (me.role !== 'admin') return { roles: ['admin'], at: '' }
  const [second] = await db.select({ id: memberships.id }).from(memberships).where(and(eq(memberships.societyId, society.id), eq(memberships.role, 'admin'), eq(memberships.status, 'active'), ne(memberships.id, member.id))).limit(1)
  return second ? { roles: ['admin'], at: '' } : { roles: ['hq'], at: `/hq/society/${society.id}` }
}

export const teamRouter = router({
  // ── Who works here ─────────────────────────────────────────────────
  /** Everyone on the team with what they are doing right now, how much is on their plate and how it is going. */
  staff: allow('staff.view').query(async ({ ctx }) => {
    const now = ctx.platform.now()
    const people = await selectStaff(ctx)
    const duties = await dutiesOf(ctx, once(people), addDays(istDay(now), -1), istDay(now))
    const work = await workOf(ctx, people.map((p) => p.userId))
    return { items: people.map((p) => ({ ...p, ...work(p.userId), today: p.status === 'active' ? withWhy(ctx, showDay(rightNow(duties, p.userId, now), now, p.since)) : null })), more: people.length === MAX_STAFF }
  }),

  person: allow('staff.view').input(z.object({ id: f.id })).query(async ({ ctx, input }) => {
    const { db, society, platform } = ctx
    const p = await findStaff(ctx, input.id)
    const { today, week, month } = await bookOf(ctx, p)
    const work = await workOf(ctx, [p.userId])
    const jobs = await db
      .select({
        id: tickets.id, number: tickets.number, title: tickets.title, unit: units.label, place: tickets.place, priority: tickets.priority, status: tickets.status,
        createdAt: tickets.createdAt, resolveBy: tickets.resolveBy, heldAt: tickets.heldAt, heldMs: tickets.heldMs, resolvedAt: tickets.resolvedAt,
      })
      .from(tickets)
      .leftJoin(units, eq(units.id, tickets.unitId))
      .where(and(eq(tickets.societyId, society.id), eq(tickets.assigneeId, p.userId), inArray(tickets.status, OPEN)))
      .orderBy(asc(tickets.resolveBy))
      .limit(50)
    const [rounds] = await db
      .select({ done: countIf(eq(patrols.status, 'done')), incomplete: countIf(eq(patrols.status, 'incomplete')) })
      .from(patrols)
      .where(and(eq(patrols.societyId, society.id), eq(patrols.guardId, p.userId), gte(patrols.startedAt, startOfDay(`${istMonth(platform.now())}-01`))))
    const theirLeaves = await selectLeaves(ctx, eq(leaves.userId, p.userId))
    return {
      ...p, ...work(p.userId), today: p.status === 'active' ? withWhy(ctx, today) : null, week: week.map((d) => withWhy(ctx, d)), month: { ...month, days: month.days.map((d) => withWhy(ctx, d)) },
      jobs, rounds: p.role === 'guard' ? rounds! : null, leaves: theirLeaves.slice(0, 10).map((l) => ({ ...showLeave(l), reason: seesWhy(ctx) ? l.reason : '' })), kudos: await kudosFor(ctx, p.userId, 10),
    }
  }),

  /** Adds someone to the team. A person who already uses the app elsewhere gets the role straight away and no link: see `hasOtherRoles`. */
  invite: allow('staff.manage')
    .input(z.object({ name: f.personName, phone: f.phone, role: z.enum(STAFF_ROLES), title: f.line(60).default(''), skills: skillList.default([]), shift: z.enum(memberships.shift.enumValues).default('G'), post: f.line(40).default('') }))
    .mutation(async ({ ctx, input }) => {
      const { db, society, platform } = ctx
      const { name, phone, ...hat } = input
      requireSkill(hat.role, hat.skills)
      const now = platform.now()
      const role = roleInfo[hat.role]
      const made = await db.transaction(async (tx) => {
        await tx.insert(users).values({ id: newId('usr'), name, phone, createdAt: now }).onConflictDoNothing()
        const [user] = await tx.select({ id: users.id, name: users.name }).from(users).where(eq(users.phone, phone))
        // A number that signed in before anybody added it has no name yet. Otherwise people keep the name they chose.
        if (!user!.name) await tx.update(users).set({ name }).where(eq(users.id, user!.id))
        const known = user!.name || name
        const [added] = await tx.insert(memberships).values({ id: newId('mem'), userId: user!.id, orgId: society.orgId, societyId: society.id, ...hat, createdAt: now }).onConflictDoNothing().returning({ id: memberships.id })
        const [back] = added
          ? [added]
          : await tx
              .update(memberships)
              .set({ ...hat, status: 'active' })
              .where(and(eq(memberships.userId, user!.id), eq(memberships.societyId, society.id), eq(memberships.role, hat.role), eq(memberships.status, 'suspended')))
              .returning({ id: memberships.id })
        if (!back) throw conflict(`${known} is already on the team as ${role.label}.`, `${known} टीम में पहले से हैं: ${role.labelHi}।`)
        const link = (await hasOtherRoles(tx, ctx, user!.id)) ? null : await makeLink(tx, ctx, user!.id, back.id)
        await audit(tx, ctx.me, 'staff.invite', 'membership', back.id, `${ctx.me.name} added ${known} to the team as ${role.label}`)
        return { id: back.id, userId: user!.id, name: known, phone, token: link?.token ?? null, expiresAt: link?.expiresAt ?? null }
      })
      if (!made.token) await notify(ctx, { orgId: society.orgId, societyId: society.id, to: { userIds: [made.userId] }, kind: 'role_added', params: { society: society.name, role: role.label, roleHi: role.labelHi }, link: '/' })
      tellTeam(ctx, [made.userId])
      return made
    }),

  reinvite: allow('staff.manage').input(z.object({ id: f.id })).mutation(async ({ ctx, input }) => {
    const p = await findStaff(ctx, input.id)
    if (p.status === 'suspended') throw refuse(`${p.name} is suspended. Restore them first.`, `${p.name} निलंबित हैं। पहले उन्हें वापस लाएं।`)
    if (await hasOtherRoles(ctx.db, ctx, p.userId)) throw refuse(`${p.name} also has a role elsewhere, so a link from here cannot open their account. Ask them to sign in with their own number.`, `${p.name} की भूमिका कहीं और भी है, इसलिए यहां का लिंक उनका अकाउंट नहीं खोल सकता। उनसे अपने नंबर से साइन इन करने को कहें।`)
    const link = await ctx.db.transaction((tx) => makeLink(tx, ctx, p.userId, p.id))
    await audit(ctx.db, ctx.me, 'staff.reinvite', 'membership', p.id, `${ctx.me.name} made a new joining link for ${p.name}`)
    return { name: p.name, phone: p.phone, ...link }
  }),

  /** A new phone number means a new sign-in: the old one may have been somebody else's all along. */
  update: allow('staff.manage')
    .input(z.object({ id: f.id, name: f.personName.optional(), phone: f.phone.optional(), role: z.enum(STAFF_ROLES).optional(), title: f.line(60).optional(), skills: skillList.optional(), shift: z.enum(memberships.shift.enumValues).optional(), post: f.line(40).optional() }))
    .mutation(async ({ ctx, input }) => {
      const { db, society, platform } = ctx
      const p = await findStaff(ctx, input.id)
      const isMe = p.userId === ctx.me.userId
      const to = { name: input.name ?? p.name, phone: input.phone ?? p.phone, role: input.role ?? p.role, title: input.title ?? p.title, skills: input.skills ?? p.skills, shift: input.shift ?? p.shift, post: input.post ?? p.post }
      const newRole = to.role !== p.role
      const changes = [
        to.name !== p.name && `name to ${to.name}`,
        to.phone !== p.phone && `number to ${f.maskPhone(to.phone)}`,
        newRole && `role to ${roleInfo[to.role].label}`,
        to.title !== p.title && `title to ${to.title || 'none'}`,
        to.skills.join() !== p.skills.join() && `skills to ${to.skills.map((s) => SKILLS[s as Skill].en).join(', ') || 'none'}`,
        to.shift !== p.shift && `shift to ${SHIFTS[to.shift].en}`,
        to.post !== p.post && `post to ${to.post || 'none'}`,
      ].filter(Boolean)
      if (!changes.length) return { jobsReturned: 0 }
      if (newRole && isMe) throw refuse('You cannot change your own role. Ask another admin or head office.', 'आप अपनी भूमिका खुद नहीं बदल सकते। किसी और एडमिन या मुख्यालय से कहें।')
      if (newRole || input.skills) requireSkill(to.role, to.skills)
      if (newRole) {
        const [taken] = await db.select({ id: memberships.id }).from(memberships).where(and(eq(memberships.userId, p.userId), eq(memberships.societyId, society.id), eq(memberships.role, to.role)))
        if (taken) throw conflict(`${p.name} already has that role here.`, `${p.name} के पास यहां यह भूमिका पहले से है।`)
      }
      if (to.name !== p.name || to.phone !== p.phone) {
        if (!isMe && (await hasOtherRoles(db, ctx, p.userId))) throw refuse(`${p.name} also has a role elsewhere, so only they can change their name or number.`, `${p.name} की भूमिका कहीं और भी है, इसलिए उनका नाम या नंबर सिर्फ़ उनके अपने अकाउंट से बदल सकता है।`)
        const [other] = await db.select({ id: users.id }).from(users).where(eq(users.phone, to.phone))
        if (other && other.id !== p.userId) throw conflict('That number already belongs to someone else.', 'यह नंबर पहले से किसी और का है।')
      }
      const jobs = await db.transaction(async (tx) => {
        await tx.update(memberships).set({ role: to.role, title: to.title, skills: to.skills, shift: to.shift, post: to.post }).where(eq(memberships.id, p.id))
        await tx.update(users).set({ name: to.name, phone: to.phone }).where(eq(users.id, p.userId))
        if (to.phone !== p.phone && !isMe) {
          await signOutEverywhere(tx, p.userId)
          await tx.update(invites).set({ expiresAt: platform.now() }).where(openLinks(p.id, platform.now()))
        }
        await audit(tx, ctx.me, 'staff.update', 'membership', p.id, `${ctx.me.name} changed ${p.name}: ${changes.join('; ')}`)
        if (newRole && !can(to.role, 'upkeep.work')) await leaveUpkeep(tx, society.id, p.userId)
        return newRole && !can(to.role, 'ticket.work') ? returnJobs(tx, { ...p, societyId: society.id }, ctx.me, platform.now()) : []
      })
      await announceReturned(ctx, society, p.name, jobs, ctx.me.userId)
      tellTeam(ctx)
      touch(ctx, society.orgId, society.id, ['me', 'team'], { userIds: [p.userId] })
      if (newRole) touch(ctx, society.orgId, society.id, ['assets'], { roles: ['technician', ...OFFICE] })
      return { jobsReturned: jobs.length }
    }),

  /** Shuts the door at once: signed out everywhere in this role, unused links dead, and their work given to others. */
  suspend: allow('staff.manage').input(z.object({ id: f.id, reason: f.line(160).default('') })).mutation(async ({ ctx, input }) => {
    const { db, society, platform } = ctx
    const now = platform.now()
    const p = await findStaff(ctx, input.id)
    if (p.userId === ctx.me.userId) throw refuse('You cannot suspend yourself. Ask another admin or head office.', 'आप खुद को निलंबित नहीं कर सकते। किसी और एडमिन या मुख्यालय से कहें।')
    const jobs = await db.transaction(async (tx) => {
      const [done] = await tx.update(memberships).set({ status: 'suspended' }).where(and(eq(memberships.id, p.id), eq(memberships.status, 'active'))).returning({ id: memberships.id })
      if (!done) throw conflict(`${p.name} is already suspended.`, `${p.name} पहले से निलंबित हैं।`)
      await tx.delete(sessions).where(eq(sessions.membershipId, p.id))
      await tx.update(invites).set({ expiresAt: now }).where(openLinks(p.id, now))
      await leaveUpkeep(tx, society.id, p.userId)
      await audit(tx, ctx.me, 'staff.suspend', 'membership', p.id, `${ctx.me.name} suspended ${p.name}${input.reason ? `: ${input.reason}` : ''}`)
      return returnJobs(tx, { ...p, societyId: society.id }, ctx.me, now)
    })
    await announceReturned(ctx, society, p.name, jobs, ctx.me.userId)
    tellTeam(ctx)
    touch(ctx, society.orgId, society.id, ['me'], { userIds: [p.userId] })
    touch(ctx, society.orgId, society.id, ['assets'], { roles: ['technician', ...OFFICE] })
    return { jobsReturned: jobs.length }
  }),
  restore: allow('staff.manage').input(z.object({ id: f.id })).mutation(async ({ ctx, input }) => {
    const p = await findStaff(ctx, input.id)
    const [done] = await ctx.db.update(memberships).set({ status: 'active' }).where(and(eq(memberships.id, p.id), eq(memberships.status, 'suspended'))).returning({ id: memberships.id })
    if (!done) throw conflict(`${p.name} is already active.`, `${p.name} का अकाउंट पहले से चालू है।`)
    await audit(ctx.db, ctx.me, 'staff.restore', 'membership', p.id, `${ctx.me.name} restored ${p.name}`)
    tellTeam(ctx, [p.userId])
    return { ok: true }
  }),

  // ── My day ─────────────────────────────────────────────────────────
  myDay: allow('attendance.mark').query(async ({ ctx }) => {
    const now = ctx.platform.now()
    const { duty, today, week, month } = await bookOf(ctx, myself(ctx))
    const opens = punchOpens(duty)
    const mine = await selectLeaves(ctx, eq(leaves.userId, ctx.me.userId))
    return {
      now, today, week, month,
      hours: duty.shift === 'OFF' ? null : shiftSpan(duty.day, duty.shift),
      punchOpensAt: opens,
      canPunchIn: !duty.inAt && (!duty.status || AWAY.includes(duty.status)) && (!opens || now >= opens),
      canPunchOut: Boolean(duty.inAt && !duty.outAt),
      /** Whether to ask the phone where it is before punching in. */
      checksPlace: ctx.society.settings.site.radiusMetres > 0,
      leaves: mine.slice(0, 20).map(showLeave),
    }
  }),

  punchIn: allow('attendance.mark').input(z.object({ lat: z.number().min(-90).max(90).nullish(), lng: z.number().min(-180).max(180).nullish() })).mutation(async ({ ctx, input }) => {
    const { db, society, platform } = ctx
    const now = platform.now()
    const d = await myDuty(ctx)
    if (d.inAt) throw conflict(`You have already punched in, at ${fmtTime(d.inAt)}.`, `आप ${fmtTime(d.inAt)} पर ड्यूटी शुरू कर चुके हैं।`)
    if (d.status && !AWAY.includes(d.status)) throw conflict(`${d.markedBy ?? 'Your supervisor'} has already marked you ${DAY_LABELS[d.status].en}.`, `${d.markedBy ?? 'सुपरवाइज़र'} ने आज आपकी हाज़िरी में पहले ही "${DAY_LABELS[d.status].hi}" लिख दिया है।`)
    const opens = punchOpens(d)
    if (d.shift !== 'OFF' && opens && now < opens) throw refuse(`Your shift is ${shiftHours(d.shift)}. You can punch in from ${fmtTime(opens)}. If you are standing in for someone, ask the supervisor to change the roster.`, `आपकी शिफ्ट ${shiftHours(d.shift, 'hi')} तक है। ड्यूटी ${fmtTime(opens)} से शुरू कर सकते हैं। किसी की जगह आए हैं तो सुपरवाइज़र से रोस्टर बदलने को कहें।`)

    const { lat, lng, radiusMetres } = society.settings.site
    const here = input.lat != null && input.lng != null ? { lat: input.lat, lng: input.lng } : null
    // An admin who has not set the place yet leaves it at zero, which is a spot in the ocean.
    const metres = here && (lat !== 0 || lng !== 0) ? metresBetween({ lat, lng }, here) : null
    if (radiusMetres > 0 && metres !== null && metres > radiusMetres) throw refuse(`You are ${fmtMetres(metres)} from ${society.name}. Punch in when you get here.`, `आप ${society.name} से ${fmtMetres(metres)} दूर हैं। यहां पहुंचकर ड्यूटी शुरू करें।`)

    // Nobody was expecting someone on leave or on a day off, so they cannot be late.
    const dayOff = d.shift === 'OFF' || d.status === 'week_off'
    const onLeave = d.status === 'leave'
    const late = !dayOff && !onLeave && minutesLate(d, now) > 0
    const note = [dayOff && PUNCH_NOTES.dayOff, onLeave && PUNCH_NOTES.onLeave, radiusMetres > 0 && !here && PUNCH_NOTES.nowhere].filter(Boolean).join('. ')
    const punch = { status: late ? ('late' as const) : ('present' as const), inAt: now, outAt: null, metres, note, byUserId: null }
    const [saved] = await db
      .insert(attendance)
      .values({ id: newId('att'), societyId: society.id, userId: ctx.me.userId, day: d.day, ...punch })
      .onConflictDoUpdate({ target: oneDayEach, set: punch, setWhere: inArray(attendance.status, AWAY_STATUSES) })
      .returning({ id: attendance.id })
    if (!saved) throw conflict('You have already punched in.', 'आप ड्यूटी पहले ही शुरू कर चुके हैं।')
    tellTeam(ctx, [ctx.me.userId])
    return showDay({ ...d, ...punch, note: readNote(ctx, note), markedBy: null }, now)
  }),
  punchOut: allow('attendance.mark').mutation(async ({ ctx }) => {
    const now = ctx.platform.now()
    const d = await myDuty(ctx)
    if (d.outAt) throw conflict(`You have already punched out, at ${fmtTime(d.outAt)}.`, `आप ${fmtTime(d.outAt)} पर ड्यूटी खत्म कर चुके हैं।`)
    if (!d.inAt) throw refuse('You have not punched in yet.', 'आपने अभी ड्यूटी शुरू नहीं की है।')
    const [saved] = await ctx.db
      .update(attendance)
      .set({ outAt: now })
      .where(and(eq(attendance.societyId, ctx.society.id), eq(attendance.userId, ctx.me.userId), eq(attendance.day, d.day), isNotNull(attendance.inAt), isNull(attendance.outAt)))
      .returning({ id: attendance.id })
    if (!saved) throw conflict('You have already punched out.', 'आप ड्यूटी पहले ही खत्म कर चुके हैं।')
    tellTeam(ctx, [ctx.me.userId])
    return showDay({ ...d, outAt: now }, now)
  }),

  /** Thank-you cards sent to me, and my rating once there are enough of them to be fair. */
  kudos: allow('attendance.mark').query(async ({ ctx }) => {
    const items = await kudosFor(ctx, ctx.me.userId, 50)
    const kinds = await ctx.db.select({ kind: kudos.kind, n: count() }).from(kudos).where(and(eq(kudos.societyId, ctx.society.id), eq(kudos.toUserId, ctx.me.userId))).groupBy(kudos.kind)
    const n = (kind: (typeof kinds)[number]['kind']) => kinds.find((k) => k.kind === kind)?.n ?? 0
    const { ratings, rating } = (await workOf(ctx, [ctx.me.userId]))(ctx.me.userId)
    return { items, more: items.length === 50, counts: { quick: n('quick'), polite: n('polite'), neat: n('neat'), extra_mile: n('extra_mile') }, ratings, rating, ratingsNeeded: RATINGS_NEEDED }
  }),

  // ── The attendance book ────────────────────────────────────────────
  /** One day in detail, or a whole month as a grid. People who have left still show for days they worked. */
  attendance: allow('attendance.manage').input(z.object({ day: day.optional(), month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, say('Pick a month.', 'महीना चुनें।')).optional() })).query(async ({ ctx, input }) => {
    const { db, society, platform } = ctx
    const now = platform.now()
    const days = input.month ? daysOfMonth(input.month) : [input.day ?? istDay(now)]
    const [from, to] = [days[0]!, days.at(-1)!]
    const worked = db.select({ userId: attendance.userId }).from(attendance).where(and(eq(attendance.societyId, society.id), gte(attendance.day, from), lte(attendance.day, to)))
    const found = await selectStaff(ctx, or(eq(memberships.status, 'active'), inArray(memberships.userId, worked)))
    const people = once(found)
    const duties = await dutiesOf(ctx, people, from, to)
    const more = found.length === MAX_STAFF
    if (input.month)
      return {
        view: 'month' as const, month: input.month, days, more,
        people: people.map((p) => {
          const cells = days.map((d) => {
            const { shift, status, marked, lateBy, minutes } = showDay(duties(p.userId, d), now, p.since)
            return { day: d, shift, status, marked, lateBy, minutes }
          })
          return { ...brief(p), since: istDay(p.since), cells, totals: totalsOf(cells) }
        }),
      }
    const rows = people
      // Whoever came later has no line in an earlier day's book, unless something was written for them.
      .filter((p) => istDay(p.since) <= from || duties(p.userId, from).rostered || duties(p.userId, from).status !== null)
      .map((p) => ({ ...brief(p), ...showDay(duties(p.userId, from), now, p.since) }))
    const n = (...states: string[]) => rows.filter((r) => states.includes(r.state)).length
    return { view: 'day' as const, day: from, more, people: rows, totals: { ...totalsOf(rows), onDuty: n('on_duty'), missing: n('missing'), expected: n('expected') } }
  }),

  /** A supervisor writes the book for someone: a dead phone, a call in the morning, a forgotten punch-out. */
  markFor: allow('attendance.manage')
    .input(z.object({ userId: f.id, day, status: z.enum(attendance.status.enumValues), inAt: f.clock.nullish(), outAt: f.clock.nullish(), note: f.line(160).default('') }))
    .mutation(async ({ ctx, input }) => {
      const { db, society, platform } = ctx
      const now = platform.now()
      const today = istDay(now)
      const [p] = await selectStaff(ctx, eq(memberships.userId, input.userId))
      if (!p) throw notFound('person')
      if (p.userId === ctx.me.userId) throw ctx.me.role === 'admin' ? refuse('You cannot mark your own attendance. A supervisor or another admin can.', 'आप अपनी हाज़िरी खुद नहीं लिख सकते। सुपरवाइज़र या दूसरे एडमिन लिख सकते हैं।') : refuse('You cannot mark your own attendance. Ask the admin.', 'आप अपनी हाज़िरी खुद नहीं लिख सकते। एडमिन से कहें।')
      if (input.day > today && input.status !== 'leave') throw refuse('That day has not come yet. Only leave can be marked ahead.', 'वह दिन अभी नहीं आया है। पहले से सिर्फ़ छुट्टी लिखी जा सकती है।')
      const before = (await dutiesOf(ctx, [p], input.day, input.day))(p.userId, input.day)

      const isAway = AWAY.includes(input.status)
      // On a night shift, times before noon are the next morning.
      const at = (clock: string) => atTime(before.shift === 'C' && clock < '12:00' ? addDays(input.day, 1) : input.day, clock)
      // A time left out stays as it was in the book. Null clears it, and so does a day away.
      const settle = (given: string | null | undefined, was: Date | null) => (isAway || given === null ? null : given === undefined ? was : at(given))
      const inAt = settle(input.inAt, before.inAt)
      let outAt = settle(input.outAt, before.outAt)
      if (outAt && !inAt) throw refuse('Enter the time they came in as well.', 'आने का समय भी लिखें।')
      if (outAt && inAt && outAt <= inAt) outAt = new Date(outAt.getTime() + DAY)
      if (outAt && inAt && outAt.getTime() - inAt.getTime() > 16 * HOUR) throw refuse('Check the times. That is more than sixteen hours at work.', 'समय फिर से देखें। यह सोलह घंटे से ज़्यादा का काम है।')
      if ((inAt && inAt > now) || (outAt && outAt > now)) throw refuse('That time has not come yet.', 'वह समय अभी नहीं आया है।')

      const note = keepNote(input.note)
      const entry = { status: input.status, inAt, outAt, note, byUserId: ctx.me.userId }
      const isAwayToday = input.day === today && (input.status === 'leave' || input.status === 'absent')
      const jobs = await db.transaction(async (tx) => {
        await tx.insert(attendance).values({ id: newId('att'), societyId: society.id, userId: p.userId, day: input.day, ...entry }).onConflictDoUpdate({ target: oneDayEach, set: entry })
        await audit(tx, ctx.me, 'attendance.mark', 'user', p.userId, `${ctx.me.name} marked ${p.name} ${DAY_LABELS[input.status].en} for ${fmtSpan(input.day, input.day)}${note ? `: ${note}` : ''}`, {
          day: input.day, before: { status: before.status, inAt: before.inAt, outAt: before.outAt }, after: { status: input.status, inAt, outAt },
        })
        return isAwayToday ? returnJobs(tx, { ...p, societyId: society.id }, ctx.me, now) : []
      })
      await announceReturned(ctx, society, p.name, jobs, ctx.me.userId)
      // Attendance decides pay, so nobody finds out about a bad mark at the end of the month.
      if (['absent', 'late', 'half_day'].includes(input.status) && before.status !== input.status)
        await notify(ctx, { orgId: society.orgId, societyId: society.id, to: { userIds: [p.userId], except: ctx.me.userId }, kind: 'attendance_marked', params: { by: ctx.me.name, day: fmtSpan(input.day, input.day), status: DAY_LABELS[input.status].en, statusHi: DAY_LABELS[input.status].hi }, link: '/duty' })
      tellTeam(ctx, [p.userId])
      return { jobsReturned: jobs.length }
    }),

  // ── The roster ─────────────────────────────────────────────────────
  /** The week around a day, Monday to Sunday. Cells nobody has planned show the person's normal shift with `rostered: false`. */
  roster: allow('attendance.manage').input(z.object({ day: day.optional() })).query(async ({ ctx, input }) => {
    const today = istDay(ctx.platform.now())
    const days = weekOf(input.day ?? today)
    const found = await selectStaff(ctx, eq(memberships.status, 'active'))
    const people = once(found)
    const duties = await dutiesOf(ctx, people, days[0]!, days[6]!)
    return {
      from: days[0]!, to: days[6]!, more: found.length === MAX_STAFF,
      days: days.map((d) => ({ day: d, past: d < today, today: d === today })),
      people: people.map((p) => ({
        ...brief(p), shift: p.shift, post: p.post,
        cells: days.map((d) => {
          const { shift, post, rostered, status } = duties(p.userId, d)
          return { day: d, shift, post, rostered, onLeave: status === 'leave' }
        }),
      })),
    }
  }),

  setRoster: allow('attendance.manage')
    .input(z.object({ cells: z.array(z.object({ userId: f.id, day, shift: z.enum(roster.shift.enumValues), post: f.line(40).default('') })).min(1, say('Nothing has changed.', 'कुछ बदला नहीं है।')).max(1000, say('Save one week at a time.', 'एक बार में एक हफ़्ता सेव करें।')) }))
    .mutation(async ({ ctx, input }) => {
      const { db, society, platform } = ctx
      const today = istDay(platform.now())
      // The last word on a cell wins when the same one was changed twice.
      const cells = [...new Map(input.cells.map((c) => [`${c.userId} ${c.day}`, c])).values()].sort((a, b) => (a.day < b.day ? -1 : 1))
      const [first, last] = [cells[0]!.day, cells.at(-1)!.day]
      if (first < today) throw refuse(`${fmtSpan(first, first)} has passed. Correct the attendance for that day instead.`, `${spanHi(first, first)} बीत चुका है। उस दिन की हाज़िरी ठीक करें।`)
      if (last > addDays(today, 92)) throw refuse('The roster can be planned three months ahead at most.', 'रोस्टर तीन महीने आगे तक ही बन सकता है।')
      const people = new Map(once(await selectStaff(ctx, eq(memberships.status, 'active'))).map((p) => [p.userId, p]))
      if (cells.some((c) => !people.has(c.userId))) throw notFound('person')
      const duties = await dutiesOf(ctx, [...people.values()], first, last)
      const changed = cells.filter((c) => {
        const was = duties(c.userId, c.day)
        return was.shift !== c.shift || was.post !== (c.post || people.get(c.userId)!.post)
      })
      await db
        .insert(roster)
        .values(cells.map((c) => ({ id: newId('ros'), societyId: society.id, ...c })))
        .onConflictDoUpdate({ target: [roster.societyId, roster.userId, roster.day], set: { shift: sql`excluded.shift`, post: sql`excluded.post` } })
      await audit(db, ctx.me, 'roster.set', 'roster', null, `${ctx.me.name} set ${plural(cells.length, 'shift')} for ${plural(new Set(cells.map((c) => c.userId)).size, 'person', 'people')}, ${fmtSpan(first, last)}`)
      await tellShifts(ctx, changed)
      tellTeam(ctx, cells.map((c) => c.userId))
      return { saved: cells.length }
    }),

  /** Repeats a week. Cells already planned in the new week, and days that have passed, stay as they are. */
  copyWeek: allow('attendance.manage').input(z.object({ from: day, to: day })).mutation(async ({ ctx, input }) => {
    const { db, society, platform } = ctx
    const today = istDay(platform.now())
    const [source, target] = [weekOf(input.from), weekOf(input.to)]
    if (source[0] === target[0]) throw refuse('Choose a different week to copy to.', 'कॉपी करने के लिए कोई दूसरा हफ़्ता चुनें।')
    if (target[6]! < today) throw refuse('That week has passed.', 'वह हफ़्ता बीत चुका है।')
    if (target[0]! > addDays(today, 92)) throw refuse('The roster can be planned three months ahead at most.', 'रोस्टर तीन महीने आगे तक ही बन सकता है।')
    const people = new Map(once(await selectStaff(ctx, eq(memberships.status, 'active'))).map((p) => [p.userId, p]))
    const planned = await db.select().from(roster).where(and(eq(roster.societyId, society.id), inArray(roster.userId, ['-', ...people.keys()]), gte(roster.day, source[0]!), lte(roster.day, source[6]!)))
    if (!planned.length) throw refuse('Nothing is planned in that week, so there is nothing to copy.', 'उस हफ़्ते में कुछ तय नहीं है, इसलिए कॉपी करने को कुछ नहीं है।')
    const cells = planned.map((c) => ({ ...c, id: newId('ros'), day: target[source.indexOf(c.day)]! })).filter((c) => c.day >= today)
    if (!cells.length) throw refuse('The days planned in that week have already passed in this one, so there is nothing to copy.', 'उस हफ़्ते में जो दिन तय थे, वे इस हफ़्ते बीत चुके हैं। कॉपी करने को कुछ नहीं बचा।')
    const added = await db.insert(roster).values(cells).onConflictDoNothing().returning({ userId: roster.userId, day: roster.day, shift: roster.shift, post: roster.post })
    if (added.length) {
      await audit(db, ctx.me, 'roster.copy', 'roster', null, `${ctx.me.name} copied the roster of ${fmtSpan(source[0]!, source[6]!)} to ${fmtSpan(target[0]!, target[6]!)}`)
      await tellShifts(ctx, added.filter((c) => people.get(c.userId)!.shift !== c.shift))
      tellTeam(ctx, added.map((c) => c.userId))
    }
    return { copied: added.length, kept: cells.length - added.length }
  }),

  // ── Leave ──────────────────────────────────────────────────────────
  askLeave: allow('attendance.mark').input(z.object({ fromDay: day, toDay: day, reason: f.need('the reason', 'कारण लिखें।', 200) })).mutation(async ({ ctx, input }) => {
    const { db, society, member, platform } = ctx
    const { fromDay, toDay } = input
    const now = platform.now()
    const today = istDay(now)
    if (toDay < fromDay) throw refuse('The last day must be on or after the first day.', 'आखिरी दिन पहले दिन से पहले का नहीं हो सकता।')
    if (fromDay < addDays(today, -7)) throw refuse('You can ask up to a week after the day. For older days, talk to your supervisor.', 'दिन बीतने के एक हफ़्ते बाद तक छुट्टी मांग सकते हैं। उससे पुराने दिनों के लिए सुपरवाइज़र से बात करें।')
    if (toDay > addDays(today, 365)) throw refuse('Choose days within the next year.', 'एक साल के अंदर के दिन चुनें।')
    if (daysBetween(fromDay, toDay) >= 60) throw refuse('Ask for sixty days at most in one request.', 'एक बार में साठ दिन तक की छुट्टी मांग सकते हैं।')
    const id = newId('lve')
    await db.transaction(async (tx) => {
      // A second tap waits here until the first is saved, and then sees it.
      await tx.select({ id: memberships.id }).from(memberships).where(eq(memberships.id, member.id)).for('no key update')
      const [clash] = await tx
        .select({ fromDay: leaves.fromDay, toDay: leaves.toDay })
        .from(leaves)
        .where(and(eq(leaves.societyId, society.id), eq(leaves.userId, ctx.me.userId), inArray(leaves.status, ['pending', 'approved']), lte(leaves.fromDay, toDay), gte(leaves.toDay, fromDay)))
        .limit(1)
      if (clash) throw conflict(`You have already asked for leave for ${fmtSpan(clash.fromDay, clash.toDay)}.`, `${spanHi(clash.fromDay, clash.toDay)} की छुट्टी आप पहले ही मांग चुके हैं।`)
      await tx.insert(leaves).values({ id, societyId: society.id, userId: ctx.me.userId, fromDay, toDay, reason: input.reason, createdAt: now })
    })
    const { roles, at } = await whoAnswers(ctx)
    await notify(ctx, { orgId: society.orgId, societyId: society.id, to: { roles, except: ctx.me.userId }, kind: 'leave_asked', params: { name: ctx.me.name, when: `${fmtSpan(fromDay, toDay)}. ${input.reason}` }, link: `${at}/leaves?id=${id}` })
    tellTeam(ctx, [ctx.me.userId])
    return { id }
  }),
  /** Takes back my own request, as long as nobody has decided it. */
  cancelLeave: allow('attendance.mark').input(z.object({ leaveId: f.id })).mutation(async ({ ctx, input }) => {
    const mine = and(eq(leaves.id, input.leaveId), eq(leaves.societyId, ctx.society.id), eq(leaves.userId, ctx.me.userId))
    const [gone] = await ctx.db.delete(leaves).where(and(mine, eq(leaves.status, 'pending'))).returning({ id: leaves.id })
    if (!gone) {
      const [decided] = await ctx.db.select({ id: leaves.id }).from(leaves).where(mine)
      throw decided ? conflict('This leave has already been decided. Talk to your supervisor.', 'इस छुट्टी का जवाब दिया जा चुका है। सुपरवाइज़र से बात करें।') : notFound('leave request')
    }
    tellTeam(ctx, [ctx.me.userId])
    return { ok: true }
  }),

  /** Everyone's requests for supervisors and admins, my own for everybody else. */
  leaves: allow('attendance.mark', 'leave.decide').input(z.object({ only: z.enum(['pending', 'all']).default('all'), mine: z.boolean().default(false) })).query(async ({ ctx, input }) => {
    const everyone = ctx.me.can('leave.decide') && !input.mine
    const found = await selectLeaves(ctx, and(everyone ? undefined : eq(leaves.userId, ctx.me.userId), input.only === 'pending' ? eq(leaves.status, 'pending') : undefined))
    const people = new Map((everyone ? once(await selectStaff(ctx)) : []).map((p) => [p.userId, p]))
    // Nobody needs to decide for someone who is suspended. The request is still there if they are restored.
    const list = found.filter((l) => !everyone || l.status !== 'pending' || people.get(l.userId)?.status === 'active')
    // Two facts that usually decide it: who else in that role is away then, and how much work they would leave behind.
    const waiting = everyone ? list.filter((l) => l.status === 'pending') : []
    const agreed = waiting.length ? await selectLeaves(ctx, and(eq(leaves.status, 'approved'), gte(leaves.toDay, waiting.map((l) => l.fromDay).sort()[0]!))) : []
    const work = await workOf(ctx, waiting.map((l) => l.userId))
    return {
      items: list.map((l) => {
        const role = people.get(l.userId)?.role ?? (everyone ? null : ctx.me.role)
        const pending = waiting.includes(l)
        return {
          ...showLeave(l), role, title: people.get(l.userId)?.title ?? (everyone ? '' : ctx.member.title),
          alsoAway: pending ? [...new Set(agreed.filter((a) => a.userId !== l.userId && people.get(a.userId)?.role === role && a.fromDay <= l.toDay && a.toDay >= l.fromDay).map((a) => a.name))] : [],
          openJobs: pending ? work(l.userId).openJobs : 0,
          canDecide: pending && mayDecideLeave(ctx, l.userId, role),
        }
      }),
      more: found.length === 100,
    }
  }),

  decideLeave: allow('leave.decide').input(z.object({ leaveId: f.id, approve: z.boolean(), note: f.line(160).default('') })).mutation(async ({ ctx, input }) => {
    const { db, society, platform } = ctx
    const now = platform.now()
    const today = istDay(now)
    const [leave] = await selectLeaves(ctx, eq(leaves.id, input.leaveId))
    if (!leave) throw notFound('leave request')
    if (leave.status !== 'pending') throw conflict(`${leave.decidedBy ?? 'Someone'} has already decided this leave.`, `${leave.decidedBy ?? 'किसी'} ने इस छुट्टी का जवाब पहले ही दे दिया है।`)
    if (leave.userId === ctx.me.userId) throw ctx.me.role === 'admin' ? refuse('You cannot decide your own leave. Another admin does, or head office.', 'अपनी छुट्टी आप खुद मंज़ूर नहीं कर सकते। दूसरे एडमिन या मुख्यालय करेंगे।') : refuse('You cannot decide your own leave. Ask the admin.', 'अपनी छुट्टी आप खुद मंज़ूर नहीं कर सकते। एडमिन से कहें।')
    const asker = once(await selectStaff(ctx, eq(memberships.userId, leave.userId)))[0]
    if (!mayDecideLeave(ctx, leave.userId, asker?.role)) throw refuse('The admin decides on this leave.', 'इस छुट्टी का जवाब एडमिन देंगे।')
    if (!input.approve && !input.note) throw refuse('Say why, so they can plan around it.', 'कारण लिखें, ताकि वे योजना बना सकें।')
    const when = fmtSpan(leave.fromDay, leave.toDay)
    const startsNow = leave.fromDay <= today && today <= leave.toDay
    const jobs = await db.transaction(async (tx) => {
      const [done] = await tx.update(leaves).set({ status: input.approve ? 'approved' : 'rejected', decidedBy: ctx.me.userId, decidedAt: now, decisionNote: input.note }).where(and(eq(leaves.id, leave.id), eq(leaves.status, 'pending'))).returning({ id: leaves.id })
      if (!done) throw conflict('Someone else has just decided this leave.', 'किसी और ने अभी इस छुट्टी का जवाब दे दिया है।')
      await audit(tx, ctx.me, input.approve ? 'leave.approve' : 'leave.reject', 'leave', leave.id, `${ctx.me.name} ${input.approve ? 'approved' : 'did not approve'} leave for ${leave.name}, ${when}${input.note ? `: ${input.note}` : ''}`)
      if (!input.approve) return []
      const entry = { status: 'leave' as const, note: leave.reason, byUserId: ctx.me.userId }
      const days = Array.from({ length: daysBetween(leave.fromDay, leave.toDay) + 1 }, (_, i) => addDays(leave.fromDay, i))
      await tx
        .insert(attendance)
        .values(days.map((d) => ({ id: newId('att'), societyId: society.id, userId: leave.userId, day: d, ...entry })))
        // A day they did come to work stays a day at work.
        .onConflictDoUpdate({ target: oneDayEach, set: entry, setWhere: inArray(attendance.status, AWAY_STATUSES) })
      return startsNow ? returnJobs(tx, { ...leave, societyId: society.id }, ctx.me, now) : []
    })
    await announceReturned(ctx, society, leave.name, jobs, ctx.me.userId)
    await notify(ctx, { orgId: society.orgId, societyId: society.id, to: { userIds: [leave.userId], except: ctx.me.userId }, kind: 'leave_decided', params: { ok: input.approve, when: input.note ? `${when}. ${input.note}` : when }, link: '/duty' })
    tellTeam(ctx, [leave.userId])
    return { status: input.approve ? ('approved' as const) : ('rejected' as const), jobsReturned: jobs.length }
  }),
})

export const teamJobs: Job[] = [
  {
    /** Leave agreed in advance starts today: whatever is still with that person goes back to be assigned. Runs once the night shift has left. */
    name: 'team.leave',
    every: { dailyAt: '06:30' },
    run: async (s) => {
      const now = s.platform.now()
      const away = await s.db
        .selectDistinct({ userId: users.id, name: users.name, societyId: societies.id, orgId: societies.orgId })
        .from(attendance)
        .innerJoin(users, eq(users.id, attendance.userId))
        .innerJoin(societies, eq(societies.id, attendance.societyId))
        .innerJoin(tickets, and(eq(tickets.societyId, attendance.societyId), eq(tickets.assigneeId, attendance.userId), inArray(tickets.status, OPEN)))
        .where(and(eq(attendance.day, istDay(now)), eq(attendance.status, 'leave')))
      for (const p of away) {
        const jobs = await s.db.transaction((tx) => returnJobs(tx, p, { userId: null, role: 'system' }, now))
        await announceReturned(s, { id: p.societyId, orgId: p.orgId }, p.name, jobs)
      }
    },
  },
]
