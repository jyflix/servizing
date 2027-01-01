import { and, asc, count, desc, eq, exists, gt, gte, ilike, inArray, isNull, like, lt, ne, notExists, or, sql, type SQL } from 'drizzle-orm'
import { z } from 'zod'
import { flatFinder, orList, plainLabel } from '@shared/flats'
import * as f from '@shared/forms'
import { newId } from '@shared/ids'
import { plural } from '@shared/money'
import { PERMISSIONS } from '@shared/roles'
import { inHindi, say, type Pair } from '@shared/say'
import { OPEN_STATUSES } from '@shared/tickets'
import { endOfDay, fmtDate, istDay } from '@shared/time'
import { audit } from '../core/audit'
import type { Ctx } from '../core/context'
import { makeLink } from '../core/invites'
import { limit } from '../core/limit'
import { notify, touch } from '../core/notify'
import { canSendCodes } from '../core/platform'
import { allow, conflict, forbid, member, notFound, refuse, router, type InSociety } from '../core/trpc'
import { schema, type Db } from '../db/client'
import { flatLike } from '../db/flatLike'
import { cancelBookings } from './amenities'
import { advances, flatsOwing, groupBy, lockSociety } from './billing.books'
import { helpersIn, phonePattern, sameName } from './helpers'
import { present, selectItems } from './tickets.view'

const { units, towers, residents, users, memberships, sessions, vehicles, helperUnits, passes, tickets, bookings } = schema
type Resident = typeof residents.$inferSelect
type Relation = Resident['relation']
type Occupancy = (typeof units.$inferSelect)['occupancy']
interface Flat {
  id: string
  label: string
  occupancy: Occupancy
}

const RELATIONS = residents.relation.enumValues
const { day } = f
/** The most of each list the flat page shows. It says when there are more. */
const SHOWN = { past: 20, passes: 40, tickets: 40 }
/** What a flat may add by itself. The office can always add more. */
const MAX_HOUSEHOLD = 15
const MAX_VEHICLES = 10
const relationWords: Record<Relation, string> = { owner: 'an owner', tenant: 'a tenant', family: 'family' }
const relationHi: Record<Relation, string> = { owner: 'मालिक', tenant: 'किरायेदार', family: 'परिवार के सदस्य' }
/** People without a phone have no account. */
const real = (userIds: readonly (string | null)[]): string[] => userIds.filter((id) => id !== null)

// ── Reading ──────────────────────────────────────────────────────────
const flatColumns = {
  id: units.id, label: units.label, number: units.number, towerId: towers.id, tower: towers.name, floor: units.floor, place: units.place, layout: units.layout, areaSqft: units.areaSqft, occupancy: units.occupancy,
}
const vehicleColumns = { id: vehicles.id, unitId: vehicles.unitId, kind: vehicles.kind, number: vehicles.number, model: vehicles.model, colour: vehicles.colour, slot: vehicles.slot, electric: vehicles.electric }

/** The main contact first, then the others who live there. */
const mainFirst = [desc(residents.primary), desc(residents.livesHere), asc(residents.child), asc(residents.createdAt), asc(residents.id)]

/** People with what their account can do, the main contact of each flat first. */
async function findPeople(db: Db, societyId: string, which: SQL | undefined) {
  const people = await db.select().from(residents).where(and(eq(residents.societyId, societyId), which)).orderBy(...mainFirst)
  // A second query rather than a join: without fresh statistics the planner joins these the slow way.
  const signedIn = db.select({ id: sessions.id }).from(sessions).where(and(eq(sessions.userId, memberships.userId), eq(sessions.membershipId, memberships.id)))
  const accounts = await db
    .select({ userId: memberships.userId, committee: memberships.committee, onApp: sql<boolean>`${exists(signedIn)}` })
    .from(memberships)
    .where(and(inArray(memberships.userId, real(people.map((p) => p.userId))), eq(memberships.societyId, societyId), eq(memberships.role, 'resident')))
  const byUser = new Map(accounts.map((a) => [a.userId, a]))
  // `onApp` means signed in here right now. Anyone else with a phone may need a joining link.
  return people.map((p) => {
    const account = byUser.get(p.userId ?? '')
    return { ...p, committee: account?.committee ?? false, onApp: account?.onApp ?? false }
  })
}
type Person = Awaited<ReturnType<typeof findPeople>>[number]
/** A person as the office and their own flat see them. */
const shown = (p: Person) => ({
  id: p.id, name: p.name, phone: p.phone, relation: p.relation, primary: p.primary, child: p.child, senior: p.senior, livesHere: p.livesHere, inDirectory: p.inDirectory, committee: p.committee, onApp: p.onApp, movedInOn: p.movedInOn,
})

/** Full numbers are for the office. Guards and accounts see enough to recognise one. */
const phoneFor = (ctx: InSociety) => (phone: string | null) => (phone && !ctx.me.can('people.manage') ? f.maskPhone(phone) : phone)

/** Someone who is in a flat now, or an owner who has let one. */
async function findPerson(ctx: InSociety, id: string) {
  const [found] = await ctx.db
    .select({ person: residents, unit: units.label })
    .from(residents)
    .innerJoin(units, eq(units.id, residents.unitId))
    .where(and(eq(residents.id, id), eq(residents.societyId, ctx.society.id), eq(residents.status, 'active')))
  if (!found) throw notFound('person')
  return { ...found.person, unit: found.unit }
}

/** What the flat owes today with interest, and what it has paid ahead. The same sums the bills use. */
async function duesOf(ctx: InSociety, unitId: string) {
  const [owing] = await flatsOwing(ctx.db, ctx.society, istDay(ctx.platform.now()), [unitId])
  const ahead = await advances(ctx.db, ctx.society.id, [unitId])
  return {
    outstandingPaise: owing?.outstandingPaise ?? 0, overduePaise: owing?.overduePaise ?? 0, latePaise: owing?.latePaise ?? 0, bills: owing?.bills ?? 0,
    oldestDueOn: owing?.oldestDueOn ?? null, daysLate: owing?.daysLate ?? 0, advancePaise: ahead.get(unitId) ?? 0,
  }
}

// ── Who is in a flat ─────────────────────────────────────────────────
const livesThere = (r: Resident) => r.status === 'active' && r.livesHere

/** Everyone linked to these flats or waiting to be, in the order they came. */
const rollOf = (tx: Db, unitIds: string[]) =>
  tx.select().from(residents).where(and(inArray(residents.unitId, unitIds), ne(residents.status, 'moved_out'))).orderBy(asc(residents.createdAt), asc(residents.id))

/** Someone on the roll, or a clear answer when they have left in the meantime. */
function inFlat(roll: readonly Resident[], id: string): Resident {
  const found = roll.find((r) => r.id === id && r.status === 'active')
  if (!found) throw notFound('person')
  return found
}

function occupancyOf(living: readonly Resident[], current: Occupancy): Occupancy {
  if (living.some((r) => r.relation === 'owner')) return 'owner'
  if (living.some((r) => r.relation === 'tenant')) return 'tenant'
  // Only family is left: of whoever had the flat until now.
  return !living.length ? 'vacant' : current === 'vacant' ? 'owner' : current
}

/** An adult who lives there, if anyone does: the one already chosen, or else the tenant, the owner, the longest there. */
function mainContact(linked: readonly Resident[]): Resident | undefined {
  const adults = linked.filter((r) => !r.child)
  const living = adults.filter(livesThere)
  const pool = living.length ? living : adults
  return pool.find((r) => r.primary) ?? pool.find((r) => r.relation === 'tenant') ?? pool.find((r) => r.relation === 'owner') ?? pool[0]
}

/**
 * Every change to who is in a flat runs in here, one at a time in a society: two flats can share a person, whose account
 * depends on both. Afterwards each flat knows whether its owner or a tenant lives there or nobody does, and who speaks for
 * it. When the whole household has gone, the flat forgets it.
 */
