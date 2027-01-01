import { alias, type PgUpdateSetSource } from 'drizzle-orm/pg-core'
import { and, asc, count, desc, eq, gte, inArray, isNull, lt, max, notInArray, or, sql, sum, type SQL } from 'drizzle-orm'
import { z } from 'zod'
import * as f from '@shared/forms'
import { newId } from '@shared/ids'
import { placeHi } from '@shared/placeWords'
import { can, type Role } from '@shared/roles'
import { inHindi, say, type Pair } from '@shared/say'
import { helpLines } from '@shared/settings'
import { lastDays } from '@shared/sla'
import { addDays, atTime, endOfDay, HOUR, istDay, MINUTE, startOfDay } from '@shared/time'
import { SOS_KINDS, SOS_OUTCOMES, SOS_RINGS_MS, sosGoesOn, type SosKind, type SosStatus } from '@shared/visits'
import { audit } from '../core/audit'
import { movedInAt, type Membership, type Services } from '../core/context'
import { liveSocieties, type Job } from '../core/jobs'
import { findRecipients, isLet, notify, touch, type Audience } from '../core/notify'
import type { InSociety, SignedIn } from '../core/trpc'
import { admit, allow, conflict, inRole, member, notFound, nowhere, refuse, router, signedIn } from '../core/trpc'
import { schema, type Db } from '../db/client'

const { sosAlerts, units, towers, users, residents, societies, memberships, tickets, wellbeingChecks } = schema
const callerUser = alias(users, 'caller_user')
const ackUser = alias(users, 'ack_user')
const backUser = alias(users, 'back_user')
const endUser = alias(users, 'end_user')

const OPEN: SosStatus[] = ['active', 'acknowledged']
const RESPONDERS: Role[] = ['guard', 'supervisor', 'helpdesk', 'admin']
/** A mistake can be taken back for this long. After that somebody comes to look, in case the caller was made to cancel. */
const CANCEL_MS = MINUTE
/** How often within an hour somebody the office has not confirmed can ring every phone at once. After that the next round does it. */
const RINGS_UNCONFIRMED = 3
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
  elsewhere: say('They called for help again from another place.', 'उन्होंने दूसरी जगह से फिर मदद मांगी।'),
  notWritten: say('Nobody wrote down how this ended.', 'यह दर्ज नहीं हुआ कि आखिर में क्या हुआ।'),
  notAnswered: say('Nobody answered this alert.', 'इस अलर्ट का किसी ने जवाब नहीं दिया।'),
}
for (const [en, hi] of SOS_OUTCOMES) say(en, hi)
/** Over before anybody could be expected to answer, because another alert took its place. */
const CUT_SHORT: string[] = [ENDS.drillStopped, ENDS.elsewhere]

// ── SOS ──────────────────────────────────────────────────────────────

/** Whether it is for the person who pressed, and not for a flat that phoned them. */
const forSelf = sql<boolean>`(${sosAlerts.unitId} is null or exists (select 1 from residents r where r.unit_id = ${sosAlerts.unitId} and r.user_id = ${sosAlerts.userId}))`

