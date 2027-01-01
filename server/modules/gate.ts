import { alias, type AnyPgColumn } from 'drizzle-orm/pg-core'
import { and, asc, count, desc, eq, gte, ilike, inArray, isNotNull, isNull, lt, ne, or, sql, type SQL } from 'drizzle-orm'
import { z } from 'zod'
import * as f from '@shared/forms'
import { newId, numericCode } from '@shared/ids'
import { inEnglish, inHindi, say, type Pair } from '@shared/say'
import { DAY, istDay, MINUTE, startOfDay } from '@shared/time'
import { AT_GATE_MS, nextVisitStatus, PASS_KINDS, VISIT_KINDS, type VisitAction, type VisitKind, type VisitStatus } from '@shared/visits'
import { audit } from '../core/audit'
import { everyHome, type Ctx } from '../core/context'
import { limit } from '../core/limit'
import { presence } from '../core/live'
import { notify, touch } from '../core/notify'
import { admit, allow, conflict, inRole, member, notAllowed, notFound, refuse, router, signedIn, type InSociety, type SignedIn } from '../core/trpc'
import { schema, type Db } from '../db/client'
import { flatLike } from '../db/flatLike'

const { visits, passes, parcels, units, towers, residents, users, vehicles, helpers, pushSubscriptions, permits, memberships, sessions, societies } = schema
const seenByUser = alias(users, 'seen_by_user')
const decidedByUser = alias(users, 'decided_by_user')
const guardUser = alias(users, 'guard_user')
const CODE_TRIES = 5

/** A visit as every screen shows it, with names in place of ids. */
const visitColumns = {
  id: visits.id, kind: visits.kind, name: visits.name, phone: visits.phone, company: visits.company, vehicleNo: visits.vehicleNo, people: visits.people, photoId: visits.photoId, gate: visits.gate,
  passId: visits.passId, status: visits.status, dropAt: visits.dropAt, note: visits.note, unitId: visits.unitId, unit: units.label, homePhone: units.homePhone, callFirst: units.callFirst,
  askedAt: visits.askedAt, ringUntil: visits.ringUntil, rings: visits.rings, seenAt: visits.seenAt, seenBy: seenByUser.name, decidedAt: visits.decidedAt, decidedBy: decidedByUser.name, decidedVia: visits.decidedVia,
  overrideReason: visits.overrideReason, flaggedAt: visits.flaggedAt, flagNote: visits.flagNote, enteredAt: visits.enteredAt, leftAt: visits.leftAt, leftVia: visits.leftVia, guard: guardUser.name, guardId: visits.guardId, createdAt: visits.createdAt,
}
const selectVisits = (db: Db) =>
  db
    .select(visitColumns)
    .from(visits)
    .innerJoin(units, eq(units.id, visits.unitId))
    .leftJoin(seenByUser, eq(seenByUser.id, visits.seenBy))
    .leftJoin(decidedByUser, eq(decidedByUser.id, visits.decidedBy))
    .leftJoin(guardUser, eq(guardUser.id, visits.guardId))
export type VisitRow = Awaited<ReturnType<typeof selectVisits>>[number]
/** How many have come in with a pass. One tap at the gate may be for a car full of people, so a party is counted in heads. */
const cameWith = sql<number>`(select coalesce(sum(came.people), 0)::int from visits came where came.pass_id = ${passes.id})`

/** Stands where a name would, when nobody gave one. */
const NAMELESS: Record<VisitKind, string> = { guest: say('Guest', 'मेहमान'), delivery: say('Delivery', 'डिलीवरी'), cab: say('Cab driver', 'कैब ड्राइवर'), service: say('Service person', 'सर्विस वाले'), child_exit: '' }
/** What is left of a name once it has been forgotten, see gate.jobs.ts. */
say('Visitor', 'विज़िटर')
say('Child', 'बच्चा')
/** Whoever collects a parcel with its code. Nobody is asked for a name then. */
say('Household', 'घर के सदस्य')
/** For whoever reads it. On record, and in the alerts that go to others, it stays as it was written. */
const toRead = (ctx: Pick<Ctx, 't'>, text: string): string => ctx.t(text, inHindi(text) ?? text)
const named = <T extends { name: string }>(ctx: Pick<Ctx, 't'>, v: T): T => ({ ...v, name: toRead(ctx, v.name) })
/** What a page in Hindi was filled with comes back in Hindi. */
const toKeep = (text: string): string => inEnglish(text) ?? text

/** That a visit was not theirs is what a flat tells the supervisor. It may be about the very guard who reads this. */
const asToldTo = <T extends VisitRow>(ctx: InSociety, v: T): T => (ctx.me.role === 'guard' ? { ...v, flaggedAt: null, flagNote: '' } : v)

/**
 * A visit as the gate sees it. The guard types a visitor's number once and never needs to read it back. The flat's own phone is
 * there to be rung while the flat has not answered, and not to be looked up afterwards.
 */
function atTheGate(ctx: InSociety, row: VisitRow): VisitRow {
  const v = named(ctx, row)
  if (ctx.me.can('people.manage')) return v
  const asking = v.status === 'waiting' || v.status === 'no_reply'
  return { ...asToldTo(ctx, v), phone: v.phone && f.maskPhone(v.phone), homePhone: asking && ctx.me.can('gate.operate') ? v.homePhone : f.maskPhone(v.homePhone) }
}

/** A ring that has run out reads as "no reply" at once, without waiting for the housekeeping job. */
const settle = <T extends { status: VisitStatus; ringUntil: Date | null }>(v: T, now: Date): T => (v.status === 'waiting' && v.ringUntil && v.ringUntil < now ? { ...v, status: 'no_reply' } : v)

async function findVisit(ctx: InSociety, id: string) {
  const [v] = await selectVisits(ctx.db).where(and(eq(visits.id, id), eq(visits.societyId, ctx.society.id)))
  if (!v) throw notFound('visit')
  return settle(v, ctx.platform.now())
}

/** A delivery the flat wanted kept here, once the parcel is on record. The visit ends with that, and the parcel goes on by itself. */
const writtenDown = (v: { status: VisitStatus; leftAt: Date | null }): boolean => v.status === 'leave_at_gate' && v.leftAt !== null
const WRITTEN_DOWN: Pair = ['This parcel has already been written down.', 'यह पार्सल पहले ही लिख लिया गया है।']
const MOVED_ON: Pair = ['This visit has already moved on.', 'यह एंट्री अब बदल चुकी है।']