async function changeFlats<T>(ctx: InSociety, unitIds: string[], work: (tx: Db, roll: Resident[], flats: Flat[]) => Promise<T>, leftOn?: string): Promise<T> {
  const ids = [...new Set(unitIds)]
  return ctx.db.transaction(async (tx) => {
    await lockSociety(tx, ctx.society.id)
    const flats = await tx
      .select({ id: units.id, label: units.label, occupancy: units.occupancy })
      .from(units)
      .where(and(eq(units.societyId, ctx.society.id), inArray(units.id, ids)))
      .orderBy(asc(units.id))
      .for('no key update')
    if (flats.length < ids.length) throw notFound('flat')
    const before = await rollOf(tx, ids)
    const result = await work(tx, before, flats)
    const after = groupBy((await rollOf(tx, ids)).filter((r) => r.status === 'active'), (r) => r.unitId)
    const lived = groupBy(before.filter(livesThere), (r) => r.unitId)

    const occupancy: Record<Occupancy, string[]> = { owner: [], tenant: [], vacant: [] }
    const primary = { yes: [] as string[], no: [] as string[] }
    const left: Flat[] = []
    for (const flat of flats) {
      const linked = after.get(flat.id) ?? []
      const living = linked.filter(livesThere)
      const next = occupancyOf(living, flat.occupancy)
      if (next !== flat.occupancy) occupancy[next].push(flat.id)
      const contact = mainContact(linked)
      for (const r of linked) if (r.primary !== (r === contact)) primary[r === contact ? 'yes' : 'no'].push(r.id)
      const household = lived.get(flat.id) ?? []
      if (household.length && !household.some((r) => living.some((l) => l.id === r.id))) left.push(flat)
    }
    for (const to of units.occupancy.enumValues) if (occupancy[to].length) await tx.update(units).set({ occupancy: to }).where(inArray(units.id, occupancy[to]))
    if (primary.no.length) await tx.update(residents).set({ primary: false }).where(inArray(residents.id, primary.no))
    if (primary.yes.length) await tx.update(residents).set({ primary: true }).where(inArray(residents.id, primary.yes))
    if (left.length) await forgetHousehold(tx, ctx, left, leftOn)
    return result
  })
}

/**
 * The next family must not find the last one's gate rules, landline, helpers, cars or guests waiting for them. Nor may it look
 * back: they were here until this moment, or until the end of an earlier day when the office only now writes down that they left.
 */
async function forgetHousehold(tx: Db, ctx: InSociety, flats: Flat[], leftOn?: string) {
  const ids = flats.map((u) => u.id)
  const now = ctx.platform.now()
  const lastLeftAt = leftOn && leftOn < istDay(now) ? endOfDay(leftOn) : now
  await tx.update(units).set({ gateRules: null, homePhone: '', callFirst: false, lastLeftAt }).where(inArray(units.id, ids))
  await tx.update(helperUnits).set({ active: false }).where(inArray(helperUnits.unitId, ids))
  await tx.update(passes).set({ status: 'cancelled' }).where(and(inArray(passes.unitId, ids), eq(passes.status, 'active'), gte(passes.validTo, now)))
  await cancelBookings(ctx, tx, and(inArray(bookings.unitId, ids), gt(bookings.startsAt, now))!)
  const cars = groupBy(await tx.delete(vehicles).where(inArray(vehicles.unitId, ids)).returning(), (v) => v.unitId)
  for (const flat of flats) {
    const theirs = cars.get(flat.id)
    if (theirs) await audit(tx, ctx.me, 'vehicle.remove', 'unit', flat.id, `The household has left ${flat.label}, so ${plural(theirs.length, 'vehicle')} came off its list`, { vehicles: theirs.map((v) => ({ kind: v.kind, number: v.number, slot: v.slot })) })
  }
}

/** One account for each phone, reused wherever the person is already known, with a resident's hat in this society. */
async function openAccounts(tx: Db, ctx: InSociety, people: readonly { name: string; phone: string | null }[]): Promise<Map<string, string>> {
  const names = new Map<string, string>()
  for (const p of people) if (p.phone && !names.has(p.phone)) names.set(p.phone, p.name)
  if (!names.size) return new Map()
  const createdAt = ctx.platform.now()
  const accounts = await tx
    .insert(users)
    .values([...names].sort().map(([phone, name]) => ({ id: newId('usr'), phone, name, createdAt })))
    // Someone who has proved a number but not said who they are has an empty name.
    .onConflictDoUpdate({ target: users.phone, set: { name: sql`case when ${users.name} = '' then excluded.name else ${users.name} end` } })
    .returning({ id: users.id, phone: users.phone })
  await tx
    .insert(memberships)
    .values(accounts.map((u) => ({ id: newId('mem'), userId: u.id, orgId: ctx.society.orgId, societyId: ctx.society.id, role: 'resident' as const, createdAt })))
    .onConflictDoUpdate({ target: [memberships.userId, memberships.orgId, memberships.societyId, memberships.role], set: { status: 'active' } })
  return new Map(accounts.map((u) => [u.phone, u.id]))
}

/** A resident's hat goes with their last flat in the society, and every open session loses it at once. */
async function closeAccounts(tx: Db, ctx: InSociety, userIds: readonly (string | null)[]) {
  const linked = (status: SQL) => tx.select({ id: residents.id }).from(residents).where(and(eq(residents.userId, memberships.userId), eq(residents.societyId, ctx.society.id), status))
  const theirs = and(inArray(memberships.userId, real(userIds)), eq(memberships.societyId, ctx.society.id), eq(memberships.role, 'resident'))
  await tx.delete(memberships).where(and(theirs, notExists(linked(ne(residents.status, 'moved_out')))))
  // Somebody who has asked for another flat keeps the hat to wait in. The seat on the committee was for those who live here.
  await tx.update(memberships).set({ committee: false }).where(and(theirs, eq(memberships.committee, true), notExists(linked(eq(residents.status, 'active')))))
}

/** Their record stays. What they could do ends: passes they made, and their account when this was their last flat here. */
async function seeOff(tx: Db, ctx: InSociety, unitId: string, leaving: readonly Resident[], on: string) {
  await tx.update(residents).set({ status: 'moved_out', movedOutOn: on, primary: false }).where(inArray(residents.id, leaving.map((r) => r.id)))
  const userIds = real(leaving.map((r) => r.userId))
  await tx.update(passes).set({ status: 'cancelled' }).where(and(eq(passes.unitId, unitId), inArray(passes.createdBy, userIds), eq(passes.status, 'active'), gte(passes.validTo, ctx.platform.now())))
  await closeAccounts(tx, ctx, userIds)
}

/** A flat where a tenant has the gate, and the owner's people who no longer do. */
interface Letting {
  unit: string
  tenant: string
  owners: Pick<Resident, 'id' | 'name' | 'userId'>[]
}
/**
 * A tenant is moving in. Where the owner still lived there, that household has now left: its owner keeps the bills, and
 * the gate becomes the tenant's business.
 */
async function letOut(tx: Db, roll: readonly Resident[], flats: readonly Flat[], tenants: readonly { unitId: string; name: string }[]): Promise<Letting[]> {
  const living = groupBy(roll.filter(livesThere), (r) => r.unitId)
  const lettings = [...groupBy(tenants, (t) => t.unitId)].flatMap(([unitId, [tenant]]): Letting[] => {
    const home = living.get(unitId) ?? []
    if (!home.some((r) => r.relation === 'owner')) return []
    return [{ unit: flats.find((u) => u.id === unitId)!.label, tenant: tenant!.name, owners: home.filter((r) => r.relation !== 'tenant') }]
  })
  await tx.update(residents).set({ livesHere: false }).where(inArray(residents.id, lettings.flatMap((l) => l.owners.map((r) => r.id))))
  return lettings
}
const namesOf = (lettings: readonly Letting[]) => lettings.flatMap((l) => l.owners.map((r) => r.name))
const accountsOf = (lettings: readonly Letting[]) => lettings.flatMap((l) => l.owners.map((r) => r.userId))

interface Newcomer {
  unitId: string
  name: string
  phone: string | null
  relation: Relation
  child: boolean
  senior: boolean
  movedInOn: string | null
  primary?: boolean
  /** Left out, everyone lives in the flat except an owner who has let it. */
  livesHere?: boolean
  /** Their own request to join, when they have made one. */
  requestId?: string
}
/** `already` means the person was on the flat's list before; `ok` then says a number was added to them. */
type Added = { ok: true; id: string; userId: string | null; already: boolean } | { ok: false; reason: Pair; already: boolean }