/** An alert as every screen shows it. Staff can raise one for a flat that phoned them, so who needs help and who pressed can differ. */
const sosColumns = {
  id: sosAlerts.id, orgId: societies.orgId, societyId: sosAlerts.societyId, society: societies.name, kind: sosAlerts.kind, drill: sosAlerts.drill, note: sosAlerts.note, status: sosAlerts.status, createdAt: sosAlerts.createdAt,
  /** Always somewhere to walk to: the flat, the post, the flat they say is theirs, else the society. */
  unit: sql<string>`coalesce(nullif(${sosAlerts.place}, ''), ${societies.name})`,
  unconfirmed: sosAlerts.unconfirmed,
  unitId: sosAlerts.unitId, tower: towers.name, floor: units.floor, homePhone: units.homePhone,
  name: sql<string>`case when ${forSelf} then ${callerUser.name} else ${sosAlerts.place} end`,
  forSelf, rings: sosAlerts.rings,
  userId: sosAlerts.userId, raisedBy: callerUser.name, phone: callerUser.phone,
  ackById: sosAlerts.ackBy, ackBy: ackUser.name, ackPhone: ackUser.phone, ackAt: sosAlerts.ackAt, backBy: backUser.name,
  endedById: sosAlerts.endedBy, endedBy: endUser.name, endedAt: sosAlerts.endedAt, outcome: sosAlerts.outcome,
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
    .leftJoin(backUser, eq(backUser.id, sosAlerts.backBy))
    .leftJoin(endUser, eq(endUser.id, sosAlerts.endedBy))
type SosRow = Awaited<ReturnType<typeof selectSos>>[number]

async function findSos(db: Db, id: string): Promise<SosRow> {
  const [a] = await selectSos(db).where(eq(sosAlerts.id, id))
  if (!a) throw notFound('alert')
  return a
}

// An emergency does not ask which of somebody's roles the app is on. A supervisor of two societies hears the other one as well, and so
// does a guard who is at home with the app on his own flat. So everything from here on goes by the person.

/** Every role this person can act in, the one that is on first. A joining link is for one of them only. */
async function rolesOf(ctx: SignedIn): Promise<Membership[]> {
  if (ctx.viaLink) return ctx.member ? [ctx.member] : []
  const all = await ctx.db.select().from(memberships).where(and(eq(memberships.userId, ctx.user.id), eq(memberships.status, 'active'))).orderBy(asc(memberships.createdAt), asc(memberships.id))
  return [...all.filter((m) => m.id === ctx.member?.id), ...all.filter((m) => m.id !== ctx.member?.id)]
}
/** Where somebody with these roles answers calls for help, and as what. Of two roles in one society the guard's sees least, so the other one counts. */
function seatsIn(ctx: SignedIn, roles: readonly Membership[]): Map<string, Role> {
  const seats = new Map<string, Role>()
  for (const m of roles) if (m.societyId && RESPONDERS.includes(m.role) && (seats.get(m.societyId) ?? 'guard') === 'guard') seats.set(m.societyId, m.role)
  if (ctx.me?.role === 'hq' && ctx.society) seats.set(ctx.society.id, 'hq')
  return seats
}
async function answersIn(ctx: SignedIn): Promise<Map<string, Role>> {
  const seats = seatsIn(ctx, await rolesOf(ctx))
  // Says why not.
  if (!seats.size) admit(ctx, ['sos.respond'])
  return seats
}
/** Who they are where this alert was raised, if it is theirs to answer. */
async function answeringAs(ctx: SignedIn, id: string) {
  const seats = await answersIn(ctx)
  const a = await findSos(ctx.db, id)
  const role = seats.get(a.societyId)
  if (!role) throw notFound('alert')
  return { userId: ctx.user.id, name: ctx.user.name, role, orgId: a.orgId, societyId: a.societyId }
}

const r = alias(residents, 'r')
/**
 * Every flat of this person's, and the ones they still wait for. Their emergencies reach them on every phone they are signed in on, also
 * where a joining link has let them in for another role: it is the family that calls.
 */
const homesOf = (db: Db, userId: string) =>
  db
    .select({ unitId: r.unitId, societyId: r.societyId, label: units.label, status: r.status, livesHere: r.livesHere, since: movedInAt, let: isLet(r.unitId) })
    .from(r)
    .innerJoin(units, eq(units.id, r.unitId))
    .where(and(eq(r.userId, userId), inArray(r.status, ['active', 'pending'])))
    .orderBy(asc(r.createdAt), asc(r.id))
type Home = Awaited<ReturnType<typeof homesOf>>[number]
/** Whether this home's emergencies are told to them: the same people that `household` finds. */
const concerns = (h: Home) => h.status === 'active' && (h.livesHere || !h.let)

const secondsTo = (from: Date, to: Date | null) => to && Math.round((to.getTime() - from.getTime()) / 1000)

/** Guards do not see residents' numbers, except to ring someone who is calling for help right now. */
const hidesNumbers = (role: Role | null, a: Pick<SosRow, 'drill' | 'status'>) => role === 'guard' && (a.drill || !OPEN.includes(a.status))

/** A technician has no post. Where their job is says more than the name of the society. */
const JOB = 'Job at '
const noteIn = (ctx: SignedIn, note: string) => ctx.t(note, note.startsWith(JOB) ? `काम: ${placeHi(note.slice(JOB.length))} में` : note)

/** Adds the times people ask about. `role` is what they are where it was raised. The flat's own phone stays with a guard as long as the alert is out, drill or not. */
const view = (ctx: SignedIn, { orgId: _orgId, forSelf: own, endedById, rings: _rings, ...a }: SosRow, role: Role | null) => {
  const mine = a.userId === ctx.user.id
  const masked = hidesNumbers(role, a)
  return {
    ...a,
    note: noteIn(ctx, a.note),
    phone: masked ? f.maskPhone(a.phone) : a.phone,
    homePhone: a.homePhone && masked && !OPEN.includes(a.status) ? f.maskPhone(a.homePhone) : a.homePhone,
    ackPhone: a.ackPhone && masked ? f.maskPhone(a.ackPhone) : a.ackPhone,
    /** They pressed, for themselves (`own`) or for a flat that phoned them. */
    mine,
    own: mine && own,
    endedByMe: endedById === ctx.user.id,
    cancelUntil: mine && OPEN.includes(a.status) ? new Date(a.createdAt.getTime() + CANCEL_MS) : null,
    outcome: ctx.t(a.outcome, inHindi(a.outcome) ?? a.outcome),
    respondSeconds: secondsTo(a.createdAt, a.ackAt),
    endSeconds: secondsTo(a.createdAt, a.endedAt),
  }
}

/** Whoever pressed, and the people of the flat, also a daughter who lives elsewhere. An owner who has let it is not woken by the tenant's alert. */
const household = (a: SosRow): Audience => ({ userIds: [a.userId], unitIds: a.unitId ? [a.unitId] : [], household: true })
/** How many others hear of it, and whether that is only the family: nobody may wait for help from a society that has no staff in the app yet. */
async function heardBy(db: Db, a: SosRow) {
  const heads = async (to: Audience) => (await findRecipients(db, a.orgId, a.societyId, { ...to, except: a.userId })).length
  const [told, answering] = await Promise.all([heads({ ...household(a), roles: RESPONDERS }), heads({ roles: RESPONDERS })])
  return { told, onlyFamily: told > 0 && !answering }
}

/**
 * Live state for every responder's screen, for the person who pressed and for the family, whatever role and society their app is on. Nobody
 * rings the children at home, but a screen they have open says what is going on.
 */
async function tell(s: Services, type: 'sos' | 'sos_end' | 'refresh', a: SosRow) {
  s.bus.publish({
    type,
    orgId: a.orgId,
    societyId: null,
    touch: ['care', 'society'],
    to: { userIds: await findRecipients(s.db, a.orgId, a.societyId, { ...household(a), roles: RESPONDERS }), unitIds: a.unitId ? [a.unitId] : [], livingThere: true },
    data: { id: a.id, kind: a.kind, unit: a.unit, name: a.name, drill: a.drill },
  })
  touch(s, a.orgId, a.societyId, ['care', 'society', 'org'], { roles: ['hq'] })
}

/** Screens first, then phones. It carries no topic, so nobody can have muted it. `but` are those who know already, apart from the caller. */
async function alarm(s: Services, a: SosRow, again: boolean, but: string[] = []): Promise<void> {
  await tell(s, 'sos', a)
  await notify(s, {
    orgId: a.orgId, societyId: a.societyId, to: { ...household(a), roles: RESPONDERS, except: [a.userId, ...but] }, kind: 'sos', params: a, link: `/sos/${a.id}`,
    urgent: true, ttlSeconds: 3600, tag: `sos-${a.id}`, transient: again, data: { id: a.id, kind: a.kind, unit: a.unit, name: a.name, drill: a.drill },
  })
}

const ALREADY_OVER: Pair = ['This alert is already over.', 'यह अलर्ट पहले ही खत्म हो चुका है।']

/** Tells everyone who was alarmed that it is over, and how it went. If no phone has rung for it, only whoever pressed is waiting for that. */
async function over(s: Services, a: SosRow, except: string) {
  await tell(s, 'sos_end', a)
  await notify(s, {
    orgId: a.orgId, societyId: a.societyId, to: a.rings ? { ...household(a), roles: RESPONDERS, except } : { userIds: [a.userId], except }, kind: 'sos_over', params: { unit: a.unit, outcome: a.outcome, drill: a.drill, falseAlarm: a.status === 'false_alarm' },
    link: `/sos/${a.id}`, tag: `sos-${a.id}`, data: { id: a.id, drill: a.drill },
  })
}
/** Ends an alert once, whoever gets there first. */
async function end(ctx: SignedIn, id: string, set: PgUpdateSetSource<typeof sosAlerts>) {
  const [ended] = await ctx.db
    .update(sosAlerts)
    .set({ endedBy: ctx.user.id, endedAt: ctx.platform.now(), ...set })
    .where(and(eq(sosAlerts.id, id), inArray(sosAlerts.status, OPEN)))
    .returning({ id: sosAlerts.id })
  const a = await findSos(ctx.db, id)
  if (!ended) throw a.endedBy ? conflict(`${a.endedBy} has already closed this alert.`, `${a.endedBy} ने यह अलर्ट पहले ही बंद कर दिया है।`) : conflict(...ALREADY_OVER)
  await over(ctx, a, ctx.user.id)
  return a
}

const called = (a: { drill: boolean; kind: string }) => (a.drill ? `a practice SOS (${a.kind})` : `an SOS (${a.kind})`)

/** Where help should go to: the flat, and the same in words, also for a place that is no flat. */
interface Spot {
  unitId: string | null
  place: string
  unconfirmed: boolean
}
/**
 * Residents send help to where they live, whichever flat is picked in the app; staff send it to the post of the role they press in, or to
 * any flat that phoned them. Nobody is turned away: somebody the office has not approved yet is heard too, but the people in the flat
 * they claim are not alarmed as if it were one of them.
 */
async function whereTo(ctx: InSociety, asked?: string | null): Promise<Spot> {
  const { db, society, me } = ctx
  if (me.role !== 'resident') {
    if (!asked) return { unitId: null, place: ctx.member.post, unconfirmed: false }
    const [flat] = await db.select({ id: units.id, label: units.label }).from(units).where(and(eq(units.id, asked), eq(units.societyId, society.id)))
    if (!flat) throw notFound('flat')
    return { unitId: flat.id, place: flat.label, unconfirmed: false }
  }
  const flats = await db
    .select({ id: units.id, label: units.label, status: residents.status })
    .from(residents)
    .innerJoin(units, eq(units.id, residents.unitId))
    .where(and(eq(residents.userId, me.userId), eq(residents.societyId, society.id), inArray(residents.status, ['active', 'pending'])))
    .orderBy(asc(residents.createdAt), asc(residents.id))
  if (asked && !flats.some((u) => u.id === asked)) throw notFound('flat')
  const home = me.lives.find((h) => h.unitId === asked) ?? me.lives[0]
  if (home) return { unitId: home.unitId, place: flats.find((u) => u.id === home.unitId)?.label ?? '', unconfirmed: false }
  const waiting = flats.filter((u) => u.status === 'pending')
  const claimed = waiting.find((u) => u.id === asked) ?? waiting[0]
  return { unitId: null, place: claimed?.label ?? '', unconfirmed: Boolean(claimed) }
}

/** Where the job is that this technician has begun, if any. */
async function jobOf(db: Db, userId: string, societyId: string): Promise<string | null> {
  const [job] = await db
    .select({ at: sql<string>`coalesce(${units.label}, ${tickets.place})` })
    .from(tickets)
    .leftJoin(units, eq(units.id, tickets.unitId))
    .where(and(eq(tickets.assigneeId, userId), eq(tickets.societyId, societyId), eq(tickets.status, 'in_progress')))
    .orderBy(desc(tickets.startedAt))
    .limit(1)
  return job?.at || null
}

/** What this person has called for themselves and nobody has closed, in whatever society. */
const openOwn = (userId: string) => and(eq(sosAlerts.userId, userId), inArray(sosAlerts.status, OPEN), sql`(${sosAlerts.unitId} is null or exists (select 1 from residents r where r.unit_id = ${sosAlerts.unitId} and r.user_id = ${userId} and r.status <> 'moved_out'))`)

/**
 * Puts the person's one alert on record and says whether it should ring. While everybody is still being called, pressing again returns
 * the same alert with whatever is new in it, and rings everyone again once a minute has passed. A minute after somebody has answered, or
 * once it has stopped ringing, a press is a new emergency: help may have been and gone, and an alert that somebody is on wakes nobody.
 *
 * For the same reason whatever is new once somebody has answered is an alert of its own, and so is another place, answered or not: people
 * are on their way to the first one, and a family has been told that it is about them.
 */
async function openAlert(ctx: InSociety, input: { kind: SosKind; unitId?: string | null; role?: string; note: string; drill: boolean }): Promise<{ id: string; ring: 'first' | 'again' | null; quietly: boolean; closed: string[] }> {
  const { db, society, me, platform } = ctx
  const now = platform.now()
  const to = await whereTo(ctx, input.unitId)
  const job = me.role === 'technician' && !to.unitId && !input.note ? await jobOf(db, me.userId, society.id) : null
  const note = job ? JOB + job : input.note
  return db.transaction(async (tx) => {
    // One press after the other in a society, so that practice and the real thing never stand side by side. And one after the other for
    // each person, so that two quick taps cannot become two alerts.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`sos:${society.id}`}, 0))`)
    await tx.select({ id: users.id }).from(users).where(eq(users.id, me.userId)).for('no key update')
    const here = eq(sosAlerts.societyId, society.id)
    const isOpen = inArray(sosAlerts.status, OPEN)
    // Practice never stands in the way of the real thing.
    if (input.drill) {
      const [real] = await tx.select({ id: sosAlerts.id }).from(sosAlerts).where(and(here, isOpen, eq(sosAlerts.drill, false))).limit(1)
      if (real) throw conflict('A real alert is still open. Close it first, then run the drill.', 'एक असली अलर्ट अभी खुला है। पहले उसे बंद करें, फिर अभ्यास करें।')
    }
    // One person can only be in one place, whatever role and society the app is on. But a guard may be passing on calls from several flats:
    // each keeps its own alert. Held as well: nobody answers or closes one while it is being looked at.
    const passedOn = me.role !== 'resident' && to.unitId
    const open = await tx.select().from(sosAlerts).where(passedOn ? and(here, isOpen, eq(sosAlerts.userId, me.userId), eq(sosAlerts.unitId, to.unitId!)) : openOwn(me.userId)).orderBy(desc(sosAlerts.createdAt)).for('update')
    const before = open.filter((a) => (a.societyId === society.id ? a.drill === input.drill : !a.drill && !input.drill))
    // Whoever does not say where they are has not moved.
    const says = input.unitId !== undefined || input.role !== undefined
    const moved = (a: (typeof before)[number]) => a.societyId !== society.id || (says && (a.unitId !== to.unitId || a.place !== to.place))
    const last = before.find((a) => sosGoesOn(a, now.getTime()))
    // A vague tap never hides what was already said. But where a job is says something about the place.
    const kind = input.kind === 'other' && last ? last.kind : input.kind
    const words = note || (last && !(moved(last) && last.note.startsWith(JOB)) ? last.note : '')
    const quietly = await hasRungEnough(tx, ctx, now)
    if (last && !moved(last)) {
      const news = kind !== last.kind || words !== last.note
      const again = news || now.getTime() - (last.ackAt ?? last.createdAt).getTime() > MINUTE
      if (again && last.status === 'active') await tx.update(sosAlerts).set({ kind, note: words, rings: last.rings + (quietly ? 0 : 1) }).where(eq(sosAlerts.id, last.id))
      if (!news || last.status === 'active') return { id: last.id, ring: again ? 'again' : null, quietly, closed: [] }
    }
    const close = async (which: SQL | undefined, outcome: string) => (await tx.update(sosAlerts).set({ status: 'resolved', endedBy: me.userId, endedAt: now, outcome }).where(and(isOpen, which)).returning({ id: sosAlerts.id })).map((a) => a.id)
    const these = (list: typeof before) => inArray(sosAlerts.id, list.length ? list.map((a) => a.id) : ['-'])
    const samePlace = (a: (typeof before)[number]) => a.societyId === society.id && a.place === to.place
    const closed = [
      // A real alert ends every drill in the society: nobody should have to tell one from the other while somebody needs help.
      ...(input.drill ? [] : await close(and(here, eq(sosAlerts.drill, true)), ENDS.drillStopped)),
      ...(await close(these(before.filter(samePlace)), ENDS.followed)),
      ...(await close(these(before.filter((a) => !samePlace(a))), ENDS.elsewhere)),
    ]
    const id = newId('sos')
    await tx.insert(sosAlerts).values({ id, societyId: society.id, ...to, userId: me.userId, kind, drill: input.drill, note: words, rings: quietly ? 0 : 1, createdAt: now })
    return { id, ring: 'first', quietly, closed }
  })
}

/**
 * Where help comes to when this person presses: the flats they live in and the posts they stand at, in every role that can call for help.
 * What the role that is on says comes first. The page shows it before anybody presses, because it cannot know where its phone is.
 */
async function placesFor(ctx: SignedIn, roles: readonly Membership[], homes: readonly Home[]) {
  const calling = roles.flatMap((m) => (m.societyId && can(m.role, 'sos.raise', m.committee) ? [{ ...m, societyId: m.societyId }] : []))
  if (!calling.length) return []
  const found = await ctx.db.select({ id: societies.id, name: societies.name, settings: societies.settings }).from(societies).where(inArray(societies.id, calling.map((m) => m.societyId)))
  const all = await Promise.all(
    calling.map(async (m) => {
      const at = found.find((x) => x.id === m.societyId)!
      const place = {
        role: m.id, societyId: at.id, society: at.name, unitId: null as string | null, label: m.post, job: null as string | null,
        /** Whom to phone there. */
        lines: helpLines({ gatePhone: at.settings.gate.phone, emergency: at.settings.emergency }, m.role),
      }
      if (m.role !== 'resident') return [{ ...place, job: m.role === 'technician' && !m.post ? await jobOf(ctx.db, ctx.user.id, m.societyId) : null }]
      const here = homes.filter((h) => h.societyId === m.societyId)
      const lived = here.filter((h) => h.status === 'active' && h.livesHere)
      return lived.length ? lived.map((h) => ({ ...place, unitId: h.unitId, label: h.label })) : [{ ...place, label: here.find((h) => h.status === 'pending')?.label ?? '' }]
    }),
  )
  // Somebody on the staff who lives there as well, or who has two jobs at one gate, is asked about each place once.
  const seen = new Set<string>()
  return all.flat().filter((p) => !seen.has(`${p.societyId} ${p.label}`) && seen.add(`${p.societyId} ${p.label}`))
}

/**
 * Anybody can say that a flat here is theirs, and they are heard. One who presses again and again is still seen on every screen at once,
 * but the phones only join in with the next round, if the alert still stands by then. Every ring counts: also for an alert they took
 * back, in another society, and with something else wrong each time.
 */
async function hasRungEnough(db: Db, { me }: InSociety, now: Date): Promise<boolean> {
  if (me.role !== 'resident' || me.unitIds.length) return false
  const [rung] = await db.select({ times: sum(sosAlerts.rings).mapWith(Number) }).from(sosAlerts).where(and(eq(sosAlerts.userId, me.userId), gte(sosAlerts.createdAt, new Date(now.getTime() - HOUR))))
  return (rung?.times ?? 0) >= RINGS_UNCONFIRMED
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
  /**
   * Asks for help now. Pressing again returns the alert that is still ringing (`again`: everyone has been rung once more), or a new one if
   * somebody had answered. `role` is the one it was pressed in, when the app has been put on another since; `unitId` is null for somebody
   * who is at their post and in no flat.
   */
  raiseSos: signedIn
    .input(z.object({ kind: z.enum(SOS_KINDS), unitId: f.id.nullish(), role: f.id.optional(), note: f.line(200).default(''), drill: z.boolean().default(false) }))
    .mutation(async ({ ctx: asked, input }) => {
      const ctx = admit(await inRole(asked, input.role), ['sos.raise'])
      let opened = await openAlert(ctx, input)
      let a = await findSos(ctx.db, opened.id)
      // Somebody has closed it in this very moment, for what came before this press. So it is a new call.
      if (opened.ring !== 'first' && !OPEN.includes(a.status)) {
        opened = await openAlert(ctx, input)
        a = await findSos(ctx.db, opened.id)
      }
      const { ring, quietly, closed } = opened
      for (const id of closed) {
        const before = await findSos(ctx.db, id)
        // Where a new one rings at once for the same place there is nothing to add. To another one people were on their way for nothing.
        await (before.outcome === ENDS.elsewhere ? over(ctx, before, ctx.user.id) : tell(ctx, 'sos_end', before))
      }
      const said = async () => ({ ...view(ctx, a, ctx.me.role), ...(await heardBy(ctx.db, a)), again: ring === 'again' })
      if (!ring) return said()
      await (quietly ? tell(ctx, 'sos', a) : alarm(ctx, a, ring === 'again'))
      await audit(ctx.db, ctx.me, 'care.sos', 'sos', a.id, ring === 'again' ? `${ctx.me.name} pressed SOS again at ${a.unit} (${a.kind})` : `${ctx.me.name} raised ${called(a)} at ${a.unit}`)
      return said()
    }),

  /**
   * Alerts that concern me, in every society I belong to: my own and my household's, with who is coming, and the last one for a few minutes
   * after it ends. `places` is where help would come to if I pressed now, the likeliest first.
   */
  mySos: signedIn.query(async ({ ctx }) => {
    const { db, user, platform } = ctx
    const now = platform.now()
    const [roles, homes] = [await rolesOf(ctx), await homesOf(db, user.id)]
    const at = [...new Set([...roles, ...homes.filter(concerns), ...(ctx.society ? [{ societyId: ctx.society.id }] : [])].flatMap((m) => m.societyId ?? []))]
    if (!at.length) throw nowhere(ctx)
    const list = await selectSos(db)
      .where(
        and(
          inArray(sosAlerts.societyId, at),
          or(eq(sosAlerts.userId, user.id), ...homes.filter(concerns).map((h) => and(eq(sosAlerts.unitId, h.unitId), gte(sosAlerts.createdAt, h.since)))),
          or(inArray(sosAlerts.status, OPEN), gte(sosAlerts.endedAt, new Date(now.getTime() - 15 * MINUTE))),
        ),
      )
      .orderBy(desc(sosAlerts.createdAt))
      .limit(10)
    const seats = seatsIn(ctx, roles)
    const open = list.filter((a) => OPEN.includes(a.status))
    // Their own before the family's: whoever pressed has to hear from the page that it was closed, and by whom.
    const own = (a: SosRow) => Number(a.userId === user.id && a.forSelf)
    const [last] = list.filter((a) => a.endedAt && !OPEN.includes(a.status)).sort((a, b) => own(b) - own(a) || b.endedAt!.getTime() - a.endedAt!.getTime())
    return {
      now,
      open: await Promise.all(open.map(async (a) => ({ ...view(ctx, a, seats.get(a.societyId) ?? null), ...(a.userId === user.id && a.status === 'active' ? await heardBy(db, a) : { told: null, onlyFamily: false }) }))),
      ended: last ? view(ctx, last, seats.get(last.societyId) ?? null) : null,
      places: await placesFor(ctx, roles, homes),
    }
  }),

  /** One alert, for everybody who was told about it, whatever role they have on. */
  alert: signedIn.input(z.object({ alertId: f.id })).query(async ({ ctx, input }) => {
    const a = await findSos(ctx.db, input.alertId)
    const roles = await rolesOf(ctx)
    const seat = seatsIn(ctx, roles).get(a.societyId) ?? null
    const own = a.userId === ctx.user.id && roles.some((m) => m.societyId === a.societyId)
    const home = async () => a.unitId !== null && (await homesOf(ctx.db, ctx.user.id)).some((h) => h.unitId === a.unitId && concerns(h) && h.since <= a.createdAt)
    if (!seat && !own && !(await home())) throw notFound('alert')
    return view(ctx, a, seat)
  }),

  /** "It was a mistake", within the first minute. */
  cancelSos: signedIn.input(z.object({ alertId: f.id })).mutation(async ({ ctx, input }) => {
    const before = await findSos(ctx.db, input.alertId)
    if (before.userId !== ctx.user.id) throw notFound('alert')
    if (OPEN.includes(before.status) && ctx.platform.now().getTime() - before.createdAt.getTime() > CANCEL_MS) throw refuse('An alert can only be cancelled in the first minute. Someone will come to check: please tell them it was a mistake.', 'अलर्ट सिर्फ़ पहले एक मिनट में रद्द हो सकता है। कोई देखने आएगा: कृपया उन्हें बताएं कि गलती से दबा था।')
    const a = await end(ctx, before.id, { status: 'false_alarm', outcome: ENDS.takenBack })
    const roles = (await rolesOf(ctx)).filter((m) => m.societyId === a.societyId)
    await audit(ctx.db, { userId: ctx.user.id, role: roles[0]?.role ?? 'resident', orgId: a.orgId, societyId: a.societyId }, 'care.cancel', 'sos', a.id, `${ctx.user.name} cancelled ${called(a)} at ${a.unit}: pressed by mistake`)
    return view(ctx, a, seatsIn(ctx, roles).get(a.societyId) ?? null)
  }),

  /** Everyone who needs help right now in the societies where I answer: unanswered first, the real thing before practice, with who lives there. */
  active: signedIn.query(async ({ ctx }) => {
    const { db, platform } = ctx
    const seats = await answersIn(ctx)
    const list = await selectSos(db)
      .where(and(inArray(sosAlerts.societyId, [...seats.keys()]), inArray(sosAlerts.status, OPEN)))
      .orderBy(sql`${sosAlerts.ackAt} is not null`, asc(sosAlerts.drill), asc(sosAlerts.createdAt))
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
      alerts: list.map((a) => {
        const role = seats.get(a.societyId)!
        return {
          ...view(ctx, a, role),
          people: people.filter((p) => p.unitId === a.unitId).map(({ unitId: _unitId, ...p }) => ({ ...p, phone: p.phone && hidesNumbers(role, a) ? f.maskPhone(p.phone) : p.phone })),
        }
      }),
    }
  }),

  /** "I am going." The first to say so is the one the caller hears about. */
  ackSos: signedIn.input(z.object({ alertId: f.id })).mutation(async ({ ctx, input }) => {
    const { db, platform } = ctx
    const as = await answeringAs(ctx, input.alertId)
    const [first] = await db
      .update(sosAlerts)
      .set({ status: 'acknowledged', ackBy: as.userId, ackAt: platform.now() })
      .where(and(eq(sosAlerts.id, input.alertId), eq(sosAlerts.status, 'active')))
      .returning({ id: sosAlerts.id })
    const a = await findSos(db, input.alertId)
    if (!first) {
      if (a.status !== 'acknowledged') throw conflict(...ALREADY_OVER)
      if (a.ackById !== as.userId) throw conflict(`${a.ackBy} is already on the way.`, `${a.ackBy} पहले से रास्ते में हैं।`)
      return view(ctx, a, as.role)
    }
    await tell(ctx, 'refresh', a)
    await notify(ctx, {
      orgId: a.orgId, societyId: a.societyId, to: { ...household(a), except: as.userId }, kind: a.drill ? 'sos_ack_drill' : 'sos_ack', params: { by: as.name },
      link: `/sos/${a.id}`, urgent: true, ttlSeconds: 900, tag: `sos-${a.id}`, data: { id: a.id, drill: a.drill },
    })
    await audit(db, as, 'care.ack', 'sos', a.id, `${as.name} answered ${called(a)} at ${a.unit} in ${secondsTo(a.createdAt, a.ackAt)} seconds`)
    return view(ctx, a, as.role)
  }),

  /**
   * "I cannot go after all", from the one who said so. The alert stands as if nobody had answered it, its time runs on from the press, and
   * everybody is rung once more: without a way back, one wrong tap would leave somebody waiting for help that is not on its way.
   */
  handBackSos: signedIn.input(z.object({ alertId: f.id })).mutation(async ({ ctx, input }) => {
    const as = await answeringAs(ctx, input.alertId)
    const [back] = await ctx.db
      .update(sosAlerts)
      .set({ status: 'active', ackBy: null, ackAt: null, backBy: as.userId, rings: sql`greatest(${sosAlerts.rings}, 1)` })
      .where(and(eq(sosAlerts.id, input.alertId), eq(sosAlerts.status, 'acknowledged'), eq(sosAlerts.ackBy, as.userId)))
      .returning({ id: sosAlerts.id })
    const a = await findSos(ctx.db, input.alertId)
    if (!back) {
      if (!OPEN.includes(a.status)) throw conflict(...ALREADY_OVER)
      // Everybody is being asked already, or somebody else goes by now.
      return view(ctx, a, as.role)
    }
    await alarm(ctx, a, true, [as.userId])
    await notify(ctx, {
      orgId: a.orgId, societyId: a.societyId, to: { userIds: [a.userId], except: as.userId }, kind: 'sos_back', params: { by: as.name, drill: a.drill },
      link: `/sos/${a.id}`, urgent: true, ttlSeconds: 900, tag: `sos-${a.id}`, data: { id: a.id, drill: a.drill },
    })
    await audit(ctx.db, as, 'care.back', 'sos', a.id, `${as.name} could not go to ${called(a)} at ${a.unit} after all, and everyone was alerted again`)
    return view(ctx, a, as.role)
  }),

  resolveSos: signedIn
    .input(z.object({ alertId: f.id, outcome: f.need('what happened', 'लिखें कि क्या हुआ।', 300), falseAlarm: z.boolean().default(false) }))
    .mutation(async ({ ctx, input }) => {
      const as = await answeringAs(ctx, input.alertId)
      // Closing an alert nobody had answered is the first answer it got. Leaving it out would flatter the response times.
      const a = await end(ctx, input.alertId, {
        status: input.falseAlarm ? 'false_alarm' : 'resolved',
        outcome: input.outcome,
        ackBy: sql`coalesce(${sosAlerts.ackBy}, ${as.userId})`,
        ackAt: sql`coalesce(${sosAlerts.ackAt}, ${ctx.platform.now().toISOString()}::timestamptz)`,
      })
      await audit(ctx.db, as, 'care.resolve', 'sos', a.id, `${as.name} closed ${called(a)} at ${a.unit}${input.falseAlarm ? ' as a false alarm' : ''}: ${input.outcome}`)
      return view(ctx, a, as.role)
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
          neverAnswered: sql<number>`count(*) filter (where ${sosAlerts.ackAt} is null and ${sosAlerts.status} = 'resolved' and ${notInArray(sosAlerts.outcome, CUT_SHORT)})`.mapWith(Number),
          medianSeconds: sql<number | null>`round(percentile_cont(0.5) within group (order by ${wait}))::int`,
          slowestSeconds: sql<number | null>`round(max(${wait}))::int`,
        })
        .from(sosAlerts)
        .where(period)
        .groupBy(sosAlerts.drill)
      const sum = (drill: boolean) => totals.find((t) => t.drill === drill) ?? { drill, total: 0, falseAlarms: 0, neverAnswered: 0, medianSeconds: null, slowestSeconds: null }
      return { items: items.map((a) => view(ctx, a, ctx.me.role)), more: items.length === 40, real: sum(false), drills: sum(true) }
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
        if (a.status === 'active' && age >= MINUTE && age <= SOS_RINGS_MS) {
          // Somebody may have answered or closed it while the phones were ringing for the ones before.
          const [waits] = await s.db.update(sosAlerts).set({ rings: sql`greatest(${sosAlerts.rings}, 1)` }).where(and(eq(sosAlerts.id, a.id), eq(sosAlerts.status, 'active'))).returning({ id: sosAlerts.id })
          if (waits) await alarm(s, a, a.rings > 0)
        }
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
