import { and, asc, count, desc, eq, gte, ilike, inArray, isNotNull, isNull, lte, ne, or, sql, type SQL } from 'drizzle-orm'
import { z } from 'zod'
import { HANDOVER_STAGES, TREES, type TreeId } from '@shared/catalog'
import * as f from '@shared/forms'
import { newId, secretToken } from '@shared/ids'
import type { Area } from '@shared/live'
import { plural, rupeesShort, share } from '@shared/money'
import { roleInfo, STAFF_ROLES } from '@shared/roles'
import { say } from '@shared/say'
import { defaultSettings, type SocietySettings } from '@shared/settings'
import { quarterOf } from '@shared/sla'
import { lateInterestCap, STATES } from '@shared/states'
import { addDays, DAY, daysBetween, endOfDay, fmtDate, fmtDuration, fmtMonth, istDay, istMonth } from '@shared/time'
import { audit } from '../core/audit'
import type { Me } from '../core/context'
import { endLinks, endLinksBy, makeLink } from '../core/invites'
import { notify, touch } from '../core/notify'
import { allowOrg, conflict, notAllowed, notFound, refuse, router, signedIn, type InOrg } from '../core/trpc'
import { schema, type Db } from '../db/client'
import { flatLike } from '../db/flatLike'
import { settleLate } from './billing.books'
import { addUp, auditInput, auditTrail, countIf, figures, LICENCE_NOTICE_DAYS, pulseThatCounts, realDay, tally } from './society'

const { orgs, societies, towers, units, users, memberships, residents, invites, sessions, files, assets, compliances, sosAlerts, amenities, checkpoints, notices, handovers, auditLog } = schema

// ── What needs head office today ─────────────────────────────────────
type Level = 'urgent' | 'soon' | 'watch'
interface Facts {
  id: string
  name: string
  status: 'onboarding' | 'live'
  createdAt: Date
  licences: { title: string; daysLeft: number }[]
  broken: string[]
  /** SOS alerts nobody has answered, oldest first. */
  alarms: { place: string; createdAt: Date }[]
  hasAdmin: boolean
  n: ReturnType<typeof figures>
}
interface Flag {
  /** Only for putting the worst first: 80 and up is urgent, 50 and up is soon. */
  weight: number
  area: Area
  link: string
  text: string
}
/** Below this many, a share or a score says more about chance than about the society. */
const ENOUGH = 5
/** A page inside one society, as head office opens it. */
const inside = (societyId: string, page: string) => `/hq/society/${societyId}/${page}`
const signed = (n: number) => (n < 0 ? `−${-n}` : String(n))
/** `A, B and C`, and never more than three. */
const inWords = (names: string[]) => (names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.join(', ').replace(/, ([^,]*)$/, ' and $1'))

/** Each rule looks at one society for one kind of trouble and says it in a sentence with a number in it. */
const RULES: Record<string, (s: Facts, now: Date) => Flag | null> = {
  sos: ({ id, name, alarms: [first] }, now) =>
    first ? { weight: 100, area: 'care', link: inside(id, 'sos-history'), text: `An SOS from ${first.place || 'the grounds'} at ${name} has had no answer for ${fmtDuration(now.getTime() - first.createdAt.getTime())}.` } : null,
  late: ({ id, name, n }) => {
    if (!n.late) return null
    const rise = n.late - n.lateLastWeek
    const since = rise > 0 ? `${rise} more than last week` : rise < 0 ? `${-rise} fewer than last week` : 'the same as last week'
    const worst = !n.lateEmergencies ? '' : n.late === 1 ? ' It is an emergency.' : n.lateEmergencies === 1 ? ' One of them is an emergency.' : ` ${n.lateEmergencies} of them are emergencies.`
    return {
      weight: n.lateEmergencies ? 95 : Math.min(88, 35 + n.late * 2 + Math.max(0, rise) * 3), area: 'tickets', link: inside(id, 'complaints?lateOnly=1'),
      text: `${name} has ${plural(n.late, 'complaint')} past ${n.late === 1 ? 'its' : 'their'} deadline, ${since}.${worst}`,
    }
  },
  expired: ({ id, name, licences }) => {
    const gone = licences.filter((l) => l.daysLeft < 0)
    if (!gone[0]) return null
    const ago = `${plural(-gone[0].daysLeft, 'day')} ago`
    return { weight: 90, area: 'assets', link: inside(id, 'licences'), text: gone.length === 1 ? `${gone[0].title} at ${name} expired ${ago}.` : `${gone.length} licences at ${name} have expired. The oldest, ${gone[0].title}, ran out ${ago}.` }
  },
  expiring: ({ id, name, licences }) => {
    const ending = licences.filter((l) => l.daysLeft >= 0 && l.daysLeft <= 30)
    if (!ending[0]) return null
    const when = ending[0].daysLeft === 0 ? 'today' : `in ${plural(ending[0].daysLeft, 'day')}`
    return { weight: ending[0].daysLeft <= 7 ? 75 : 45, area: 'assets', link: inside(id, 'licences'), text: ending.length === 1 ? `${ending[0].title} at ${name} expires ${when}.` : `${ending.length} licences at ${name} expire within 30 days, ${ending[0].title} first, ${when}.` }
  },
  broken: ({ id, name, broken }) =>
    broken.length
      ? { weight: 62 + Math.min(15, broken.length * 3), area: 'assets', link: inside(id, 'equipment?status=down'), text: broken.length === 1 ? `${broken[0]} at ${name} is out of order.` : `${broken.length} machines at ${name} are out of order: ${inWords(broken)}.` }
      : null,
  onTime: ({ id, name, n }) => {
    if (n.onTimePct === null || n.fixed < ENOUGH) return null
    const fell = n.before.onTimePct === null || n.before.fixed < ENOUGH ? 0 : n.before.onTimePct - n.onTimePct
    const where = { area: 'reports' as const, link: inside(id, 'reports') }
    if (fell >= 10) return { ...where, weight: 40 + Math.min(35, fell), text: `On-time fixes at ${name} fell from ${n.before.onTimePct}% to ${n.onTimePct}% in a month.` }
    return n.onTimePct < 70 ? { ...where, weight: 40 + (70 - n.onTimePct) / 2, text: `Only ${n.onTimePct}% of the complaints fixed at ${name} in the last 30 days were on time.` } : null
  },
  collection: ({ id, name, n }, now) => {
    const was = n.before.collectionPct
    if (n.collectionPct === null || was === null || was - n.collectionPct < 10) return null
    const month = fmtMonth(istMonth(now)).split(' ')[0]
    return { weight: 38 + Math.min(35, was - n.collectionPct), area: 'billing', link: inside(id, 'money'), text: `${name} has collected ${n.collectionPct}% of ${month}'s bills. By this day last month it was ${was}%.` }
  },
  overdue: ({ id, name, n }) => {
    const [is, was] = [n.overduePaise, n.before.overduePaise]
    if (is - was < 25_000_00 || is < was * 1.15) return null
    return { weight: 36 + ((is - was) / is) * 34, area: 'billing', link: inside(id, 'dues'), text: `Overdue bills at ${name} grew by ${rupeesShort(is - was)} in a month, to ${rupeesShort(is)}.` }
  },
  overrides: ({ id, name, n }) => {
    const [is, was] = [n.gateOverrides, n.before.gateOverrides]
    if (is < ENOUGH || is < n.gateRung * 0.05) return null
    return { weight: 40 + Math.min(35, is), area: 'gate', link: inside(id, 'gate-log?only=overrides'), text: `Guards at ${name} let ${is} visitors in without an answer in the last 30 days${was && is > was ? `, up from ${was}` : ''}.` }
  },
  unanswered: ({ id, name, n }) =>
    n.gateAnsweredPct !== null && n.gateRung >= 20 && n.gateAnsweredPct < 50
      ? { weight: 34 + (50 - n.gateAnsweredPct) / 2, area: 'gate', link: inside(id, 'gate-log'), text: `Residents of ${name} answer only ${n.gateAnsweredPct}% of the calls from their gate.` }
      : null,
  nps: ({ id, name, n }) => {
    if (n.nps === null || n.npsAnswers < ENOUGH) return null
    const fell = n.before.nps === null ? 0 : n.before.nps - n.nps
    if (n.nps >= 0 && fell < 15) return null
    return { weight: 42 + Math.min(30, Math.max(fell, -n.nps) / 2), area: 'community', link: inside(id, 'pulse'), text: `The resident score at ${name} is ${signed(n.nps)}${fell > 0 ? `, down from ${signed(n.before.nps!)} the quarter before` : ''}.` }
  },
  noAdmin: ({ name, status, hasAdmin }) => (hasAdmin ? null : { weight: status === 'live' ? 78 : 45, area: 'org', link: '/hq/people', text: `${name} has no admin. Invite one.` }),
  setup: ({ id, name, status, createdAt }, now) => {
    const days = Math.floor((now.getTime() - createdAt.getTime()) / DAY)
    return status === 'onboarding' && days >= 30 ? { weight: 30, area: 'org', link: inside(id, ''), text: `${name} has been in set-up for ${days} days and is not live yet.` } : null
  },
}
const levelOf = (weight: number): Level => (weight >= 80 ? 'urgent' : weight >= 50 ? 'soon' : 'watch')
const ATTENTION_SIZE = 20