/** Adds people to flats, each one fully or not at all, and says for each what happened. Call it inside `changeFlats`. */
async function addPeople(tx: Db, ctx: InSociety, roll: readonly Resident[], flats: readonly Flat[], newcomers: readonly Newcomer[]): Promise<{ added: Added[]; lettings: Letting[] }> {
  const now = ctx.platform.now()
  const labels = new Map(flats.map((u) => [u.id, u.label]))
  const lists = groupBy<Pick<Resident, 'id' | 'unitId' | 'name' | 'phone' | 'status' | 'livesHere'>>(roll, (r) => r.unitId)
  const answered: string[] = []
  const alreadyIn = (name: string, unitId: string): Pair => [`${name} is already listed in ${labels.get(unitId)}.`, `${name} का नाम ${labels.get(unitId)} में पहले से है।`]

  const plans = newcomers.map((n) => {
    const list = lists.get(n.unitId) ?? []
    const asked = list.filter((r) => r.status === 'pending' && (r.id === n.requestId || (n.phone && r.phone === n.phone)))
    const twin = list.find((r) => r.status === 'active' && n.phone && r.phone === n.phone)
    if (twin) {
      const already = sameName(twin.name, n.name)
      const shares: Pair = [`${twin.name} already has this number in ${labels.get(n.unitId)}. Leave it blank for anyone who shares it.`, `${labels.get(n.unitId)} में यह नंबर पहले से ${twin.name} का है। जो यही नंबर चलाते हैं, उनके लिए इसे खाली छोड़ें।`]
      return { ok: false as const, already, reason: already ? alreadyIn(twin.name, n.unitId) : shares }
    }
    // The same name with a number on only one side is the same person, listed before they had the app.
    const known = list.find((r) => r.status === 'active' && (!n.phone || !r.phone) && sameName(r.name, n.name) && r.livesHere === (n.livesHere ?? r.livesHere))
    if (known && !n.phone) return { ok: false as const, already: true, reason: alreadyIn(known.name, n.unitId) }
    const id = known?.id ?? asked[0]?.id ?? newId('res')
    // Someone may have asked twice. One answer settles it.
    answered.push(...asked.map((r) => r.id).filter((r) => r !== id))
    lists.set(n.unitId, [...list.filter((r) => r.id !== id && !asked.includes(r)), { id, unitId: n.unitId, name: n.name, phone: n.phone, status: 'active', livesHere: n.livesHere ?? true }])
    return { ok: true as const, already: Boolean(known), id, person: n }
  })
  const joining = plans.filter((p) => p.ok)
  const accounts = await openAccounts(tx, ctx, joining.map((p) => p.person))
  const account = (n: Newcomer) => (n.phone && accounts.get(n.phone)) || null

  const arriving = joining.filter((p) => !p.already)
  const lettings = await letOut(tx, roll, flats, arriving.map((p) => p.person).filter((n) => n.relation === 'tenant'))
  const tenants = groupBy<{ unitId: string; name: string; relation: Relation }>([...roll.filter(livesThere), ...arriving.map((p) => p.person)].filter((r) => r.relation === 'tenant'), (r) => r.unitId)
  const lives = (n: Newcomer) => n.livesHere ?? !(n.relation === 'owner' && tenants.has(n.unitId))
  // Who came to the gate until today was the tenant's business, even when the owner now moves in with them.
  const amongTenants = (n: Newcomer) => n.relation === 'owner' && lives(n) && tenants.has(n.unitId)
  for (const { id, person: n } of arriving) {
    const [tenant] = tenants.get(n.unitId) ?? []
    if (tenant && !lives(n)) lettings.push({ unit: labels.get(n.unitId)!, tenant: tenant.name, owners: [{ id, name: n.name, userId: account(n) }] })
  }
  // First, because an account can be on a flat's list only once.
  await tx.delete(residents).where(inArray(residents.id, answered))
  await tx.update(residents).set({ primary: false }).where(inArray(residents.unitId, arriving.filter((p) => p.person.primary).map((p) => p.person.unitId)))
  if (arriving.length)
    await tx
      .insert(residents)
      .values(
        arriving.map(({ id, person: n }, i) => ({
          id, societyId: ctx.society.id, unitId: n.unitId, userId: account(n), name: n.name, phone: n.phone, relation: n.relation, child: n.child, senior: n.senior, primary: n.primary ?? false,
          livesHere: lives(n), movedInOn: amongTenants(n) ? istDay(now) : n.movedInOn, status: 'active' as const,
          // A millisecond apart, so that a flat's people stay in the order they were given.
          createdAt: new Date(now.getTime() + i),
        })),
      )
      .onConflictDoUpdate({
        target: residents.id,
        set: { status: 'active', name: sql`excluded.name`, relation: sql`excluded.relation`, child: sql`excluded.child`, senior: sql`excluded.senior`, primary: sql`excluded."primary"`, livesHere: sql`excluded.lives_here`, movedInOn: sql`excluded.moved_in_on`, createdAt: sql`excluded.created_at` },
      })
  // Last, because the row being completed may have been added just now by the same sheet.
  for (const p of joining.filter((p) => p.already)) await tx.update(residents).set({ phone: p.person.phone, userId: account(p.person) }).where(eq(residents.id, p.id))
  return { added: plans.map((p) => (p.ok ? { ok: true, id: p.id, userId: account(p.person), already: p.already } : p)), lettings }
}

/** Adds one person, or says why not. */
async function addOne(tx: Db, ctx: InSociety, roll: readonly Resident[], flats: readonly Flat[], newcomer: Newcomer) {
  const { added, lettings } = await addPeople(tx, ctx, roll, flats, [newcomer])
  const [one] = added
  if (!one!.ok) throw conflict(...one!.reason)
  return { id: one!.id, userId: one!.userId, already: one!.already, unit: flats[0]!.label, lettings }
}

/** Fresh data for the office, the gate and the flat. `userIds` are people whose own access has just changed. */
function tell(ctx: InSociety, unitIds: string[], userIds: (string | null)[] = []) {
  const { orgId, id } = ctx.society
  touch(ctx, orgId, id, ['people', 'gate', 'helpers', 'society'], { roles: PERMISSIONS['people.view'] })
  touch(ctx, orgId, id, ['people', 'gate', 'helpers', 'me'], { unitIds, userIds: real(userIds) })
}

/** Welcomes people who can now sign in, and tells an owner whose flat is let that the gate will ring the tenant. */
async function greet(ctx: InSociety, userIds: (string | null)[], lettings: Letting[]) {
  const { orgId, id: societyId, name } = ctx.society
  await notify(ctx, { orgId, societyId, to: { userIds: real(userIds) }, kind: 'resident_approved', params: { society: name }, link: '/resident' })
  for (const l of lettings) await notify(ctx, { orgId, societyId, to: { userIds: real(accountsOf([l])) }, kind: 'flat_let', params: { unit: l.unit, tenant: l.tenant }, link: '/resident' })
}

/** Whether only a joining link lets somebody in: no codes can be texted here, and they have neither a PIN nor a phone that is signed in. */
async function needsLink(ctx: InSociety, userId: string | null): Promise<boolean> {
  if (!userId || canSendCodes(ctx.platform)) return false
  const [account] = await ctx.db.select({ pin: users.pinHash, session: sessions.id }).from(users).leftJoin(sessions, eq(sessions.userId, users.id)).where(eq(users.id, userId)).limit(1)
  return account !== undefined && !account.pin && !account.session
}
/** The office makes the link, never the family: it opens an account, and with it whatever that person is given later. */
const askOffice = (ctx: InSociety, name: string, unit: { id: string; label: string }) =>
  notify(ctx, { orgId: ctx.society.orgId, societyId: ctx.society.id, to: { roles: ['helpdesk', 'admin'] }, kind: 'link_wanted', params: { name, unit: unit.label, by: ctx.me.name }, link: `/people/${unit.id}` })

const changeWords = {
  name: 'name', phone: 'mobile number', relation: 'relation', child: 'child', senior: 'senior', livesHere: 'whether they live there', inDirectory: 'neighbours’ list', movedInOn: 'moving-in day', primary: 'main contact',
} as const

function checkRole(p: { relation: Relation; child: boolean; primary: boolean; livesHere?: boolean }) {
  if (p.relation === 'tenant' && p.livesHere === false) throw refuse('A tenant lives in the flat. If they have left, record that they moved out.', 'किरायेदार फ्लैट में ही रहते हैं। वे जा चुके हैं तो उनका घर छोड़ना दर्ज करें।')
  if (p.primary && (p.child || p.livesHere === false)) throw refuse('The main contact must be an adult who lives in the flat.', 'मुख्य संपर्क ऐसे बड़े व्यक्ति हों जो फ्लैट में रहते हों।')
}

