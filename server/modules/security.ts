import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, ne, notInArray, or, sql, type SQL } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { z } from 'zod'
import { fmtSpan, spanHi } from '@shared/duty'
import * as f from '@shared/forms'
import { newId, secretToken } from '@shared/ids'
import { rupees } from '@shared/money'
import type { Role } from '@shared/roles'
import { say, type Pair } from '@shared/say'
import { INCIDENT_KINDS, LOG_FIELDS, LOG_KINDS, PERMIT_KINDS, type LogField } from '@shared/security'
import { addDays, DAY, daysBetween, endOfDay, istDay, startOfDay } from '@shared/time'
import { audit } from '../core/audit'
import { sinceIn } from '../core/context'
import { notify, touch } from '../core/notify'
import type { InSociety } from '../core/trpc'
import { allow, conflict, forbid, member, notFound, refuse, router } from '../core/trpc'
import { schema, type Db } from '../db/client'
import { flatsOwing } from './billing.books'
import { freshGateCode } from './gate'

const { checkpoints, patrols, patrolScans, logEntries, incidents, permits, memberships, units, users } = schema
const readBy = alias(users, 'read_by')
const closer = alias(users, 'closer')
const decider = alias(users, 'decider')

/** Everyone who watches the gate and the grounds. */
const WATCH: Role[] = ['guard', 'supervisor', 'helpdesk', 'admin', 'hq']
const { day } = f

const refresh = (ctx: InSociety, to: { unitIds?: string[]; userIds?: string[] } = {}) => touch(ctx, ctx.society.orgId, ctx.society.id, ['security', 'society'], { roles: WATCH, ...to })
const during = (d: string | undefined, column: typeof patrols.startedAt | typeof logEntries.createdAt) => (d ? and(gte(column, startOfDay(d)), lt(column, endOfDay(d))) : undefined)

// ── Rounds ───────────────────────────────────────────────────────────

/** What a checkpoint's sticker says. Guards never see it in the app, so a point can only be ticked by going there. */
const stickerCode = () => `CP-${secretToken(8).toUpperCase()}`

/** A round with every point on it, ticked or not. A point added or dropped halfway through is followed. */
async function showRound(db: Db, societyId: string, round: { id: string; startedAt: Date }) {
  const points = await db
    .select({ id: checkpoints.id, name: checkpoints.name, place: checkpoints.place, at: patrolScans.at, ok: patrolScans.ok, note: patrolScans.note })
    .from(checkpoints)
    .leftJoin(patrolScans, and(eq(patrolScans.checkpointId, checkpoints.id), eq(patrolScans.patrolId, round.id)))
    .where(and(eq(checkpoints.societyId, societyId), or(eq(checkpoints.active, true), isNotNull(patrolScans.id))))
    .orderBy(asc(checkpoints.sort), asc(checkpoints.name))
  return { id: round.id, startedAt: round.startedAt, points, total: points.length, done: points.filter((p) => p.at).length }
}

const myRunning = (ctx: InSociety) => and(eq(patrols.societyId, ctx.society.id), eq(patrols.guardId, ctx.me.userId), eq(patrols.status, 'active'))

/** The caller's running round, held still so that it cannot end while a point is being ticked. */
async function holdRound(tx: Db, ctx: InSociety) {
  const [round] = await tx.select({ id: patrols.id, startedAt: patrols.startedAt }).from(patrols).where(myRunning(ctx)).for('update')
  if (!round) throw refuse('You have no round going. Start one first.', 'कोई गश्त चालू नहीं है। पहले शुरू करें।')
  return round
}

// ── The log book ─────────────────────────────────────────────────────

/** What to ask for when a field that is needed was left empty. */
const LACKS: Record<LogField, string> = { key: 'चाबी का नाम लिखें।', person: 'लिखें कि चाबी किसने ली।', item: 'सामान का नाम लिखें।', litres: 'लिखें कि कितने लीटर।', vehicle: 'गाड़ी नंबर लिखें।' }

const selectLog = (ctx: InSociety, where?: SQL) =>
  ctx.db
    .select({ id: logEntries.id, kind: logEntries.kind, post: logEntries.post, note: logEntries.note, detail: logEntries.detail, byUserId: logEntries.byUserId, by: users.name, ackBy: readBy.name, ackAt: logEntries.ackAt, createdAt: logEntries.createdAt })
    .from(logEntries)
    .innerJoin(users, eq(users.id, logEntries.byUserId))
    .leftJoin(readBy, eq(readBy.id, logEntries.ackBy))
    .where(and(eq(logEntries.societyId, ctx.society.id), where))
type LogRow = Awaited<ReturnType<typeof selectLog>>[number]
/** A handover note counts as passed on only when somebody else at the gate has read it. */
const showEntry = (ctx: InSociety, e: LogRow) => ({ ...e, canAck: e.kind === 'handover' && !e.ackBy && e.byUserId !== ctx.me.userId && (ctx.me.can('gate.operate') || ctx.me.can('patrol.review')) })

// ── Permits ──────────────────────────────────────────────────────────

/**
 * Whose permit it is: true for those who live in the flat, false for its owner who lives elsewhere, null when whoever asked has
 * left it. What the office asked for is for those who live there.
 */