// ── A new society ────────────────────────────────────────────────────
const profile = {
  name: f.need("the society's name", 'सोसाइटी का नाम लिखें।', 80),
  kind: z.enum(societies.kind.enumValues),
  tree: z.enum(Object.keys(TREES) as [TreeId, ...TreeId[]]),
  city: f.need('the city', 'शहर का नाम लिखें।', 60),
  state: z.enum(STATES, say('Choose the state.', 'राज्य चुनें।')),
  address: f.line(200),
  pincode: z.string().trim().regex(/^(\d{6})?$/, say('A PIN code has six digits.', 'पिन कोड में छह अंक होते हैं।')),
}
const whole = (min: number, max: number, message: string) => z.number(message).int(message).min(min, message).max(max, message)
const MOST_FLATS = 3000
const newSociety = z.object({
  ...profile,
  address: profile.address.default(''),
  pincode: profile.pincode.default(''),
  code: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, say('The short code is three letters, such as GUL.', 'छोटा कोड तीन अक्षरों का होता है, जैसे GUL।')),
  towers: z
    .array(
      z.object({
        name: z
          .string()
          .trim()
          .regex(/^[A-Z0-9][A-Z0-9 ]{0,11}$/i, say('Name each tower with letters and numbers, such as A or T2.', 'हर टावर का नाम अक्षरों और अंकों में लिखें, जैसे A या T2।'))
          .transform((s) => (s.length <= 3 ? s.toUpperCase() : s)),
        floors: whole(1, 60, say('A tower can have 1 to 60 floors.', 'टावर में 1 से 60 मंज़िलें हो सकती हैं।')),
        perFloor: whole(1, 40, say('A floor can have 1 to 40 flats.', 'एक मंज़िल पर 1 से 40 फ्लैट हो सकते हैं।')),
        layout: f.need('the kind of flat, such as 2 BHK', 'फ्लैट किस तरह का है लिखें, जैसे 2 BHK।', 20).default('2 BHK'),
        area: whole(150, 20_000, say('Enter the flat area in square feet, from 150 to 20,000.', 'फ्लैट का साइज़ वर्ग फुट में लिखें, 150 से 20,000 तक।')),
      }),
    )
    .min(1, say('Add at least one tower.', 'कम से कम एक टावर जोड़ें।'))
    .max(40, say('Forty towers at most.', 'चालीस टावर तक जोड़ सकते हैं।'))
    .refine((t) => new Set(t.map((x) => x.name.toLowerCase())).size === t.length, say('Two towers have the same name.', 'दो टावर का नाम एक ही है।'))
    .refine((t) => t.reduce((n, x) => n + x.floors * x.perFloor, 0) <= MOST_FLATS, say(`A society can have ${MOST_FLATS.toLocaleString('en-IN')} flats at most. Set up a second one for the rest.`, `एक सोसाइटी में ${MOST_FLATS.toLocaleString('en-IN')} फ्लैट तक हो सकते हैं। बाकी के लिए दूसरी सोसाइटी बनाएं।`)),
  admin: z.object({ name: f.personName, phone: f.phone }),
})

