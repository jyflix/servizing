import { and, asc, desc, eq, gte, ilike, inArray, like, lte, ne, notInArray, or, sql, type SQL } from 'drizzle-orm'
import { z } from 'zod'
import { plainLabel } from '@shared/flats'
import * as f from '@shared/forms'
import { newId } from '@shared/ids'
import { PERMISSIONS } from '@shared/roles'
import { say, type Pair } from '@shared/say'
import { addDays, fmtDate, HOUR, istDay, istMonth } from '@shared/time'
import { HELPER_KINDS, helperLabels, type HelperKind } from '@shared/visits'
import { audit } from '../core/audit'
import { limit } from '../core/limit'
import { notify, touch } from '../core/notify'
import { allow, conflict, forbid, member, notFound, refuse, router, type InSociety } from '../core/trpc'
import { schema, type Db } from '../db/client'
import { lockSociety } from './billing.books'
import { freshGateCode } from './gate'

const { helpers, helperUnits, helperLogs, units } = schema
type Helper = typeof helpers.$inferSelect

/** With fewer ratings than this, an average says more about one flat than about the helper. */
const MIN_RATINGS = 5
/** Nurses and nannies work through the night. A cook who came last evening has gone home, even if nobody noted it. */
const stayHours = (kind: HelperKind) => (kind === 'nurse' || kind === 'nanny' ? 16 : 8)
const PAGE = 200

/** Each helper's latest entry since yesterday. */
const latestLogs = (db: Db, now: Date, which: SQL) =>
  db
    .selectDistinctOn([helperLogs.helperId], { id: helperLogs.id, helperId: helperLogs.helperId, kind: helpers.kind, day: helperLogs.day, inAt: helperLogs.inAt, outAt: helperLogs.outAt, gate: helperLogs.gate })
    .from(helperLogs)
    .innerJoin(helpers, eq(helpers.id, helperLogs.helperId))
    .where(and(which, gte(helperLogs.day, addDays(istDay(now), -1))))
    .orderBy(helperLogs.helperId, desc(helperLogs.inAt))
type LatestLog = Awaited<ReturnType<typeof latestLogs>>[number]

/**
 * Where a helper is today. Exits are often forgotten, so an entry without one means "inside" for the rest of that day,
 * or for as long as such a helper usually stays. After that they can be checked in afresh.
 */
function whereabouts(log: LatestLog | undefined, now: Date) {
  const today = istDay(now)
  if (log && !log.outAt && (log.day === today || now.getTime() - log.inAt.getTime() < stayHours(log.kind) * HOUR)) return { state: 'inside' as const, inAt: log.inAt, outAt: null }
  if (log?.outAt && istDay(log.outAt) === today) return { state: 'left' as const, inAt: log.inAt, outAt: log.outAt }
  return { state: 'not_come' as const, inAt: null, outAt: null }
}

async function whereaboutsOf(db: Db, helperIds: string[], now: Date) {
  const logs = new Map((await latestLogs(db, now, inArray(helperLogs.helperId, helperIds))).map((l) => [l.helperId, l]))
  return (helperId: string) => whereabouts(logs.get(helperId), now)
}

async function flatsOf(db: Db, helperIds: string[]) {
  const links = await db
    .select({ helperId: helperUnits.helperId, unitId: units.id, unit: units.label, usualAt: helperUnits.usualAt })
    .from(helperUnits)
    .innerJoin(units, eq(units.id, helperUnits.unitId))
    .where(and(inArray(helperUnits.helperId, helperIds), eq(helperUnits.active, true)))
    .orderBy(asc(units.label))
  return (helperId: string) => links.filter((l) => l.helperId === helperId).map(({ unitId, unit, usualAt }) => ({ unitId, unit, usualAt }))
}