const fromHome = sql<boolean | null>`(select case when count(*) = 0 then true when bool_or(r.status = 'active') then bool_or(r.status = 'active' and r.lives_here) end from residents r where r.unit_id = ${permits.unitId} and r.user_id = ${permits.askedBy})`

const selectPermits = (ctx: InSociety, where?: SQL) =>
  ctx.db
    .select({
      id: permits.id, kind: permits.kind, unitId: permits.unitId, unit: units.label, fromDay: permits.fromDay, toDay: permits.toDay, detail: permits.detail, contractor: permits.contractor, contractorPhone: permits.contractorPhone, vehicleNo: permits.vehicleNo, workers: permits.workers,
      code: permits.code, status: permits.status, decisionNote: permits.decisionNote, askedBy: users.name, decidedBy: decider.name, decidedAt: permits.decidedAt, cancelledBy: permits.cancelledBy, createdAt: permits.createdAt, askedById: permits.askedBy, fromHome,
    })
    .from(permits)
    .innerJoin(units, eq(units.id, permits.unitId))
    .innerJoin(users, eq(users.id, permits.askedBy))
    .leftJoin(decider, eq(decider.id, permits.decidedBy))
    .where(and(eq(permits.societyId, ctx.society.id), where))
type PermitRow = Awaited<ReturnType<typeof selectPermits>>[number]

/** Permits for my flats, from my own time there or since the flat is mine: the last family's movers are not my business. */
const forMyFlats = (ctx: InSociety): SQL =>
  or(
    eq(permits.id, '-'),
    ...ctx.me.unitIds.map((unitId) => {
      const since = sinceIn(ctx.me, unitId)!
      // The last family may be moving out on the very day the next one moves in. What they carried away is theirs as well.
      const ours = and(gte(permits.toDay, istDay(since)), or(notInArray(permits.kind, ['move_out', 'goods_out']), gte(permits.createdAt, since)))
      return and(eq(permits.unitId, unitId), or(ours, eq(permits.askedBy, ctx.me.userId)))
    }),
  )!

/** The owner and the tenants of a flat hear of each other's permits, and neither calls off what the other has arranged. */
const isOurs = ({ me }: InSociety, p: PermitRow): boolean => p.askedById === me.userId || p.fromHome === me.lives.some((h) => h.unitId === p.unitId)

/** What these flats still owe, interest included. */
async function unpaid(ctx: InSociety, unitIds: string[]): Promise<Map<string, number>> {
  if (!unitIds.length) return new Map()
  return new Map((await flatsOwing(ctx.db, ctx.society, istDay(ctx.platform.now()), unitIds)).map((u) => [u.unitId, u.outstandingPaise]))
}

/**
 * Permits as this reader may see them. Guards get no phone numbers and no code. The office is told what a flat that is
 * moving out still owes, as something to talk about and never as a reason the app gives to keep a family in. Once they
 * have left, the flat's dues are somebody else's and are not shown here.
 */
async function showPermits(ctx: InSociety, list: PermitRow[]) {
  const { me } = ctx
  const today = istDay(ctx.platform.now())
  const office = me.can('people.manage')
  const theirs = me.role === 'resident'
  const isOpen = (p: PermitRow) => p.status === 'asked' || p.status === 'approved'
  const isLeaving = (p: PermitRow) => p.kind === 'move_out' && isOpen(p) && p.toDay >= today
  const seesDues = office || me.can('bill.manage')
  const owed = await unpaid(ctx, seesDues ? list.filter(isLeaving).map((p) => p.unitId) : [])
  return list.map((row) => {
    const { askedById: _askedById, fromHome: _fromHome, ...p } = row
    const over = p.toDay < today
    return {
      ...p, days: daysBetween(p.fromDay, p.toDay) + 1,
      contractorPhone: office || theirs ? p.contractorPhone : f.maskPhone(p.contractorPhone),
      code: (office || theirs) && p.status === 'approved' && !over ? p.code : null,
      duesPaise: seesDues && isLeaving(row) ? (owed.get(p.unitId) ?? 0) : null,
      over: isOpen(row) && over,
      canDecide: office && p.status === 'asked' && !over,
      canCancel: (office || (theirs && isOurs(ctx, row))) && isOpen(row) && !over,
      canFinish: (office || me.can('gate.operate')) && p.status === 'approved' && p.fromDay <= today,
    }
  })
}

async function findPermit(ctx: InSociety, id: string): Promise<PermitRow> {
  const [p] = await selectPermits(ctx, and(eq(permits.id, id), ctx.me.role === 'resident' ? forMyFlats(ctx) : undefined))
  if (!p) throw notFound('permit')
  return p
}

/** Moves a permit on, unless somebody has just done so. */
async function movePermit(ctx: InSociety, p: PermitRow, from: PermitRow['status'][], set: Partial<typeof permits.$inferInsert>) {
  const [moved] = await ctx.db.update(permits).set(set).where(and(eq(permits.id, p.id), eq(permits.societyId, ctx.society.id), inArray(permits.status, from))).returning({ id: permits.id })
  if (!moved) throw conflict('Someone else has just changed this permit.', 'किसी और ने अभी इस परमिट में कुछ बदला है।')
}

