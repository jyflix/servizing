import { alias } from 'drizzle-orm/pg-core'
import { and, asc, count, desc, eq, gt, gte, inArray, isNull, lt, lte, ne, not, or, sql, type SQL } from 'drizzle-orm'
import { z } from 'zod'
import * as f from '@shared/forms'
import { newId } from '@shared/ids'
import { plural, rupees } from '@shared/money'
import type { Role } from '@shared/roles'
import { say, type Pair } from '@shared/say'
import { addDays, dateHi, DAY, daysBetween, endOfDay, fmtClock, fmtDate, fmtTime, istDay, istWeekday, MINUTE, minutesOf, startOfDay } from '@shared/time'
import { audit } from '../core/audit'
import { notify, touch } from '../core/notify'
import { allow, conflict, member, mustBeGrown, notFound, refuse, router, type InSociety } from '../core/trpc'
import { schema, type Db } from '../db/client'

const { amenities, bookings, charges, invoices, residents, units, users } = schema
const decider = alias(users, 'decider')

type Amenity = typeof amenities.$inferSelect
type Booking = typeof bookings.$inferSelect
type Flat = Pick<typeof units.$inferSelect, 'id' | 'label'>
type Slot = Pick<Booking, 'startsAt' | 'endsAt'>
const CALENDAR_MAX = 500
const FOR_GROWN_UPS: Pair = ['A grown-up at home books this.', 'यह घर के बड़े बुक करते हैं।']
const NOT_LIVING_HERE: Pair = ['Bookings are for the people living in the flat. The office can book for you if you need a place.', 'बुकिंग फ्लैट में रहने वालों के लिए है। ज़रूरत हो तो ऑफिस आपके लिए बुक कर सकता है।']

// ── Times ────────────────────────────────────────────────────────────
/** When the place is open, for the opening on one IST day. Closing at or before the opening time means the next morning; 23:59 is how a clock says midnight. */
function openHours(a: Amenity, day: string): { from: number; to: number } {
  const opens = minutesOf(a.opensAt)
  const closes = a.closesAt === '23:59' ? 24 * 60 : minutesOf(a.closesAt)
  const midnight = startOfDay(day).getTime()
  return { from: midnight + opens * MINUTE, to: midnight + closes * MINUTE + (closes > opens ? 0 : DAY) }
}

/** The times that start on one IST day. A slot longer than the opening hours means the whole day goes to one booking. */
function slotsOf(a: Amenity, day: string): Slot[] {
  const slots: Slot[] = []
  // Yesterday's opening matters for a place that stays open past midnight.
  for (const opening of [addDays(day, -1), day]) {
    const { from, to } = openHours(a, opening)
    const length = Math.min(a.slotMinutes * MINUTE, to - from)
    for (let at = from; at + length <= to; at += length) if (istDay(at) === day) slots.push({ startsAt: new Date(at), endsAt: new Date(at + length) })
  }
  return slots
}

const isOpenAt = (a: Amenity, now: Date): boolean =>
  a.status === 'open' &&
  [addDays(istDay(now), -1), istDay(now)].some((day) => {
    const { from, to } = openHours(a, day)
    return from <= now.getTime() && now.getTime() < to
  })

const hours = (a: Pick<Amenity, 'opensAt' | 'closesAt'>, to = 'to'): string => `${fmtClock(minutesOf(a.opensAt))} ${to} ${fmtClock(minutesOf(a.closesAt))}`
const dayName = (at: Date | string): string => fmtDate(at, { weekday: true, year: false })
const dayNameHi = (at: Date | string): string => dateHi(dayName(at))

/** `7:00 am to 8:00 am`, with the second day named when it runs into one. */
const times = (b: Slot, to = 'to'): string => `${fmtTime(b.startsAt)} ${to} ${istDay(b.endsAt.getTime() - 1) === istDay(b.startsAt) ? '' : `${dayName(b.endsAt)}, `}${fmtTime(b.endsAt)}`
/** `Thu, 31 Dec, 7:00 am to 8:00 am` */
const when = (b: Slot): string => `${dayName(b.startsAt)}, ${times(b)}`
const whenHi = (b: Slot): string => dateHi(`${dayName(b.startsAt)}, ${times(b, 'से')}`)

/** The Monday of the week an IST day falls in. */
const mondayOf = (day: string): string => addDays(day, -((istWeekday(startOfDay(day)) + 6) % 7))

// ── Rules ────────────────────────────────────────────────────────────
/** A request keeps its place until the office answers, so nobody is promised what is already gone. If its time comes without an answer it keeps nothing. */
const holdsPlace = (now: Date): SQL => or(eq(bookings.status, 'confirmed'), and(eq(bookings.status, 'pending'), gt(bookings.startsAt, now)))!

