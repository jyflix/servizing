import { alias, type PgUpdateSetSource } from 'drizzle-orm/pg-core'
import { and, asc, count, desc, eq, gte, inArray, isNull, lt, max, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import * as f from '@shared/forms'
import { newId } from '@shared/ids'
import type { Role } from '@shared/roles'
import { inHindi, say, type Pair } from '@shared/say'
import { lastDays } from '@shared/sla'
import { addDays, atTime, endOfDay, HOUR, istDay, MINUTE, startOfDay } from '@shared/time'
import { SOS_KINDS, SOS_OUTCOMES, SOS_RINGS_MS, SOS_STANDS_MS, type SosKind, type SosStatus } from '@shared/visits'
import { audit } from '../core/audit'
import type { Services } from '../core/context'
import { liveSocieties, type Job } from '../core/jobs'
import { findRecipients, notify, touch, type Audience } from '../core/notify'
import type { InSociety } from '../core/trpc'
import { allow, conflict, evenUnconfirmed, member, notFound, refuse, router } from '../core/trpc'
import { schema, type Db } from '../db/client'

const { sosAlerts, units, towers, users, residents, societies, wellbeingChecks } = schema
const callerUser = alias(users, 'caller_user')
const ackUser = alias(users, 'ack_user')
const endUser = alias(users, 'end_user')

const OPEN: SosStatus[] = ['active', 'acknowledged']
const RESPONDERS: Role[] = ['guard', 'supervisor', 'helpdesk', 'admin']
/** A mistake can be taken back for this long. After that somebody comes to look, in case the caller was made to cancel. */
const CANCEL_MS = MINUTE
/** Alerts taken back within an hour by somebody the office has not confirmed, before the next one waits a minute to ring. */
const TAKEN_BACK = 3
/** An alert nobody closed is closed after this long, and the record says so. */
const FORGOTTEN_MS = 6 * HOUR
/** When residents on the morning list should have tapped by. */
const CHECK_BY = '10:30'
const LIST_CAP = 1000

/** How an alert ended when nobody put it into words of their own. It goes on record in English. */
const ENDS = {
  takenBack: say('Cancelled by the person who raised it.', 'जिन्होंने दबाया था, उन्होंने ही रद्द किया।'),
  drillStopped: say('The drill stopped because a real alert was raised.', 'असली अलर्ट आने पर अभ्यास रोक दिया गया।'),
  followed: say('Closed when a new alert was raised.', 'नया अलर्ट आने पर बंद हुआ।'),
  notWritten: say('Nobody wrote down how this ended.', 'यह दर्ज नहीं हुआ कि आखिर में क्या हुआ।'),
  notAnswered: say('Nobody answered this alert.', 'इस अलर्ट का किसी ने जवाब नहीं दिया।'),
}
for (const [en, hi] of SOS_OUTCOMES) say(en, hi)

// ── SOS ──────────────────────────────────────────────────────────────

const post = sql`(select m.post from memberships m where m.user_id = ${sosAlerts.userId} and m.society_id = ${sosAlerts.societyId} and m.role <> 'resident' and m.post <> '' limit 1)`
/** The flat that somebody still waiting for the office says is theirs. */
const claimed = sql`(select u.label from residents r join units u on u.id = r.unit_id where r.user_id = ${sosAlerts.userId} and r.society_id = ${sosAlerts.societyId} and r.status = 'pending' order by r.created_at limit 1)`

/** An alert as every screen shows it. Staff can raise one for a flat that phoned them, so who needs help and who pressed can differ. */
const sosColumns = {
  id: sosAlerts.id, orgId: societies.orgId, societyId: sosAlerts.societyId, kind: sosAlerts.kind, drill: sosAlerts.drill, note: sosAlerts.note, status: sosAlerts.status, createdAt: sosAlerts.createdAt,
  /** Always somewhere to walk to: the flat, else the person's post, else the flat they claim, else the society. */
  unit: sql<string>`coalesce(${units.label}, ${post}, ${claimed}, ${societies.name})`,
  /** They say they live there, but the office has not approved them yet. */
  unconfirmed: sql<boolean>`${sosAlerts.unitId} is null and ${post} is null and ${claimed} is not null`,
  unitId: sosAlerts.unitId, tower: towers.name, floor: units.floor, homePhone: units.homePhone,
  name: sql<string>`case when ${sosAlerts.unitId} is null or exists (select 1 from residents r where r.unit_id = ${sosAlerts.unitId} and r.user_id = ${sosAlerts.userId}) then ${callerUser.name} else ${units.label} end`,
  userId: sosAlerts.userId, raisedBy: callerUser.name, phone: callerUser.phone,
  ackById: sosAlerts.ackBy, ackBy: ackUser.name, ackPhone: ackUser.phone, ackAt: sosAlerts.ackAt,
  endedBy: endUser.name, endedAt: sosAlerts.endedAt, outcome: sosAlerts.outcome,
}
const selectSos = (db: Db) =>
  db
    .select(sosColumns)
    .from(sosAlerts)
    .innerJoin(societies, eq(societies.id, sosAlerts.societyId))
    .innerJoin(callerUser, eq(callerUser.id, sosAlerts.userId))
    .leftJoin(units, eq(units.id, sosAlerts.unitId))
    .leftJoin(towers, eq(towers.id, units.towerId))
    .leftJoin(ackUser, eq(ackUser.id, sosAlerts.ackBy))
    .leftJoin(endUser, eq(endUser.id, sosAlerts.endedBy))
type SosRow = Awaited<ReturnType<typeof selectSos>>[number]

async function findSos(ctx: InSociety, id: string): Promise<SosRow> {
  const [a] = await selectSos(ctx.db).where(and(eq(sosAlerts.id, id), eq(sosAlerts.societyId, ctx.society.id)))
  if (!a) throw notFound('alert')
  return a
}

const secondsTo = (from: Date, to: Date | null) => to && Math.round((to.getTime() - from.getTime()) / 1000)

/** Guards do not see residents' numbers, except to ring someone who is calling for help right now. */
const hidesNumbers = (ctx: InSociety, a: Pick<SosRow, 'drill' | 'status'>) => ctx.me.role === 'guard' && (a.drill || !OPEN.includes(a.status))

/** Adds the times people ask about. The flat's own phone stays with a guard as long as the alert is out, drill or not. */
const view = (ctx: InSociety, { orgId: _orgId, societyId: _societyId, ...a }: SosRow) => {
  const mine = a.userId === ctx.me.userId
  const masked = hidesNumbers(ctx, a)
  return {
    ...a,
    phone: masked ? f.maskPhone(a.phone) : a.phone,
    homePhone: a.homePhone && masked && !OPEN.includes(a.status) ? f.maskPhone(a.homePhone) : a.homePhone,
    ackPhone: a.ackPhone && masked ? f.maskPhone(a.ackPhone) : a.ackPhone,
    mine,
    cancelUntil: mine && OPEN.includes(a.status) ? new Date(a.createdAt.getTime() + CANCEL_MS) : null,
    outcome: ctx.t(a.outcome, inHindi(a.outcome) ?? a.outcome),
    respondSeconds: secondsTo(a.createdAt, a.ackAt),
    endSeconds: secondsTo(a.createdAt, a.endedAt),
  }
}

/** Whoever pressed, and the people living in the flat. An owner who has let it is not woken by the tenant's alert. */
const household = (a: SosRow): Audience => ({ userIds: [a.userId], unitIds: a.unitId ? [a.unitId] : [], livingThere: true })

/** Live state for every responder's screen, for the person who pressed and for everyone at home. */
async function tell(s: Services, type: 'sos' | 'sos_end' | 'refresh', a: SosRow) {
  s.bus.publish({
    type,
    orgId: a.orgId,
    societyId: a.societyId,
    touch: ['care', 'society'],
    to: { roles: RESPONDERS, userIds: await findRecipients(s.db, a.orgId, a.societyId, household(a)) },
    data: { id: a.id, kind: a.kind, unit: a.unit, name: a.name, drill: a.drill },
  })
  touch(s, a.orgId, a.societyId, ['care', 'society', 'org'], { roles: ['hq'] })
}

/** Screens first, then phones. It carries no topic, so nobody can have muted it. Returns how many people were told. */
async function alarm(s: Services, a: SosRow, again: boolean): Promise<number> {
  await tell(s, 'sos', a)
  return notify(s, {
    orgId: a.orgId, societyId: a.societyId, to: { ...household(a), roles: RESPONDERS, except: a.userId }, kind: 'sos', params: a, link: `/sos/${a.id}`,
    urgent: true, ttlSeconds: 3600, tag: `sos-${a.id}`, transient: again, data: { id: a.id, kind: a.kind, unit: a.unit, name: a.name, drill: a.drill },
  })
}

const ALREADY_OVER: Pair = ['This alert is already over.', 'यह अलर्ट पहले ही खत्म हो चुका है।']

/** Ends an alert once, whoever gets there first, and tells everyone who was alarmed. */
async function end(ctx: InSociety, id: string, set: PgUpdateSetSource<typeof sosAlerts>) {
  const { me } = ctx
  const [ended] = await ctx.db
    .update(sosAlerts)
    .set({ endedBy: me.userId, endedAt: ctx.platform.now(), ...set })
    .where(and(eq(sosAlerts.id, id), eq(sosAlerts.societyId, ctx.society.id), inArray(sosAlerts.status, OPEN)))
    .returning({ id: sosAlerts.id })
  const a = await findSos(ctx, id)
  if (!ended) throw a.endedBy ? conflict(`${a.endedBy} has already closed this alert.`, `${a.endedBy} ने यह अलर्ट पहले ही बंद कर दिया है।`) : conflict(...ALREADY_OVER)
  await tell(ctx, 'sos_end', a)
  await notify(ctx, {
    orgId: a.orgId, societyId: a.societyId, to: { ...household(a), roles: RESPONDERS, except: me.userId }, kind: 'sos_over', params: { unit: a.unit, outcome: a.outcome, drill: a.drill, falseAlarm: a.status === 'false_alarm' },
    link: `/sos/${a.id}`, tag: `sos-${a.id}`, data: { id: a.id, drill: a.drill },
  })
  return a
}

const called = (a: { drill: boolean; kind: string }) => (a.drill ? `a practice SOS (${a.kind})` : `an SOS (${a.kind})`)

/**
 * The flat help should go to. Residents send it to where they live, whichever flat is picked in the app; staff may send it to
 * any flat that phoned them. Nobody is turned away: somebody the office has not approved yet is heard too, but the people in
 * the flat they claim are not alarmed as if it were one of them.
 */
async function whereTo(ctx: InSociety, asked?: string): Promise<string | null> {
  const { db, society, me } = ctx
  if (me.role !== 'resident') {
    if (!asked) return null
    const [flat] = await db.select({ id: units.id }).from(units).where(and(eq(units.id, asked), eq(units.societyId, society.id)))
    if (!flat) throw notFound('flat')
    return flat.id
  }
  if (asked && !me.unitIds.includes(asked)) {
    const [waiting] = await db.select({ id: residents.id }).from(residents).where(and(eq(residents.userId, me.userId), eq(residents.unitId, asked), eq(residents.societyId, society.id), eq(residents.status, 'pending')))
    if (!waiting) throw notFound('flat')
  }
  return (me.lives.find((h) => h.unitId === asked) ?? me.lives[0])?.unitId ?? null
}

/**
 * Puts the person's one alert on record and says whether it should ring. While everybody is still being called, pressing again returns
 * the same alert with whatever is new in it, and rings everyone again once a minute has passed. Once somebody has answered, or it has
 * stopped ringing, a press is a new emergency: help may have been and gone, and an alert that somebody is on wakes nobody.
 */
async function openAlert(ctx: InSociety, input: { kind: SosKind; unitId?: string; note: string; drill: boolean }): Promise<{ id: string; ring: 'first' | 'again' | null; closed?: string }> {
  const { db, society, me, platform } = ctx
  const now = platform.now()
  const unitId = await whereTo(ctx, input.unitId)
  return db.transaction(async (tx) => {
    // Holds the person, so two quick taps cannot become two alerts.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, me.userId)).for('update')
    // One person can only be in one place, but a guard may be passing on calls from several flats: each keeps its own alert.
    const sameCall = me.role === 'resident' ? undefined : unitId ? eq(sosAlerts.unitId, unitId) : isNull(sosAlerts.unitId)
    const [open] = await tx
      .select()
      .from(sosAlerts)
      .where(and(eq(sosAlerts.societyId, society.id), eq(sosAlerts.userId, me.userId), inArray(sosAlerts.status, OPEN), sameCall))
      .limit(1)
    const age = open ? now.getTime() - open.createdAt.getTime() : 0
    // Practice never takes the place of the real thing.
    if (open && input.drill && !open.drill && age <= SOS_STANDS_MS) return { id: open.id, ring: null }
    if (open && open.drill === input.drill && age <= (open.status === 'active' ? SOS_RINGS_MS : MINUTE)) {
      const next = { kind: input.kind === 'other' ? open.kind : input.kind, note: input.note || open.note, unitId: input.unitId ? unitId : open.unitId }
      const changed = next.kind !== open.kind || next.note !== open.note || next.unitId !== open.unitId
      if (changed) await tx.update(sosAlerts).set(next).where(eq(sosAlerts.id, open.id))
      return { id: open.id, ring: changed || age > MINUTE ? 'again' : null }
    }
    if (open) {
      const outcome = open.drill && !input.drill ? ENDS.drillStopped : ENDS.followed
      await tx.update(sosAlerts).set({ status: 'resolved', endedBy: me.userId, endedAt: now, outcome }).where(eq(sosAlerts.id, open.id))
    }
    const id = newId('sos')
    await tx.insert(sosAlerts).values({ id, societyId: society.id, unitId, userId: me.userId, kind: input.kind, drill: input.drill, note: input.note, createdAt: now })
    return { id, ring: 'first', closed: open?.id }
  })
}

/**
 * Anybody can say that a flat here is theirs, and they are heard. One who presses and takes it back again and again is still
 * seen on every screen at once, but the phones only join in with the next round, if the alert still stands by then.
 */
async function criesWolf(ctx: InSociety): Promise<boolean> {
  const { db, me, platform } = ctx
  if (me.role !== 'resident' || me.unitIds.length) return false
  const [taken] = await db.select({ n: count() }).from(sosAlerts).where(and(eq(sosAlerts.userId, me.userId), eq(sosAlerts.status, 'false_alarm'), gte(sosAlerts.createdAt, new Date(platform.now().getTime() - HOUR))))
  return taken!.n >= TAKEN_BACK
}

// ── The morning check-in ─────────────────────────────────────────────

/** Who the morning list is for: residents the office has marked as senior and who live here. */
const onList = and(eq(residents.status, 'active'), eq(residents.senior, true), eq(residents.livesHere, true))

/** This person's own places on the morning list. */
async function placesOnList(ctx: InSociety): Promise<string[]> {
  const { db, society, me } = ctx
  if (!society.settings.features.wellbeing || me.role !== 'resident') return []
  const found = await db
    .select({ id: residents.id })
    .from(residents)
    .where(and(eq(residents.userId, me.userId), eq(residents.societyId, society.id), onList))
  return found.map((r) => r.id)
}

async function checkInState(ctx: InSociety) {
  const now = ctx.platform.now()
  const day = istDay(now)
  const week = lastDays(7, now)
  const mine = await placesOnList(ctx)
  const checks = mine.length
    ? await ctx.db
        .select({ day: wellbeingChecks.day, at: wellbeingChecks.at, via: wellbeingChecks.via, by: users.name })
        .from(wellbeingChecks)
        .leftJoin(users, eq(users.id, wellbeingChecks.byUserId))
        .where(and(inArray(wellbeingChecks.residentId, mine), gte(wellbeingChecks.day, week[0]!)))
    : []
  const today = checks.find((c) => c.day === day)
  return {
    /** Whether this person is on the morning list at all. */
    on: mine.length > 0,
    day,
    dueBy: atTime(day, CHECK_BY),
    done: today ? { at: today.at, via: today.via, by: today.via === 'app' ? null : today.by } : null,
    week: week.map((d) => ({ day: d, done: checks.some((c) => c.day === d) })),
  }
}

/** The board changed, and so did this person's own card. */
const checkedIn = (ctx: InSociety, userId: string | null) => touch(ctx, ctx.society.orgId, ctx.society.id, ['care', 'society'], { roles: ['helpdesk', 'admin', 'hq'], userIds: userId ? [userId] : [] })

export const careRouter = router({
  /** Asks for help now. Pressing again returns the alert that is still ringing (`again`: everyone has been rung once more), or a new one if somebody had answered. */
  raiseSos: allow('sos.raise')
    .input(z.object({ kind: z.enum(SOS_KINDS), unitId: f.id.optional(), note: f.line(200).default(''), drill: z.boolean().default(false) }))
    .mutation(async ({ ctx, input }) => {
      const { id, ring, closed } = await openAlert(ctx, input)
      if (closed) await tell(ctx, 'sos_end', await findSos(ctx, closed))
      const a = await findSos(ctx, id)
      const everyone = async () => (await findRecipients(ctx.db, a.orgId, a.societyId, { ...household(a), roles: RESPONDERS, except: a.userId })).length
      if (!ring) return { ...view(ctx, a), told: await everyone(), again: false }
      const quietly = await criesWolf(ctx)
      if (quietly) await tell(ctx, 'sos', a)
      const told = quietly ? await everyone() : await alarm(ctx, a, ring === 'again')
      await audit(ctx.db, ctx.me, 'care.sos', 'sos', a.id, ring === 'again' ? `${ctx.me.name} pressed SOS again at ${a.unit} (${a.kind})` : `${ctx.me.name} raised ${called(a)} at ${a.unit}`)
      return { ...view(ctx, a), told, again: ring === 'again' }
    }),

  /** Alerts that concern me: my own and my household's, with who is coming, and the last one for a few minutes after it ends. */
  mySos: evenUnconfirmed.query(async ({ ctx }) => {
    const { me, society, platform } = ctx
    const now = platform.now()
    const list = await selectSos(ctx.db)
      .where(
        and(
          eq(sosAlerts.societyId, society.id),
          or(eq(sosAlerts.userId, me.userId), ...me.lives.map((h) => and(eq(sosAlerts.unitId, h.unitId), gte(sosAlerts.createdAt, h.since)))),
          or(inArray(sosAlerts.status, OPEN), gte(sosAlerts.endedAt, new Date(now.getTime() - 15 * MINUTE))),
        ),
      )
      .orderBy(desc(sosAlerts.createdAt))
      .limit(10)
    const alerts = list.map((a) => view(ctx, a))
    return { now, open: alerts.filter((a) => OPEN.includes(a.status)), ended: alerts.find((a) => !OPEN.includes(a.status)) ?? null }
  }),

  /** "It was a mistake", within the first minute. */
  cancelSos: allow('sos.raise').input(z.object({ alertId: f.id })).mutation(async ({ ctx, input }) => {
    const before = await findSos(ctx, input.alertId)
    if (before.userId !== ctx.me.userId) throw notFound('alert')
    if (OPEN.includes(before.status) && ctx.platform.now().getTime() - before.createdAt.getTime() > CANCEL_MS) throw refuse('An alert can only be cancelled in the first minute. Someone will come to check: please tell them it was a mistake.', 'अलर्ट सिर्फ़ पहले एक मिनट में रद्द हो सकता है। कोई देखने आएगा: कृपया उन्हें बताएं कि गलती से दबा था।')
    const a = await end(ctx, before.id, { status: 'false_alarm', outcome: ENDS.takenBack })
    await audit(ctx.db, ctx.me, 'care.cancel', 'sos', a.id, `${ctx.me.name} cancelled ${called(a)} at ${a.unit}: pressed by mistake`)
    return view(ctx, a)
  }),

  /** Everyone who needs help right now, unanswered first, with who lives there. */
  active: allow('sos.respond').query(async ({ ctx }) => {
    const { db, society, platform } = ctx
    const list = await selectSos(db)
      .where(and(eq(sosAlerts.societyId, society.id), inArray(sosAlerts.status, OPEN)))
      .orderBy(sql`${sosAlerts.ackAt} is not null`, asc(sosAlerts.createdAt))
      .limit(50)
    const flats = list.flatMap((a) => a.unitId ?? [])
    const people = flats.length
      ? await db
          .select({ unitId: residents.unitId, name: residents.name, phone: residents.phone, relation: residents.relation, senior: residents.senior, child: residents.child })
          .from(residents)
          .where(and(inArray(residents.unitId, flats), eq(residents.status, 'active'), eq(residents.livesHere, true)))
          .orderBy(desc(residents.primary), asc(residents.createdAt))
      : []
    return {
      now: platform.now(),
      alerts: list.map((a) => ({
        ...view(ctx, a),
        people: people.filter((p) => p.unitId === a.unitId).map(({ unitId: _unitId, ...p }) => ({ ...p, phone: p.phone && hidesNumbers(ctx, a) ? f.maskPhone(p.phone) : p.phone })),
      })),
    }
  }),

  /** "I am going." The first to say so is the one the caller hears about. */
  ackSos: allow('sos.respond').input(z.object({ alertId: f.id })).mutation(async ({ ctx, input }) => {
    const { db, me, society, platform } = ctx
    const [first] = await db
      .update(sosAlerts)
      .set({ status: 'acknowledged', ackBy: me.userId, ackAt: platform.now() })
      .where(and(eq(sosAlerts.id, input.alertId), eq(sosAlerts.societyId, society.id), eq(sosAlerts.status, 'active')))
      .returning({ id: sosAlerts.id })
    const a = await findSos(ctx, input.alertId)
    if (!first) {
      if (a.status !== 'acknowledged') throw conflict(...ALREADY_OVER)
      if (a.ackById !== me.userId) throw conflict(`${a.ackBy} is already on the way.`, `${a.ackBy} पहले से रास्ते में हैं।`)
      return view(ctx, a)
    }
    await tell(ctx, 'refresh', a)
    await notify(ctx, {
      orgId: a.orgId, societyId: a.societyId, to: { ...household(a), except: me.userId }, kind: a.drill ? 'sos_ack_drill' : 'sos_ack', params: { by: me.name },
      link: `/sos/${a.id}`, urgent: true, ttlSeconds: 900, tag: `sos-${a.id}`, data: { id: a.id, drill: a.drill },
    })
    await audit(db, me, 'care.ack', 'sos', a.id, `${me.name} answered ${called(a)} at ${a.unit} in ${secondsTo(a.createdAt, a.ackAt)} seconds`)
    return view(ctx, a)
  }),

  resolveSos: allow('sos.respond')
    .input(z.object({ alertId: f.id, outcome: f.need('what happened', 'लिखें कि क्या हुआ।', 300), falseAlarm: z.boolean().default(false) }))
    .mutation(async ({ ctx, input }) => {
      const { me, platform } = ctx
      // Closing an alert nobody had answered is the first answer it got. Leaving it out would flatter the response times.
      const a = await end(ctx, input.alertId, {
        status: input.falseAlarm ? 'false_alarm' : 'resolved',
        outcome: input.outcome,
        ackBy: sql`coalesce(${sosAlerts.ackBy}, ${me.userId})`,
        ackAt: sql`coalesce(${sosAlerts.ackAt}, ${platform.now().toISOString()}::timestamptz)`,
      })
      await audit(ctx.db, me, 'care.resolve', 'sos', a.id, `${me.name} closed ${called(a)} at ${a.unit}${input.falseAlarm ? ' as a false alarm' : ''}: ${input.outcome}`)
      return view(ctx, a)
    }),

  /** Past alerts, newest first, with how long people waited. Drills are counted apart from the real thing. */
  sosHistory: allow('sos.respond')
    .input(z.object({ from: f.day.optional(), to: f.day.optional(), only: z.enum(['all', 'real', 'drills']).default('all'), before: z.date().optional() }))
    .query(async ({ ctx, input }) => {
      const period = and(
        eq(sosAlerts.societyId, ctx.society.id),
        input.from ? gte(sosAlerts.createdAt, startOfDay(input.from)) : undefined,
        input.to ? lt(sosAlerts.createdAt, endOfDay(input.to)) : undefined,
      )
      const items = await selectSos(ctx.db)
        .where(and(period, input.only === 'all' ? undefined : eq(sosAlerts.drill, input.only === 'drills'), input.before ? lt(sosAlerts.createdAt, input.before) : undefined))
        .orderBy(desc(sosAlerts.createdAt))
        .limit(40)
      const wait = sql`extract(epoch from ${sosAlerts.ackAt} - ${sosAlerts.createdAt})::float8`
      const totals = await ctx.db
        .select({
          drill: sosAlerts.drill,
          total: count(),
          falseAlarms: sql<number>`count(*) filter (where ${sosAlerts.status} = 'false_alarm')`.mapWith(Number),
          neverAnswered: sql<number>`count(*) filter (where ${sosAlerts.ackAt} is null and ${sosAlerts.status} = 'resolved')`.mapWith(Number),
          medianSeconds: sql<number | null>`round(percentile_cont(0.5) within group (order by ${wait}))::int`,
          slowestSeconds: sql<number | null>`round(max(${wait}))::int`,
        })
        .from(sosAlerts)
        .where(period)
        .groupBy(sosAlerts.drill)
      const sum = (drill: boolean) => totals.find((t) => t.drill === drill) ?? { drill, total: 0, falseAlarms: 0, neverAnswered: 0, medianSeconds: null, slowestSeconds: null }
      return { items: items.map((a) => view(ctx, a)), more: items.length === 40, real: sum(false), drills: sum(true) }
    }),

  // ── "I am fine today" ──────────────────────────────────────────────
  myCheckIn: member.query(({ ctx }) => checkInState(ctx)),
  checkIn: member.mutation(async ({ ctx }) => {
    const { db, society, me, platform } = ctx
    if (!society.settings.features.wellbeing) throw refuse('This society does not use the morning check-in.', 'इस सोसाइटी में सुबह का हालचाल चालू नहीं है।')
    const mine = await placesOnList(ctx)
    if (!mine.length) throw refuse('The morning check-in is for senior residents. The helpdesk can add you to the list.', 'सुबह का हालचाल बुज़ुर्ग निवासियों के लिए है। हेल्पडेस्क आपको सूची में जोड़ सकता है।')
    const now = platform.now()
    await db
      .insert(wellbeingChecks)
      .values(mine.map((residentId) => ({ id: newId('wel'), societyId: society.id, residentId, day: istDay(now), via: 'app' as const, byUserId: me.userId, at: now })))
      .onConflictDoNothing()
    checkedIn(ctx, me.userId)
    return checkInState(ctx)
  }),

  /** Who has tapped this morning, and who needs a call. */
  board: allow('wellbeing.watch').query(async ({ ctx }) => {
    const { db, society, platform } = ctx
    const now = platform.now()
    const day = istDay(now)
    const on = society.settings.features.wellbeing
    const people = on
      ? await db
          .select({
            residentId: residents.id, name: residents.name, phone: residents.phone, unitId: units.id, unit: units.label, homePhone: units.homePhone,
            at: wellbeingChecks.at, via: wellbeingChecks.via, by: users.name, note: wellbeingChecks.note,
          })
          .from(residents)
          .innerJoin(units, eq(units.id, residents.unitId))
          .leftJoin(wellbeingChecks, and(eq(wellbeingChecks.residentId, residents.id), eq(wellbeingChecks.day, day)))
          .leftJoin(users, eq(users.id, wellbeingChecks.byUserId))
          .where(and(eq(residents.societyId, society.id), onList))
          .orderBy(asc(units.label), asc(residents.name))
          .limit(LIST_CAP + 1)
      : []
    const before = people.length
      ? await db
          .select({ residentId: wellbeingChecks.residentId, day: max(wellbeingChecks.day) })
          .from(wellbeingChecks)
          .where(and(eq(wellbeingChecks.societyId, society.id), lt(wellbeingChecks.day, day), gte(wellbeingChecks.day, addDays(day, -30))))
          .groupBy(wellbeingChecks.residentId)
      : []
    const lastDay = new Map(before.map((b) => [b.residentId, b.day]))
    const list = people.slice(0, LIST_CAP)
    const waiting = list.flatMap(({ at, via: _via, by: _by, note: _note, ...p }) => (at ? [] : [{ ...p, lastDay: lastDay.get(p.residentId) ?? null }]))
    const done = list.flatMap(({ at, via, by, note, ...p }) => (at && via ? [{ ...p, at, via, by: via === 'app' ? null : by, note: note ?? '' }] : []))
    return { on, now, day, dueBy: atTime(day, CHECK_BY), counts: { total: list.length, waiting: waiting.length, done: done.length }, waiting, done, more: people.length > LIST_CAP }
  }),

  /** The office phoned or knocked, and all is well. */
  markOk: allow('wellbeing.watch')
    .input(z.object({ residentId: f.id, via: z.enum(['call', 'visit']), note: f.line(200).default('') }))
    .mutation(async ({ ctx, input }) => {
      const { db, society, me, platform } = ctx
      const now = platform.now()
      const [person] = await db
        .select({ id: residents.id, userId: residents.userId })
        .from(residents)
        .where(and(eq(residents.id, input.residentId), eq(residents.societyId, society.id), onList))
      if (!person) throw notFound('resident')
      const [marked] = await db
        .insert(wellbeingChecks)
        .values({ id: newId('wel'), societyId: society.id, residentId: person.id, day: istDay(now), via: input.via, byUserId: me.userId, note: input.note, at: now })
        .onConflictDoNothing()
        .returning({ id: wellbeingChecks.id })
      checkedIn(ctx, person.userId)
      return { ok: true, already: !marked }
    }),
})

export const careJobs: Job[] = [
  {
    /** A first push can be lost, so an unanswered alert keeps ringing. One that nobody closed is closed, and the record says so. */
    name: 'care.sos',
    every: { seconds: 60 },
    run: async (s) => {
      const now = s.platform.now()
      for (const a of await selectSos(s.db).where(inArray(sosAlerts.status, OPEN))) {
        const age = now.getTime() - a.createdAt.getTime()
        if (a.status === 'active' && age >= MINUTE && age <= SOS_RINGS_MS) await alarm(s, a, true)
        if (age <= FORGOTTEN_MS) continue
        const [closed] = await s.db
          .update(sosAlerts)
          .set({ status: 'resolved', endedAt: now, outcome: a.ackBy ? ENDS.notWritten : ENDS.notAnswered })
          .where(and(eq(sosAlerts.id, a.id), inArray(sosAlerts.status, OPEN)))
          .returning({ id: sosAlerts.id })
        if (closed) await tell(s, 'sos_end', a)
      }
    },
  },
  {
    name: 'care.morning',
    every: { dailyAt: CHECK_BY },
    run: async (s) => {
      const day = istDay(s.platform.now())
      const using = (await liveSocieties(s)).filter((x) => x.settings.features.wellbeing)
      if (!using.length) return
      const missing = await s.db
        .select({ societyId: residents.societyId, id: residents.id, name: residents.name, unit: units.label })
        .from(residents)
        .innerJoin(units, eq(units.id, residents.unitId))
        .leftJoin(wellbeingChecks, and(eq(wellbeingChecks.residentId, residents.id), eq(wellbeingChecks.day, day)))
        .where(and(inArray(residents.societyId, using.map((x) => x.id)), onList, isNull(wellbeingChecks.id)))
        .orderBy(asc(units.label))
      for (const soc of using) {
        const waiting = missing.filter((m) => m.societyId === soc.id)
        if (!waiting.length) continue
        const tellTheOffice = (role: Role) =>
          notify(s, {
            orgId: soc.orgId, societyId: soc.id, to: { roles: [role] }, kind: 'wellbeing', params: { count: waiting.length }, link: '/wellbeing',
            urgent: true, data: { residents: waiting.slice(0, 10).map((m) => ({ id: m.id, name: m.name, unit: m.unit })) },
          })
        // A society without a helpdesk still has somebody who must hear this.
        if (!(await tellTheOffice('helpdesk'))) await tellTheOffice('admin')
      }
    },
  },
]