/** My own people: those who live there with me, or the family of an owner who, like me, lives elsewhere. */
function householdOf(ctx: InSociety, roll: readonly Resident[]) {
  const mine = roll.find((r) => r.userId === ctx.me.userId && r.status === 'active')
  if (!mine) throw notFound('flat')
  return { mine, household: roll.filter((r) => r.status === 'active' && r.livesHere === mine.livesHere) }
}

// ── Vehicles ─────────────────────────────────────────────────────────
const vehicleInput = {
  id: f.id.optional(), unitId: f.id, kind: z.enum(vehicles.kind.enumValues), number: f.vehicleNo.default(''), model: f.line(40).default(''), colour: f.line(20).default(''), electric: z.boolean().default(false),
}
type VehicleInput = z.output<z.ZodObject<typeof vehicleInput>>

/** `slot` is given by the office only: a flat cannot award itself a parking place. */
async function putVehicle(ctx: InSociety, input: VehicleInput & { slot?: string }) {
  const { society, me, platform } = ctx
  const office = me.can('people.manage')
  if (!input.number && input.kind !== 'cycle') throw refuse('Enter the vehicle number.', 'गाड़ी नंबर लिखें।')
  const name = input.number ? f.fmtVehicle(input.number) : 'A cycle'
  const { id = newId('veh'), unitId, ...details } = input
  await ctx.db.transaction(async (tx) => {
    // One at a time, so that a double tap does not list a vehicle twice.
    await lockSociety(tx, society.id)
    const [unit] = await tx.select({ label: units.label }).from(units).where(and(eq(units.id, unitId), eq(units.societyId, society.id)))
    if (!unit) throw notFound('flat')
    if (input.number) {
      const [same] = await tx
        .select({ unitId: units.id, unit: units.label })
        .from(vehicles)
        .innerJoin(units, eq(units.id, vehicles.unitId))
        .where(and(eq(vehicles.societyId, society.id), eq(vehicles.number, input.number), ne(vehicles.id, id)))
        .limit(1)
      if (same)
        throw same.unitId === unitId
          ? conflict(`${name} is already on the list.`, `${name} सूची में पहले से है।`)
          : office
            ? conflict(`${name} is already registered to ${same.unit}.`, `${name} पहले से ${same.unit} के नाम पर है।`)
            : conflict(`${name} is already registered in the society. Please ask the office.`, `${name} सोसाइटी में पहले से दर्ज है। कृपया ऑफिस से पूछें।`)
    }
    if (input.id) {
      const [saved] = await tx.update(vehicles).set(details).where(and(eq(vehicles.id, id), eq(vehicles.unitId, unitId), eq(vehicles.societyId, society.id))).returning({ id: vehicles.id })
      if (!saved) throw notFound('vehicle')
    } else {
      const [listed] = await tx.select({ n: count() }).from(vehicles).where(eq(vehicles.unitId, unitId))
      if (!office && listed!.n >= MAX_VEHICLES) throw refuse(`A flat can list ${MAX_VEHICLES} vehicles here. Please ask the office to add more.`, `यहां एक फ्लैट की ${MAX_VEHICLES} गाड़ियां जुड़ सकती हैं। और जोड़ने के लिए ऑफिस से कहें।`)
      await tx.insert(vehicles).values({ ...details, id, societyId: society.id, unitId, createdAt: platform.now() })
    }
    await audit(tx, me, 'vehicle.save', 'vehicle', id, `${me.name} ${input.id ? 'changed' : 'added'} ${name} for ${unit.label}`)
  })
  tell(ctx, [unitId])
  return { id }
}

async function dropVehicle(ctx: InSociety, vehicleId: string, unitIds?: string[]) {
  const { db, society, me } = ctx
  const [gone] = await db.delete(vehicles).where(and(eq(vehicles.id, vehicleId), eq(vehicles.societyId, society.id), unitIds ? inArray(vehicles.unitId, unitIds) : undefined)).returning()
  if (!gone) throw notFound('vehicle')
  const [unit] = await db.select({ label: units.label }).from(units).where(eq(units.id, gone.unitId))
  await audit(db, me, 'vehicle.remove', 'vehicle', gone.id, `${me.name} took ${gone.number ? f.fmtVehicle(gone.number) : 'a cycle'} off ${unit!.label}'s list`, { slot: gone.slot })
  tell(ctx, [gone.unitId])
  return { ok: true }
}

const SIZE = say('Check the area.', 'फ्लैट का साइज़ फिर से देखें।')

// ── Reading a sheet ──────────────────────────────────────────────────
/** One cell of a pasted sheet. Anything goes in; each row is judged on its own later. */
const cell = z
  .union([z.string(), z.number()])
  .nullish()
  .transform((v) => String(v ?? '').trim().slice(0, 200))
interface SheetRow {
  flat: string
  name: string
  phone: string
  relation: string
}

/** The flat a row names, or what is wrong with it, in the language of whoever pasted it. */
function flatOfRow(flats: readonly { id: string; label: string }[], t: Ctx['t']) {
  const find = flatFinder(flats)
  return (written: string) => {
    const close = find(written)
    if (close.length > 1) return t(`${written.toUpperCase()} could be ${orList(close.map((u) => u.label))}. Write it with the dash.`, `${written.toUpperCase()} कौन सा है: ${orList(close.map((u) => u.label), 'hi')}? इसे डैश के साथ लिखें।`)
    return close[0] ?? t(`There is no flat ${written.toUpperCase()}.`, `${written.toUpperCase()} नाम का कोई फ्लैट नहीं है।`)
  }
}

/** One row as a person, or in plain words what is wrong with it. */
function readRow(row: SheetRow, findFlat: ReturnType<typeof flatOfRow>, t: Ctx['t']): Newcomer | string {
  if (!row.flat) return t('The flat is missing.', 'फ्लैट नहीं लिखा है।')
  const flat = findFlat(row.flat)
  if (typeof flat === 'string') return flat
  const name = f.personName.safeParse(row.name)
  if (!name.success) {
    const { message } = name.error.issues[0]!
    return row.name ? t(message, inHindi(message) ?? message) : t('The name is missing.', 'नाम नहीं लिखा है।')
  }
  const phone = f.optionalPhone.safeParse(row.phone)
  if (!phone.success) return t(`${row.phone} is not a 10-digit mobile number.`, `${row.phone} 10 अंकों का मोबाइल नंबर नहीं है।`)
  const relation = RELATIONS.find((r) => row.relation.toLowerCase().startsWith(r))
  if (!relation) return row.relation ? t(`"${row.relation}" is not owner, tenant or family.`, `"${row.relation}" की जगह owner, tenant या family लिखें।`) : t('Say if they are an owner, a tenant or family.', 'लिखें कि वे owner, tenant या family हैं।')
  return { unitId: flat.id, name: name.data, phone: phone.data || null, relation, child: false, senior: false, movedInOn: null }
}