type NewAmenity = Omit<typeof amenities.$inferInsert, 'id' | 'societyId' | 'sort'>
const together = (name: string, kind: NewAmenity['kind'], capacity: number, rules: string[]): NewAmenity => ({ name, kind, capacity, rules, shared: true, opensAt: '06:00', closesAt: '21:00' })
const court = (name: string, kind: NewAmenity['kind']): NewAmenity => ({ name, kind, rules: ['Wear non-marking shoes.', 'Hand over on time.'] })
const POOL = together('Swimming pool', 'pool', 25, ['Shower before you get in.', 'Children under 12 need an adult with them.'])
const GYM = together('Gym', 'gym', 15, ['Bring a towel.', 'Put the weights back.'])
const HALL: NewAmenity = { name: 'Party hall', kind: 'hall', slotMinutes: 240, opensAt: '10:00', closesAt: '22:00', pricePaise: 2_500_00, weeklyLimit: 1, advanceDays: 60, needsApproval: true, rules: ['Music stops at 10 pm.', 'Leave the hall clean.'] }
/** Overnight, from noon to eleven the next morning. */
const GUEST_ROOM: NewAmenity = { name: 'Guest room', kind: 'guest_room', slotMinutes: 1440, opensAt: '12:00', closesAt: '11:00', pricePaise: 1_200_00, weeklyLimit: 3, advanceDays: 30, needsApproval: true, rules: ['Guests show an ID at the gate.', 'Check out by 11 am.'] }
/** What a society of this kind usually has. The admin takes out what is not there. */
const AMENITIES: Record<(typeof societies.$inferSelect)['kind'], NewAmenity[]> = {
  family: [POOL, GYM, court('Badminton court', 'badminton'), court('Table tennis', 'table_tennis'), HALL],
  senior: [together('Yoga hall', 'yoga', 20, ['Bring your own mat.']), together('Library', 'library', 12, ['Please keep it quiet.']), GYM, together('Activity room', 'clubhouse', 30, []), HALL, GUEST_ROOM],
  premium: [POOL, GYM, court('Tennis court', 'tennis'), court('Squash court', 'squash'), court('Badminton court', 'badminton'), { name: 'Mini theatre', kind: 'theatre', slotMinutes: 180, opensAt: '10:00', closesAt: '22:00', pricePaise: 500_00, weeklyLimit: 2, rules: ['No food inside.'] }, HALL, GUEST_ROOM],
}
/** `Tower A lobby`, but `Rose Wing lobby` where the name already says it. */
const lobbyOf = (tower: string) => `${tower.length <= 3 ? `Tower ${tower}` : tower} lobby`

const inBatches = async <T>(rows: T[], insert: (batch: T[]) => Promise<unknown>) => {
  for (let i = 0; i < rows.length; i += 500) await insert(rows.slice(i, i + 500))
}

// ── Admins and head office ───────────────────────────────────────────
/** A society somebody is to run, or null for head office, which runs them all. */
type Place = { id: string; name: string } | null

/**
 * Makes someone the admin of a society, or one of head office, and, where it is safe, a link that signs them in. Whoever opens the
 * link becomes that person everywhere they belong, so nobody who is at head office already or with another builder is given one:
 * they sign in as they always do and find the new role waiting. The team page follows the same rule.
 */
async function giveSeat(db: Db, me: Me, place: Place, person: { name: string; phone: string }, now: Date) {
  const role = place ? 'admin' : 'hq'
  await db.insert(users).values({ id: newId('usr'), ...person, createdAt: now }).onConflictDoNothing()
  const [user] = await db.select({ id: users.id, name: users.name }).from(users).where(eq(users.phone, person.phone))
  const name = user!.name || person.name
  if (!user!.name) await db.update(users).set({ name }).where(eq(users.id, user!.id))
  const seats = and(eq(memberships.userId, user!.id), eq(memberships.orgId, me.orgId), place ? eq(memberships.societyId, place.id) : isNull(memberships.societyId), eq(memberships.role, role), eq(memberships.status, 'active'))
  const [already] = await db.select({ id: memberships.id }).from(memberships).where(seats)
  const [seat] = await db
    .insert(memberships)
    .values({ id: newId('mem'), userId: user!.id, orgId: me.orgId, societyId: place?.id ?? null, role, title: place ? 'Society admin' : 'Head office', createdAt: now })
    .onConflictDoUpdate({ target: [memberships.userId, memberships.orgId, memberships.societyId, memberships.role], set: { status: 'active' } })
    .returning({ id: memberships.id })
  const [elsewhere] = await db
    .select({ id: memberships.id })
    .from(memberships)
    .where(and(eq(memberships.userId, user!.id), eq(memberships.status, 'active'), ne(memberships.id, seat!.id), or(ne(memberships.orgId, me.orgId), isNull(memberships.societyId))))
    .limit(1)
  const link = elsewhere ? null : await makeLink(db, { userId: user!.id, membershipId: seat!.id }, me.userId, now)
  const whom = place ? `${name}, the admin of ${place.name}` : `${name} at head office`
  const done = already ? `${link ? 'made a new joining link for' : 'wrote again to'} ${whom}` : place ? `made ${name} the admin of ${place.name}` : `brought ${name} into head office`
  await audit(db, { ...me, societyId: place?.id ?? null }, place ? 'admin.invite' : 'hq.invite', 'membership', seat!.id, `${me.name} ${done}`)
  return { userId: user!.id, name, phone: person.phone, token: link?.token ?? null, expiresAt: link?.expiresAt ?? null }
}

/** Somebody without a link finds out in the app they already use. */
async function tellSeat(ctx: InOrg, place: Place, seat: { userId: string; token: string | null }) {
  if (seat.token) return
  const { label, labelHi, home } = roleInfo[place ? 'admin' : 'hq']
  const { name } = place ?? (await ctx.db.select({ name: orgs.name }).from(orgs).where(eq(orgs.id, ctx.me.orgId)))[0]!
  await notify(ctx, { orgId: ctx.me.orgId, societyId: place?.id ?? null, to: { staffIds: [seat.userId] }, kind: 'role_added', params: { society: name, role: label, roleHi: labelHi }, link: home })
}

/** Who sits where, and when they were last seen. */
const selectSeats = (db: Db, where: SQL | undefined) =>
  db
    .select({
      membershipId: memberships.id, societyId: memberships.societyId, userId: users.id, name: users.name, phone: users.phone, title: memberships.title, status: memberships.status, since: memberships.createdAt,
      lastSeenAt: sql<Date | null>`(select max(${sessions.lastSeenAt}) from ${sessions} where ${sessions.userId} = ${users.id})`.mapWith(sessions.lastSeenAt),
      seenBefore: users.lastSeenAt,
      inviteEnds: sql<Date | null>`(select max(${invites.expiresAt}) from ${invites} where ${invites.userId} = ${users.id} and ${invites.usedAt} is null)`.mapWith(invites.expiresAt),
    })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(where)
    .orderBy(asc(users.name))