async function timesThatWeek(ctx: InSociety, db: Db, amenityId: string, unitId: string, day: string): Promise<number> {
  const from = startOfDay(mondayOf(day))
  const [row] = await db
    .select({ n: count() })
    .from(bookings)
    .where(and(eq(bookings.amenityId, amenityId), eq(bookings.unitId, unitId), holdsPlace(ctx.platform.now()), gte(bookings.startsAt, from), lt(bookings.startsAt, new Date(from.getTime() + 7 * DAY))))
  return row!.n
}

async function isLongOverdue(ctx: InSociety, db: Db, unitId: string): Promise<boolean> {
  const days = ctx.society.settings.holdBookingsAfterDays
  if (days <= 0) return false
  const [bill] = await db
    .select({ id: invoices.id })
    .from(invoices)
    .where(and(eq(invoices.societyId, ctx.society.id), eq(invoices.unitId, unitId), inArray(invoices.status, ['due', 'part_paid']), lt(invoices.dueOn, addDays(istDay(ctx.platform.now()), -days))))
    .limit(1)
  return Boolean(bill)
}

/** How a flat stands for one day: its bookings that week, and why it cannot book, in words. `slots` shows the answer and `book` enforces the same one. */
async function standing(ctx: InSociety, db: Db, a: Amenity, day: string, flat: Flat | null): Promise<{ used: number; problem: Pair | null }> {
  const used = flat ? await timesThatWeek(ctx, db, a.id, flat.id, day) : 0
  const today = istDay(ctx.platform.now())
  if (a.status === 'closed') return { used, problem: [`${a.name} is closed. ${a.closedNote}`.trim(), `${a.name} बंद है। ${a.closedNote}`.trim()] }
  if (day < today) return { used, problem: ['This day has passed. Choose a later one.', 'यह दिन निकल गया। आगे का दिन चुनें।'] }
  if (day > addDays(today, a.advanceDays)) {
    const opens = addDays(day, -a.advanceDays)
    return { used, problem: [`Bookings for ${dayName(day)} open on ${dayName(opens)}.`, `${dayNameHi(day)} की बुकिंग ${dayNameHi(opens)} को खुलेगी।`] }
  }
  if (flat && (await isLongOverdue(ctx, db, flat.id))) {
    const { holdBookingsAfterDays: days } = ctx.society.settings
    return {
      used,
      problem: [
        `Bookings for ${flat.label} are paused because a bill is more than ${plural(days, 'day')} late. Pay it under Bills and they open again as soon as the payment is confirmed. If you need more time, please talk to the office.`,
        `${flat.label} की बुकिंग रुकी हुई है, क्योंकि एक बिल ${days} दिन से ज़्यादा समय से बाकी है। "बिल" में जाकर भुगतान करें, पुष्टि होते ही बुकिंग फिर खुल जाएगी। थोड़ा और समय चाहिए तो ऑफिस से बात करें।`,
      ],
    }
  }
  if (flat && a.weeklyLimit > 0 && used >= a.weeklyLimit) {
    const next = addDays(mondayOf(day), 7)
    return { used, problem: [`${flat.label} has used its ${plural(a.weeklyLimit, 'booking')} here for that week. Cancel one, or choose a day from ${dayName(next)}.`, `${flat.label} उस हफ़्ते यहां ${a.weeklyLimit} बुकिंग कर चुका है। एक रद्द करें, या ${dayNameHi(next)} या उसके बाद का दिन चुनें।`] }
  }
  return { used, problem: null }
}

type Held = Slot & Pick<Booking, 'id' | 'unitId' | 'userId' | 'people' | 'status'> & { by: string; mine: boolean }

/** Who already holds the place between two moments. */
const heldBetween = (db: Db, now: Date, amenityId: string, from: Date, to: Date, mine: SQL = sql`false`): Promise<Held[]> =>
  db
    .select({ id: bookings.id, unitId: bookings.unitId, userId: bookings.userId, startsAt: bookings.startsAt, endsAt: bookings.endsAt, people: bookings.people, status: bookings.status, by: users.name, mine: sql<boolean>`(${mine})` })
    .from(bookings)
    .innerJoin(users, eq(users.id, bookings.userId))
    .where(and(eq(bookings.amenityId, amenityId), holdsPlace(now), lt(bookings.startsAt, to), gt(bookings.endsAt, from)))

/** Shared places count people; private ones count bookings. */
const placesLeft = (a: Amenity, held: Held[]): number => Math.max(0, a.capacity - (a.shared ? held.reduce((n, b) => n + b.people, 0) : held.length))