const permitText = (p: PermitRow) => `${PERMIT_KINDS[p.kind].en.toLowerCase()} for ${p.unit}, ${fmtSpan(p.fromDay, p.toDay)}`

const SAY_WHY: Pair = ['Say why, so the family knows what to do next.', 'कारण लिखें, ताकि परिवार को पता चले कि आगे क्या करना है।']

/** Nobody, when whoever asked has left: the next family has nothing to do with it. */
const tellFlat = (ctx: InSociety, p: PermitRow, ok: boolean, note: string) =>
  notify(ctx, {
    orgId: ctx.society.orgId, societyId: ctx.society.id, to: { unitIds: p.fromHome === null ? [] : [p.unitId], except: ctx.me.userId }, kind: 'permit_decided',
    params: { what: PERMIT_KINDS[p.kind].en, whatHi: PERMIT_KINDS[p.kind].hi, ok, when: fmtSpan(p.fromDay, p.toDay), whenHi: spanHi(p.fromDay, p.toDay), code: p.code, note }, link: `/permits?id=${p.id}`, data: { permitId: p.id },
  })

/** Whoever runs the place sees every incident, a guard the ones they reported. Newest first, sixty at a time. */
async function selectIncidents(ctx: InSociety, ...where: (SQL | undefined)[]) {
  const { db, society, me } = ctx
  const all = me.can('incident.manage') || me.can('people.manage')
  const items = await db
    .select({
      id: incidents.id, kind: incidents.kind, severity: incidents.severity, title: incidents.title, detail: incidents.detail, place: incidents.place, photoId: incidents.photoId, status: incidents.status,
      reportedBy: users.name, reportedById: incidents.reportedBy, resolution: incidents.resolution, closedBy: closer.name, closedAt: incidents.closedAt, createdAt: incidents.createdAt,
    })
    .from(incidents)
    .innerJoin(users, eq(users.id, incidents.reportedBy))
    .leftJoin(closer, eq(closer.id, incidents.closedBy))
    .where(and(eq(incidents.societyId, society.id), all ? undefined : eq(incidents.reportedBy, me.userId), ...where))
    .orderBy(desc(incidents.createdAt))
    .limit(60)
  return items.map((i) => ({ ...i, canClose: i.status === 'open' && me.can('incident.manage') }))
}