/** Whether they have come in, and if not, whether their link still opens. */
function asPerson({ societyId: _societyId, seenBefore, inviteEnds, ...p }: Awaited<ReturnType<typeof selectSeats>>[number], now: Date) {
  const lastSeenAt = p.lastSeenAt ?? seenBefore
  return { ...p, lastSeenAt, joining: lastSeenAt ? ('joined' as const) : inviteEnds && inviteEnds > now ? ('invited' as const) : ('link_expired' as const) }
}
const atHeadOffice = (orgId: string) => and(eq(memberships.orgId, orgId), eq(memberships.role, 'hq'), isNull(memberships.societyId), eq(memberships.status, 'active'))

async function findSociety(ctx: InOrg, id: string) {
  const [society] = await ctx.db.select().from(societies).where(and(eq(societies.id, id), eq(societies.orgId, ctx.me.orgId)))
  if (!society) throw notFound('society')
  return society
}
const tellHeadOffice = (ctx: InOrg) => touch(ctx, ctx.me.orgId, null, ['org'], { roles: ['hq'] })

// ── Notices to many societies ────────────────────────────────────────
type Audience = (typeof notices.$inferSelect)['audience']

/** Everyone a notice is for, by society and as what. Somebody who lives in one society and works in another is told once. */
async function readersOf(db: Db, societyIds: string[], audience: Audience): Promise<Map<string, { residentIds: string[]; staffIds: string[] }>> {
  const relation = audience === 'owners' ? eq(residents.relation, 'owner') : audience === 'tenants' ? eq(residents.relation, 'tenant') : undefined
  const living =
    audience === 'staff'
      ? []
      : await db
          .select({ societyId: residents.societyId, userId: residents.userId })
          .from(residents)
          .where(and(inArray(residents.societyId, societyIds), eq(residents.status, 'active'), eq(residents.child, false), isNotNull(residents.userId), relation))
  const working =
    audience === 'staff' || audience === 'everyone'
      ? await db
          .select({ societyId: memberships.societyId, userId: memberships.userId })
          .from(memberships)
          .where(and(inArray(memberships.societyId, societyIds), eq(memberships.status, 'active'), inArray(memberships.role, [...STAFF_ROLES])))
      : []
  const told = new Map<string, string>()
  const out = new Map(societyIds.map((id) => [id, { residentIds: [] as string[], staffIds: [] as string[] }]))
  for (const [as, people] of [['residentIds', living], ['staffIds', working]] as const)
    for (const { societyId, userId } of people) {
      if (!userId || (told.get(userId) ?? societyId) !== societyId) continue
      told.set(userId, societyId!)
      out.get(societyId!)![as].push(userId)
    }
  return out
}

// ── Handing over flats ───────────────────────────────────────────────
/** Every step in order. A stage should be finished by the time the next one starts; the last has thirty days. */
const STEPS = HANDOVER_STAGES.flatMap((stage, i) => stage.steps.map((s) => ({ id: s.id as string, label: s.label as string, stage: stage.id, lateFrom: HANDOVER_STAGES[i + 1]?.dayFrom ?? 31 })))
const HANDOVERS_SHOWN = 100

/** Head office across all its societies, or one society's own office. */
const handoverOffice = signedIn.use(({ ctx, next }) => {
  const { me, member } = ctx
  if (!me || !member || !(me.can('org.view') || me.can('people.manage')) || (me.role !== 'hq' && !ctx.society)) throw notAllowed()
  return next({ ctx: { ...ctx, me, member } })
})
/** Every society of the builder for head office, or the one it has entered. Everyone else sees their own. */
const inReach = (ctx: InOrg): SQL | undefined => and(eq(societies.orgId, ctx.me.orgId), ctx.society ? eq(societies.id, ctx.society.id) : undefined)

const selectHandovers = (db: Db) =>
  db
    .select({
      id: handovers.id, societyId: societies.id, society: societies.name, tree: societies.tree, unitId: units.id, unit: units.label, tower: towers.name, floor: units.floor, layout: units.layout, areaSqft: units.areaSqft,
      ownerName: handovers.ownerName, ownerPhone: handovers.ownerPhone, possessionOn: handovers.possessionOn, steps: handovers.steps, note: handovers.note, completedOn: handovers.completedOn,
    })
    .from(handovers)
    .innerJoin(units, eq(units.id, handovers.unitId))
    .innerJoin(towers, eq(towers.id, units.towerId))
    .innerJoin(societies, eq(societies.id, handovers.societyId))
type HandoverRow = Awaited<ReturnType<typeof selectHandovers>>[number]

/** A handover as the checklist shows it: what is done, what is late and what comes next. */
function checklist({ steps, ...h }: HandoverRow, today: string) {
  const day = daysBetween(h.possessionOn, today)
  const all = STEPS.map(({ lateFrom, ...s }) => ({ ...s, doneOn: steps[s.id] ?? null, late: !steps[s.id] && day >= lateFrom }))
  const next = all.find((s) => !s.doneOn)
  return {
    ...h, daysLeft: -day,
    stage: h.completedOn ? ('done' as const) : (HANDOVER_STAGES.findLast((s) => day >= s.dayFrom)?.id ?? HANDOVER_STAGES[0].id),
    steps: all, done: all.filter((s) => s.doneOn).length, total: all.length, late: all.filter((s) => s.late).length, next: next ? { id: next.id, label: next.label } : null,
  }
}

async function findHandover(ctx: InOrg, id: string) {
  const [h] = await selectHandovers(ctx.db).where(and(eq(handovers.id, id), inReach(ctx)))
  if (!h) throw notFound('handover')
  return h
}
const tellHandover = (ctx: InOrg, societyId: string) => touch(ctx, ctx.me.orgId, societyId, ['org'], { roles: ['hq', 'admin', 'helpdesk'] })