async function ratingsOf(db: Db, helperIds: string[]) {
  const found = await db
    .select({ helperId: helperUnits.helperId, count: sql<number>`count(${helperUnits.rating})::int`, average: sql<number>`round(avg(${helperUnits.rating}), 1)::float8` })
    .from(helperUnits)
    .where(inArray(helperUnits.helperId, helperIds))
    .groupBy(helperUnits.helperId)
  const byId = new Map(found.map((r) => [r.helperId, { count: r.count, average: r.count >= MIN_RATINGS ? r.average : null }]))
  return (helperId: string) => byId.get(helperId) ?? { count: 0, average: null }
}

/** The days each helper came in a month, with every entry and exit. An exit nobody recorded is null. */
async function daysOf(db: Db, helperIds: string[], month: string) {
  const logs = await db
    .select({ helperId: helperLogs.helperId, day: helperLogs.day, inAt: helperLogs.inAt, outAt: helperLogs.outAt })
    .from(helperLogs)
    .where(and(inArray(helperLogs.helperId, helperIds), gte(helperLogs.day, `${month}-01`), lte(helperLogs.day, `${month}-31`)))
    .orderBy(asc(helperLogs.inAt))
  return (helperId: string) => {
    const days: { day: string; times: { inAt: Date; outAt: Date | null }[] }[] = []
    for (const { day, inAt, outAt } of logs.filter((l) => l.helperId === helperId)) {
      const last = days.at(-1)
      if (last?.day === day) last.times.push({ inAt, outAt })
      else days.push({ day, times: [{ inAt, outAt }] })
    }
    return days
  }
}

/** Who works in these flats, and where they are today. */
export async function helpersIn(db: Db, unitIds: string[], now: Date) {
  const links = await db
    .select({
      linkId: helperUnits.id, unitId: units.id, unit: units.label, usualAt: helperUnits.usualAt, stars: helperUnits.rating, review: helperUnits.review,
      helperId: helpers.id, name: helpers.name, kind: helpers.kind, phone: helpers.phone, photoId: helpers.photoId, verifiedOn: helpers.verifiedOn, status: helpers.status,
    })
    .from(helperUnits)
    .innerJoin(helpers, eq(helpers.id, helperUnits.helperId))
    .innerJoin(units, eq(units.id, helperUnits.unitId))
    .where(and(inArray(helperUnits.unitId, unitIds), eq(helperUnits.active, true)))
    .orderBy(asc(units.label), asc(helpers.name))
  const today = await whereaboutsOf(db, links.map((l) => l.helperId), now)
  return links.map((l) => ({ ...l, ...today(l.helperId) }))
}

/**
 * What to look for in a phone column, or null when the text is no phone number. People who are shown masked numbers
 * must type all ten digits: with part of a number they could work out the hidden ones a digit at a time.
 */
export function phonePattern(text: string, seesPhones: boolean): string | null {
  if (/[a-z]/i.test(text)) return null
  const digits = text.replace(/\D/g, '').replace(/^(?:91|0)(?=\d{10}$)/, '')
  if (digits.length === 10) return digits
  return seesPhones && digits.length >= 4 ? `%${digits}%` : null
}

/** Flats whose label contains what was typed. Matches nothing when nothing useful was. */
export function flatLike(text: string): SQL {
  const plain = plainLabel(text)
  return plain ? sql`regexp_replace(upper(${units.label}), '[^A-Z0-9]', '', 'g') like ${`%${plain}%`}` : sql`false`
}

export const sameName = (a: string, b: string): boolean => a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase()

const code = z.string().regex(/^\d{6}$/, say('Codes have six digits.', 'कोड में छह अंक होते हैं।'))
const STARS = say('Pick one to five stars.', 'एक से पांच स्टार चुनें।')
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, say('Pick a month.', 'महीना चुनें।'))
/** A scanned or typed code, or a tap on someone in the list. */
const who = { helperId: f.id.optional(), code: code.optional() }