export const securityRouter = router({
  // ── Checkpoints and rounds ─────────────────────────────────────────
  /** The points on a round and when each was last visited. Only those who print the stickers see the codes and the unused points. */
  checkpoints: allow('patrol.walk', 'patrol.review').query(async ({ ctx }) => {
    const { db, society, me, platform } = ctx
    const review = me.can('patrol.review')
    const points = await db.select().from(checkpoints).where(and(eq(checkpoints.societyId, society.id), review ? undefined : eq(checkpoints.active, true))).orderBy(asc(checkpoints.sort), asc(checkpoints.name))
    const visits = await db
      .selectDistinctOn([patrolScans.checkpointId], { checkpointId: patrolScans.checkpointId, at: patrolScans.at, by: users.name, ok: patrolScans.ok, note: patrolScans.note })
      .from(patrolScans)
      .innerJoin(patrols, eq(patrols.id, patrolScans.patrolId))
      .innerJoin(users, eq(users.id, patrols.guardId))
      .where(and(eq(patrols.societyId, society.id), gte(patrols.startedAt, new Date(platform.now().getTime() - 90 * DAY))))
      .orderBy(patrolScans.checkpointId, desc(patrolScans.at))
    return points.map((p) => {
      const last = visits.find((v) => v.checkpointId === p.id)
      return { id: p.id, name: p.name, place: p.place, sort: p.sort, active: p.active, code: review ? p.code : null, last: last ? { at: last.at, by: last.by, ok: last.ok, note: last.note } : null }
    })
  }),
  /** Adds or changes a point. `newCode` is for when a photo of the sticker has been going round. */
  saveCheckpoint: allow('patrol.review')
    .input(z.object({ id: f.id.optional(), name: f.need('a name for the spot', 'जगह का नाम लिखें।', 60), place: f.line(80).default(''), sort: z.number().int().min(0).max(999).optional(), active: z.boolean().optional(), newCode: z.boolean().default(false) }))
    .mutation(async ({ ctx, input }) => {
      const { db, society } = ctx
      const { id, name, place, sort, active, newCode } = input
      const all = await db.select().from(checkpoints).where(eq(checkpoints.societyId, society.id))
      const old = all.find((p) => p.id === id)
      if (id && !old) throw notFound('checkpoint')
      if (all.some((p) => p.id !== id && p.active && p.name.toLowerCase() === name.toLowerCase())) throw conflict(`There is already a checkpoint called ${name}.`, `${name} नाम का पॉइंट पहले से है।`)
      const point = { id: old?.id ?? newId('chk'), societyId: society.id, name, place, code: old && !newCode ? old.code : stickerCode(), sort: sort ?? old?.sort ?? all.length, active: active ?? old?.active ?? true }
      await db.insert(checkpoints).values(point).onConflictDoUpdate({ target: checkpoints.id, set: point })
      await audit(db, ctx.me, 'checkpoint.save', 'checkpoint', point.id, `${ctx.me.name} ${!old ? 'added' : old.active && !point.active ? 'removed' : 'changed'} the checkpoint ${name}${old && newCode ? ' and gave it a new sticker' : ''}`)
      refresh(ctx)
      return { id: point.id, code: point.code }
    }),

  /** The guard's own running round, how many points a new one would have, and the last round anybody finished. */
  myPatrol: allow('patrol.walk').query(async ({ ctx }) => {
    const { db, society } = ctx
    const [running] = await db.select({ id: patrols.id, startedAt: patrols.startedAt }).from(patrols).where(myRunning(ctx))
    const [points] = await db.select({ n: count() }).from(checkpoints).where(and(eq(checkpoints.societyId, society.id), eq(checkpoints.active, true)))
    const [last] = await db
      .select({ by: users.name, endedAt: patrols.endedAt, status: patrols.status })
      .from(patrols)
      .innerJoin(users, eq(users.id, patrols.guardId))
      .where(and(eq(patrols.societyId, society.id), ne(patrols.status, 'active')))
      .orderBy(desc(patrols.startedAt))
      .limit(1)
    return { round: running ? await showRound(db, society.id, running) : null, checkpoints: points!.n, last: last ?? null }
  }),

  startPatrol: allow('patrol.walk').mutation(async ({ ctx }) => {
    const { db, society, platform } = ctx
    const round = { id: newId('ptl'), startedAt: platform.now() }
    await db.transaction(async (tx) => {
      // One round at a time: a second tap waits on this row, and then finds the first round.
      await tx.select({ id: memberships.id }).from(memberships).where(eq(memberships.id, ctx.member.id)).for('no key update')
      const [running] = await tx.select({ id: patrols.id }).from(patrols).where(myRunning(ctx))
      if (running) throw conflict('You already have a round going. Finish it first.', 'आपकी एक गश्त चल रही है। पहले उसे खत्म करें।')
      const [points] = await tx.select({ n: count() }).from(checkpoints).where(and(eq(checkpoints.societyId, society.id), eq(checkpoints.active, true)))
      if (!points!.n) throw refuse('No checkpoints are set up yet. Ask your supervisor to add them.', 'अभी कोई पॉइंट नहीं जोड़ा गया है। सुपरवाइज़र से जोड़ने को कहें।')
      await tx.insert(patrols).values({ ...round, societyId: society.id, guardId: ctx.me.userId, total: points!.n })
    })
    refresh(ctx)
    return showRound(db, society.id, round)
  }),

  /** Ticks the point whose sticker was scanned. Any order, once each. Something wrong there needs a word about it. */
  scan: allow('patrol.walk')
    .input(z.object({ code: z.string().trim().min(1, say('Scan the sticker at the checkpoint.', 'पॉइंट पर लगा स्टिकर स्कैन करें।')).max(200), ok: z.boolean().default(true), note: f.line(200).default(''), photoId: f.id.optional() }))
    .mutation(async ({ ctx, input }) => {
      const { db, society, platform } = ctx
      if (!input.ok && !input.note) throw refuse('Say in a few words what is wrong here.', 'कुछ शब्दों में लिखें कि यहां क्या गड़बड़ है।')
      const { round, point } = await db.transaction(async (tx) => {
        const round = await holdRound(tx, ctx)
        const [point] = await tx.select().from(checkpoints).where(and(eq(checkpoints.societyId, society.id), eq(checkpoints.code, input.code.toUpperCase())))
        if (!point) throw refuse('This is not one of our checkpoints. Check the sticker and scan it again.', 'यह हमारा पॉइंट नहीं है। स्टिकर देखकर फिर स्कैन करें।')
        if (!point.active) throw refuse(`${point.name} is no longer on the round. Carry on with the next one.`, 'यह पॉइंट अब गश्त में नहीं है। अगले पर जाएं।')
        const [ticked] = await tx
          .insert(patrolScans)
          .values({ id: newId('scn'), patrolId: round.id, checkpointId: point.id, ok: input.ok, note: input.note, photoId: input.photoId ?? null, at: platform.now() })
          .onConflictDoNothing()
          .returning({ id: patrolScans.id })
        if (!ticked) throw conflict(`You have already checked ${point.name} on this round.`, 'यह पॉइंट इस गश्त में देख लिया है।')
        return { round, point }
      })
      if (!input.ok)
        await notify(ctx, { orgId: society.orgId, societyId: society.id, to: { roles: ['supervisor', 'admin'], except: ctx.me.userId }, kind: 'patrol_problem', params: { place: point.name, note: input.note, by: ctx.me.name }, link: `/patrols?round=${round.id}`, data: { patrolId: round.id } })
      refresh(ctx)
      return { point: point.name, ...(await showRound(db, society.id, round)) }
    }),

  endPatrol: allow('patrol.walk').input(z.object({ reason: f.line(200).default('') }).default({ reason: '' })).mutation(async ({ ctx, input }) => {
    const { db, society, platform } = ctx
    const endedAt = platform.now()
    const ended = await db.transaction(async (tx) => {
      const { id, startedAt } = await holdRound(tx, ctx)
      const { points, total, done } = await showRound(tx, society.id, { id, startedAt })
      const missed = points.filter((p) => !p.at).map((p) => p.name)
      const status = missed.length ? ('incomplete' as const) : ('done' as const)
      // The names are kept with the round: checkpoints change later, and what this guard missed does not.
      await tx.update(patrols).set({ status, endedAt, total, missed, reason: missed.length ? input.reason : '' }).where(eq(patrols.id, id))
      if (missed.length) await audit(tx, ctx.me, 'patrol.incomplete', 'patrol', id, `${ctx.me.name} ended a round without checking ${missed.join(', ')}${input.reason ? `: ${input.reason}` : ''}`)
      return { id, status, startedAt, endedAt, total, done, missed }
    })
    refresh(ctx)
    return ended
  }),

  /** Rounds for review, newest first, with what was found and what was missed. */
  patrols: allow('patrol.review')
    .input(z.object({ day: day.optional(), guardId: f.id.optional(), only: z.enum(['all', 'incomplete', 'problems']).default('all'), before: z.date().optional() }))
    .query(async ({ ctx, input }) => {
      const { db, society } = ctx
      const withProblems = db.select({ id: patrolScans.patrolId }).from(patrolScans).where(eq(patrolScans.ok, false))
      const list = await db
        .select({ id: patrols.id, guardId: patrols.guardId, guard: users.name, guardPhotoId: users.photoId, status: patrols.status, total: patrols.total, startedAt: patrols.startedAt, endedAt: patrols.endedAt, missed: patrols.missed, reason: patrols.reason })
        .from(patrols)
        .innerJoin(users, eq(users.id, patrols.guardId))
        .where(
          and(
            eq(patrols.societyId, society.id),
            during(input.day, patrols.startedAt),
            input.guardId ? eq(patrols.guardId, input.guardId) : undefined,
            input.only === 'incomplete' ? eq(patrols.status, 'incomplete') : input.only === 'problems' ? inArray(patrols.id, withProblems) : undefined,
            input.before ? lt(patrols.startedAt, input.before) : undefined,
          ),
        )
        .orderBy(desc(patrols.startedAt))
        .limit(40)
      const ids = ['-', ...list.map((p) => p.id)]
      const scans = await db
        .select({ patrolId: patrolScans.patrolId, name: checkpoints.name, place: checkpoints.place, ok: patrolScans.ok, note: patrolScans.note, photoId: patrolScans.photoId, at: patrolScans.at })
        .from(patrolScans)
        .innerJoin(checkpoints, eq(checkpoints.id, patrolScans.checkpointId))
        .where(inArray(patrolScans.patrolId, ids))
        .orderBy(asc(patrolScans.at))
      return {
        items: list.map((p) => {
          const done = scans.filter((s) => s.patrolId === p.id)
          return { ...p, done: done.length, problems: done.filter((s) => !s.ok).length, scans: done }
        }),
        more: list.length === 40,
      }
    }),

  // ── The log book ───────────────────────────────────────────────────
  /** The guard post's book, newest first. `unread` and `keysOut` are what the next shift must know, whatever the filter. */
  log: allow('gate.log').input(z.object({ kind: z.enum(logEntries.kind.enumValues).optional(), day: day.optional(), before: z.date().optional() })).query(async ({ ctx, input }) => {
    const { db, society, platform } = ctx
    const items = await selectLog(ctx, and(input.kind ? eq(logEntries.kind, input.kind) : undefined, during(input.day, logEntries.createdAt), input.before ? lt(logEntries.createdAt, input.before) : undefined)).orderBy(desc(logEntries.createdAt)).limit(60)
    const ago = (days: number) => new Date(platform.now().getTime() - days * DAY)
    const unread = await selectLog(ctx, and(eq(logEntries.kind, 'handover'), isNull(logEntries.ackBy), gte(logEntries.createdAt, ago(7)))).orderBy(desc(logEntries.createdAt)).limit(20)
    const key = sql`lower(${logEntries.detail}->>'key')`
    const keys = await db
      .selectDistinctOn([key], { kind: logEntries.kind, detail: logEntries.detail, by: users.name, at: logEntries.createdAt })
      .from(logEntries)
      .innerJoin(users, eq(users.id, logEntries.byUserId))
      .where(and(eq(logEntries.societyId, society.id), inArray(logEntries.kind, ['key_out', 'key_in']), gte(logEntries.createdAt, ago(90))))
      .orderBy(key, desc(logEntries.createdAt))
    return {
      items: items.map((e) => showEntry(ctx, e)),
      more: items.length === 60,
      unread: unread.map((e) => showEntry(ctx, e)),
      keysOut: keys.filter((k) => k.kind === 'key_out').map((k) => ({ key: k.detail?.key ?? '', person: k.detail?.person ?? '', by: k.by, at: k.at })),
    }
  }),

  addLog: allow('gate.operate', 'patrol.review')
    .input(
      z.object({
        kind: z.enum(logEntries.kind.enumValues), post: f.line(40).default(''), note: f.line(600).default(''),
        detail: z.object({ key: f.line(60), person: f.line(80), item: f.line(120), litres: z.string().trim().regex(/^\d{0,6}$/, say('Enter the litres as a number.', 'लीटर अंकों में लिखें।')), vehicle: f.vehicleNo }).partial().default({}),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { db, society, platform } = ctx
      const { fields, required } = LOG_KINDS[input.kind]
      const lacks = required.find((k) => !input.detail[k])
      if (lacks) throw refuse(`Enter the ${LOG_FIELDS[lacks].en.toLowerCase()}.`, LACKS[lacks])
      if (!fields.length && !input.note) throw refuse('Write the note first.', 'पहले नोट लिखें।')
      const id = newId('log')
      const detail = Object.fromEntries(fields.flatMap((k) => (input.detail[k] ? [[k, input.detail[k]]] : [])))
      await db.insert(logEntries).values({ id, societyId: society.id, kind: input.kind, post: input.post || ctx.member.post || society.settings.gate.gates[0] || 'Main gate', note: input.note, detail: fields.length ? detail : null, byUserId: ctx.me.userId, createdAt: platform.now() })
      refresh(ctx)
      return { id }
    }),

  /** "I have read this." Said by the next shift, never by the person who wrote it. */
  ackHandover: allow('gate.operate', 'patrol.review').input(z.object({ entryId: f.id })).mutation(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
    const [read] = await db
      .update(logEntries)
      .set({ ackBy: me.userId, ackAt: platform.now() })
      .where(and(eq(logEntries.id, input.entryId), eq(logEntries.societyId, society.id), eq(logEntries.kind, 'handover'), isNull(logEntries.ackBy), ne(logEntries.byUserId, me.userId)))
      .returning({ id: logEntries.id })
    if (!read) {
      const [e] = await selectLog(ctx, and(eq(logEntries.id, input.entryId), eq(logEntries.kind, 'handover')))
      if (!e) throw notFound('handover note')
      throw e.ackBy ? conflict(`${e.ackBy} has already read this.`, `${e.ackBy} ने इसे पढ़ लिया है।`) : refuse('Someone on the next shift has to read this, not the person who wrote it.', 'इसे अगली शिफ्ट में कोई और पढ़ेगा, लिखने वाले नहीं।')
    }
    refresh(ctx)
    return { ok: true }
  }),

  // ── Incidents ──────────────────────────────────────────────────────
  /** Supervisors, the office and head office see everything. Guards and crew see what they reported themselves. */
  incidents: allow('incident.report', 'incident.manage').input(z.object({ status: z.enum(['open', 'closed', 'all']).default('open'), before: z.date().optional() })).query(async ({ ctx, input }) => {
    const items = await selectIncidents(ctx, input.status === 'all' ? undefined : eq(incidents.status, input.status), input.before ? lt(incidents.createdAt, input.before) : undefined)
    return { items, more: items.length === 60 }
  }),
  /** One of them, for a message that points at it. */
  incident: allow('incident.report', 'incident.manage').input(z.object({ incidentId: f.id })).query(async ({ ctx, input }) => {
    const [found] = await selectIncidents(ctx, eq(incidents.id, input.incidentId))
    if (!found) throw notFound('incident')
    return found
  }),

  report: allow('incident.report')
    .input(z.object({ kind: z.enum(incidents.kind.enumValues), severity: z.enum(incidents.severity.enumValues).default('low'), title: f.need('what happened', 'लिखें कि क्या हुआ।', 100), detail: f.line(1000).default(''), place: f.line(80).default(''), photoId: f.id.optional() }))
    .mutation(async ({ ctx, input }) => {
      const { db, society, me, platform } = ctx
      const id = newId('inc')
      const high = input.severity === 'high'
      await db.insert(incidents).values({ id, societyId: society.id, ...input, photoId: input.photoId ?? null, reportedBy: me.userId, createdAt: platform.now() })
      await notify(ctx, {
        orgId: society.orgId, societyId: society.id, to: { roles: high ? ['supervisor', 'admin', 'hq'] : ['supervisor', 'admin'], except: me.userId }, kind: 'incident_new',
        params: { kind: INCIDENT_KINDS[input.kind].en, kindHi: INCIDENT_KINDS[input.kind].hi, title: input.title, place: input.place, by: me.name, high }, link: `/incidents?id=${id}`, urgent: high, data: { incidentId: id },
      })
      refresh(ctx, { userIds: [me.userId] })
      return { id }
    }),

  closeIncident: allow('incident.manage').input(z.object({ incidentId: f.id, resolution: f.need('what was done about it', 'लिखें कि इस पर क्या किया।', 500) })).mutation(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
    const mine = and(eq(incidents.id, input.incidentId), eq(incidents.societyId, society.id))
    const [closed] = await db.update(incidents).set({ status: 'closed', resolution: input.resolution, closedBy: me.userId, closedAt: platform.now() }).where(and(mine, eq(incidents.status, 'open'))).returning()
    if (!closed) {
      const [i] = await db.select({ by: users.name }).from(incidents).leftJoin(users, eq(users.id, incidents.closedBy)).where(mine)
      throw i ? conflict(`${i.by ?? 'Someone'} has already closed this incident.`, `${i.by ?? 'किसी'} ने यह मामला पहले ही बंद कर दिया है।`) : notFound('incident')
    }
    await audit(db, me, 'incident.close', 'incident', closed.id, `${me.name} closed the incident "${closed.title}": ${input.resolution}`)
    await notify(ctx, { orgId: society.orgId, societyId: society.id, to: { staffIds: [closed.reportedBy], except: me.userId }, kind: 'incident_closed', params: { title: closed.title, resolution: input.resolution }, link: `/incidents?id=${closed.id}` })
    refresh(ctx, { userIds: [closed.reportedBy] })
    return { ok: true }
  }),

  // ── Permits ────────────────────────────────────────────────────────
  /** My flats' permits for residents, everyone's for staff. `open` is what still lies ahead; `all` is the record, newest first. */
  permits: member.input(z.object({ only: z.enum(['open', 'all']).default('open'), before: z.date().optional() })).query(async ({ ctx, input }) => {
    const today = istDay(ctx.platform.now())
    const whose = ctx.me.can('people.view') ? undefined : forMyFlats(ctx)
    const open = input.only === 'open'
    const ahead = and(inArray(permits.status, ['asked', 'approved']), gte(permits.toDay, today))
    const list = open
      ? await selectPermits(ctx, and(whose, ahead)).orderBy(asc(permits.fromDay), asc(permits.createdAt)).limit(200)
      : await selectPermits(ctx, and(whose, input.before ? lt(permits.createdAt, input.before) : undefined)).orderBy(desc(permits.createdAt)).limit(60)
    return { items: await showPermits(ctx, list), more: list.length === (open ? 200 : 60) }
  }),

  /** What the gate should expect today: approved permits whose days include it. */
  todayPermits: allow('gate.operate', 'gate.log').query(async ({ ctx }) => {
    const today = istDay(ctx.platform.now())
    return showPermits(ctx, await selectPermits(ctx, and(eq(permits.status, 'approved'), lte(permits.fromDay, today), gte(permits.toDay, today))).orderBy(asc(units.label)).limit(200))
  }),

  /** A family asks for its own flat. The office can ask for any flat, for people who phone or walk in. */
  askPermit: allow('gate.approve', 'people.manage')
    .input(
      z.object({
        unitId: f.id, kind: z.enum(permits.kind.enumValues), fromDay: day, toDay: day, detail: f.line(300).default(''), contractor: f.line(80).default(''), contractorPhone: f.optionalPhone, vehicleNo: f.vehicleNo.default(''), workers: z.number().int().min(0).max(100).default(0),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { db, society, me, platform } = ctx
      const { unitId, kind, fromDay, toDay } = input
      const now = platform.now()
      const today = istDay(now)
      const rule = PERMIT_KINDS[kind]
      if (me.role === 'resident' && !me.unitIds.includes(unitId)) throw notFound('flat')
      if (toDay < fromDay) throw refuse('The last day must be on or after the first day.', 'आखिरी दिन पहले दिन से पहले का नहीं हो सकता।')
      if (fromDay < addDays(today, rule.noticeDays)) throw rule.noticeDays ? refuse('Please ask at least one day ahead, so the gate and the lift can be kept ready.', 'कम से कम एक दिन पहले बताएं, ताकि गेट और लिफ्ट तैयार रखी जा सके।') : refuse('That day has already passed.', 'वह दिन बीत चुका है।')
      if (fromDay > addDays(today, 180)) throw refuse('Choose a day within the next six months.', 'अगले छह महीने के अंदर का दिन चुनें।')
      if (daysBetween(fromDay, toDay) >= rule.maxDays) throw refuse(`${rule.en} can take ${rule.maxDays} days at most on one permit.`, `${rule.hi}: एक परमिट ${rule.maxDays} दिन तक का ही बनता है।`)
      if (kind === 'renovation' && !input.contractor) throw refuse('Enter who will do the work.', 'लिखें कि काम कौन करेगा।')
      if (kind === 'renovation' && !input.detail) throw refuse('Say what work will be done.', 'लिखें कि क्या काम होगा।')
      if (kind === 'goods_out' && !input.detail) throw refuse('List what is being taken out.', 'लिखें कि क्या-क्या बाहर जा रहा है।')
      const id = newId('prm')
      const unit = await db.transaction(async (tx) => {
        // Two taps, or two people in one flat, take turns on the flat's row.
        const [unit] = await tx.select({ label: units.label }).from(units).where(and(eq(units.id, unitId), eq(units.societyId, society.id))).for('no key update')
        if (!unit) throw notFound('flat')
        if (kind === 'move_in' || kind === 'move_out') {
          const [same] = await tx
            .select({ fromDay: permits.fromDay, toDay: permits.toDay })
            .from(permits)
            .where(and(eq(permits.unitId, unitId), eq(permits.kind, kind), inArray(permits.status, ['asked', 'approved']), lte(permits.fromDay, toDay), gte(permits.toDay, fromDay)))
          if (same) throw conflict(`${unit.label} already has a permit for ${rule.en.toLowerCase()}, ${fmtSpan(same.fromDay, same.toDay)}.`, `${unit.label} का परमिट पहले से है: ${rule.hi}, ${spanHi(same.fromDay, same.toDay)}।`)
        }
        await tx.insert(permits).values({ id, societyId: society.id, ...input, contractorPhone: input.contractorPhone ?? '', code: await freshGateCode(tx, society.id, now), askedBy: me.userId, createdAt: now })
        return unit
      })
      await notify(ctx, { orgId: society.orgId, societyId: society.id, to: { roles: ['helpdesk', 'admin'], except: me.userId }, kind: 'permit_asked', params: { what: rule.en, whatHi: rule.hi, unit: unit.label, when: fmtSpan(fromDay, toDay), whenHi: spanHi(fromDay, toDay) }, link: `/permits?id=${id}`, data: { permitId: id } })
      refresh(ctx, { unitIds: [unitId] })
      return { id }
    }),

  decidePermit: allow('people.manage').input(z.object({ permitId: f.id, approve: z.boolean(), note: f.line(200).default('') })).mutation(async ({ ctx, input }) => {
    const { db, me, platform } = ctx
    const { approve, note } = input
    const p = await findPermit(ctx, input.permitId)
    if (p.status === 'cancelled') throw conflict('This request was cancelled.', 'यह अर्ज़ी रद्द हो चुकी है।')
    if (p.status !== 'asked') throw conflict(`${p.decidedBy ?? 'Someone'} has already decided this.`, `${p.decidedBy ?? 'किसी'} ने इसका जवाब पहले ही दे दिया है।`)
    if (approve && p.toDay < istDay(platform.now())) throw refuse('Those days have passed. Ask the family to choose new ones.', 'वे दिन बीत चुके हैं। परिवार से नए दिन चुनने को कहें।')
    if (!approve && !note) throw refuse(...SAY_WHY)
    await movePermit(ctx, p, ['asked'], { status: approve ? 'approved' : 'rejected', decisionNote: note, decidedBy: me.userId, decidedAt: platform.now() })
    const [shown] = await showPermits(ctx, [await findPermit(ctx, p.id)])
    const owes = approve && shown!.duesPaise ? `, with ${rupees(shown!.duesPaise)} unpaid` : ''
    await audit(db, me, approve ? 'permit.approve' : 'permit.reject', 'permit', p.id, `${me.name} ${approve ? 'approved' : 'did not approve'} ${permitText(p)}${owes}${note ? `: ${note}` : ''}`)
    await tellFlat(ctx, p, approve, note)
    refresh(ctx, { unitIds: [p.unitId] })
    return shown!
  }),

  /** The family changed its plans, or the office takes an approval back and says why. */
  cancelPermit: allow('gate.approve', 'people.manage').input(z.object({ permitId: f.id, note: f.line(200).default('') })).mutation(async ({ ctx, input }) => {
    const { db, me } = ctx
    const p = await findPermit(ctx, input.permitId)
    const office = me.role !== 'resident'
    if (p.status !== 'asked' && p.status !== 'approved') throw conflict('This permit is already closed.', 'यह परमिट पहले ही बंद हो चुका है।')
    if (!office && !isOurs(ctx, p)) throw forbid(`${p.askedBy} asked for this, so only they or the office can cancel it.`, `यह परमिट ${p.askedBy} ने मांगा था, इसलिए इसे सिर्फ़ वे या ऑफिस रद्द कर सकते हैं।`)
    if (office && !input.note) throw refuse(...SAY_WHY)
    await movePermit(ctx, p, ['asked', 'approved'], { status: 'cancelled', cancelledBy: office ? 'office' : 'family', ...(input.note ? { decisionNote: input.note } : {}) })
    await audit(db, me, 'permit.cancel', 'permit', p.id, `${me.name} cancelled ${permitText(p)}${input.note ? `: ${input.note}` : ''}`)
    if (office) await tellFlat(ctx, p, false, input.note)
    refresh(ctx, { unitIds: [p.unitId] })
    return { ok: true }
  }),

  /** The truck has left, or the work is over. The code stops working. */
  finishPermit: allow('gate.operate', 'people.manage').input(z.object({ permitId: f.id })).mutation(async ({ ctx, input }) => {
    const p = await findPermit(ctx, input.permitId)
    if (p.status === 'done') throw conflict('This is already marked as finished.', 'यह पहले ही पूरा हो चुका है।')
    if (p.status !== 'approved') throw refuse('The office has not approved this permit.', 'ऑफिस ने यह परमिट मंज़ूर नहीं किया है।')
    if (p.fromDay > istDay(ctx.platform.now())) throw refuse(`This permit is for ${fmtSpan(p.fromDay, p.toDay)}.`, `यह परमिट ${spanHi(p.fromDay, p.toDay)} का है।`)
    await movePermit(ctx, p, ['approved'], { status: 'done' })
    await audit(ctx.db, ctx.me, 'permit.finish', 'permit', p.id, `${ctx.me.name} marked ${permitText(p)} as finished`)
    // Until the office ends their stay in People, the old family keeps getting the flat's gate alerts.
    if (p.kind === 'move_out') await notify(ctx, { orgId: ctx.society.orgId, societyId: ctx.society.id, to: { roles: ['helpdesk', 'admin'], except: ctx.me.userId }, kind: 'moved_out', params: { unit: p.unit }, link: `/people/${p.unitId}?move=out`, data: { unitId: p.unitId } })
    refresh(ctx, { unitIds: [p.unitId] })
    return { ok: true }
  }),
})