/** Why one time cannot be booked, or null. A private place goes to a flat once; in a shared one each person books for themselves. */
function slotProblem(a: Amenity, slot: Slot, held: Held[], who: { flat: Flat | null; userId: string; people: number }, now: Date): Pair | null {
  const { flat } = who
  const left = placesLeft(a, held)
  if (slot.startsAt <= now) return ['This time has already started.', 'यह समय शुरू हो चुका है।']
  if (flat && held.some((b) => b.unitId === flat.id && (!a.shared || b.userId === who.userId))) return [`${flat.label} already has this time.`, `यह समय ${flat.label} के पास पहले से है।`]
  if (left === 0) return ['This time is full. Choose another one.', 'यह समय भर गया है। कोई और समय चुनें।']
  if (a.shared && who.people > left) return [`Only ${plural(left, 'place')} left at this time.`, `इस समय बस ${left} जगह बाकी है।`]
  return null
}

// ── Bookings ─────────────────────────────────────────────────────────
const bookingColumns = {
  id: bookings.id, amenityId: amenities.id, amenity: amenities.name, kind: amenities.kind, place: amenities.place, unitId: units.id, unit: units.label, startsAt: bookings.startsAt, endsAt: bookings.endsAt, people: bookings.people, status: bookings.status,
  amountPaise: bookings.amountPaise, note: bookings.note, userId: bookings.userId, bookedBy: users.name, phone: users.phone, deciderId: bookings.decidedBy, decidedBy: decider.name, createdAt: bookings.createdAt,
}
const selectBookings = (db: Db) =>
  db
    .select(bookingColumns)
    .from(bookings)
    .innerJoin(amenities, eq(amenities.id, bookings.amenityId))
    .innerJoin(units, eq(units.id, bookings.unitId))
    .innerJoin(users, eq(users.id, bookings.userId))
    .leftJoin(decider, eq(decider.id, bookings.decidedBy))
type BookingRow = Awaited<ReturnType<typeof selectBookings>>[number]

/** A booking as every screen shows it. A request nobody answered before its time reads as declined, so no family waits on it. */
function show(ctx: InSociety, { userId, deciderId, phone, ...b }: BookingRow) {
  const now = ctx.platform.now()
  const lapsed = b.status === 'pending' && b.startsAt <= now
  // Only the office can both make and decide a booking.
  const byOffice = userId === deciderId
  return {
    ...b,
    status: lapsed ? ('rejected' as const) : b.status,
    note: lapsed ? [b.note, 'The office did not answer in time.'].filter(Boolean).join('\n') : b.note,
    when: when(b),
    byOffice,
    /** The family's number, for the office to call. */
    phone: ctx.me.can('booking.manage') && !byOffice ? phone : null,
    canCancel: !ctx.me.child && (b.status === 'confirmed' || b.status === 'pending') && b.startsAt > now,
  }
}

async function findBooking(ctx: InSociety, id: string, only?: SQL): Promise<BookingRow> {
  const [b] = await selectBookings(ctx.db).where(and(eq(bookings.id, id), eq(bookings.societyId, ctx.society.id), only))
  if (!b) throw notFound('booking')
  return b
}

/** Bookings I made, and those of the flats I live in since I moved in. Never the last household's, never a tenant's for the owner, and never what staff booked for others. */
const isMine = (ctx: InSociety): SQL =>
  ctx.me.role === 'resident' ? or(eq(bookings.userId, ctx.me.userId), ...ctx.me.lives.map((h) => and(eq(bookings.unitId, h.unitId), gte(bookings.createdAt, h.since))))! : sql`false`

/** The flat a booking is for: one the resident lives in, or any flat when the office asks. */
async function flatFor(ctx: InSociety, unitId: string): Promise<Flat> {
  const { db, society, me } = ctx
  if (!me.can('booking.manage')) {
    if (!me.unitIds.includes(unitId)) throw notFound('flat')
    if (!me.lives.some((h) => h.unitId === unitId)) throw refuse(...NOT_LIVING_HERE)
  }
  const [flat] = await db.select({ id: units.id, label: units.label }).from(units).where(and(eq(units.id, unitId), eq(units.societyId, society.id)))
  if (!flat) throw notFound('flat')
  return flat
}

/** Puts a paid booking on the flat's next bill. Call it in the transaction that confirms the booking. */
async function charge(ctx: InSociety, db: Db, b: Pick<BookingRow, 'id' | 'amenity' | 'unitId' | 'amountPaise' | 'startsAt' | 'endsAt'>): Promise<void> {
  if (b.amountPaise === 0) return
  await db.insert(charges).values({ id: newId('chg'), societyId: ctx.society.id, unitId: b.unitId, source: 'booking', sourceId: b.id, label: `${b.amenity}, ${when(b)}`, amountPaise: b.amountPaise, taxable: true, createdBy: ctx.me.userId, createdAt: ctx.platform.now() })
}

/** The office's words go under the family's own note. */
const withLine = (line: string) => sql<string>`concat_ws(${'\n'}::text, nullif(${bookings.note}, ''), ${line}::text)`