/** Why a visit does not go this way any more, said so that whoever tried knows how it stands now. */
function tooLate(v: VisitRow, action: VisitAction, byFlat: boolean) {
  if (v.enteredAt && action !== 'check_out') return conflict('They are already through the gate.', 'वे गेट पार कर चुके हैं।')
  if (writtenDown(v)) return conflict(...WRITTEN_DOWN)
  // At the gate all that matters is that it is a no. At home they want to know who of them was quicker.
  if (v.status === 'denied' && !byFlat) return conflict('The flat has said no.', 'फ्लैट ने मना कर दिया है।')
  if (v.decidedBy && (action === 'approve' || action === 'deny' || action === 'leave_at_gate' || action === 'override')) return conflict(`${v.decidedBy} has already answered this.`, `${v.decidedBy} ने इसका जवाब पहले ही दे दिया है।`)
  return conflict(...MOVED_ON)
}

type Change = Partial<typeof visits.$inferInsert>
/**
 * Moves a visit one step, but only if nobody moved it first, and it was not rung for again either. The database decides the race between
 * two family phones and the guard, and everyone's screen is told the same answer. Null when somebody else was quicker.
 */
async function step(ctx: InSociety, id: string, action: VisitAction, set: Change): Promise<VisitRow | null> {
  const before = await findVisit(ctx, id)
  const to = writtenDown(before) ? null : nextVisitStatus(before.status, action)
  // Another guard has made this very ring since it was looked at.
  if (!to && action === 'ask_again' && before.rings === set.rings) return null
  if (!to) throw tooLate(before, action, set.decidedVia === 'app')
  const [overruled] = action === 'deny' && before.status === 'approved' && before.decidedVia === 'app' ? await ctx.db.select({ userId: visits.decidedBy }).from(visits).where(eq(visits.id, id)) : []
  // `no_reply` may still be stored as `waiting`.
  const stored: VisitStatus[] = before.status === 'no_reply' ? ['no_reply', 'waiting'] : [before.status]
  const [moved] = await ctx.db
    .update(visits)
    .set({ ...set, status: to })
    .where(and(eq(visits.id, id), inArray(visits.status, stored), eq(visits.rings, before.rings), before.status === 'leave_at_gate' ? isNull(visits.leftAt) : undefined))
    .returning({ id: visits.id })
  if (!moved) return null
  const after = await findVisit(ctx, id)
  tellGate(ctx, after)
  // Whoever said yes has put the phone away, and now waits for somebody who is not coming.
  if (overruled?.userId && overruled.userId !== set.decidedBy)
    await notify(ctx, {
      orgId: ctx.society.orgId, societyId: ctx.society.id, to: { userIds: [overruled.userId] }, kind: 'visit_overruled',
      params: { name: after.name, kind: after.kind, unit: after.unit, by: after.decidedBy }, link: `/resident/gate?visit=${id}`, ttlSeconds: 3600,
    })
  return after
}

/** Whoever was beaten to it looks again. Often it can still be done, a "no" after a "yes" say, and otherwise it is known by then why not. */
const TRIES = 3
const beaten = () => conflict('Someone else has just answered this.', 'किसी और ने अभी इसका जवाब दे दिया है।')
async function move(ctx: InSociety, id: string, action: VisitAction, set: Change): Promise<VisitRow> {
  for (let i = 0; i < TRIES; i++) {
    const after = await step(ctx, id, action, set)
    if (after) return after
  }
  throw beaten()
}

/** Live state for the guard's screen and every phone in the flat. */
function tellGate(ctx: InSociety, v: VisitRow) {
  const { orgId, id: societyId } = ctx.society
  ctx.bus.publish({
    type: v.status === 'waiting' ? 'ring' : 'ring_end',
    orgId,
    societyId,
    touch: ['gate'],
    to: { unitIds: [v.unitId], livingThere: true, roles: ['guard', 'admin'] },
    data: { visitId: v.id, status: v.status, unitId: v.unitId, unit: v.unit, name: v.name, decidedBy: v.decidedBy },
  })
  touch(ctx, orgId, societyId, ['gate', 'society'], { roles: ['supervisor', 'helpdesk', 'hq'] })
}

async function ringFlat(ctx: InSociety, v: VisitRow, seconds: number) {
  tellGate(ctx, v)
  await notify(ctx, {
    orgId: ctx.society.orgId, societyId: ctx.society.id, to: { unitIds: [v.unitId], livingThere: true }, kind: 'visit_ring',
    params: { kind: v.kind, name: v.name, company: v.company, unit: v.unit, gate: v.gate },
    link: `/resident/gate?visit=${v.id}`, urgent: true, ttlSeconds: seconds, tag: `visit-${v.id}`, transient: true, data: { visitId: v.id, kind: v.kind },
  })
}

/** A six-digit code no other live pass, permit or helper in the society is using. */
export async function freshGateCode(db: Db, societyId: string, now: Date): Promise<string> {
  for (;;) {
    const code = numericCode(6)
    const [a] = await db.select({ id: passes.id }).from(passes).where(and(eq(passes.societyId, societyId), eq(passes.code, code), gte(passes.validTo, now))).limit(1)
    const [b] = await db.select({ id: helpers.id }).from(helpers).where(and(eq(helpers.societyId, societyId), eq(helpers.code, code))).limit(1)
    const [c] = await db.select({ id: permits.id }).from(permits).where(and(eq(permits.societyId, societyId), eq(permits.code, code), gte(permits.toDay, istDay(now)))).limit(1)
    if (!a && !b && !c) return code
  }
}

/** The gate belongs to whoever lives in the flat. */
const myUnit = (ctx: InSociety, unitId: string) => {
  if (!ctx.me.lives.some((h) => h.unitId === unitId)) throw notFound('flat')
  return unitId
}
const myUnits = (ctx: InSociety) => ctx.me.lives.map((h) => h.unitId)
/** A visit to where I live, since I live there. */
async function myVisit(ctx: InSociety, id: string): Promise<VisitRow> {
  const v = await findVisit(ctx, id)
  const home = ctx.me.lives.find((h) => h.unitId === v.unitId)
  if (!home) throw notFound('flat')
  if (v.createdAt < home.since) throw notFound('visit')
  return v
}
/** Rows of these flats from the day somebody moved in there: never the last household's visitors. */
const sinceIn = (homes: InSociety['me']['lives'], unitId: AnyPgColumn, at: AnyPgColumn): SQL | undefined => or(...homes.map((h) => and(eq(unitId, h.unitId), gte(at, h.since))))
const sinceIMovedIn = (ctx: InSociety, unitId: AnyPgColumn, at: AnyPgColumn) => sinceIn(ctx.me.lives, unitId, at)

/**
 * The bell rings for the person, so their answer counts from wherever their app is: from the office they work in, or from the page of
 * their other home. Whoever does not live there is told what the role that is on may do.
 */
async function atHome(ctx: SignedIn, visitId: string): Promise<InSociety> {
  const [home] = await ctx.db
    .select({ role: memberships.id })
    .from(visits)
    .innerJoin(memberships, and(eq(memberships.societyId, visits.societyId), eq(memberships.userId, ctx.user.id), eq(memberships.role, 'resident'), eq(memberships.status, 'active')))
    .where(eq(visits.id, visitId))
    .limit(1)
  return admit(await inRole(ctx, home?.role), ['gate.approve'])
}