/** Give it a transaction and the helper stays locked until it ends, so two guards scanning one card make one entry. */
async function findHelper(ctx: InSociety, by: { helperId?: string; code?: string }, tx?: Db): Promise<Helper> {
  if (!by.helperId && !by.code) throw refuse('Scan the card, or pick someone from the list.', 'कार्ड स्कैन करें, या सूची से किसी को चुनें।')
  const query = (tx ?? ctx.db).select().from(helpers).where(and(eq(helpers.societyId, ctx.society.id), by.helperId ? eq(helpers.id, by.helperId) : eq(helpers.code, by.code!)))
  const [found] = await (tx ? query.for('no key update') : query)
  if (!found) throw by.helperId ? notFound('helper') : refuse('No helper has this code. Check the digits on the card.', 'यह कोड किसी सहायक का नहीं है। कार्ड पर लिखे अंक फिर से देखें।')
  return found
}

const notAllowedIn = (h: Helper): Pair => [`${h.name} is not allowed in: ${h.blockedReason || 'blocked by the office'}`, `${h.name} को अंदर आने की अनुमति नहीं है: ${h.blockedReason || 'ऑफिस ने रोका है'}`]

/** The gate belongs to whoever lives in the flat, and so do its helpers. */
const myFlats = (ctx: InSociety) => ctx.me.lives.map((h) => h.unitId)

/** Fresh data for the gate and for every flat the helper works in. */
async function tell(ctx: InSociety, helperId: string, alsoUnits: string[] = []) {
  const flats = (await flatsOf(ctx.db, [helperId]))(helperId)
  touch(ctx, ctx.society.orgId, ctx.society.id, ['helpers', 'people'], { roles: PERMISSIONS['helper.manage'], unitIds: [...flats.map((u) => u.unitId), ...alsoUnits], livingThere: true })
}

/** A flat that takes a helper back after letting them go starts with a clean rating. */
async function linkFlats(db: Db, helperId: string, unitIds: string[], now: Date, usualAt?: string) {
  if (!unitIds.length) return
  await db
    .insert(helperUnits)
    .values([...new Set(unitIds)].map((unitId) => ({ id: newId('hun'), helperId, unitId, usualAt: usualAt ?? '', createdAt: now })))
    .onConflictDoUpdate({
      target: [helperUnits.helperId, helperUnits.unitId],
      set: {
        active: true,
        ...(usualAt === undefined ? {} : { usualAt }),
        rating: sql`case when ${helperUnits.active} then ${helperUnits.rating} end`,
        review: sql`case when ${helperUnits.active} then ${helperUnits.review} else '' end`,
        createdAt: sql`case when ${helperUnits.active} then ${helperUnits.createdAt} else excluded.created_at end`,
      },
    })
}