/** Cancels the chosen bookings that still hold a place, and drops their charges unless they are already on a bill. Call it in a transaction. */
export async function cancelBookings(ctx: InSociety, db: Db, which: SQL, set: { decidedBy?: string; note?: SQL<string> } = {}): Promise<Booking[]> {
  const gone = await db.update(bookings).set({ ...set, status: 'cancelled' }).where(and(eq(bookings.societyId, ctx.society.id), which, holdsPlace(ctx.platform.now()))).returning()
  if (gone.length) await db.delete(charges).where(and(eq(charges.source, 'booking'), inArray(charges.sourceId, gone.map((b) => b.id)), isNull(charges.invoiceId)))
  return gone
}

/** Fresh places on every open booking screen, and fresh bills for the flat when money moved. */
function tellScreens(ctx: InSociety, unitIds: string[], money: boolean) {
  const { orgId, id } = ctx.society
  touch(ctx, orgId, id, ['amenities'], { roles: ['resident', ...theOffice] })
  if (money) touch(ctx, orgId, id, ['billing'], { unitIds, roles: ['accountant', 'admin'] })
}

/** The part of every booking alert that says where it happened and what to open. */
const about = (ctx: InSociety, bookingId: string) => ({ orgId: ctx.society.orgId, societyId: ctx.society.id, link: `/bookings?id=${bookingId}`, data: { bookingId } })
const theOffice: Role[] = ['helpdesk', 'admin']

/** Tells whoever asked, and the people living in the flat. Where the office has asked for them, whoever did that at their desk. */
async function tellFlat(ctx: InSociety, b: Slot & Pick<Booking, 'id' | 'unitId' | 'userId'>, amenity: string, state: 'confirmed' | 'rejected' | 'cancelled', note = ''): Promise<void> {
  const [family] = await ctx.db.select({ id: residents.id }).from(residents).where(and(eq(residents.unitId, b.unitId), eq(residents.userId, b.userId), eq(residents.status, 'active'))).limit(1)
  await notify(ctx, { ...about(ctx, b.id), to: { [family ? 'residentIds' : 'userIds']: [b.userId], unitIds: [b.unitId], livingThere: true, except: ctx.me.userId }, kind: 'booking', params: { amenity, when: when(b), whenHi: whenHi(b), state, note } })
}

const bookingInput = z.object({ amenityId: f.id, unitId: f.id, startsAt: z.date(), people: z.number().int().min(1, say('At least one person has to come.', 'कम से कम एक व्यक्ति होना चाहिए।')).max(500, say('Five hundred people at most.', 'पांच सौ लोगों तक लिख सकते हैं।')).default(1), note: f.line(200).default('') })

async function makeBooking(ctx: InSociety, input: z.infer<typeof bookingInput>, byOffice: boolean) {
  const { db, society, me, platform } = ctx
  const flat = await flatFor(ctx, input.unitId)
  const id = newId('bkg')
  const day = istDay(input.startsAt)
  await db.transaction(async (tx) => {
    // Everyone booking this place queues on its row, so the last place and the weekly limit are counted one booking at a time.
    const [a] = await tx.select().from(amenities).where(and(eq(amenities.id, input.amenityId), eq(amenities.societyId, society.id))).for('update')
    if (!a) throw notFound('place')
    const slot = slotsOf(a, day).find((s) => s.startsAt.getTime() === input.startsAt.getTime())
    if (!slot) throw refuse(`${a.name} is open from ${hours(a)}. Choose one of the times shown.`, `${a.name} का समय ${hours(a, 'से')} तक है। दिखाए गए समय में से एक चुनें।`)
    const now = platform.now()
    const { problem } = await standing(ctx, tx, a, day, flat)
    if (problem) throw refuse(...problem)
    const taken = slotProblem(a, slot, await heldBetween(tx, now, a.id, slot.startsAt, slot.endsAt), { flat, userId: me.userId, people: input.people }, now)
    if (taken) throw conflict(...taken)
    const status = a.needsApproval && !byOffice ? ('pending' as const) : ('confirmed' as const)
    const booking = { id, unitId: flat.id, ...slot, amountPaise: a.pricePaise }
    await tx.insert(bookings).values({ ...booking, societyId: society.id, amenityId: a.id, userId: me.userId, people: input.people, status, note: input.note, decidedBy: byOffice ? me.userId : null, createdAt: now })
    if (status === 'confirmed') await charge(ctx, tx, { ...booking, amenity: a.name })
  })
  const b = await findBooking(ctx, id)
  tellScreens(ctx, [flat.id], b.status === 'confirmed' && b.amountPaise > 0)
  return b
}