type Answer = 'approve' | 'deny' | 'leave_at_gate'
const SAID: Record<Answer, readonly VisitStatus[]> = { approve: ['approved', 'inside', 'left'], deny: ['denied'], leave_at_gate: ['leave_at_gate'] }
/** Whether this is what the same person has said already. Their tap arrived, the word of it was lost, and so they tap again. What somebody else has said since stays. */
async function stands(ctx: InSociety, v: VisitRow, answer: Answer): Promise<boolean> {
  if (!SAID[answer].includes(v.status)) return false
  const [mine] = await ctx.db.select({ id: visits.id }).from(visits).where(and(eq(visits.id, v.id), eq(visits.decidedBy, ctx.me.userId), eq(visits.decidedVia, 'app')))
  return Boolean(mine)
}

const entryInput = z.object({
  unitIds: z.array(f.id).min(1, say('Choose a flat.', 'फ्लैट चुनें।')).max(12, say('Twelve flats at most in one go.', 'एक बार में बारह फ्लैट तक चुन सकते हैं।')),
  kind: z.enum(VISIT_KINDS),
  name: f.line(80).default(''),
  phone: f.optionalPhone,
  company: f.line(40).default(''),
  vehicleNo: f.vehicleNo.default(''),
  people: z.number().int().min(1).max(30).default(1),
  photoId: f.id.optional(),
  gate: f.line(40).default('Main gate'),
  note: f.line(160).default(''),
})

/**
 * One rider often comes for several flats, and then the "no" of one of them is not the end of it. For a visit that was refused, the other
 * flats he was asked about in the same go, and may still go to. They share the instant of the asking, see `askFlat`. Whoever stood at
 * the gate is no part of it: that changes with the guard who opens it.
 */
async function otherFlats(ctx: InSociety, open: VisitRow[]): Promise<(v: VisitRow) => string[]> {
  const refused = open.filter((v) => v.status === 'denied')
  if (!refused.length) return () => []
  const rest = await ctx.db
    .select({ unit: units.label, at: visits.createdAt, kind: visits.kind, name: visits.name, company: visits.company, gate: visits.gate })
    .from(visits)
    .innerJoin(units, eq(units.id, visits.unitId))
    .where(and(eq(visits.societyId, ctx.society.id), inArray(visits.createdAt, refused.map((v) => v.createdAt)), inArray(visits.status, ['waiting', 'no_reply', 'approved', 'inside', 'leave_at_gate']), isNull(visits.leftAt)))
    .orderBy(asc(units.label))
  return (v) => (v.status === 'denied' ? rest.filter((o) => o.at.getTime() === v.createdAt.getTime() && o.kind === v.kind && o.name === v.name && o.company === v.company && o.gate === v.gate).map((o) => o.unit) : [])
}

/** The log is read afterwards, so even a flat that has not answered yet is not there to be rung from it. */
function inTheLog(ctx: InSociety, v: VisitRow) {
  const hide = (phone: string) => (ctx.me.can('people.manage') ? phone : f.maskPhone(phone))
  return { ...settle(asToldTo(ctx, named(ctx, v)), ctx.platform.now()), phone: v.phone && hide(v.phone), homePhone: hide(v.homePhone) }
}