export const orgRouter = router({
  /** Every society side by side, and what needs attention first. The number of queries is the same for eight societies or eighty. */
  portfolio: allowOrg('org.view').query(async ({ ctx }) => {
    const { db, me, platform } = ctx
    const now = platform.now()
    const today = istDay(now)
    const all = await db
      .select({ id: societies.id, code: societies.code, name: societies.name, kind: societies.kind, tree: societies.tree, city: societies.city, state: societies.state, status: societies.status, liveOn: societies.liveOn, createdAt: societies.createdAt })
      .from(societies)
      .where(eq(societies.orgId, me.orgId))
      .orderBy(asc(societies.name))
    const ids = all.map((s) => s.id)
    const [tallies, blocks, licences, broken, alarms, admins] = await Promise.all([
      tally(db, ids, now),
      db
        .select({ id: towers.id, societyId: towers.societyId, name: towers.name, floors: towers.floors, perFloor: towers.perFloor, flats: count(units.id), occupied: countIf(ne(units.occupancy, 'vacant')) })
        .from(towers)
        .leftJoin(units, eq(units.towerId, towers.id))
        .where(inArray(towers.societyId, ids))
        .groupBy(towers.id)
        .orderBy(asc(towers.sort), asc(towers.name)),
      db
        .select({ societyId: compliances.societyId, title: compliances.title, expiresOn: compliances.expiresOn })
        .from(compliances)
        .where(and(inArray(compliances.societyId, ids), isNull(compliances.archivedAt), lte(compliances.expiresOn, addDays(today, LICENCE_NOTICE_DAYS))))
        .orderBy(asc(compliances.expiresOn)),
      db.select({ societyId: assets.societyId, name: assets.name, place: assets.place }).from(assets).where(and(inArray(assets.societyId, ids), eq(assets.status, 'down'), isNull(assets.archivedAt))).orderBy(asc(assets.name)),
      db
        .select({ societyId: sosAlerts.societyId, place: sosAlerts.place, createdAt: sosAlerts.createdAt })
        .from(sosAlerts)
        .where(and(inArray(sosAlerts.societyId, ids), eq(sosAlerts.status, 'active'), eq(sosAlerts.drill, false)))
        .orderBy(asc(sosAlerts.createdAt)),
      db
        .select({ societyId: memberships.societyId, name: users.name, phone: users.phone })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(and(inArray(memberships.societyId, ids), eq(memberships.role, 'admin'), eq(memberships.status, 'active')))
        .orderBy(asc(memberships.createdAt)),
    ])

    const attention: (Omit<Flag, 'weight'> & { id: string; weight: number; level: Level; societyId: string; society: string; tree: string })[] = []
    const rows = all.map(({ createdAt, ...s }) => {
      const own = <T extends { societyId: string | null }>(from: T[]) => from.filter((x) => x.societyId === s.id).map(({ societyId: _societyId, ...x }) => x)
      const n = figures(tallies.get(s.id)!, now)
      const due = own(licences).map((l) => ({ ...l, daysLeft: daysBetween(today, l.expiresOn) }))
      const buildings = own(blocks)
      const [admin = null] = own(admins)
      const down = own(broken).map((a) => (a.place ? `${a.name} (${a.place})` : a.name))
      const facts: Facts = { id: s.id, name: s.name, status: s.status, createdAt, licences: due, broken: down, alarms: own(alarms), hasAdmin: admin !== null, n }
      const flags = Object.entries(RULES).flatMap(([rule, look]) => {
        const flag = look(facts, now)
        return flag ? [{ ...flag, id: `${s.id}:${rule}`, level: levelOf(flag.weight), societyId: s.id, society: s.name, tree: s.tree }] : []
      })
      attention.push(...flags)
      const flats = buildings.reduce((sum, b) => sum + b.flats, 0)
      const occupied = buildings.reduce((sum, b) => sum + b.occupied, 0)
      return {
        ...s, towers: buildings, flats, occupied, occupiedPct: share(occupied, flats), admin, ...n,
        licencesDue: due.length, licencesExpired: due.filter((l) => l.daysLeft < 0).length, nextLicence: due[0] ?? null, outOfOrder: down.length,
        /** How the society stands at a glance: its worst item, or calm. */
        level: flags.length ? levelOf(Math.max(...flags.map((x) => x.weight))) : ('calm' as const),
        attentionCount: flags.length,
      }
    })
    attention.sort((a, b) => b.weight - a.weight || a.society.localeCompare(b.society))
    const flats = rows.reduce((sum, r) => sum + r.flats, 0)
    const occupied = rows.reduce((sum, r) => sum + r.occupied, 0)
    return {
      now,
      month: istMonth(now),
      totals: { societies: rows.length, live: rows.filter((r) => r.status === 'live').length, flats, occupied, occupiedPct: share(occupied, flats), licencesDue: rows.reduce((sum, r) => sum + r.licencesDue, 0), ...figures(addUp([...tallies.values()].map(pulseThatCounts)), now, true), npsQuarter: rows.flatMap((r) => (r.npsAnswers ? [r.npsQuarter] : [])).sort()[0] ?? quarterOf(now) },
      societies: rows,
      attention: attention.slice(0, ATTENTION_SIZE).map(({ weight: _weight, ...a }) => a),
      attentionMore: Math.max(0, attention.length - ATTENTION_SIZE),
    }
  }),

  /** A whole society in one go: every flat, what it usually has, the patrol points, and its admin's joining link. */
  createSociety: allowOrg('org.manage').input(newSociety).mutation(async ({ ctx, input }) => {
    const { db, me, platform } = ctx
    const now = platform.now()
    const { towers: blocks, admin, ...about } = input
    const id = newId('soc')
    const settings: SocietySettings = defaultSettings()
    settings.billing.prefix = input.code
    settings.billing.lateMonthlyPct = Math.min(settings.billing.lateMonthlyPct, lateInterestCap(input.state))
    settings.features = { wellbeing: input.kind === 'senior', childExit: input.kind !== 'senior' }
    const flats = blocks.reduce((n, t) => n + t.floors * t.perFloor, 0)
    const invite = await db.transaction(async (tx) => {
      const [made] = await tx.insert(societies).values({ id, orgId: me.orgId, ...about, settings, status: 'onboarding', createdAt: now }).onConflictDoNothing().returning({ id: societies.id })
      if (!made) {
        const [taken] = await tx.select({ name: societies.name }).from(societies).where(and(eq(societies.orgId, me.orgId), eq(societies.code, input.code)))
        throw conflict(`${taken?.name ?? 'Another society'} already uses the code ${input.code}. Choose another one.`, `कोड ${input.code} पहले से ${taken?.name ?? 'दूसरी सोसाइटी'} का है। कोई और चुनें।`)
      }
      for (const [sort, { name, floors, perFloor, layout, area }] of blocks.entries()) {
        const towerId = newId('twr')
        await tx.insert(towers).values({ id: towerId, societyId: id, name, floors, perFloor, sort })
        const homes = Array.from({ length: floors * perFloor }, (_, i) => {
          const floor = Math.floor(i / perFloor) + 1
          const spot = (i % perFloor) + 1
          const number = `${floor}${String(spot).padStart(2, '0')}`
          return { id: newId('unt'), societyId: id, towerId, floor, place: spot, number, label: `${name}-${number}`, layout, areaSqft: area, createdAt: now }
        })
        await inBatches(homes, (batch) => tx.insert(units).values(batch))
      }
      await tx.insert(amenities).values(AMENITIES[input.kind].map((a, sort) => ({ ...a, id: newId('amn'), societyId: id, sort })))
      const points = ['Main gate', ...blocks.map((t) => lobbyOf(t.name)), 'Basement parking', 'Pump room', 'Generator room', 'Clubhouse']
      await tx.insert(checkpoints).values(points.map((name, sort) => ({ id: newId('chk'), societyId: id, name, code: `CP-${secretToken(8).toUpperCase()}`, sort })))
      await audit(tx, { ...me, societyId: id }, 'society.create', 'society', id, `${me.name} set up ${input.name} in ${input.city} with ${plural(blocks.length, 'tower')} and ${plural(flats, 'flat')}`)
      return giveSeat(tx, me, { id, name: input.name }, admin, now)
    })
    await tellSeat(ctx, { id, name: input.name }, invite)
    tellHeadOffice(ctx)
    return { societyId: id, code: input.code, towers: blocks.length, flats, admin: invite }
  }),

  /** Corrects a society's name, address or colour. Its code and its flats stay as they are. */
  updateSociety: allowOrg('org.manage').input(z.object({ societyId: f.id, ...z.object(profile).partial().shape })).mutation(async ({ ctx, input }) => {
    const { societyId, ...given } = input
    const society = await findSociety(ctx, societyId)
    const changed = Object.entries(given).filter(([key, value]) => value !== undefined && value !== society[key as keyof typeof given])
    if (!changed.length) return { ok: true }
    await ctx.db.transaction(async (tx) => {
      await tx.update(societies).set(Object.fromEntries(changed)).where(eq(societies.id, society.id))
      // Moving to a state with a lower ceiling takes the interest down with it, or the next bill would break the rule.
      const cap = lateInterestCap(given.state ?? society.state)
      if (society.settings.billing.lateMonthlyPct > cap) {
        await tx.update(societies).set({ settings: sql`jsonb_set(${societies.settings}, '{billing,lateMonthlyPct}', ${String(cap)}::jsonb)` }).where(eq(societies.id, society.id))
        await settleLate(tx, society, ctx.platform.now())
      }
      const words = changed.map(([key, value]) => `${key === 'pincode' ? 'PIN code' : key} to ${key === 'tree' ? TREES[value as TreeId].name : value || 'blank'}`).join(', ')
      await audit(tx, { ...ctx.me, societyId: society.id }, 'society.update', 'society', society.id, `${ctx.me.name} changed ${society.name}: ${words}`, { before: Object.fromEntries(changed.map(([key]) => [key, society[key as keyof typeof given]])), after: Object.fromEntries(changed) })
    })
    touch(ctx, ctx.me.orgId, society.id, ['society', 'me'])
    tellHeadOffice(ctx)
    return { ok: true }
  }),

  /** Opens a society to its residents: from now on they can find it and ask to join. */
  goLive: allowOrg('org.manage').input(z.object({ societyId: f.id })).mutation(async ({ ctx, input }) => {
    const { db, me, platform } = ctx
    const society = await findSociety(ctx, input.societyId)
    const [admin] = await db.select({ id: memberships.id }).from(memberships).where(and(eq(memberships.societyId, society.id), eq(memberships.role, 'admin'), eq(memberships.status, 'active'))).limit(1)
    if (!admin) throw refuse(`${society.name} needs an admin before it goes live. Invite one first.`, `${society.name} को चालू करने से पहले एक एडमिन चाहिए। पहले किसी को बुलाएं।`)
    const liveOn = istDay(platform.now())
    const [done] = await db.update(societies).set({ status: 'live', liveOn }).where(and(eq(societies.id, society.id), eq(societies.status, 'onboarding'))).returning({ id: societies.id })
    if (!done) throw conflict(`${society.name} is already live.`, `${society.name} पहले से चालू है।`)
    await audit(db, { ...me, societyId: society.id }, 'society.live', 'society', society.id, `${me.name} took ${society.name} live`)
    touch(ctx, me.orgId, society.id, ['society', 'me'])
    tellHeadOffice(ctx)
    return { liveOn }
  }),

  /** One notice for every society, or a copy for each one chosen. The rules about dates are those of a society's own notices. */
  broadcast: allowOrg('org.manage')
    .input(
      z.object({
        everySociety: z.boolean().default(false), societyIds: z.array(f.id).max(500).default([]),
        kind: z.enum(notices.kind.enumValues), title: f.need('a title', 'टाइटल लिखें।', 120), body: f.need('the notice', 'सूचना लिखें।', 4000), audience: z.enum(notices.audience.enumValues).default('residents'),
        pinned: z.boolean().default(false), needsAck: z.boolean().default(false), startsAt: z.date().optional(), venue: f.line(120).default(''), rsvp: z.boolean().default(false), fileId: f.id.optional(), expiresAt: z.date().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { db, me, platform } = ctx
      const now = platform.now()
      const { everySociety, societyIds, startsAt = null, fileId = null, ...words } = input
      if (!everySociety && !societyIds.length) throw refuse('Choose at least one society.', 'कम से कम एक सोसाइटी चुनें।')
      if (!startsAt && (input.kind === 'event' || input.kind === 'meeting')) throw refuse('Choose the day and time it starts.', 'शुरू होने का दिन और समय चुनें।')
      if (!startsAt && input.rsvp) throw refuse('Add a start time, so people know what they are saying yes to.', 'शुरू होने का समय लिखें, ताकि लोगों को पता हो कि कब आना है।')
      if (startsAt && startsAt <= now) throw refuse('That start time has already passed.', 'शुरू होने का वह समय निकल चुका है।')
      const expiresAt = input.expiresAt ?? (startsAt ? endOfDay(istDay(startsAt)) : null)
      if (expiresAt && expiresAt <= now) throw refuse('Choose an end date that is still ahead.', 'आखिरी तारीख आगे की चुनें।')
      if (expiresAt && startsAt && expiresAt < startsAt) throw refuse('This notice would come down before it starts. Choose a later end date.', 'यह सूचना शुरू होने से पहले ही हट जाएगी। आखिरी तारीख और आगे की चुनें।')
      const to = await db.select({ id: societies.id, name: societies.name }).from(societies).where(and(eq(societies.orgId, me.orgId), everySociety ? undefined : inArray(societies.id, societyIds))).orderBy(asc(societies.name))
      if (!to.length || (!everySociety && to.length !== new Set(societyIds).size)) throw notFound('society')

      // Head office's word to everyone is one notice, so that its readers can be counted in one place.
      const copies = (everySociety ? [null] : to.map((s) => s.id)).map((societyId) => ({ id: newId('ntc'), societyId }))
      const names = everySociety ? 'every society' : to.length <= 3 ? inWords(to.map((s) => s.name)) : plural(to.length, 'society', 'societies')
      await db.transaction(async (tx) => {
        if (fileId) {
          // An upload belongs to the society head office was in at the time. It has to open in all of them.
          const [file] = await tx.update(files).set({ societyId: null }).where(and(eq(files.id, fileId), eq(files.orgId, me.orgId), eq(files.ownerId, me.userId), eq(files.kind, 'document'))).returning({ id: files.id })
          if (!file) throw refuse('We could not find the attached file. Please add it again.', 'साथ लगाई फ़ाइल नहीं मिली। उसे दोबारा जोड़ें।')
        }
        await tx.insert(notices).values(copies.map((c) => ({ ...words, ...c, orgId: me.orgId, startsAt, fileId, expiresAt, createdBy: me.userId, createdAt: now })))
        await audit(tx, me, 'notice.broadcast', 'notice', copies[0]!.id, `${me.name} sent "${input.title}" to ${names}`, { societyIds: to.map((s) => s.id), noticeIds: copies.map((c) => c.id) })
      })

      const urgent = input.kind === 'urgent'
      let reach = 0
      for (const [societyId, readers] of await readersOf(db, to.map((s) => s.id), input.audience)) {
        const noticeId = (copies.find((c) => c.societyId === societyId) ?? copies[0]!).id
        await notify(ctx, { orgId: me.orgId, societyId, to: { ...readers, except: me.userId }, kind: 'notice', params: { title: input.title, body: input.body }, link: `/notices/${noticeId}`, topic: urgent ? undefined : 'notices', urgent, data: { noticeId } })
        reach += new Set([...readers.residentIds, ...readers.staffIds]).size
      }
      for (const { societyId } of copies) touch(ctx, me.orgId, societyId, ['community', 'society'])
      return { noticeIds: copies.map((c) => c.id), societies: to.length, reach }
    }),

  /** Who runs each society, including the ones nobody runs yet. */
  admins: allowOrg('org.view').query(async ({ ctx }) => {
    const { db, me, platform } = ctx
    const now = platform.now()
    const all = await db.select({ societyId: societies.id, society: societies.name, code: societies.code, tree: societies.tree, city: societies.city, status: societies.status }).from(societies).where(eq(societies.orgId, me.orgId)).orderBy(asc(societies.name))
    const people = await selectSeats(db, and(eq(memberships.orgId, me.orgId), eq(memberships.role, 'admin'), isNotNull(memberships.societyId)))
    return all.map((s) => ({ ...s, admins: people.filter((p) => p.societyId === s.societyId).map((p) => asPerson(p, now)) }))
  }),

  /** Adds an admin, or makes a fresh link for one who has not joined yet or has no way in any more. */
  inviteAdmin: allowOrg('org.manage').input(z.object({ societyId: f.id, name: f.personName, phone: f.phone })).mutation(async ({ ctx, input }) => {
    const society = await findSociety(ctx, input.societyId)
    const invite = await ctx.db.transaction((tx) => giveSeat(tx, ctx.me, society, { name: input.name, phone: input.phone }, ctx.platform.now()))
    await tellSeat(ctx, society, invite)
    touch(ctx, ctx.me.orgId, society.id, ['team'], { roles: ['admin', 'hq'] })
    tellHeadOffice(ctx)
    return invite
  }),

  /** Everybody at head office. */
  colleagues: allowOrg('org.view').query(async ({ ctx }) => {
    const now = ctx.platform.now()
    return (await selectSeats(ctx.db, atHeadOffice(ctx.me.orgId))).map((p) => ({ ...asPerson(p, now), you: p.userId === ctx.me.userId }))
  }),

  /** One more at head office, or a fresh link for a colleague who has no way in any more. With only one, a lost phone could lock the builder out. */
  inviteColleague: allowOrg('org.manage').input(z.object({ name: f.personName, phone: f.phone })).mutation(async ({ ctx, input }) => {
    const invite = await ctx.db.transaction(async (tx) => {
      const [own] = await tx.select({ phone: users.phone }).from(users).where(eq(users.id, ctx.me.userId))
      if (own!.phone === input.phone) throw refuse('That is your own number.', 'यह आपका अपना नंबर है।')
      return giveSeat(tx, ctx.me, null, input, ctx.platform.now())
    })
    await tellSeat(ctx, null, invite)
    tellHeadOffice(ctx)
    return invite
  }),

  /** Ends somebody's access to head office, and the links they have made. Whatever else they are, in any of the societies, stays as it is. */
  removeColleague: allowOrg('org.manage').input(z.object({ membershipId: f.id })).mutation(async ({ ctx, input }) => {
    const { me, platform } = ctx
    const gone = await ctx.db.transaction(async (tx) => {
      // Two who take each other off at the same moment would leave nobody. The second of them waits here, and finds out that they are off themselves.
      const seats = await tx.select({ id: memberships.id, userId: memberships.userId }).from(memberships).where(atHeadOffice(me.orgId)).orderBy(asc(memberships.id)).for('update')
      if (!seats.some((s) => s.userId === me.userId)) throw notAllowed()
      const seat = seats.find((s) => s.id === input.membershipId)
      if (!seat) throw notFound('person')
      if (seat.userId === me.userId) throw refuse('You cannot take yourself off. Ask a colleague at head office.', 'आप खुद को नहीं हटा सकते। मुख्यालय के किसी साथी से कहें।')
      const [person] = await tx.select({ name: users.name }).from(users).where(eq(users.id, seat.userId))
      await tx.update(memberships).set({ status: 'suspended' }).where(eq(memberships.id, seat.id))
      await tx.delete(sessions).where(eq(sessions.membershipId, seat.id))
      await endLinks(tx, seat.userId, platform.now())
      await endLinksBy(tx, seat.userId, platform.now())
      await audit(tx, { ...me, societyId: null }, 'hq.remove', 'membership', seat.id, `${me.name} took ${person!.name} off head office`)
      return seat
    })
    touch(ctx, me.orgId, null, ['me'], { userIds: [gone.userId] })
    tellHeadOffice(ctx)
    return { ok: true }
  }),

  audit: allowOrg('org.view').input(auditInput.extend({ societyId: f.id.optional() })).query(({ ctx, input }) =>
    auditTrail(ctx.db, and(eq(auditLog.orgId, ctx.me.orgId), input.societyId ? eq(auditLog.societyId, input.societyId) : undefined), input),
  ),

  /** Flats on their way to their owners, soonest first. */
  handovers: handoverOffice
    .input(z.object({ id: f.id.optional(), societyId: f.id.optional(), show: z.enum(['open', 'done', 'all']).default('open'), search: f.line(60).default(''), offset: z.number().int().min(0).default(0) }))
    .query(async ({ ctx, input }) => {
      const today = istDay(ctx.platform.now())
      const q = `%${input.search.replace(/[%_\\]/g, '')}%`
      const here = and(inReach(ctx), input.societyId ? eq(societies.id, input.societyId) : undefined)
      const open = isNull(handovers.completedOn)
      const rows = await selectHandovers(ctx.db)
        .where(and(here, input.id ? eq(handovers.id, input.id) : undefined, input.show === 'open' ? open : input.show === 'done' ? isNotNull(handovers.completedOn) : undefined, input.search ? or(flatLike(input.search), ilike(handovers.ownerName, q)) : undefined))
        .orderBy(input.show === 'open' ? asc(handovers.possessionOn) : desc(handovers.possessionOn), asc(units.label))
        .limit(HANDOVERS_SHOWN + 1)
        .offset(input.offset)
      const [counts] = await ctx.db
        .select({ open: countIf(open), soon: countIf(and(open, gte(handovers.possessionOn, today), lte(handovers.possessionOn, addDays(today, 15)))), done: countIf(isNotNull(handovers.completedOn)) })
        .from(handovers)
        .innerJoin(societies, eq(societies.id, handovers.societyId))
        .where(here)
      return { items: rows.slice(0, HANDOVERS_SHOWN).map((h) => checklist(h, today)), more: rows.length > HANDOVERS_SHOWN, counts: counts! }
    }),

  saveHandover: handoverOffice
    .input(z.object({ id: f.id.optional(), unitId: f.id, ownerName: f.personName, ownerPhone: f.optionalPhone, possessionOn: realDay, note: f.line(500).default('') }))
    .mutation(async ({ ctx, input }) => {
      const { db, me, platform } = ctx
      const today = istDay(platform.now())
      const { id: given, unitId, ownerPhone = '', ...rest } = input
      if (Math.abs(daysBetween(today, input.possessionOn)) > 3 * 365) throw refuse('Check the possession date. It is years away.', 'कब्ज़े की तारीख फिर से देखें। वह कई साल दूर है।')
      const [flat] = await db.select({ id: units.id, label: units.label, societyId: units.societyId }).from(units).innerJoin(societies, eq(societies.id, units.societyId)).where(and(eq(units.id, unitId), inReach(ctx)))
      if (!flat) throw notFound('flat')
      const taken = () => conflict(`${flat.label} already has a handover. Open that one instead.`, `${flat.label} का हैंडओवर पहले से है। उसी को खोलें।`)
      const before = given ? await findHandover(ctx, given) : null
      const [other] = await db.select({ id: handovers.id }).from(handovers).where(eq(handovers.unitId, flat.id))
      if (other && other.id !== given) throw taken()
      if (before && before.unitId !== flat.id && before.steps.keys) throw refuse(`The keys of ${before.unit} have been given, so this handover cannot move to another flat.`, `${before.unit} की चाबियां दी जा चुकी हैं, इसलिए यह हैंडओवर दूसरे फ्लैट पर नहीं जा सकता।`)
      const id = given ?? newId('hnd')
      const values = { ...rest, ownerPhone, unitId: flat.id, societyId: flat.societyId }
      const day = (d: string) => fmtDate(d, { year: true })
      const words = before
        ? `${me.name} changed the handover of ${flat.label}${before.possessionOn === input.possessionOn ? '' : `: possession moved from ${day(before.possessionOn)} to ${day(input.possessionOn)}`}`
        : `${me.name} planned to hand over ${flat.label} to ${input.ownerName} on ${day(input.possessionOn)}`
      await db.transaction(async (tx) => {
        if (before) await tx.update(handovers).set(values).where(eq(handovers.id, id))
        else {
          const [made] = await tx.insert(handovers).values({ id, ...values, createdAt: platform.now() }).onConflictDoNothing().returning({ id: handovers.id })
          if (!made) throw taken()
        }
        await audit(tx, { ...me, societyId: flat.societyId }, 'handover.save', 'handover', id, words)
      })
      tellHandover(ctx, flat.societyId)
      return checklist(await findHandover(ctx, id), today)
    }),

  /** Ticks a step or takes the tick back. Two people can tick different steps at the same moment and both count. */
  tickStep: handoverOffice.input(z.object({ handoverId: f.id, step: z.enum(STEPS.map((s) => s.id)), done: z.boolean(), on: realDay.optional() })).mutation(async ({ ctx, input }) => {
    const { db, me, platform } = ctx
    const today = istDay(platform.now())
    const on = input.on ?? today
    if (input.done && on > today) throw refuse('That day has not come yet.', 'वह दिन अभी नहीं आया है।')
    const h = await findHandover(ctx, input.handoverId)
    const { label } = STEPS.find((s) => s.id === input.step)!
    await db.transaction(async (tx) => {
      const [row] = await tx.select({ steps: handovers.steps }).from(handovers).where(eq(handovers.id, h.id)).for('update')
      const steps = { ...row!.steps }
      if (input.done) steps[input.step] = on
      else delete steps[input.step]
      await tx.update(handovers).set({ steps, completedOn: STEPS.every((s) => steps[s.id]) ? today : null }).where(eq(handovers.id, h.id))
      // The five years in which the builder answers for defects are counted from the day the keys change hands.
      if (input.step === 'keys') await tx.update(units).set({ handedOverOn: input.done ? on : null }).where(eq(units.id, h.unitId))
      await audit(tx, { ...me, societyId: h.societyId }, 'handover.step', 'handover', h.id, `${me.name} ${input.done ? 'ticked' : 'unticked'} "${label}" for ${h.unit}`)
    })
    tellHandover(ctx, h.societyId)
    return checklist(await findHandover(ctx, h.id), today)
  }),
})