// ── Places ───────────────────────────────────────────────────────────
const amenityInput = z.object({
  id: f.id.optional(),
  name: f.need('a name', 'नाम लिखें।', 60),
  kind: z.enum(amenities.kind.enumValues),
  place: f.line(80).default(''),
  capacity: z.number().int().min(1, say('It has to hold at least one.', 'इसमें कम से कम एक की जगह होनी चाहिए।')).max(2000, say('Two thousand at most.', 'दो हज़ार तक लिख सकते हैं।')),
  shared: z.boolean(),
  slotMinutes: z.number().int().min(15, say('A slot is 15 minutes at least.', 'एक बुकिंग कम से कम 15 मिनट की होती है।')).max(1440, say('A slot is one day at most.', 'एक बुकिंग एक दिन तक की हो सकती है।')),
  opensAt: f.clock,
  closesAt: f.clock,
  pricePaise: z.number().int(say('Enter a whole amount.', 'पूरी रकम लिखें।')).min(0, say('Enter an amount, or zero if it is free.', 'रकम लिखें, या मुफ़्त है तो शून्य लिखें।')).max(1_00_000_00, say('That price is too high.', 'यह कीमत बहुत ज़्यादा है।')),
  /** Zero means no limit. */
  weeklyLimit: z.number().int().min(0).max(50, say('Fifty a week at most. Use zero for no limit.', 'हफ़्ते में पचास तक लिख सकते हैं। सीमा न रखनी हो तो शून्य लिखें।')),
  advanceDays: z.number().int().min(0).max(365, say('One year ahead at most.', 'एक साल आगे तक की बुकिंग खोल सकते हैं।')),
  needsApproval: z.boolean(),
  rules: z.array(f.need('the rule', 'नियम लिखें।', 160)).max(12, say('Twelve rules at most.', 'बारह नियम तक लिख सकते हैं।')).default([]),
  sort: z.number().int().min(0).max(999).default(0),
})

/** What an admin would be asked about later, in words. */
function whatChanged(before: Amenity, after: Omit<z.infer<typeof amenityInput>, 'id'>): string {
  const price = (paise: number) => (paise ? rupees(paise) : 'free')
  const parts = [
    before.name !== after.name && `the name to ${after.name}`,
    before.pricePaise !== after.pricePaise && `the price from ${price(before.pricePaise)} to ${price(after.pricePaise)}`,
    hours(before) !== hours(after) && `the hours to ${hours(after)}`,
    before.slotMinutes !== after.slotMinutes && `the slot from ${before.slotMinutes} to ${after.slotMinutes} minutes`,
    before.capacity !== after.capacity && `the room from ${before.capacity} to ${after.capacity}`,
    before.weeklyLimit !== after.weeklyLimit && `the weekly limit from ${before.weeklyLimit || 'none'} to ${after.weeklyLimit || 'none'}`,
    before.advanceDays !== after.advanceDays && `booking ahead from ${before.advanceDays} to ${plural(after.advanceDays, 'day')}`,
    before.needsApproval !== after.needsApproval && (after.needsApproval ? 'bookings to need approval' : 'bookings to need no approval'),
  ].filter(Boolean)
  return parts.join(', ') || 'its details'
}