export const gateRouter = router({
  // ── The guard's post ───────────────────────────────────────────────
  /** Everything happening at the gate right now. */
  board: allow('gate.operate').query(async ({ ctx }) => {
    const { db, society, platform } = ctx
    const now = platform.now()
    const since = new Date(now.getTime() - AT_GATE_MS)
    const open = await selectVisits(db)
      .where(
        and(
          eq(visits.societyId, society.id), inArray(visits.status, ['waiting', 'no_reply', 'approved', 'denied', 'leave_at_gate']), isNull(visits.enteredAt), isNull(visits.leftAt),
          // A "no" comes however late it is given. The guard may have read "let in" about this very visitor.
          or(gte(visits.createdAt, since), gte(visits.askedAt, since), and(eq(visits.status, 'denied'), gte(visits.decidedAt, since))),
        ),
      )
      // On a busy evening those who are still to be let in come before those who have been sent away.
      .orderBy(sql`${visits.status} = 'denied'`, desc(visits.askedAt))
      .limit(200)
    const stillFor = await otherFlats(ctx, open)
    const inside = await selectVisits(db).where(and(eq(visits.societyId, society.id), eq(visits.status, 'inside'))).orderBy(asc(visits.enteredAt)).limit(200)
    const expected = await db
      .select({ id: passes.id, kind: passes.kind, name: passes.name, company: passes.company, unit: units.label, validFrom: passes.validFrom, validTo: passes.validTo, uses: passes.uses, maxUses: passes.maxUses, came: cameWith, vehicleNo: passes.vehicleNo })
      .from(passes)
      .innerJoin(units, eq(units.id, passes.unitId))
      .where(and(eq(passes.societyId, society.id), eq(passes.status, 'active'), lt(passes.validFrom, new Date(startOfDay(istDay(now)).getTime() + DAY)), gte(passes.validTo, now)))
      .orderBy(asc(passes.validFrom))
      .limit(60)
    const [held] = await db.select({ n: count() }).from(parcels).where(and(eq(parcels.societyId, society.id), eq(parcels.status, 'held')))
    const limits = society.settings.gate.overstay
    return {
      now,
      waiting: open.map((v) => ({ ...atTheGate(ctx, settle(v, now)), stillFor: stillFor(v) })),
      inside: inside.map((v) => {
        const allowed = v.kind === 'delivery' ? limits.delivery : v.kind === 'cab' ? limits.cab : v.kind === 'service' ? limits.service : 0
        return { ...atTheGate(ctx, v), overstay: Boolean(allowed && v.enteredAt && now.getTime() - v.enteredAt.getTime() > allowed * MINUTE) }
      }),
      expected: expected.map((p) => named(ctx, p)),
      parcelsHeld: held?.n ?? 0,
      ringSeconds: society.settings.gate.ringSeconds,
    }
  }),

  /** Towers, floors and flats, so a guard taps a flat instead of typing it. */
  flats: allow('gate.operate', 'people.view').query(async ({ ctx }) => {
    const { db, society } = ctx
    const list = await db.select({ id: towers.id, name: towers.name, floors: towers.floors, perFloor: towers.perFloor }).from(towers).where(eq(towers.societyId, society.id)).orderBy(asc(towers.sort))
    const flats = await db
      .select({ id: units.id, towerId: units.towerId, floor: units.floor, place: units.place, label: units.label, number: units.number, occupancy: units.occupancy, callFirst: units.callFirst })
      .from(units)
      .where(eq(units.societyId, society.id))
      .orderBy(asc(units.floor), asc(units.place))
    const people = await db
      .select({ unitId: residents.unitId, name: residents.name, primary: residents.primary, userId: residents.userId, hat: memberships.id })
      .from(residents)
      .leftJoin(memberships, and(eq(memberships.userId, residents.userId), eq(memberships.societyId, residents.societyId), eq(memberships.role, 'resident')))
      .where(and(eq(residents.societyId, society.id), eq(residents.status, 'active'), eq(residents.child, false), eq(residents.livesHere, true)))
      .orderBy(desc(residents.primary))
    // A phone rings for the person. One that came in with a joining link rings for the one role that has opened.
    const phones = await db
      .selectDistinct({ id: sql<string | null>`case when ${sessions.viaLink} then ${sessions.membershipId} else ${pushSubscriptions.userId} end` })
      .from(pushSubscriptions)
      .leftJoin(sessions, eq(sessions.id, pushSubscriptions.sessionId))
      .where(inArray(pushSubscriptions.userId, db.select({ id: residents.userId }).from(residents).where(eq(residents.societyId, society.id))))
    const rung = new Set(phones.map((p) => p.id))
    const byUnit = new Map<string, { names: string[]; reach: boolean }>()
    for (const p of people) {
      const u = byUnit.get(p.unitId) ?? { names: [], reach: false }
      u.names.push(p.name)
      if ([p.userId, p.hat].some((id) => id && (rung.has(id) || presence.has(id)))) u.reach = true
      byUnit.set(p.unitId, u)
    }
    return list.map((t) => ({
      ...t,
      flats: flats.filter((u) => u.towerId === t.id).map((u) => ({ ...u, names: byUnit.get(u.id)?.names.slice(0, 3) ?? [], reach: byUnit.get(u.id)?.reach ?? false })),
    }))
  }),

  /** Someone is at the gate. Rings each flat, or follows the standing rule the flat has set. */
  askFlat: allow('gate.operate').input(entryInput).mutation(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
    // One instant for all of them: it is how the board knows later that they were asked about in one go.
    const now = platform.now()
    const chosen = await db.select().from(units).where(and(eq(units.societyId, society.id), inArray(units.id, input.unitIds)))
    if (chosen.length !== new Set(input.unitIds).size) throw notFound('flat')
    const name = input.name || input.company || NAMELESS[input.kind]
    if (!name) throw refuse("Enter the child's first name.", 'बच्चे का नाम लिखें।')
    const seconds = society.settings.gate.ringSeconds
    const ids: string[] = []
    for (const unit of chosen) {
      const rule = input.kind === 'delivery' ? unit.gateRules?.delivery : input.kind === 'cab' ? unit.gateRules?.cab : 'ask'
      const status: VisitStatus = rule === 'allow' ? 'approved' : rule === 'gate' ? 'leave_at_gate' : 'waiting'
      const id = newId('vis')
      ids.push(id)
      await db.insert(visits).values({
        id, societyId: society.id, unitId: unit.id, kind: input.kind, name, phone: input.phone || null, company: input.company, vehicleNo: input.vehicleNo, people: input.people, photoId: input.photoId ?? null,
        gate: input.gate, note: input.note, status, guardId: me.userId, askedAt: now, createdAt: now,
        ringUntil: status === 'waiting' ? new Date(now.getTime() + seconds * 1000) : null, rings: status === 'waiting' ? 1 : 0,
        ...(status === 'waiting' ? {} : { decidedAt: now, decidedVia: 'pass' as const, dropAt: status === 'leave_at_gate' ? ('gate' as const) : null }),
      })
      const v = await findVisit(ctx, id)
      if (status === 'waiting') await ringFlat(ctx, v, seconds)
      else tellGate(ctx, v)
    }
    const created = await selectVisits(db).where(inArray(visits.id, ids))
    return created.map((v) => atTheGate(ctx, v))
  }),

  /** `rings` is how often it had rung on the card that was tapped. A second guard at the other gate may have been quicker, or the answer to the first tap was lost. */
  ringAgain: allow('gate.operate').input(z.object({ visitId: f.id, rings: z.number().int().min(0).max(99).optional() })).mutation(async ({ ctx, input }) => {
    const { society, platform } = ctx
    const seconds = society.settings.gate.ringSeconds
    for (let i = 0; i < TRIES; i++) {
      const v = await findVisit(ctx, input.visitId)
      if (v.status === 'waiting' && input.rings !== undefined && v.rings > input.rings) return atTheGate(ctx, v)
      if (v.status === 'no_reply' && v.rings >= 5) throw refuse('This flat has been rung five times. Please call them.', 'इस फ्लैट की घंटी पांच बार बज चुकी है। कृपया उन्हें फ़ोन करें।')
      const now = platform.now()
      const after = await step(ctx, v.id, 'ask_again', { ringUntil: new Date(now.getTime() + seconds * 1000), rings: v.rings + 1, askedAt: now, seenAt: null, seenBy: null })
      if (!after) continue
      await ringFlat(ctx, after, seconds)
      return atTheGate(ctx, after)
    }
    throw beaten()
  }),

  /** The guard phoned the flat and got an answer. Nobody of the flat is named for it, least of all whoever had said something else in the app. */
  recordCall: allow('gate.operate').input(z.object({ visitId: f.id, answer: z.enum(['approve', 'deny', 'leave_at_gate']) })).mutation(async ({ ctx, input }) => {
    const v = await move(ctx, input.visitId, input.answer, { decidedAt: ctx.platform.now(), decidedBy: null, decidedVia: 'call', ringUntil: null, ...(input.answer === 'leave_at_gate' ? { dropAt: 'gate' } : {}) })
    await audit(ctx.db, ctx.me, 'gate.call', 'visit', v.id, `${ctx.me.name} phoned ${v.unit} about ${v.name}: ${input.answer === 'approve' ? 'allowed' : input.answer === 'deny' ? 'not allowed' : 'leave at gate'}`)
    return atTheGate(ctx, v)
  }),

  /** Letting someone through without the flat's word, in one step: the guard has the gate open. Allowed, but never quietly, and the flat is the first to be told. */
  override: allow('gate.operate').input(z.object({ visitId: f.id, reason: f.need('the reason', 'कारण लिखें।', 160) })).mutation(async ({ ctx, input }) => {
    const { me, society } = ctx
    const now = ctx.platform.now()
    const v = await move(ctx, input.visitId, 'override', { decidedAt: now, decidedBy: me.userId, decidedVia: 'override', overrideReason: input.reason, enteredAt: now, guardId: me.userId, ringUntil: null })
    await audit(ctx.db, me, 'gate.override', 'visit', v.id, `${me.name} let ${v.name} ${v.kind === 'child_exit' ? 'out of' : 'in to'} ${v.unit} without an answer: ${input.reason}`)
    // It takes the place of the question that may still lie on a phone, with buttons that would do nothing now. A child on the way out cannot wait for the phone to wake up.
    await notify(ctx, {
      orgId: society.orgId, societyId: society.id, to: { unitIds: [v.unitId], livingThere: true }, kind: 'visit_inside', params: { name: v.name, unit: v.unit, guard: me.name, kind: v.kind },
      link: `/resident/gate?visit=${v.id}`, urgent: v.kind === 'child_exit', tag: `visit-${v.id}`,
    })
    return atTheGate(ctx, v)
  }),

  letIn: allow('gate.operate').input(z.object({ visitId: f.id })).mutation(async ({ ctx, input }) => {
    const v = await move(ctx, input.visitId, 'let_in', { enteredAt: ctx.platform.now(), guardId: ctx.me.userId })
    if (v.kind !== 'child_exit') await notify(ctx, { orgId: ctx.society.orgId, societyId: ctx.society.id, to: { unitIds: [v.unitId], livingThere: true }, kind: 'visit_inside', params: { name: v.name, unit: v.unit }, link: `/resident/gate?visit=${v.id}`, transient: true, ttlSeconds: 900 })
    return atTheGate(ctx, v)
  }),
  checkOut: allow('gate.operate').input(z.object({ visitId: f.id })).mutation(async ({ ctx, input }) => atTheGate(ctx, await move(ctx, input.visitId, 'check_out', { leftAt: ctx.platform.now(), leftVia: 'guard' }))),
  /** The visitor gave up, or it was a mistake, or the rider took along what was to be kept here. */
  cancel: allow('gate.operate').input(z.object({ visitId: f.id })).mutation(async ({ ctx, input }) => atTheGate(ctx, await move(ctx, input.visitId, 'cancel', { ringUntil: null }))),

  /**
   * What a six-digit code opens: a pass, a helper's card or a moving permit. Once a pass or a permit is over its digits are given out
   * again, so one code may have several of them. What can be used today comes first, then a helper, whose code is for good, then the newest.
   */
  checkCode: allow('gate.operate').input(z.object({ code: z.string().regex(/^\d{6}$/, say('Codes have six digits.', 'कोड में छह अंक होते हैं।')) })).mutation(async ({ ctx, input }) => {
    const { db, society, platform, t } = ctx
    const now = platform.now()
    const today = istDay(now)
    const [helper] = await db.select().from(helpers).where(and(eq(helpers.societyId, society.id), eq(helpers.code, input.code)))
    const [pass] = await db
      .select({ id: passes.id, kind: passes.kind, name: passes.name, phone: passes.phone, company: passes.company, vehicleNo: passes.vehicleNo, validFrom: passes.validFrom, validTo: passes.validTo, uses: passes.uses, maxUses: passes.maxUses, came: cameWith, status: passes.status, note: passes.note, dropAt: passes.dropAt, unitId: passes.unitId, unit: units.label, host: users.name, createdAt: passes.createdAt })
      .from(passes)
      .innerJoin(units, eq(units.id, passes.unitId))
      .innerJoin(users, eq(users.id, passes.createdBy))
      .where(and(eq(passes.societyId, society.id), eq(passes.code, input.code)))
      .orderBy(desc(passes.createdAt))
      .limit(1)
    const [permit] = await db
      .select({ id: permits.id, kind: permits.kind, unit: units.label, fromDay: permits.fromDay, toDay: permits.toDay, detail: permits.detail, contractor: permits.contractor, workers: permits.workers, vehicleNo: permits.vehicleNo, status: permits.status, createdAt: permits.createdAt })
      .from(permits)
      .innerJoin(units, eq(units.id, permits.unitId))
      .where(and(eq(permits.societyId, society.id), eq(permits.code, input.code)))
      .orderBy(desc(permits.createdAt))
      .limit(1)

    const theirs = helper && {
      type: 'helper' as const,
      helper: { id: helper.id, name: helper.name, kind: helper.kind, photoId: helper.photoId, verifiedOn: helper.verifiedOn },
      problem: helper.status === 'blocked' ? t(`Not allowed in: ${helper.blockedReason || 'blocked by the office'}`, `अंदर आने की अनुमति नहीं: ${helper.blockedReason || 'ऑफिस ने रोका है'}`) : null,
    }
    const invited = pass && {
      type: 'pass' as const,
      pass: { ...named(ctx, pass), phone: pass.phone && !ctx.me.can('people.manage') ? f.maskPhone(pass.phone) : pass.phone },
      problem: pass.status === 'cancelled' ? t('The resident cancelled this pass.', 'निवासी ने यह पास रद्द कर दिया है।') : pass.uses >= pass.maxUses ? (pass.kind === 'party' ? t(`All ${pass.maxUses} have come. Ring the flat for anybody else.`, `सभी ${pass.maxUses} आ चुके हैं। किसी और के लिए फ्लैट की घंटी बजाएं।`) : t('This pass has already been used.', 'यह पास इस्तेमाल हो चुका है।')) : pass.validTo < now ? t('This pass has expired.', 'इस पास का समय निकल गया है।') : pass.validFrom.getTime() - 30 * MINUTE > now.getTime() ? t('This pass is for later.', 'यह पास बाद के लिए है।') : null,
    }
    const allowed = permit && {
      type: 'permit' as const,
      permit,
      problem: permit.status === 'done' ? t('This has been marked as finished.', 'यह काम पूरा हुआ लिखा जा चुका है।') : permit.status === 'cancelled' ? t('This permit has been called off.', 'यह परमिट रद्द कर दिया गया है।') : permit.status !== 'approved' ? t('The office has not approved this.', 'ऑफिस ने इसे मंज़ूर नहीं किया है।') : today < permit.fromDay || today > permit.toDay ? t('This permit is not for today.', 'यह परमिट आज के लिए नहीं है।') : null,
    }
    const found = [theirs, ...(pass && permit && permit.createdAt > pass.createdAt ? [allowed, invited] : [invited, allowed])].filter((x) => x !== undefined)
    const best = found.find((x) => !x.problem) ?? found[0]
    if (!best) throw refuse('No pass has this code. Check the digits, or ring the flat.', 'यह कोड किसी पास का नहीं है। अंक फिर से देखें, या फ्लैट की घंटी बजाएं।')
    return best
  }),

  admitPass: allow('gate.operate')
    .input(z.object({ passId: f.id, vehicleNo: f.vehicleNo.default(''), people: z.number().int().min(1).max(30).default(1), photoId: f.id.optional(), gate: f.line(40).default('Main gate') }))
    .mutation(async ({ ctx, input }) => {
      const { db, society, me, platform } = ctx
      const now = platform.now()
      // A party is for so many heads, and a car full of them is one tap. The last car comes in even when it brings one too many.
      const used = sql`${passes.uses} + case when ${passes.kind} = 'party' then ${input.people}::int else 1 end`
      const visitId = await db.transaction(async (tx) => {
        const [pass] = await tx
          .update(passes)
          .set({ uses: used, status: sql`case when ${used} >= ${passes.maxUses} then 'used' else ${passes.status} end` })
          .where(and(eq(passes.id, input.passId), eq(passes.societyId, society.id), eq(passes.status, 'active'), lt(passes.uses, passes.maxUses), gte(passes.validTo, now)))
          .returning()
        if (!pass) throw conflict('This pass can no longer be used.', 'यह पास अब नहीं चलेगा।')
        const id = newId('vis')
        // What the flat wants kept here never goes in: the rider hands it over, and it waits to be written down.
        const keep = pass.kind === 'delivery' && pass.dropAt === 'gate'
        await tx.insert(visits).values({
          id, societyId: society.id, unitId: pass.unitId, kind: pass.kind === 'party' ? 'guest' : pass.kind, name: pass.name, phone: pass.phone, company: pass.company, vehicleNo: input.vehicleNo || pass.vehicleNo, people: input.people, photoId: input.photoId ?? null,
          gate: input.gate, passId: pass.id, dropAt: pass.dropAt, note: pass.note, guardId: me.userId, decidedAt: now, decidedBy: pass.createdBy, decidedVia: 'pass', createdAt: now,
          ...(keep ? { status: 'leave_at_gate' as const, askedAt: now } : { status: 'inside' as const, enteredAt: now }),
        })
        return id
      })
      const v = await findVisit(ctx, visitId)
      tellGate(ctx, v)
      if (v.status === 'inside') await notify(ctx, { orgId: society.orgId, societyId: society.id, to: { unitIds: [v.unitId], livingThere: true }, kind: 'visit_inside', params: { name: v.name, unit: v.unit }, link: `/resident/gate?visit=${v.id}`, ttlSeconds: 900 })
      return atTheGate(ctx, v)
    }),

  /** Whose car is this? Last four digits are enough. */
  findVehicle: allow('gate.operate', 'people.view').input(z.object({ query: z.string().trim().min(2).max(15) })).query(async ({ ctx, input }) => {
    const q = input.query.toUpperCase().replace(/[^A-Z0-9]/g, '')
    if (q.length < 2) return []
    return ctx.db
      .select({ id: vehicles.id, number: vehicles.number, kind: vehicles.kind, model: vehicles.model, colour: vehicles.colour, slot: vehicles.slot, unitId: units.id, unit: units.label })
      .from(vehicles)
      .innerJoin(units, eq(units.id, vehicles.unitId))
      .where(and(eq(vehicles.societyId, ctx.society.id), ilike(vehicles.number, `%${q}%`)))
      .limit(20)
  }),

  // ── The flat ───────────────────────────────────────────────────────
  /** Requests somebody can still answer, for every flat they live in and whatever their app is on. Drives the full-screen ring. */
  ringing: signedIn.query(async ({ ctx }) => {
    const mine = (await everyHome(ctx)).filter((h) => !h.child)
    if (!mine.length) return []
    const now = ctx.platform.now()
    const list = await selectVisits(ctx.db)
      .where(and(sinceIn(mine, visits.unitId, visits.createdAt), inArray(visits.status, ['waiting', 'no_reply']), gte(visits.askedAt, new Date(now.getTime() - 15 * MINUTE))))
      .orderBy(asc(visits.askedAt))
    if (!list.length) return []
    const places = await ctx.db.select({ id: societies.id, name: societies.name, settings: societies.settings }).from(societies).where(inArray(societies.id, mine.map((h) => h.societyId)))
    return list.map((v) => {
      const place = places.find((p) => p.id === mine.find((h) => h.unitId === v.unitId)!.societyId)!
      return { ...settle(named(ctx, v), now), societyId: place.id, society: place.name, gatePhone: place.settings.gate.phone }
    })
  }),
  /** Tells the guard the request has reached a phone. */
  seen: signedIn.input(z.object({ visitId: f.id })).mutation(async ({ ctx: asked, input }) => {
    const ctx = await atHome(asked, input.visitId)
    const v = await myVisit(ctx, input.visitId)
    if (v.seenAt) return { ok: true }
    await ctx.db.update(visits).set({ seenAt: ctx.platform.now(), seenBy: ctx.me.userId }).where(and(eq(visits.id, v.id), isNull(visits.seenAt)))
    touch(ctx, ctx.society.orgId, ctx.society.id, ['gate'], { roles: ['guard', 'admin'] })
    return { ok: true }
  }),
  decide: signedIn.input(z.object({ visitId: f.id, answer: z.enum(['approve', 'deny', 'leave_at_gate']), note: f.line(160).default('') })).mutation(async ({ ctx: asked, input }) => {
    const ctx = await atHome(asked, input.visitId)
    const v = await myVisit(ctx, input.visitId)
    if (input.answer === 'leave_at_gate' && v.kind !== 'delivery') throw refuse('Only deliveries can be left at the gate.', 'गेट पर सिर्फ़ डिलीवरी रखी जा सकती है।')
    // An alert can lie on a phone for days, and its buttons with it. By then nobody is there any more, to be let in or to be sent away. Only
    // where the flat had said yes may a guard still go by that, so then a no still counts.
    const toldToGoIn = input.answer === 'deny' && v.status !== 'waiting' && v.status !== 'no_reply'
    if (!toldToGoIn && !v.enteredAt && ctx.platform.now().getTime() - (v.askedAt ?? v.createdAt).getTime() > AT_GATE_MS) throw conflict('Nobody is waiting for you at the gate now.', 'अभी गेट पर कोई आपका इंतज़ार नहीं कर रहा।')
    if (await stands(ctx, v, input.answer)) return v
    const said = { decidedAt: ctx.platform.now(), decidedBy: ctx.me.userId, decidedVia: 'app' as const, ringUntil: null, ...(input.note ? { note: input.note } : {}), ...(input.answer === 'leave_at_gate' ? { dropAt: 'gate' as const } : {}) }
    return move(ctx, v.id, input.answer, said).catch(async (error: unknown) => {
      // Two taps of one person in the same instant, on the alert and in the app: the second finds what the first has just said.
      const now = await myVisit(ctx, v.id)
      if (await stands(ctx, now, input.answer)) return now
      throw error
    })
  }),
  history: member.input(z.object({ before: z.date().optional() })).query(async ({ ctx, input }) => {
    if (!ctx.me.lives.length) return { items: [], more: false }
    const now = ctx.platform.now()
    const items = await selectVisits(ctx.db)
      .where(and(sinceIMovedIn(ctx, visits.unitId, visits.createdAt), input.before ? lt(visits.createdAt, input.before) : undefined))
      .orderBy(desc(visits.createdAt))
      .limit(40)
    return { items: items.map((v) => settle(named(ctx, v), now)), more: items.length === 40 }
  }),
  /** "This was not mine." Goes to the supervisor. */
  flag: allow('gate.approve').input(z.object({ visitId: f.id, note: f.line(200).default('') })).mutation(async ({ ctx, input }) => {
    const v = await myVisit(ctx, input.visitId)
    // Two at home may report it at the same time. Neither takes away what the other has written.
    const note = sql`concat_ws(' / ', nullif(${visits.flagNote}, ''), nullif(${input.note}::text, ''))`
    await ctx.db.update(visits).set({ flaggedAt: v.flaggedAt ?? ctx.platform.now(), flagNote: note }).where(eq(visits.id, v.id))
    await audit(ctx.db, ctx.me, 'gate.flag', 'visit', v.id, `${v.unit} says the ${v.kind === 'child_exit' ? 'child' : 'visit by'} ${v.name} was not theirs${input.note ? `: ${input.note}` : ''}`)
    touch(ctx, ctx.society.orgId, ctx.society.id, ['gate', 'society'], { unitIds: [v.unitId], livingThere: true, roles: ['supervisor', 'admin'] })
    return { ok: true }
  }),

  passes: member.query(async ({ ctx }) => {
    if (!ctx.me.lives.length) return []
    const now = ctx.platform.now()
    const list = await ctx.db
      .select({ id: passes.id, kind: passes.kind, name: passes.name, phone: passes.phone, company: passes.company, vehicleNo: passes.vehicleNo, code: passes.code, validFrom: passes.validFrom, validTo: passes.validTo, maxUses: passes.maxUses, uses: passes.uses, came: cameWith, dropAt: passes.dropAt, note: passes.note, status: passes.status, unit: units.label, unitId: units.id, by: users.name, createdAt: passes.createdAt })
      .from(passes)
      .innerJoin(units, eq(units.id, passes.unitId))
      .innerJoin(users, eq(users.id, passes.createdBy))
      .where(and(sinceIMovedIn(ctx, passes.unitId, passes.createdAt), gte(passes.validTo, new Date(now.getTime() - 14 * DAY))))
      .orderBy(desc(passes.createdAt))
      .limit(60)
    return list.map((p) => ({ ...named(ctx, p), live: p.status === 'active' && p.validTo > now && p.uses < p.maxUses }))
  }),
  createPass: allow('gate.approve')
    .input(
      z.object({
        unitId: f.id, kind: z.enum(PASS_KINDS), name: f.line(80).default(''), phone: f.optionalPhone, company: f.line(40).default(''), vehicleNo: f.vehicleNo.default(''),
        validFrom: z.date(), validTo: z.date(), maxUses: z.number().int().min(1).max(200).default(1), dropAt: z.enum(['door', 'lobby', 'gate']).default('door'), note: f.line(160).default(''),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { db, society, me, platform } = ctx
      myUnit(ctx, input.unitId)
      const now = platform.now()
      if (input.validTo <= input.validFrom) throw refuse('The end must be after the start.', 'खत्म होने का समय शुरू होने के बाद का चुनें।')
      if (input.validTo <= now) throw refuse('That time has already passed.', 'वह समय निकल चुका है।')
      if (input.validTo.getTime() - input.validFrom.getTime() > 92 * DAY) throw refuse('A pass can last three months at most.', 'पास तीन महीने तक का ही बन सकता है।')
      // As at the gate, whoever brings or mends something needs no name. A guest does.
      const name = input.name || input.company || (input.kind === 'guest' || input.kind === 'party' ? '' : NAMELESS[input.kind])
      if (!name) throw refuse('Enter who is coming.', 'लिखें कि कौन आ रहा है।')
      const code = await freshGateCode(db, society.id, now)
      const id = newId('pas')
      await db.insert(passes).values({ id, societyId: society.id, createdBy: me.userId, ...input, name, phone: input.phone || null, code, createdAt: now })
      touch(ctx, society.orgId, society.id, ['gate'], { unitIds: [input.unitId], livingThere: true, roles: ['guard', 'admin'] })
      return { id, code }
    }),
  cancelPass: allow('gate.approve').input(z.object({ passId: f.id })).mutation(async ({ ctx, input }) => {
    const [p] = await ctx.db.update(passes).set({ status: 'cancelled' }).where(and(eq(passes.id, input.passId), inArray(passes.unitId, ['-', ...myUnits(ctx)]), eq(passes.status, 'active'))).returning()
    if (!p) throw notFound('pass')
    touch(ctx, ctx.society.orgId, ctx.society.id, ['gate'], { unitIds: [p.unitId], livingThere: true, roles: ['guard', 'admin'] })
    return { ok: true }
  }),

  rules: member.input(z.object({ unitId: f.id })).query(async ({ ctx, input }) => {
    myUnit(ctx, input.unitId)
    const [u] = await ctx.db.select({ gateRules: units.gateRules, homePhone: units.homePhone, callFirst: units.callFirst }).from(units).where(eq(units.id, input.unitId))
    return { delivery: u!.gateRules?.delivery ?? ('ask' as const), cab: u!.gateRules?.cab ?? ('ask' as const), homePhone: u!.homePhone, callFirst: u!.callFirst }
  }),
  setRules: allow('gate.approve')
    .input(z.object({ unitId: f.id, delivery: z.enum(['ask', 'allow', 'gate']), cab: z.enum(['ask', 'allow']), homePhone: f.optionalPhone, callFirst: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      myUnit(ctx, input.unitId)
      if (input.callFirst && !input.homePhone) throw refuse('Add the phone the guard should call.', 'वह नंबर लिखें जिस पर गार्ड फ़ोन करे।')
      await ctx.db.update(units).set({ gateRules: { delivery: input.delivery, cab: input.cab }, homePhone: input.homePhone ?? '', callFirst: input.callFirst }).where(eq(units.id, input.unitId))
      touch(ctx, ctx.society.orgId, ctx.society.id, ['gate'], { unitIds: [input.unitId], livingThere: true, roles: ['guard'] })
      return { ok: true }
    }),

  // ── Parcels kept at the gate ───────────────────────────────────────
  parcels: member.input(z.object({ status: z.enum(['held', 'all']).default('held') })).query(async ({ ctx, input }) => {
    const staff = ctx.me.can('gate.log')
    if (!staff && !ctx.me.lives.length) return []
    const list = await ctx.db
      .select({
        id: parcels.id, courier: parcels.courier, pieces: parcels.pieces, note: parcels.note, photoId: parcels.photoId, status: parcels.status, unit: units.label, unitId: units.id, receivedAt: parcels.receivedAt, collectedAt: parcels.collectedAt, collectedBy: parcels.collectedBy, receivedBy: users.name,
        // The code proves the collector is from the flat, so the gate never sees it.
        code: staff ? sql<string>`''` : parcels.code,
      })
      .from(parcels)
      .innerJoin(units, eq(units.id, parcels.unitId))
      .leftJoin(users, eq(users.id, parcels.receivedBy))
      .where(and(eq(parcels.societyId, ctx.society.id), staff ? undefined : sinceIMovedIn(ctx, parcels.unitId, parcels.receivedAt), input.status === 'held' ? eq(parcels.status, 'held') : undefined))
      .orderBy(desc(parcels.receivedAt))
      .limit(120)
    return list.map((p) => ({ ...p, courier: toRead(ctx, p.courier), collectedBy: toRead(ctx, p.collectedBy) }))
  }),
  /** `visitId` is the delivery the flat wants kept here. With a phone at each of two gates it is still one parcel, and whoever writes it down first has it. */
  keepParcel: allow('gate.operate')
    .input(z.object({ unitId: f.id, visitId: f.id.optional(), courier: f.need('the courier', 'कूरियर का नाम लिखें।', 40), pieces: z.number().int().min(1).max(50).default(1), note: f.line(120).default(''), photoId: f.id.optional() }))
    .mutation(async ({ ctx, input }) => {
      const { db, society, me, platform } = ctx
      const [unit] = await db.select().from(units).where(and(eq(units.id, input.unitId), eq(units.societyId, society.id)))
      if (!unit) throw notFound('flat')
      const id = newId('par')
      const code = numericCode(4)
      const courier = toKeep(input.courier)
      await db.transaction(async (tx) => {
        if (input.visitId) {
          const [first] = await tx.update(visits).set({ leftAt: platform.now(), leftVia: 'guard' }).where(and(eq(visits.id, input.visitId), eq(visits.societyId, society.id), eq(visits.unitId, unit.id), eq(visits.status, 'leave_at_gate'), isNull(visits.leftAt))).returning({ id: visits.id })
          if (!first) {
            // At the other gate they may have seen the rider leave with it.
            const [v] = await tx.select({ status: visits.status }).from(visits).where(and(eq(visits.id, input.visitId), eq(visits.societyId, society.id)))
            throw conflict(...(v?.status === 'cancelled' ? MOVED_ON : WRITTEN_DOWN))
          }
        }
        await tx.insert(parcels).values({ id, societyId: society.id, unitId: unit.id, courier, pieces: input.pieces, note: input.note, photoId: input.photoId ?? null, code, receivedBy: me.userId, receivedAt: platform.now() })
      })
      await notify(ctx, { orgId: society.orgId, societyId: society.id, to: { unitIds: [unit.id], livingThere: true }, kind: 'parcel_in', params: { courier, pieces: input.pieces, unit: unit.label, code }, link: '/resident/gate?tab=parcels', topic: 'parcels' })
      touch(ctx, society.orgId, society.id, ['gate'], { unitIds: [unit.id], livingThere: true, roles: ['guard', 'admin', 'helpdesk'] })
      return { id }
    }),
  handOver: allow('gate.operate').input(z.object({ parcelId: f.id, code: z.string().trim().max(4).default(''), collectedBy: f.need('who collected it', 'लिखें कि किसने लिया।', 60), withoutCode: z.boolean().default(false) })).mutation(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
    const [p] = await db.select({ parcel: parcels, unit: units.label }).from(parcels).innerJoin(units, eq(units.id, parcels.unitId)).where(and(eq(parcels.id, input.parcelId), eq(parcels.societyId, society.id)))
    if (!p) throw notFound('parcel')
    if (p.parcel.status !== 'held') throw conflict('This parcel has already been handed over.', 'यह पार्सल पहले ही दिया जा चुका है।')
    if (!input.withoutCode) {
      // Four digits are quickly tried out, and a parcel given away with a guessed code would look properly collected.
      limit(`parcel-code:${p.parcel.id}`, CODE_TRIES, DAY / 1000, 'Too many wrong codes. Hand it over without the code and write down who took it.', 'कई बार गलत कोड डाला गया। पार्सल बिना कोड के दें और लिख लें कि किसने लिया।')
      if (p.parcel.code !== input.code) throw refuse('That code is not right. Ask them to open the parcel in their app.', 'कोड सही नहीं है। उनसे ऐप में यह पार्सल खोलने को कहें।')
    }
    const [done] = await db.update(parcels).set({ status: 'collected', collectedAt: platform.now(), collectedBy: toKeep(input.collectedBy) }).where(and(eq(parcels.id, p.parcel.id), eq(parcels.status, 'held'))).returning({ id: parcels.id })
    if (!done) throw conflict('This parcel has already been handed over.', 'यह पार्सल पहले ही दिया जा चुका है।')
    if (input.withoutCode) await audit(db, me, 'parcel.no_code', 'parcel', p.parcel.id, `${me.name} gave ${p.unit}'s ${p.parcel.courier} parcel to ${input.collectedBy} without the code`)
    touch(ctx, society.orgId, society.id, ['gate'], { unitIds: [p.parcel.unitId], livingThere: true, roles: ['guard', 'admin', 'helpdesk'] })
    return { ok: true }
  }),

  // ── The log ────────────────────────────────────────────────────────
  log: allow('gate.log')
    .input(z.object({ day: f.day.optional(), kind: z.enum(VISIT_KINDS).optional(), search: z.string().trim().max(60).default(''), only: z.enum(['all', 'overrides', 'flagged', 'unclear', 'inside']).default('all'), before: z.date().optional() }))
    .query(async ({ ctx, input }) => {
      if ((input.only === 'flagged' || input.only === 'unclear') && ctx.me.role === 'guard') throw notAllowed()
      const unasked = ne(visits.overrideReason, '')
      const notTheirs = isNotNull(visits.flaggedAt)
      const which = { all: undefined, overrides: unasked, flagged: notTheirs, unclear: or(unasked, notTheirs), inside: and(eq(visits.status, 'inside'), ne(visits.kind, 'child_exit')) }[input.only]
      const q = `%${input.search.replace(/[%_\\]/g, '')}%`
      const items = await selectVisits(ctx.db)
        .where(
          and(
            eq(visits.societyId, ctx.society.id),
            input.day ? and(gte(visits.createdAt, startOfDay(input.day)), lt(visits.createdAt, new Date(startOfDay(input.day).getTime() + DAY))) : undefined,
            input.kind ? eq(visits.kind, input.kind) : undefined,
            input.search ? or(ilike(visits.name, q), flatLike(input.search), ilike(visits.company, q), ilike(visits.vehicleNo, q.replace(/\s/g, ''))) : undefined,
            which,
            input.before ? lt(visits.createdAt, input.before) : undefined,
          ),
        )
        .orderBy(desc(visits.createdAt))
        .limit(60)
      return { items: items.map((v) => inTheLog(ctx, v)), more: items.length === 60 }
    }),
  /** One line of the log, for a message that points at it. */
  visit: allow('gate.log').input(z.object({ visitId: f.id })).query(async ({ ctx, input }) => {
    const [v] = await selectVisits(ctx.db).where(and(eq(visits.societyId, ctx.society.id), eq(visits.id, input.visitId)))
    if (!v) throw notFound('visit')
    return inTheLog(ctx, v)
  }),
})