export const helpersRouter = router({
  // ── The gate and the office ────────────────────────────────────────
  list: allow('helper.manage')
    .input(z.object({ search: z.string().trim().max(60).default(''), kind: z.enum(HELPER_KINDS).optional(), status: z.enum(['active', 'blocked']).optional() }))
    .query(async ({ ctx, input }) => {
      const { db, society, me, platform } = ctx
      const office = me.can('people.manage')
      const q = `%${input.search.replace(/[%_\\]/g, '')}%`
      const phone = phonePattern(input.search, office)
      const inFlat = db
        .select({ id: helperUnits.helperId })
        .from(helperUnits)
        .innerJoin(units, eq(units.id, helperUnits.unitId))
        .where(and(eq(units.societyId, society.id), eq(helperUnits.active, true), flatLike(input.search)))
      const found = await db
        .select()
        .from(helpers)
        .where(
          and(
            eq(helpers.societyId, society.id),
            input.kind ? eq(helpers.kind, input.kind) : undefined,
            input.status ? eq(helpers.status, input.status) : undefined,
            input.search ? or(ilike(helpers.name, q), eq(helpers.code, input.search), phone ? like(helpers.phone, phone) : undefined, inArray(helpers.id, inFlat)) : undefined,
          ),
        )
        .orderBy(asc(helpers.name), asc(helpers.id))
        .limit(PAGE + 1)
      const items = found.slice(0, PAGE)
      const ids = items.map((h) => h.id)
      const today = await whereaboutsOf(db, ids, platform.now())
      const flats = await flatsOf(db, ids)
      const rating = await ratingsOf(db, ids)
      return {
        items: items.map((h) => ({
          id: h.id, name: h.name, kind: h.kind, code: h.code, photoId: h.photoId, verifiedOn: h.verifiedOn, status: h.status, blockedReason: h.blockedReason, createdAt: h.createdAt,
          phone: office ? h.phone : f.maskPhone(h.phone), idLast4: office ? h.idLast4 : '', flats: flats(h.id), rating: rating(h.id), ...today(h.id),
        })),
        more: found.length > PAGE,
      }
    }),

  /** Registers someone and gives them a code, or changes their details. Anything left out stays as it is. */
  save: allow('helper.manage')
    .input(
      z.object({
        id: f.id.optional(), name: f.personName, kind: z.enum(HELPER_KINDS), phone: f.optionalPhone, photoId: f.id.nullable().optional(),
        idLast4: z.union([z.literal(''), z.string().regex(/^\d{4}$/, say('Enter the last four digits of the ID.', 'पहचान पत्र के आखिरी चार अंक लिखें।'))]).optional(),
        verifiedOn: f.day.nullable().optional(),
        /** Every flat they work in. Flats left off the list are unlinked. */
        unitIds: z.array(f.id).max(40, say('Forty flats at most.', 'चालीस फ्लैट तक चुन सकते हैं।')).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { society, me, platform } = ctx
      const now = platform.now()
      const { id, unitIds, ...details } = input
      const { saved, flatsBefore } = await ctx.db.transaction(async (tx) => {
        // One at a time, so that a double tap does not make two cards.
        await lockSociety(tx, society.id)
        const before = id ? await findHelper(ctx, { helperId: id }, tx) : null
        const checked = details.verifiedOn !== undefined && details.verifiedOn !== (before?.verifiedOn ?? null)
        if (checked && !me.can('people.manage')) throw forbid('Only the office can record a police check.', 'पुलिस जांच सिर्फ़ ऑफिस दर्ज कर सकता है।')
        if (details.verifiedOn && details.verifiedOn > istDay(now)) throw refuse('The police check cannot have a date that has not come yet.', 'पुलिस जांच की तारीख आगे की नहीं हो सकती।')

        if (details.phone && details.phone !== before?.phone) {
          const sharing = await tx.select().from(helpers).where(and(eq(helpers.societyId, society.id), eq(helpers.phone, details.phone), ne(helpers.id, id ?? '')))
          // A new card must not be a way around a block. Two people may otherwise share one phone.
          const blocked = sharing.find((h) => h.status === 'blocked')
          if (blocked) {
            const [en, hi] = notAllowedIn(blocked)
            throw refuse(`This number belongs to someone who is blocked. ${en}`, `यह नंबर ऐसे व्यक्ति का है जिन्हें रोका गया है। ${hi}`)
          }
          const twin = sharing.find((h) => sameName(h.name, details.name))
          if (twin) throw conflict(`${twin.name} is already registered. The code is ${twin.code}.`, `${twin.name} पहले से दर्ज हैं। उनका कोड ${twin.code} है।`)
        }

        const flatsBefore = before ? (await flatsOf(tx, [before.id]))(before.id).map((u) => u.unitId) : []
        const [helper] = before
          ? await tx.update(helpers).set(details).where(eq(helpers.id, before.id)).returning()
          : await tx.insert(helpers).values({ ...details, id: newId('hlp'), societyId: society.id, code: await freshGateCode(tx, society.id, now), createdAt: now }).returning()
        const saved = helper!
        if (unitIds) {
          const known = await tx.select({ id: units.id }).from(units).where(and(eq(units.societyId, society.id), inArray(units.id, unitIds)))
          if (known.length !== new Set(unitIds).size) throw notFound('flat')
          await tx.update(helperUnits).set({ active: false }).where(and(eq(helperUnits.helperId, saved.id), notInArray(helperUnits.unitId, unitIds)))
          await linkFlats(tx, saved.id, unitIds, now)
        }
        const what = before ? `${me.name} changed ${saved.name}'s details` : `${me.name} registered ${saved.name}, ${helperLabels[saved.kind].toLowerCase()}`
        await audit(tx, me, 'helper.save', 'helper', saved.id, checked && saved.verifiedOn ? `${what}, with a police check dated ${fmtDate(saved.verifiedOn, { year: true })}` : what)
        return { saved, flatsBefore }
      })
      await tell(ctx, saved.id, flatsBefore)
      return { id: saved.id, name: saved.name, code: saved.code }
    }),

  block: allow('helper.manage').input(z.object({ helperId: f.id, reason: f.need('the reason', 'कारण लिखें।', 160) })).mutation(async ({ ctx, input }) => {
    const helper = await findHelper(ctx, { helperId: input.helperId })
    await ctx.db.update(helpers).set({ status: 'blocked', blockedReason: input.reason }).where(eq(helpers.id, helper.id))
    await audit(ctx.db, ctx.me, 'helper.block', 'helper', helper.id, `${ctx.me.name} stopped ${helper.name} from coming in: ${input.reason}`)
    await tell(ctx, helper.id)
    return { ok: true }
  }),
  /** The gate can stop someone at once. Letting them back is for the office to decide. */
  unblock: allow('helper.manage').input(z.object({ helperId: f.id })).mutation(async ({ ctx, input }) => {
    if (!ctx.me.can('people.manage')) throw forbid('Only the office can let someone back in. Please speak to the helpdesk.', 'किसी को फिर से आने देना है या नहीं, यह ऑफिस तय करता है। हेल्पडेस्क से बात करें।')
    const helper = await findHelper(ctx, { helperId: input.helperId })
    if (helper.status === 'active') return { ok: true }
    await ctx.db.update(helpers).set({ status: 'active', blockedReason: '' }).where(eq(helpers.id, helper.id))
    await audit(ctx.db, ctx.me, 'helper.unblock', 'helper', helper.id, `${ctx.me.name} let ${helper.name} come in again. They had been stopped for: ${helper.blockedReason}`)
    await tell(ctx, helper.id)
    return { ok: true }
  }),

  /** One tap or one scan. Doing it again while they are inside changes nothing and tells nobody twice. */
  checkIn: allow('helper.manage').input(z.object({ ...who, gate: f.line(40).default('Main gate') })).mutation(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
    const now = platform.now()
    const { helper, inAt, already } = await db.transaction(async (tx) => {
      const helper = await findHelper(ctx, input, tx)
      if (helper.status === 'blocked') throw refuse(...notAllowedIn(helper))
      const today = (await whereaboutsOf(tx, [helper.id], now))(helper.id)
      if (today.state === 'inside') return { helper, inAt: today.inAt, already: true }
      await tx.insert(helperLogs).values({ id: newId('hlg'), societyId: society.id, helperId: helper.id, day: istDay(now), inAt: now, gate: input.gate, guardId: me.userId })
      return { helper, inAt: now, already: false }
    })
    const flats = (await flatsOf(db, [helper.id]))(helper.id)
    if (!already) {
      const unitIds = flats.map((u) => u.unitId)
      await notify(ctx, {
        orgId: society.orgId, societyId: society.id, to: { unitIds, livingThere: true }, kind: 'helper_in', params: { name: helper.name, kind: helper.kind },
        link: '/resident/helpers', topic: 'helpers', ttlSeconds: 3600, tag: `helper-${helper.id}`,
      })
      touch(ctx, society.orgId, society.id, ['helpers'], { roles: PERMISSIONS['helper.manage'], unitIds, livingThere: true })
    }
    return { id: helper.id, name: helper.name, kind: helper.kind, photoId: helper.photoId, verifiedOn: helper.verifiedOn, inAt, already, flats: flats.map((u) => u.unit) }
  }),
  checkOut: allow('helper.manage').input(z.object(who)).mutation(async ({ ctx, input }) => {
    const { db, platform } = ctx
    const now = platform.now()
    const done = await db.transaction(async (tx) => {
      const helper = await findHelper(ctx, input, tx)
      const [log] = await latestLogs(tx, now, eq(helperLogs.helperId, helper.id))
      if (log && !log.outAt) {
        await tx.update(helperLogs).set({ outAt: now }).where(eq(helperLogs.id, log.id))
        return { helper, inAt: log.inAt, outAt: now, already: false }
      }
      const today = whereabouts(log, now)
      if (today.state !== 'left') throw refuse(`${helper.name} has not come in today.`, `आज ${helper.name} की एंट्री नहीं हुई है।`)
      return { helper, inAt: today.inAt, outAt: today.outAt, already: true }
    })
    if (!done.already) await tell(ctx, done.helper.id)
    return { id: done.helper.id, name: done.helper.name, inAt: done.inAt, outAt: done.outAt, already: done.already }
  }),

  /** Who is inside, who has gone, and who usually comes but has not yet. */
  today: allow('helper.manage').query(async ({ ctx }) => {
    const { db, society, platform } = ctx
    const now = platform.now()
    const logs = await latestLogs(db, now, eq(helperLogs.societyId, society.id))
    const seen = logs.map((l) => ({ helperId: l.helperId, gate: l.gate, ...whereabouts(l, now) })).filter((l) => l.state !== 'not_come')
    const latestFirst = (a: Date | null, b: Date | null) => (b?.getTime() ?? 0) - (a?.getTime() ?? 0)
    const inside = seen.filter((l) => l.state === 'inside').sort((a, b) => latestFirst(a.inAt, b.inAt))
    const left = seen.filter((l) => l.state === 'left').sort((a, b) => latestFirst(a.outAt, b.outAt))
    const shown = [...inside.slice(0, PAGE), ...left.slice(0, PAGE)]

    const card = { id: helpers.id, name: helpers.name, kind: helpers.kind, photoId: helpers.photoId, verifiedOn: helpers.verifiedOn, status: helpers.status }
    const came = new Map((await db.select(card).from(helpers).where(inArray(helpers.id, shown.map((l) => l.helperId)))).map((h) => [h.id, h]))
    const expected = await db
      .select({ ...card, usualAt: sql<string>`coalesce(min(nullif(${helperUnits.usualAt}, '')), '')` })
      .from(helpers)
      .innerJoin(helperUnits, and(eq(helperUnits.helperId, helpers.id), eq(helperUnits.active, true)))
      .where(and(eq(helpers.societyId, society.id), eq(helpers.status, 'active'), notInArray(helpers.id, seen.map((l) => l.helperId))))
      .groupBy(helpers.id)
      .orderBy(sql`min(nullif(${helperUnits.usualAt}, '')) nulls last`, asc(helpers.name))
      .limit(PAGE + 1)
    const flats = await flatsOf(db, [...came.keys(), ...expected.map((h) => h.id)])
    const labels = (helperId: string) => flats(helperId).map((u) => u.unit)
    const asCard = ({ helperId, ...l }: (typeof seen)[number]) => ({ ...came.get(helperId)!, flats: labels(helperId), ...l })
    return {
      counts: { inside: inside.length, left: left.length },
      inside: inside.slice(0, PAGE).map(asCard), left: left.slice(0, PAGE).map(asCard), expected: expected.slice(0, PAGE).map((h) => ({ ...h, flats: labels(h.id) })),
      more: { inside: inside.length > PAGE, left: left.length > PAGE, expected: expected.length > PAGE },
    }
  }),

  // ── The flat ───────────────────────────────────────────────────────
  /** My helpers: here today or not, the days they came this month, and what flats think of them. */
  mine: member.input(z.object({ month: month.optional() })).query(async ({ ctx, input }) => {
    const { db, platform } = ctx
    const now = platform.now()
    const chosen = input.month ?? istMonth(now)
    const links = await helpersIn(db, myFlats(ctx), now)
    const ids = links.map((l) => l.helperId)
    const rating = await ratingsOf(db, ids)
    const days = await daysOf(db, ids, chosen)
    return { month: chosen, items: links.map(({ stars, review, ...l }) => ({ ...l, days: days(l.helperId), rating: { ...rating(l.helperId), mine: stars, review } })) }
  }),

  /** The days someone came in one month: for the flats they work in, and for the office. */
  attendance: member.input(z.object({ helperId: f.id, month })).query(async ({ ctx, input }) => {
    const helper = await findHelper(ctx, { helperId: input.helperId })
    if (!ctx.me.can('helper.manage')) {
      const [mine] = await ctx.db.select({ id: helperUnits.id }).from(helperUnits).where(and(eq(helperUnits.helperId, helper.id), inArray(helperUnits.unitId, myFlats(ctx)), eq(helperUnits.active, true))).limit(1)
      if (!mine) throw notFound('helper')
    }
    return { id: helper.id, name: helper.name, kind: helper.kind, month: input.month, days: (await daysOf(ctx.db, [helper.id], input.month))(helper.id) }
  }),

  /** Adds a helper to my flat with the code on their card, or changes the time they usually come. */
  link: allow('gate.approve').input(z.object({ unitId: f.id, code, usualAt: z.union([z.literal(''), f.clock]).optional() })).mutation(async ({ ctx, input }) => {
    if (!myFlats(ctx).includes(input.unitId)) throw notFound('flat')
    limit(`helper-code:${ctx.me.userId}`, 20, 3600, 'Too many tries. Check the code on the card and try again in an hour.', 'बहुत बार कोशिश हो चुकी है। कार्ड का कोड देखें और एक घंटे बाद फिर करें।')
    const helper = await findHelper(ctx, { code: input.code })
    if (helper.status === 'blocked') throw refuse(`${helper.name} is not allowed in at the moment. Please ask the office.`, `${helper.name} को अभी अंदर आने की अनुमति नहीं है। कृपया ऑफिस से पूछें।`)
    await linkFlats(ctx.db, helper.id, [input.unitId], ctx.platform.now(), input.usualAt)
    await tell(ctx, helper.id)
    return { helperId: helper.id, name: helper.name, kind: helper.kind, photoId: helper.photoId, verifiedOn: helper.verifiedOn }
  }),
  /** When they usually come. The card with the code is not needed again for that. */
  retime: allow('gate.approve').input(z.object({ linkId: f.id, usualAt: z.union([z.literal(''), f.clock]) })).mutation(async ({ ctx, input }) => {
    const [link] = await ctx.db.update(helperUnits).set({ usualAt: input.usualAt }).where(and(eq(helperUnits.id, input.linkId), inArray(helperUnits.unitId, myFlats(ctx)), eq(helperUnits.active, true))).returning()
    if (!link) throw notFound('helper')
    await tell(ctx, link.helperId)
    return { usualAt: link.usualAt }
  }),
  unlink: allow('gate.approve').input(z.object({ linkId: f.id })).mutation(async ({ ctx, input }) => {
    const [link] = await ctx.db.update(helperUnits).set({ active: false }).where(and(eq(helperUnits.id, input.linkId), inArray(helperUnits.unitId, myFlats(ctx)), eq(helperUnits.active, true))).returning()
    if (!link) throw notFound('helper')
    await tell(ctx, link.helperId, [link.unitId])
    return { ok: true }
  }),
  /** One rating per flat, which it can change. */
  rate: allow('gate.approve').input(z.object({ linkId: f.id, stars: z.number().int().min(1, STARS).max(5, STARS), review: f.line(300).default('') })).mutation(async ({ ctx, input }) => {
    const [link] = await ctx.db
      .update(helperUnits)
      .set({ rating: input.stars, review: input.review })
      .where(and(eq(helperUnits.id, input.linkId), inArray(helperUnits.unitId, myFlats(ctx)), eq(helperUnits.active, true)))
      .returning()
    if (!link) throw notFound('helper')
    await tell(ctx, link.helperId)
    return { ...(await ratingsOf(ctx.db, [link.helperId]))(link.helperId), mine: link.rating, review: link.review }
  }),
})