export const peopleRouter = router({
  // ── Flats ──────────────────────────────────────────────────────────
  /** Every flat in the society, tower by tower. `people` counts those who live there. */
  flats: allow('people.view').query(async ({ ctx }) => {
    const { db, society } = ctx
    const phone = phoneFor(ctx)
    const flats = await db.select(flatColumns).from(units).innerJoin(towers, eq(towers.id, units.towerId)).where(eq(units.societyId, society.id)).orderBy(asc(towers.sort), asc(towers.name), asc(units.floor), asc(units.place))
    const linked = groupBy(await findPeople(db, society.id, eq(residents.status, 'active')), (p) => p.unitId)
    return flats.map((u) => {
      const people = linked.get(u.id) ?? []
      const [main] = people
      return { ...u, people: people.filter((p) => p.livesHere).length, primary: main ? { id: main.id, name: main.name, phone: phone(main.phone), livesHere: main.livesHere } : null, onApp: people.some((p) => p.onApp) }
    })
  }),

  /** One flat in full. What the caller's role may not see comes back as null. */
  flat: allow('people.view').input(z.object({ unitId: f.id })).query(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
    const now = platform.now()
    const phone = phoneFor(ctx)
    const office = me.can('people.manage')
    const [unit] = await db
      .select({ ...flatColumns, homePhone: units.homePhone, callFirst: units.callFirst, handedOverOn: units.handedOverOn })
      .from(units)
      .innerJoin(towers, eq(towers.id, units.towerId))
      .where(and(eq(units.id, input.unitId), eq(units.societyId, society.id)))
    if (!unit) throw notFound('flat')
    const linked = await findPeople(db, society.id, and(eq(residents.unitId, unit.id), ne(residents.status, 'moved_out')))
    const past = office
      ? await db
          .select({ id: residents.id, name: residents.name, relation: residents.relation, movedInOn: residents.movedInOn, movedOutOn: residents.movedOutOn })
          .from(residents)
          .where(and(eq(residents.unitId, unit.id), eq(residents.status, 'moved_out')))
          .orderBy(desc(residents.movedOutOn), asc(residents.name))
          .limit(SHOWN.past + 1)
      : []
    const cars = await db.select(vehicleColumns).from(vehicles).where(eq(vehicles.unitId, unit.id)).orderBy(asc(vehicles.createdAt), asc(vehicles.id))
    const helpers = (await helpersIn(db, [unit.id], now)).map((h) => ({ id: h.helperId, name: h.name, kind: h.kind, phone: phone(h.phone) ?? '', photoId: h.photoId, verifiedOn: h.verifiedOn, status: h.status, usualAt: h.usualAt, state: h.state, inAt: h.inAt, outAt: h.outAt }))
    // The code stays with the flat: it is what proves a guest was invited.
    const live = me.can('gate.log')
      ? await db
          .select({ id: passes.id, kind: passes.kind, name: passes.name, company: passes.company, vehicleNo: passes.vehicleNo, validFrom: passes.validFrom, validTo: passes.validTo, uses: passes.uses, maxUses: passes.maxUses, by: users.name })
          .from(passes)
          .innerJoin(users, eq(users.id, passes.createdBy))
          .where(and(eq(passes.unitId, unit.id), eq(passes.status, 'active'), gte(passes.validTo, now), lt(passes.uses, passes.maxUses)))
          .orderBy(asc(passes.validFrom))
          .limit(SHOWN.passes + 1)
      : null
    const open = me.can('ticket.viewAll')
      ? (await selectItems(db).where(and(eq(tickets.societyId, society.id), eq(tickets.unitId, unit.id), inArray(tickets.status, [...OPEN_STATUSES]))).orderBy(desc(tickets.createdAt)).limit(SHOWN.tickets + 1)).map((t) => present(ctx, t))
      : null
    return {
      ...unit, homePhone: phone(unit.homePhone) ?? '',
      people: linked.filter((p) => p.status === 'active').map((p) => ({ ...shown(p), phone: phone(p.phone) })),
      waiting: office ? linked.filter((p) => p.status === 'pending').map((p) => ({ id: p.id, name: p.name, phone: p.phone, relation: p.relation, askedAt: p.createdAt })) : [],
      past: past.slice(0, SHOWN.past), vehicles: cars, helpers, passes: live?.slice(0, SHOWN.passes) ?? null, tickets: open?.slice(0, SHOWN.tickets) ?? null,
      dues: me.can('bill.view') ? await duesOf(ctx, unit.id) : null,
      more: { past: past.length > SHOWN.past, passes: (live?.length ?? 0) > SHOWN.passes, tickets: (open?.length ?? 0) > SHOWN.tickets },
    }
  }),

  /** The flat's own details: its size, and the phone to call in a home where nobody uses the app. */
  saveFlat: allow('people.manage')
    .input(z.object({ unitId: f.id, layout: f.need('the layout', 'लिखें कि फ्लैट कैसा है, जैसे 2 BHK।', 30), areaSqft: z.number().int(say('Enter a whole number.', 'पूरी संख्या लिखें।')).min(100, SIZE).max(20_000, SIZE), homePhone: f.optionalPhone, callFirst: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const { db, society, me } = ctx
      const { unitId, layout, areaSqft, callFirst } = input
      const [before] = await db.select().from(units).where(and(eq(units.id, unitId), eq(units.societyId, society.id)))
      if (!before) throw notFound('flat')
      const homePhone = input.homePhone ?? before.homePhone
      const resized = areaSqft !== before.areaSqft
      if (resized && !me.can('society.settings')) throw forbid('Bills are worked out from the area, so only the society admin can change it.', 'बिल फ्लैट के साइज़ से बनता है, इसलिए इसे सिर्फ़ सोसाइटी एडमिन बदल सकते हैं।')
      if (callFirst && !homePhone) throw refuse('Add the phone the guard should call.', 'वह नंबर लिखें जिस पर गार्ड फ़ोन करे।')
      await db.update(units).set({ layout, areaSqft, homePhone, callFirst }).where(eq(units.id, unitId))
      await audit(db, me, 'flat.save', 'unit', unitId, `${me.name} changed ${before.label}'s details${resized ? `: ${before.areaSqft} sq ft is now ${areaSqft} sq ft, from the next bill` : ''}`)
      tell(ctx, [unitId])
      return { ok: true }
    }),

  /** Finds a flat, a person or a vehicle from whatever the caller was told. */
  search: allow('people.view').input(z.object({ query: z.string().trim().min(2, say('Type at least two letters or digits.', 'कम से कम दो अक्षर या अंक लिखें।')).max(60) })).query(async ({ ctx, input }) => {
    const { db, society, me } = ctx
    const MOST = 12
    const phone = phoneFor(ctx)
    const plain = plainLabel(input.query)
    const words = input.query.replace(/[%_\\]/g, '')
    const number = phonePattern(input.query, me.can('people.manage'))
    const flats = plain
      ? await db
          .select({ unitId: units.id, unit: units.label, tower: towers.name, occupancy: units.occupancy, main: residents.name })
          .from(units)
          .innerJoin(towers, eq(towers.id, units.towerId))
          .leftJoin(residents, eq(residents.id, sql`(select r.id from ${residents} r where r.unit_id = ${units.id} and r.status = 'active' order by r."primary" desc, r.lives_here desc, r.created_at limit 1)`))
          .where(and(eq(units.societyId, society.id), flatLike(input.query)))
          // An exact match is the shortest label that contains what was typed.
          .orderBy(sql`length(${units.label})`, asc(units.label))
          .limit(MOST + 1)
      : []
    const people = words
      ? await db
          .select({ id: residents.id, name: residents.name, phone: residents.phone, relation: residents.relation, child: residents.child, livesHere: residents.livesHere, unitId: units.id, unit: units.label })
          .from(residents)
          .innerJoin(units, eq(units.id, residents.unitId))
          .where(and(eq(residents.societyId, society.id), eq(residents.status, 'active'), or(ilike(residents.name, `%${words}%`), number ? like(residents.phone, number) : undefined)))
          .orderBy(sql`${residents.name} ilike ${`${words}%`} desc`, asc(residents.name), asc(units.label))
          .limit(MOST + 1)
      : []
    const cars = plain
      ? await db
          .select({ ...vehicleColumns, unit: units.label })
          .from(vehicles)
          .innerJoin(units, eq(units.id, vehicles.unitId))
          .where(and(eq(vehicles.societyId, society.id), like(vehicles.number, `%${plain}%`)))
          .orderBy(asc(vehicles.number))
          .limit(MOST + 1)
      : []
    return {
      flats: flats.slice(0, MOST), people: people.slice(0, MOST).map((p) => ({ ...p, phone: phone(p.phone) })), vehicles: cars.slice(0, MOST),
      more: Math.max(flats.length, people.length, cars.length) > MOST,
    }
  }),

  // ── People ─────────────────────────────────────────────────────────
  /** Who has asked to join a flat, longest wait first, with who is there now so that the office can check. */
  requests: allow('people.manage').query(async ({ ctx }) => {
    const { db, society, platform } = ctx
    const asked = await db
      .select({ id: residents.id, name: residents.name, phone: residents.phone, relation: residents.relation, askedAt: residents.createdAt, unitId: units.id, unit: units.label, tower: towers.name, occupancy: units.occupancy })
      .from(residents)
      .innerJoin(units, eq(units.id, residents.unitId))
      .innerJoin(towers, eq(towers.id, units.towerId))
      .where(and(eq(residents.societyId, society.id), eq(residents.status, 'pending')))
      .orderBy(asc(residents.createdAt))
      .limit(101)
    const items = asked.slice(0, 100)
    const there = groupBy(await findPeople(db, society.id, and(inArray(residents.unitId, items.map((r) => r.unitId)), eq(residents.status, 'active'))), (p) => p.unitId)
    return {
      items: items.map((r) => ({
        ...r, waitingMs: Math.max(0, platform.now().getTime() - r.askedAt.getTime()),
        there: (there.get(r.unitId) ?? []).map((p) => ({ id: p.id, name: p.name, relation: p.relation, livesHere: p.livesHere })),
      })),
      more: asked.length > 100,
    }
  }),

  decideRequest: allow('people.manage').input(z.object({ residentId: f.id, answer: z.enum(['approve', 'reject']), reason: f.line(200).default('') })).mutation(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
    const approve = input.answer === 'approve'
    if (!approve && !input.reason) throw refuse('Say why, so that they know what to do next.', 'कारण लिखें, ताकि उन्हें पता चले कि आगे क्या करना है।')
    const [row] = await db.select({ unitId: residents.unitId }).from(residents).where(and(eq(residents.id, input.residentId), eq(residents.societyId, society.id)))
    if (!row) throw notFound('request. Someone may have answered it already')
    const done = await changeFlats(ctx, [row.unitId], async (tx, roll, flats) => {
      const asked = roll.find((r) => r.id === input.residentId && r.status === 'pending')
      if (!asked) throw conflict('This request has already been answered.', 'इस अर्ज़ी का जवाब पहले ही दिया जा चुका है।')
      const unit = flats[0]!.label
      if (approve) {
        const joined = await addOne(tx, ctx, roll, flats, { ...asked, requestId: asked.id, livesHere: undefined, primary: undefined, movedInOn: istDay(platform.now()) })
        await audit(tx, me, 'people.approve', 'resident', joined.id, `${me.name} approved ${asked.name} for ${unit} as ${relationWords[asked.relation]}`)
        return { name: asked.name, unit, userId: asked.userId, lettings: joined.lettings }
      }
      const same = roll.filter((r) => r.status === 'pending' && (r.id === asked.id || (asked.userId && r.userId === asked.userId)))
      await tx.delete(residents).where(inArray(residents.id, same.map((r) => r.id)))
      await closeAccounts(tx, ctx, [asked.userId])
      await audit(tx, me, 'people.reject', 'resident', asked.id, `${me.name} turned down ${asked.name} for ${unit}: ${input.reason}`)
      return { name: asked.name, unit, userId: asked.userId, lettings: [] }
    })
    tell(ctx, approve ? [row.unitId] : [], [done.userId, ...accountsOf(done.lettings)])
    if (approve) await greet(ctx, [done.userId], done.lettings)
    else await notify(ctx, { orgId: society.orgId, societyId: society.id, to: { userIds: done.userId ? [done.userId] : [], evenGone: true }, kind: 'resident_declined', params: { unit: done.unit, reason: input.reason }, link: '/' })
    return { name: done.name, unit: done.unit, letBy: namesOf(done.lettings) }
  }),

  /** With a phone they can sign in at once. Without one they are listed as part of the household. */
  addResident: allow('people.manage')
    .input(
      z.object({
        unitId: f.id, name: f.personName, phone: f.optionalPhone, relation: z.enum(RELATIONS), child: z.boolean().default(false), senior: z.boolean().default(false), primary: z.boolean().default(false),
        /** Leave out unless an owner who has let the flat still lives there, or one who has not does not. */
        livesHere: z.boolean().optional(),
        movedInOn: day.optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { me, platform } = ctx
      checkRole(input)
      const joined = await changeFlats(ctx, [input.unitId], async (tx, roll, flats) => {
        const one = await addOne(tx, ctx, roll, flats, { ...input, phone: input.phone || null, movedInOn: input.movedInOn ?? istDay(platform.now()) })
        await audit(tx, me, 'people.add', 'resident', one.id, one.already ? `${me.name} added a mobile number for ${input.name} in ${one.unit}` : `${me.name} added ${input.name} to ${one.unit} as ${relationWords[input.relation]}`)
        return one
      })
      tell(ctx, [input.unitId], [joined.userId, ...accountsOf(joined.lettings)])
      await greet(ctx, [joined.userId], joined.lettings)
      return { id: joined.id, name: input.name, unit: joined.unit, already: joined.already, letBy: namesOf(joined.lettings) }
    }),

  /** Changes only what is sent. A new phone number means a new sign-in: the old one stops opening this flat. */
  updateResident: allow('people.manage')
    .input(
      z.object({
        residentId: f.id, name: f.personName.optional(), phone: f.optionalPhone, relation: z.enum(RELATIONS).optional(), child: z.boolean().optional(), senior: z.boolean().optional(), inDirectory: z.boolean().optional(),
        livesHere: z.boolean().optional(), movedInOn: day.optional(), primary: z.literal(true).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { me, society } = ctx
      const { unitId } = await findPerson(ctx, input.residentId)
      const done = await changeFlats(ctx, [unitId], async (tx, roll, flats) => {
        const before = inFlat(roll, input.residentId)
        const unit = flats[0]!.label
        const relation = input.relation ?? before.relation
        const after = {
          name: input.name ?? before.name, phone: input.phone === undefined ? before.phone : input.phone || null, relation, child: input.child ?? before.child, senior: input.senior ?? before.senior,
          inDirectory: input.inDirectory ?? before.inDirectory, livesHere: input.livesHere ?? (relation === 'tenant' || before.livesHere), movedInOn: input.movedInOn ?? before.movedInOn, primary: input.primary ?? before.primary,
          livesSince: before.livesSince,
        }
        checkRole({ ...after, primary: input.primary ?? false })
        if (after.livesHere && !before.livesHere) {
          after.livesSince = ctx.platform.now()
          // Somebody who comes back lives here from today, unless the office gives another day. Among tenants it is today whatever is given.
          if (after.movedInOn === before.movedInOn || roll.some((r) => livesThere(r) && r.relation === 'tenant')) after.movedInOn = istDay(after.livesSince)
        }

        let userId = before.userId
        if (after.phone !== before.phone) {
          const twin = after.phone && roll.find((r) => r.id !== before.id && r.status === 'active' && r.phone === after.phone)
          if (twin) throw conflict(`${twin.name} already has this number in ${unit}.`, `${unit} में यह नंबर पहले से ${twin.name} का है।`)
          userId = (after.phone && (await openAccounts(tx, ctx, [after])).get(after.phone)) || null
          // If they had also asked to join this flat from that number, this answers it.
          if (after.phone) await tx.delete(residents).where(and(eq(residents.unitId, unitId), eq(residents.status, 'pending'), eq(residents.phone, after.phone)))
        }
        if (after.name !== before.name && userId && userId === before.userId) {
          // Their account follows a corrected spelling, unless they have named themselves or are known in another society too.
          const elsewhere = tx.select({ id: memberships.id }).from(memberships).where(and(eq(memberships.userId, users.id), or(isNull(memberships.societyId), ne(memberships.societyId, society.id))))
          await tx.update(users).set({ name: after.name }).where(and(eq(users.id, userId), eq(users.name, before.name), notExists(elsewhere)))
        }
        if (input.primary) await tx.update(residents).set({ primary: false }).where(eq(residents.unitId, unitId))
        await tx.update(residents).set({ ...after, userId }).where(eq(residents.id, before.id))
        if (before.userId !== userId) await closeAccounts(tx, ctx, [before.userId])
        const lettings = relation === 'tenant' && before.relation !== 'tenant' ? await letOut(tx, roll.filter((r) => r.id !== before.id), flats, [{ unitId, name: after.name }]) : []

        const changed = (Object.keys(changeWords) as (keyof typeof changeWords)[]).filter((k) => after[k] !== before[k]).map((k) => changeWords[k])
        if (changed.length) await audit(tx, me, 'people.update', 'resident', before.id, `${me.name} changed ${after.name} in ${unit}: ${changed.join(', ')}`)
        return { name: after.name, unit, lettings, was: before.userId, joined: before.userId === userId ? null : userId }
      })
      tell(ctx, [unitId], [done.was, done.joined, ...accountsOf(done.lettings)])
      await greet(ctx, [done.joined], done.lettings)
      return { id: input.residentId, name: done.name, unit: done.unit, letBy: namesOf(done.lettings) }
    }),

  /** One person or a whole family leaves a flat together. */
  moveOut: allow('people.manage').input(z.object({ unitId: f.id, residentIds: z.array(f.id).min(1, say('Choose who is leaving.', 'चुनें कि कौन जा रहा है।')).max(40), on: day.optional() })).mutation(async ({ ctx, input }) => {
    const { me, platform } = ctx
    const today = istDay(platform.now())
    const on = input.on ?? today
    if (on > today) throw refuse('That day has not come yet. Record the move on the day it happens.', 'वह दिन अभी नहीं आया है। जिस दिन जाएं, उसी दिन दर्ज करें।')
    const done = await changeFlats(ctx, [input.unitId], async (tx, roll, flats) => {
      const leaving = roll.filter((r) => r.status === 'active' && input.residentIds.includes(r.id))
      if (leaving.length < new Set(input.residentIds).size) throw conflict('Some of them have already left this flat. Refresh the page and try again.', 'इनमें से कुछ लोग यह फ्लैट पहले ही छोड़ चुके हैं। पेज दोबारा खोलकर फिर कोशिश करें।')
      if (leaving.some((r) => r.movedInOn && r.movedInOn > on)) throw refuse('That is before they moved in. Please check the date.', 'यह दिन उनके आने से पहले का है। तारीख फिर से देखें।')
      await seeOff(tx, ctx, input.unitId, leaving, on)
      const unit = flats[0]!.label
      const names = leaving.map((r) => r.name)
      await audit(tx, me, 'people.move_out', 'unit', input.unitId, `${me.name} recorded that ${names.join(', ')} moved out of ${unit} on ${fmtDate(on, { year: true })}`)
      return { unit, names, userIds: leaving.map((r) => r.userId), vacant: !roll.some((r) => livesThere(r) && !leaving.includes(r)) }
    }, on)
    tell(ctx, [input.unitId], done.userIds)
    return { unit: done.unit, names: done.names, vacant: done.vacant }
  }),

  /** A link that signs the person in once, to send over WhatsApp. It is shown only here, and replaces any earlier one. */
  inviteResident: allow('people.manage').input(z.object({ residentId: f.id })).mutation(async ({ ctx, input }) => {
    const { society, me, platform } = ctx
    const { unitId } = await findPerson(ctx, input.residentId)
    return changeFlats(ctx, [unitId], async (tx, roll, flats) => {
      const person = inFlat(roll, input.residentId)
      const { name, phone } = person
      if (!phone) throw refuse(`Add a mobile number for ${name} first.`, `पहले ${name} का मोबाइल नंबर जोड़ें।`)
      const userId = (await openAccounts(tx, ctx, [person])).get(phone)!
      if (userId !== person.userId) await tx.update(residents).set({ userId }).where(eq(residents.id, person.id))
      const hats = await tx.select().from(memberships).where(and(eq(memberships.userId, userId), eq(memberships.status, 'active')))
      const mine = hats.find((h) => h.societyId === society.id && h.role === 'resident')!
      // The link signs in as the person, with every hat they wear. Nobody may make one that opens more than they can open themselves.
      const others = hats.filter((h) => h.id !== mine.id)
      const tooMuch = me.can('staff.manage') ? others.some((h) => h.role === 'hq' || h.orgId !== society.orgId || (me.role !== 'hq' && h.societyId !== society.id)) : others.length > 0 || mine.committee
      if (tooMuch) {
        const [or, orHi] = me.role === 'hq' ? ['', ''] : me.can('staff.manage') ? [', or ask head office to make the link', ', या लिंक मुख्यालय से बनवाएं'] : [', or ask the society admin to make the link', ', या लिंक सोसाइटी एडमिन से बनवाएं']
        throw refuse(`${name}'s sign-in opens more than this flat. Ask them to sign in with their own number${or}.`, `${name} के अकाउंट से इस फ्लैट के अलावा और भी खुलता है। उनसे अपने नंबर से साइन इन करने को कहें${orHi}।`)
      }
      const link = await makeLink(tx, { userId, membershipId: mine.id }, me.userId, platform.now())
      const unit = flats[0]!.label
      await audit(tx, me, 'people.invite', 'resident', person.id, `${me.name} made a joining link for ${name} in ${unit}`)
      return { ...link, name, phone, unit, society: society.name }
    })
  }),

  /**
   * Adds people from a pasted sheet, up to 500 rows. Every row is judged on its own and is either added whole or sent back
   * with the reason. Pasting the same sheet again adds nobody twice.
   */
  importResidents: allow('people.manage')
    .input(z.object({ rows: z.array(z.object({ flat: cell, name: cell, phone: cell, relation: cell })).min(1, say('There are no rows to add.', 'जोड़ने के लिए कोई लाइन नहीं है।')).max(500, say('Add 500 rows at most in one go.', 'एक बार में 500 लाइनों तक जोड़ सकते हैं।')) }))
    .mutation(async ({ ctx, input }) => {
      const { db, society, me } = ctx
      const all = await db.select({ id: units.id, label: units.label }).from(units).where(eq(units.societyId, society.id))
      const findFlat = flatOfRow(all, ctx.t)
      const labels = new Map(all.map((u) => [u.id, u.label]))
      const rows = input.rows.map((typed, i) => ({ row: i + 1, ...typed, person: readRow(typed, findFlat, ctx.t) }))
      const good = rows.flatMap((r) => (typeof r.person === 'string' ? [] : [r.person]))
      const { added, lettings } = good.length
        ? await changeFlats(ctx, good.map((p) => p.unitId), async (tx, roll, flats) => {
            const result = await addPeople(tx, ctx, roll, flats, good)
            const n = result.added.filter((a) => a.ok).length
            if (n) await audit(tx, me, 'people.import', 'society', society.id, `${me.name} added ${plural(n, 'person', 'people')} from a sheet`)
            return result
          })
        : { added: [], lettings: [] }

      const outcome = new Map(good.map((p, i) => [p, added[i]!]))
      const done = rows.map(({ person, ...typed }) => ({ typed, person, result: typeof person === 'string' ? { ok: false as const, reason: person, already: false } : outcome.get(person)! }))
      const joined = done.flatMap((r) => (r.result.ok && typeof r.person !== 'string' ? [{ ...r.typed, ...r.person, id: r.result.id, userId: r.result.userId, already: r.result.already }] : []))
      if (joined.length) {
        const userIds = [...new Set(joined.map((r) => r.userId))]
        tell(ctx, [...new Set(joined.map((r) => r.unitId))], [...userIds, ...accountsOf(lettings)])
        await greet(ctx, userIds, lettings)
      }
      return {
        added: joined.map(({ row, id, name, phone, relation, unitId, already }) => ({ row, id, unitId, unit: labels.get(unitId)!, name, phone, relation, already })),
        /** `already` marks people who were listed before, so nothing needs fixing. */
        rejected: done.flatMap((r) => (r.result.ok ? [] : [{ ...r.typed, reason: typeof r.result.reason === 'string' ? r.result.reason : ctx.t(...r.result.reason), already: r.result.already }])),
      }
    }),

  /** Puts a resident on the managing committee, which sees the society's money and decides on spending. */
  setCommittee: allow('society.settings').input(z.object({ residentId: f.id, on: z.boolean() })).mutation(async ({ ctx, input }) => {
    const { db, society, me } = ctx
    const person = await findPerson(ctx, input.residentId)
    if (!person.userId || person.child) throw refuse(`${person.name} must be an adult with a mobile number to sit on the committee.`, `कमेटी में आने के लिए ज़रूरी है कि ${person.name} बड़े हों और उनका मोबाइल नंबर दर्ज हो।`)
    await db.update(memberships).set({ committee: input.on }).where(and(eq(memberships.userId, person.userId), eq(memberships.societyId, society.id), eq(memberships.role, 'resident')))
    await audit(db, me, 'people.committee', 'resident', person.id, `${me.name} ${input.on ? 'put' : 'took'} ${person.name} (${person.unit}) ${input.on ? 'on' : 'off'} the managing committee`)
    tell(ctx, [], [person.userId])
    return { ok: true }
  }),

  // ── Vehicles ───────────────────────────────────────────────────────
  saveVehicle: allow('people.manage').input(z.object({ ...vehicleInput, slot: f.line(20).optional() })).mutation(({ ctx, input }) => putVehicle(ctx, input)),
  removeVehicle: allow('people.manage').input(z.object({ vehicleId: f.id })).mutation(({ ctx, input }) => dropVehicle(ctx, input.vehicleId)),

  // ── My own flat ────────────────────────────────────────────────────
  /** My flats, with my own household in full. Anyone else linked to a flat shows as a name only. */
  myHome: member.query(async ({ ctx }) => {
    const { db, society, me } = ctx
    const home = new Map(me.lives.map((h) => [h.unitId, h.since]))
    const flats = await db.select(flatColumns).from(units).innerJoin(towers, eq(towers.id, units.towerId)).where(inArray(units.id, me.unitIds)).orderBy(asc(units.label))
    const linked = groupBy(await findPeople(db, society.id, and(inArray(residents.unitId, me.unitIds), eq(residents.status, 'active'))), (p) => p.unitId)
    const cars = groupBy(await db.select(vehicleColumns).from(vehicles).where(inArray(vehicles.unitId, [...home.keys()])).orderBy(asc(vehicles.createdAt), asc(vehicles.id)), (v) => v.unitId)
    return flats.map((u) => {
      const people = linked.get(u.id) ?? []
      const livesHere = home.has(u.id)
      return {
        ...u, livesHere, since: home.get(u.id) ?? null,
        people: people.filter((p) => p.livesHere === livesHere).map((p) => ({ ...shown(p), isMe: p.userId === me.userId, canRemove: p.relation === 'family' && p.userId !== me.userId })),
        others: people.filter((p) => p.livesHere !== livesHere).map((p) => ({ id: p.id, name: p.name, relation: p.relation })),
        vehicles: cars.get(u.id) ?? [],
      }
    })
  }),

  /** Family with a phone can answer the gate from then on. */
  addFamily: allow('gate.approve').input(z.object({ unitId: f.id, name: f.personName, phone: f.optionalPhone, child: z.boolean().default(false), senior: z.boolean().default(false) })).mutation(async ({ ctx, input }) => {
    const { me } = ctx
    if (!me.unitIds.includes(input.unitId)) throw notFound('flat')
    limit(`family:${me.userId}`, 20, 3600, 'That is a lot of people in one hour. Please ask the office to add the rest.', 'एक घंटे में बहुत सारे लोग जुड़ चुके हैं। बाकी को जोड़ने के लिए ऑफिस से कहें।')
    const joined = await changeFlats(ctx, [input.unitId], async (tx, roll, flats) => {
      const { mine, household } = householdOf(ctx, roll)
      if (household.length >= MAX_HOUSEHOLD) throw refuse(`A flat can list ${MAX_HOUSEHOLD} people here. Please ask the office to add more.`, `यहां एक फ्लैट में ${MAX_HOUSEHOLD} लोग जुड़ सकते हैं। और जोड़ने के लिए ऑफिस से कहें।`)
      // A family shares one history at the gate, so everyone in it counts from the day it moved in.
      const one = await addOne(tx, ctx, roll, flats, { ...input, phone: input.phone || null, relation: 'family', livesHere: mine.livesHere, movedInOn: mine.movedInOn ?? istDay(mine.createdAt) })
      await audit(tx, me, 'family.add', 'resident', one.id, `${me.name} added ${input.name} to their family in ${one.unit}`)
      return one
    })
    tell(ctx, [input.unitId], [joined.userId])
    await greet(ctx, [joined.userId], [])
    const byLink = await needsLink(ctx, joined.userId)
    if (byLink) await askOffice(ctx, input.name, { id: input.unitId, label: joined.unit })
    return { id: joined.id, name: input.name, already: joined.already, needsLink: byLink }
  }),
  /** For somebody at home who was added long ago and has never got in. */
  askForLink: allow('gate.approve').input(z.object({ residentId: f.id })).mutation(async ({ ctx, input }) => {
    const person = await findPerson(ctx, input.residentId)
    if (!ctx.me.unitIds.includes(person.unitId)) throw notFound('person')
    const { household } = householdOf(ctx, await rollOf(ctx.db, [person.unitId]))
    if (!household.some((r) => r.id === person.id)) throw notFound('person')
    if (!person.phone) throw refuse(`Add a mobile number for ${person.name} first.`, `पहले ${person.name} का मोबाइल नंबर जोड़ें।`)
    if (!(await needsLink(ctx, person.userId))) throw conflict(`${person.name} can sign in with their own number.`, `${person.name} अपने नंबर से साइन इन कर सकते हैं।`)
    limit(`link-wanted:${person.id}`, 2, 24 * 3600, 'The office has been asked twice today. Please call them.', 'आज ऑफिस से दो बार कहा जा चुका है। कृपया उन्हें फ़ोन करें।')
    await askOffice(ctx, person.name, { id: person.unitId, label: person.unit })
    return { ok: true }
  }),
  removeFamily: allow('gate.approve').input(z.object({ residentId: f.id })).mutation(async ({ ctx, input }) => {
    const { me, platform } = ctx
    const person = await findPerson(ctx, input.residentId)
    if (!me.unitIds.includes(person.unitId)) throw notFound('person')
    const gone = await changeFlats(ctx, [person.unitId], async (tx, roll) => {
      const { mine, household } = householdOf(ctx, roll)
      const them = household.find((r) => r.id === person.id)
      if (!them) throw notFound('person')
      if (them.id === mine.id) throw refuse('You cannot remove yourself. If you are moving out, please tell the office.', 'आप खुद को नहीं हटा सकते। घर छोड़ रहे हैं तो ऑफिस को बताएं।')
      if (them.relation !== 'family') throw refuse(`${them.name} is ${relationWords[them.relation]} here. Only the office can remove them.`, `${them.name} यहां ${relationHi[them.relation]} हैं। उन्हें सिर्फ़ ऑफिस हटा सकता है।`)
      await seeOff(tx, ctx, person.unitId, [them], istDay(platform.now()))
      await audit(tx, me, 'family.remove', 'resident', them.id, `${me.name} removed ${them.name} from their family in ${person.unit}`)
      return them
    })
    tell(ctx, [person.unitId], [gone.userId])
    return { ok: true }
  }),
  /** Whether someone in my family shows in the neighbours' list. */
  setListed: allow('gate.approve').input(z.object({ residentId: f.id, listed: z.boolean() })).mutation(async ({ ctx, input }) => {
    const { db, me } = ctx
    const { unitId } = await findPerson(ctx, input.residentId)
    if (!me.unitIds.includes(unitId)) throw notFound('person')
    const { household } = householdOf(ctx, await rollOf(db, [unitId]))
    if (!household.some((r) => r.id === input.residentId)) throw notFound('person')
    await db.update(residents).set({ inDirectory: input.listed }).where(eq(residents.id, input.residentId))
    touch(ctx, ctx.society.orgId, ctx.society.id, ['people'])
    return { ok: true }
  }),

  saveMyVehicle: allow('gate.approve').input(z.object(vehicleInput)).mutation(({ ctx, input }) => {
    if (!ctx.me.lives.some((h) => h.unitId === input.unitId)) throw notFound('flat')
    return putVehicle(ctx, input)
  }),
  removeMyVehicle: allow('gate.approve').input(z.object({ vehicleId: f.id })).mutation(({ ctx, input }) => dropVehicle(ctx, input.vehicleId, ctx.me.lives.map((h) => h.unitId))),

  /** Neighbours who are happy to be listed. A name and a flat, nothing more. */
  directory: member.input(z.object({ search: z.string().trim().max(60).default('') })).query(async ({ ctx, input }) => {
    // Someone still waiting to be approved is a stranger, and strangers do not get a list of who lives here.
    if (ctx.me.role === 'resident' && !ctx.me.unitIds.length) return { items: [], more: false }
    const q = `%${input.search.replace(/[%_\\]/g, '')}%`
    const items = await ctx.db
      .select({ id: residents.id, name: residents.name, unit: units.label, tower: towers.name })
      .from(residents)
      .innerJoin(units, eq(units.id, residents.unitId))
      .innerJoin(towers, eq(towers.id, units.towerId))
      .where(
        and(
          eq(residents.societyId, ctx.society.id), eq(residents.status, 'active'), eq(residents.inDirectory, true), eq(residents.livesHere, true), eq(residents.child, false),
          input.search ? or(ilike(residents.name, q), flatLike(input.search)) : undefined,
        ),
      )
      .orderBy(asc(towers.sort), asc(towers.name), asc(units.floor), asc(units.place), asc(residents.name))
      .limit(301)
    return { items: items.slice(0, 300), more: items.length > 300 }
  }),
})