export const amenitiesRouter = router({
  /** Every place that can be booked, how free it is now, and my next booking there. */
  list: member.query(async ({ ctx }) => {
    const { db, society, platform } = ctx
    const now = platform.now()
    const places = await db.select().from(amenities).where(eq(amenities.societyId, society.id)).orderBy(asc(amenities.sort), asc(amenities.name))
    const using = await db
      .select({ amenityId: bookings.amenityId, bookings: count(), people: sql`sum(${bookings.people})`.mapWith(Number) })
      .from(bookings)
      .where(and(eq(bookings.societyId, society.id), eq(bookings.status, 'confirmed'), lte(bookings.startsAt, now), gt(bookings.endsAt, now)))
      .groupBy(bookings.amenityId)
    const mine = await selectBookings(db)
      .where(and(eq(bookings.societyId, society.id), isMine(ctx), holdsPlace(now), gt(bookings.startsAt, now)))
      .orderBy(asc(bookings.startsAt))
      .limit(100)
    return places.map((a) => {
      const inUse = using.find((u) => u.amenityId === a.id)
      const next = mine.find((b) => b.amenityId === a.id)
      const openNow = isOpenAt(a, now)
      return {
        ...a,
        hours: hours(a),
        openNow,
        freeNow: openNow ? Math.max(0, a.capacity - ((a.shared ? inUse?.people : inUse?.bookings) ?? 0)) : 0,
        myNext: next ? { id: next.id, startsAt: next.startsAt, endsAt: next.endsAt, when: when(next), status: next.status } : null,
      }
    })
  }),

  /** One day at one place: each time with the places left, whether it is mine, and why it cannot be booked. The office may ask for any flat. */
  slots: member.input(z.object({ amenityId: f.id, day: f.day, unitId: f.id.optional() })).query(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
    const now = platform.now()
    const [a] = await db.select().from(amenities).where(and(eq(amenities.id, input.amenityId), eq(amenities.societyId, society.id)))
    if (!a) throw notFound('place')
    const unitId = input.unitId ?? me.lives[0]?.unitId
    const flat = unitId ? await flatFor(ctx, unitId) : null
    const { used, problem } = await standing(ctx, db, a, input.day, flat)
    // The booking pages know each reason by its English and say it in Hindi themselves (see `reason` in features/community/words.ts).
    const [whyDay] = me.child ? FOR_GROWN_UPS : (problem ?? (me.role === 'resident' && !flat ? NOT_LIVING_HERE : [null]))
    const slots = slotsOf(a, input.day)
    const ofThisFlat = flat ? and(eq(bookings.unitId, flat.id), me.role === 'resident' ? isMine(ctx) : undefined) : undefined
    const held = slots.length ? await heldBetween(db, now, a.id, slots[0]!.startsAt, slots.at(-1)!.endsAt, ofThisFlat) : []
    return {
      amenity: { id: a.id, name: a.name, kind: a.kind, place: a.place, hours: hours(a), shared: a.shared, capacity: a.capacity, pricePaise: a.pricePaise, needsApproval: a.needsApproval, rules: a.rules, status: a.status, closedNote: a.closedNote },
      day: input.day,
      flat: flat && { id: flat.id, label: flat.label },
      /** Zero means there is no weekly limit. */
      weeklyLimit: a.weeklyLimit,
      usedThisWeek: used,
      lastDay: addDays(istDay(now), a.advanceDays),
      why: whyDay,
      slots: slots.map((slot) => {
        const here = held.filter((b) => b.startsAt < slot.endsAt && b.endsAt > slot.startsAt)
        const why = (slot.startsAt > now && whyDay) || (slotProblem(a, slot, here, { flat, userId: me.userId, people: 1 }, now)?.[0] ?? null)
        const ours = here.filter((b) => b.mine)
        const mine = ours.find((b) => b.userId === me.userId) ?? ours[0]
        return { ...slot, label: times(slot), left: placesLeft(a, here), open: why === null, why, mine: mine ? { id: mine.id, status: mine.status, people: mine.people, by: mine.by } : null }
      }),
    }
  }),

  book: allow('booking.own').input(bookingInput).mutation(async ({ ctx, input }) => {
    mustBeGrown(ctx.me)
    const b = await makeBooking(ctx, input, false)
    if (b.status === 'pending') await notify(ctx, { ...about(ctx, b.id), to: { roles: theOffice }, kind: 'booking_asked', params: { unit: b.unit, amenity: b.amenity, when: when(b), whenHi: whenHi(b) } })
    return show(ctx, b)
  }),

  /** Up to the start, free. A family cancels its own; the office can cancel any, and has to say why. */
  cancel: allow('booking.own', 'booking.manage').input(z.object({ bookingId: f.id, reason: f.line(160).default('') })).mutation(async ({ ctx, input }) => {
    const { db, me, platform } = ctx
    const office = me.can('booking.manage')
    mustBeGrown(me)
    const b = await findBooking(ctx, input.bookingId, office ? undefined : isMine(ctx))
    if (b.status === 'cancelled') throw conflict('This booking is already cancelled.', 'यह बुकिंग पहले ही रद्द हो चुकी है।')
    if (b.status === 'rejected') throw conflict('The office declined this request, so there is nothing to cancel.', 'ऑफिस ने यह बुकिंग मंज़ूर नहीं की थी, इसलिए रद्द करने को कुछ नहीं है।')
    if (b.startsAt <= platform.now()) throw refuse('This booking has already started, so it can no longer be cancelled.', 'यह बुकिंग शुरू हो चुकी है, इसलिए अब रद्द नहीं हो सकती।')
    if (office && !input.reason) throw refuse('Say why, so the family knows.', 'कारण लिखें, ताकि परिवार को पता चले।')
    const onBill = await db.transaction(async (tx): Promise<string | null> => {
      const [gone] = await cancelBookings(ctx, tx, eq(bookings.id, b.id), office ? { decidedBy: me.userId, note: withLine(`Cancelled by the office: ${input.reason}`) } : {})
      if (!gone) throw conflict('Someone has just changed this booking.', 'किसी ने अभी इस बुकिंग में कुछ बदला है।')
      const [billed] = await tx.select({ number: invoices.number }).from(charges).innerJoin(invoices, eq(invoices.id, charges.invoiceId)).where(and(eq(charges.source, 'booking'), eq(charges.sourceId, b.id)))
      return billed?.number ?? null
    })
    const billNote = onBill ? `. The ${rupees(b.amountPaise)} is already on bill ${onBill}` : ''
    if (office || b.amountPaise) await audit(db, me, 'booking.cancel', 'booking', b.id, `${me.name} cancelled ${b.unit}'s booking of ${b.amenity} on ${when(b)}${input.reason ? `: ${input.reason}` : ''}${billNote}`)
    if (office) await tellFlat(ctx, b, b.amenity, 'cancelled', input.reason)
    // Someone in the office said yes to this one and may already be getting the place ready.
    else if (b.deciderId) await notify(ctx, { ...about(ctx, b.id), to: { roles: theOffice }, kind: 'booking', params: { amenity: `${b.unit}, ${b.amenity}`, when: when(b), whenHi: whenHi(b), state: 'cancelled', note: '' } })
    tellScreens(ctx, [b.unitId], b.amountPaise > 0)
    // `onBill` names the bill when it was too late to take the charge off.
    return { ok: true, onBill }
  }),

  mine: member.query(async ({ ctx }) => {
    if (!ctx.me.unitIds.length) return { upcoming: [], past: [], more: false }
    const now = ctx.platform.now()
    const ours = and(eq(bookings.societyId, ctx.society.id), isMine(ctx))
    const ahead = and(holdsPlace(now), gt(bookings.endsAt, now))!
    const upcoming = await selectBookings(ctx.db).where(and(ours, ahead)).orderBy(asc(bookings.startsAt)).limit(200)
    const past = await selectBookings(ctx.db).where(and(ours, not(ahead))).orderBy(desc(bookings.startsAt)).limit(31)
    return { upcoming: upcoming.map((b) => show(ctx, b)), past: past.slice(0, 30).map((b) => show(ctx, b)), more: past.length > 30 }
  }),

  // ── The office ─────────────────────────────────────────────────────
  /** Bookings day by day, and every request still waiting for an answer whatever its date. */
  calendar: allow('booking.manage')
    .input(z.object({ from: f.day.optional(), to: f.day.optional(), amenityId: f.id.optional(), cancelled: z.boolean().default(false) }))
    .query(async ({ ctx, input }) => {
      const { db, society, platform } = ctx
      const now = platform.now()
      const from = input.from ?? istDay(now)
      const to = input.to ?? addDays(from, 6)
      if (to < from) throw refuse('The last day has to come after the first.', 'आखिरी दिन पहले दिन के बाद का होना चाहिए।')
      if (daysBetween(from, to) > 31) throw refuse('Choose a month at most.', 'एक महीने तक ही चुन सकते हैं।')
      const here = and(eq(bookings.societyId, society.id), input.amenityId ? eq(bookings.amenityId, input.amenityId) : undefined)
      const found = await selectBookings(db)
        .where(and(here, input.cancelled ? undefined : holdsPlace(now), lt(bookings.startsAt, endOfDay(to)), gt(bookings.endsAt, startOfDay(from))))
        .orderBy(asc(bookings.startsAt), asc(amenities.sort), asc(units.label))
        .limit(CALENDAR_MAX + 1)
      const waiting = await selectBookings(db).where(and(here, eq(bookings.status, 'pending'), gt(bookings.startsAt, now))).orderBy(asc(bookings.startsAt)).limit(200)
      return { from, to, bookings: found.slice(0, CALENDAR_MAX).map((b) => show(ctx, b)), more: found.length > CALENDAR_MAX, waiting: waiting.map((b) => show(ctx, b)) }
    }),

  /** One booking, for a message that points at it. */
  booking: allow('booking.manage').input(z.object({ bookingId: f.id })).query(async ({ ctx, input }) => show(ctx, await findBooking(ctx, input.bookingId))),

  decide: allow('booking.manage').input(z.object({ bookingId: f.id, answer: z.enum(['confirm', 'reject']), reason: f.line(160).default('') })).mutation(async ({ ctx, input }) => {
    const { db, me, platform } = ctx
    const yes = input.answer === 'confirm'
    const b = await findBooking(ctx, input.bookingId)
    if (!yes && !input.reason) throw refuse('Say why, so the family can plan around it.', 'कारण लिखें, ताकि परिवार योजना बना सके।')
    if (b.status === 'pending' && b.startsAt <= platform.now()) throw refuse('This time has already passed, so there is nothing left to decide.', 'यह समय निकल चुका है, इसलिए अब जवाब देने को कुछ नहीं है।')
    await db.transaction(async (tx) => {
      const [done] = await tx
        .update(bookings)
        .set({ status: yes ? 'confirmed' : 'rejected', decidedBy: me.userId, ...(yes ? {} : { note: withLine(`Declined: ${input.reason}`) }) })
        .where(and(eq(bookings.id, b.id), eq(bookings.status, 'pending')))
        .returning({ id: bookings.id })
      if (!done) throw conflict('This request has already been dealt with.', 'इसका जवाब पहले ही दिया जा चुका है।')
      if (yes) await charge(ctx, tx, b)
    })
    await audit(db, me, yes ? 'booking.confirm' : 'booking.reject', 'booking', b.id, `${me.name} ${yes ? 'confirmed' : 'declined'} ${b.unit}'s booking of ${b.amenity} on ${when(b)}${yes ? '' : `: ${input.reason}`}`)
    await tellFlat(ctx, b, b.amenity, yes ? 'confirmed' : 'rejected', input.reason)
    tellScreens(ctx, [b.unitId], yes && b.amountPaise > 0)
    return show(ctx, await findBooking(ctx, b.id))
  }),

  /** For a family that phoned or walked in. The same limits apply as in the app, but it is confirmed at once. */
  bookFor: allow('booking.manage').input(bookingInput).mutation(async ({ ctx, input }) => {
    const b = await makeBooking(ctx, input, true)
    await audit(ctx.db, ctx.me, 'booking.for', 'booking', b.id, `${ctx.me.name} booked ${b.amenity} for ${b.unit} on ${when(b)}`)
    await tellFlat(ctx, b, b.amenity, 'confirmed')
    return show(ctx, b)
  }),

  save: allow('amenity.manage').input(amenityInput).mutation(async ({ ctx, input }) => {
    const { db, society, me } = ctx
    const { id, ...set } = input
    const [twin] = await db.select({ id: amenities.id }).from(amenities).where(and(eq(amenities.societyId, society.id), eq(sql`lower(${amenities.name})`, set.name.toLowerCase()), id ? ne(amenities.id, id) : undefined))
    if (twin) throw refuse(`There is already a place called ${set.name}. Give this one another name.`, `${set.name} नाम की जगह पहले से है। इसे कोई और नाम दें।`)
    const savedId = id ?? newId('amn')
    if (id) {
      const [before] = await db.select().from(amenities).where(and(eq(amenities.id, id), eq(amenities.societyId, society.id)))
      if (!before) throw notFound('place')
      await db.update(amenities).set(set).where(eq(amenities.id, before.id))
      await audit(db, me, 'amenity.change', 'amenity', id, `${me.name} changed ${before.name}: ${whatChanged(before, set)}`, { before, after: set })
    } else {
      await db.insert(amenities).values({ id: savedId, societyId: society.id, ...set })
      await audit(db, me, 'amenity.add', 'amenity', savedId, `${me.name} added ${set.name}, open ${hours(set)}`, set)
    }
    touch(ctx, society.orgId, society.id, ['amenities'])
    return { id: savedId }
  }),

  /** Closing needs a reason people can read. Bookings still ahead are left alone unless asked, because a short repair may be over in time. */
  setStatus: allow('amenity.manage')
    .input(z.object({ amenityId: f.id, status: z.enum(['open', 'closed']), note: f.line(160).default(''), cancelBookings: z.boolean().default(false) }))
    .mutation(async ({ ctx, input }) => {
      const { db, society, me, platform } = ctx
      const closing = input.status === 'closed'
      if (closing && !input.note) throw refuse('Say why it is closed and until when, so people can plan.', 'लिखें कि यह क्यों और कब तक बंद है, ताकि लोग योजना बना सकें।')
      const { a, gone, onBills, upcoming } = await db.transaction(async (tx) => {
        const [a] = await tx.update(amenities).set({ status: input.status, closedNote: closing ? input.note : '' }).where(and(eq(amenities.id, input.amenityId), eq(amenities.societyId, society.id))).returning()
        if (!a) throw notFound('place')
        const ahead = and(eq(bookings.amenityId, a.id), gt(bookings.startsAt, platform.now()))!
        const gone = closing && input.cancelBookings ? await cancelBookings(ctx, tx, ahead, { decidedBy: me.userId, note: withLine(`Cancelled by the office: ${input.note}`) }) : []
        const [left] = await tx.select({ n: count() }).from(bookings).where(and(ahead, holdsPlace(platform.now())))
        const onBills = await tx
          .select({ unit: units.label, number: invoices.number, amountPaise: charges.amountPaise })
          .from(charges)
          .innerJoin(invoices, eq(invoices.id, charges.invoiceId))
          .innerJoin(units, eq(units.id, charges.unitId))
          .where(and(eq(charges.source, 'booking'), inArray(charges.sourceId, gone.map((b) => b.id))))
          .orderBy(asc(invoices.number))
        return { a, gone, onBills, upcoming: left!.n }
      })
      const billed = onBills.map((b) => `. The ${rupees(b.amountPaise)} for ${b.unit} is already on bill ${b.number}`).join('')
      await audit(db, me, 'amenity.status', 'amenity', a.id, closing ? `${me.name} closed ${a.name}: ${input.note}${gone.length ? `. ${plural(gone.length, 'booking')} cancelled` : ''}${billed}` : `${me.name} opened ${a.name} again`)
      for (const b of gone) await tellFlat(ctx, b, a.name, 'cancelled', input.note)
      touch(ctx, society.orgId, society.id, ['amenities'])
      if (gone.some((b) => b.amountPaise)) touch(ctx, society.orgId, society.id, ['billing'], { unitIds: gone.map((b) => b.unitId), roles: ['accountant', 'admin'] })
      // `upcoming` is how many bookings still stand, so the office knows there are people to tell. `onBills` names the bills that already
      // had the money for a cancelled one: Accounts has to cancel those and make them again.
      return { ok: true, upcoming, cancelled: gone.length, onBills }
    }),
})
