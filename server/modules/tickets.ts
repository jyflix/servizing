import { and, asc, count, desc, eq, gte, ilike, inArray, isNotNull, isNull, lt, or, sql, type SQL } from 'drizzle-orm'
import { z } from 'zod'
import { CATEGORIES } from '@shared/catalog'
import * as f from '@shared/forms'
import { flatFinder, flatsNamed } from '@shared/flats'
import { newId } from '@shared/ids'
import { share } from '@shared/money'
import type { Role } from '@shared/roles'
import { say, type Pair } from '@shared/say'
import { DAY, endOfDay, fmtTime, istDay, istMonth, startOfDay } from '@shared/time'
import { isOpen, OPEN_STATUSES, PRIORITIES, TICKET_STATUSES, type TicketSource } from '@shared/tickets'
import { touch } from '../core/notify'
import type { InSociety } from '../core/trpc'
import { allow, conflict, forbid, member, mustBeGrown, notFound, refuse, router } from '../core/trpc'
import { schema } from '../db/client'
import { flatLike } from '../db/flatLike'
import { act, actInput, addEvent, addPhotos, assign, ownPhotos, photoIds, setPriority, tell } from './tickets.act'
import { createTicket, rankCrew, refreshScreens, whereOf } from './tickets.create'
import { addLabour, addPart, removePart, setDefect } from './tickets.parts'
import { actorsOf, assigneeUser, canRate, dueAt, findTicket, isMine, isMyFlat, isShared, itemColumns, ownersOf, present, REMIND_EVERY, selectItems, selectJobs, someone, ticketDetail, type Ticket } from './tickets.view'

export { raiseSystemTicket } from './tickets.create'
export { ticketJobs } from './tickets.jobs'

const { tickets, ticketEvents, ticketFollowers, ticketPhotos, units, users, residents, kudos } = schema
const PAGE = 40
const BOARD = 400
/** Below this many ratings an average says more about luck than about the person. */
const RATINGS_FOR_AVERAGE = 5
/** What a thank-you card says when the resident adds no words. The crew read Hindi first. */
const thanksWords = { quick: 'फटाफट काम. Quick work.', polite: 'अच्छा व्यवहार. Very polite.', neat: 'साफ़-सुथरा काम. Neat work.', extra_mile: 'उम्मीद से बढ़कर. Went the extra mile.' }

const LIST_ORDERS = ['raised', 'title', 'where', 'status', 'who', 'time'] as const
const orderOf: Record<(typeof LIST_ORDERS)[number], SQL> = {
  raised: sql`${tickets.number}`,
  title: sql`lower(${tickets.title})`,
  where: sql`coalesce(${units.label}, ${tickets.place})`,
  status: sql`array_position(${sql.raw(`array[${TICKET_STATUSES.map((s) => `'${s}'`).join(', ')}]`)}, ${tickets.status})`,
  who: sql`${assigneeUser.name}`,
  time: dueAt,
}

const one = z.object({ ticketId: f.id })
const STARS = say('Choose one to five stars.', 'एक से पांच स्टार चुनें।')
const paged = z.object({ page: z.number().int().min(0).max(1000).default(0) })
const cut = <T>(rows: T[]) => ({ items: rows.slice(0, PAGE), more: rows.length > PAGE })
const live = inArray(tickets.status, [...OPEN_STATUSES])
const over = sql`case when ${tickets.status} in ('closed', 'cancelled') then 1 else 0 end`
/** Emergencies first, then whatever is due soonest. Work that is waiting or finished goes to the end. */
const byUrgency = [sql`case ${tickets.status} when 'on_hold' then 1 when 'resolved' then 2 when 'closed' then 3 else 0 end`, sql`case ${tickets.priority} when 'emergency' then 0 else 1 end`, asc(dueAt), asc(tickets.number)]

/** Every change answers with the complaint as it now stands, in the same shape as `get`. */
async function after(ctx: InSociety, ticketId: string, change: Promise<void>) {
  await change
  return ticketDetail(ctx, ticketId)
}

/** The flats whose inside is meant by the place somebody wrote. None for a place such as "Tower A lobby" or "Gate 2". */
const flatsIn = async ({ db, society }: InSociety, place: string) =>
  flatsNamed(await db.select({ id: units.id, label: units.label }).from(units).where(eq(units.societyId, society.id)))(place)

/**
 * Who the crew should call: the person raising it, unless it is about a flat somebody else lives in. `named` is whom the desk has chosen
 * there: a supervisor sees only the ends of their number, so it is looked up here. Whoever has none is reached on the phone of the flat,
 * or else through whoever answers for it.
 */
async function contactFor(ctx: InSociety, unitId: string | null, named = '') {
  const { me, user, db } = ctx
  if (!unitId || me.lives.some((home) => home.unitId === unitId)) return { name: me.name, phone: user.phone }
  const people = await db
    .select({ name: residents.name, phone: residents.phone, homePhone: units.homePhone })
    .from(units)
    .leftJoin(residents, and(eq(residents.unitId, units.id), eq(residents.status, 'active'), eq(residents.child, false)))
    .where(eq(units.id, unitId))
    .orderBy(desc(residents.livesHere), desc(residents.primary), asc(residents.createdAt))
  const [main] = people
  const chosen = named ? people.filter((p) => p.name === named) : []
  const homePhone = main?.homePhone || ''
  return { name: main?.name ?? '', phone: chosen.find((p) => p.phone)?.phone || (chosen.length ? homePhone : '') || main?.phone || homePhone }
}
const sourceFor = (role: Role): TicketSource => (role === 'guard' ? 'guard' : role === 'technician' || role === 'supervisor' ? 'inspection' : 'app')

const writesHere = (ctx: InSociety, t: Ticket) => actorsOf(ctx, t).length > 0 || ctx.me.can('ticket.viewAll') || ctx.me.can('ticket.work') || isMyFlat(ctx, t)
const isOver = (t: Ticket) => t.status === 'closed' || t.status === 'cancelled'
const OVER: Pair = ['This complaint is finished. Reopen it if the problem is still there.', 'यह शिकायत पूरी हो चुकी है। दिक्कत अब भी है तो इसे दोबारा खोलें।']

export const ticketsRouter = router({
  // ── Reading ────────────────────────────────────────────────────────
  /** Complaints about my flats, and any I raised myself. The ones still going on come first. */
  mine: member.input(paged).query(async ({ ctx, input }) => {
    const { db, society, me } = ctx
    const rows = await db
      .select({ ...itemColumns, raisedByMe: sql<boolean>`(${tickets.raisedBy} = ${me.userId})` })
      .from(tickets)
      .leftJoin(units, eq(units.id, tickets.unitId))
      .leftJoin(assigneeUser, eq(assigneeUser.id, tickets.assigneeId))
      .where(and(eq(tickets.societyId, society.id), isMine(ctx)))
      .orderBy(over, desc(tickets.createdAt), desc(tickets.number))
      .limit(PAGE + 1)
      .offset(input.page * PAGE)
    return cut(rows.map((t) => present(ctx, t)))
  }),

  /** What is wrong in the shared areas, so neighbours add "me too" instead of raising it again. */
  common: member.input(paged).query(async ({ ctx, input }) => {
    const { db, me, society } = ctx
    const rows = await db
      .select({
        ...itemColumns,
        following: sql<boolean>`exists (select 1 from ${ticketFollowers} where ${ticketFollowers.ticketId} = ${tickets.id} and ${ticketFollowers.userId} = ${me.userId})`,
        raisedByMe: sql<boolean>`(${tickets.raisedBy} = ${me.userId})`,
      })
      .from(tickets)
      .leftJoin(units, eq(units.id, tickets.unitId))
      .leftJoin(assigneeUser, eq(assigneeUser.id, tickets.assigneeId))
      .where(and(eq(tickets.societyId, society.id), isShared, live))
      .orderBy(desc(tickets.createdAt), desc(tickets.number))
      .limit(PAGE + 1)
      .offset(input.page * PAGE)
    return cut(rows.map((t) => present(ctx, t)))
  }),

  get: member.input(one).query(({ ctx, input }) => ticketDetail(ctx, input.ticketId)),

  /** Everything still going on, plus what was closed today. */
  board: allow('ticket.viewAll').query(async ({ ctx }) => {
    const now = ctx.platform.now()
    const rows = await selectItems(ctx.db)
      .where(and(eq(tickets.societyId, ctx.society.id), or(live, eq(tickets.status, 'resolved'), and(eq(tickets.status, 'closed'), gte(tickets.closedAt, startOfDay(istDay(now)))))))
      .orderBy(...byUrgency)
      .limit(BOARD + 1)
    return { now, items: rows.slice(0, BOARD).map((t) => present(ctx, t)), more: rows.length > BOARD }
  }),

  list: allow('ticket.viewAll')
    .input(
      paged.extend({
        /** Any of these. Empty means all. */
        status: z.array(z.enum(TICKET_STATUSES)).max(TICKET_STATUSES.length).default([]),
        category: z.string().max(40).optional(),
        priority: z.enum(PRIORITIES).optional(),
        /** Null finds the ones nobody has. */
        assigneeId: f.id.nullable().optional(),
        unitId: f.id.optional(),
        search: z.string().trim().max(60).default(''),
        lateOnly: z.boolean().default(false),
        defectOnly: z.boolean().default(false),
        from: f.day.optional(),
        to: f.day.optional(),
        /** The whole list is sorted before it is cut into pages. */
        sort: z.enum(LIST_ORDERS).default('raised'),
        down: z.boolean().default(true),
      }),
    )
    .query(async ({ ctx, input }) => {
      const { db, me, society, platform } = ctx
      const now = platform.now()
      const q = `%${input.search.replace(/[%_\\]/g, '')}%`
      const number = /^#?(\d{1,9})$/.exec(input.search)?.[1]
      const where = and(
        eq(tickets.societyId, society.id),
        input.status.length ? inArray(tickets.status, input.status) : undefined,
        input.category ? eq(tickets.category, input.category) : undefined,
        input.priority ? eq(tickets.priority, input.priority) : undefined,
        input.assigneeId === undefined ? undefined : input.assigneeId === null ? isNull(tickets.assigneeId) : eq(tickets.assigneeId, input.assigneeId),
        input.unitId ? eq(tickets.unitId, input.unitId) : undefined,
        input.defectOnly ? eq(tickets.defect, true) : undefined,
        input.from ? gte(tickets.createdAt, startOfDay(input.from)) : undefined,
        input.to ? lt(tickets.createdAt, endOfDay(input.to)) : undefined,
        input.lateOnly ? and(live, isNull(tickets.heldAt), sql`${dueAt} < ${now.toISOString()}::timestamptz`) : undefined,
        input.search
          ? or(
              ilike(tickets.title, q), ilike(tickets.place, q), input.search.startsWith('#') ? undefined : flatLike(input.search), ilike(assigneeUser.name, q), number ? eq(tickets.number, Number(number)) : undefined,
              // Committee members look over complaints, not their neighbours' names and numbers.
              ...(me.role === 'resident' ? [] : [ilike(tickets.contactName, q), ilike(tickets.contactPhone, q)]),
            )
          : undefined,
      )
      const rows = await selectItems(db).where(where).orderBy(sql`${orderOf[input.sort]} ${sql.raw(input.down ? 'desc' : 'asc')} nulls last`, desc(tickets.number)).limit(PAGE + 1).offset(input.page * PAGE)
      const [all] = await db.select({ n: count() }).from(tickets).leftJoin(units, eq(units.id, tickets.unitId)).leftJoin(assigneeUser, eq(assigneeUser.id, tickets.assigneeId)).where(where)
      return { now, ...cut(rows.map((t) => present(ctx, t))), total: all?.n ?? 0, pageSize: PAGE }
    }),

  /** My jobs: open ones with the most pressing first, and what I finished today. */
  jobs: allow('ticket.work').query(async ({ ctx }) => {
    const { db, me, society, platform } = ctx
    const now = platform.now()
    const mine = and(eq(tickets.societyId, society.id), eq(tickets.assigneeId, me.userId))
    const open = await selectJobs(db).where(and(mine, live)).orderBy(...byUrgency).limit(PAGE + 1)
    const done = await selectJobs(db).where(and(mine, inArray(tickets.status, ['resolved', 'closed']), gte(tickets.resolvedAt, startOfDay(istDay(now))))).orderBy(desc(tickets.resolvedAt)).limit(PAGE)
    const job = (t: (typeof open)[number]) => ({ ...present(ctx, t), contact: someone(t.contact) })
    return { now, open: open.slice(0, PAGE).map(job), done: done.map(job), more: open.length > PAGE }
  }),

  /** How I am doing. Everything a manager can see about me, I can see too. */
  myStats: allow('ticket.work').query(async ({ ctx }) => {
    const { db, me, society, platform } = ctx
    const month = istMonth(platform.now())
    const mine = and(eq(tickets.societyId, society.id), eq(tickets.assigneeId, me.userId))
    const [done] = await db
      .select({
        n: count(),
        onTime: sql`count(*) filter (where ${tickets.resolvedAt} <= ${dueAt})`.mapWith(Number),
        firstVisit: sql`count(*) filter (where ${tickets.visits} = 1 and ${tickets.reopens} = 0)`.mapWith(Number),
      })
      .from(tickets)
      .where(and(mine, gte(tickets.resolvedAt, startOfDay(`${month}-01`))))
    const [stars] = await db.select({ n: count(tickets.rating), average: sql<number | null>`avg(${tickets.rating})::float8` }).from(tickets).where(mine)
    const latest = await db
      .select({ ticketId: tickets.id, number: tickets.number, title: tickets.title, stars: sql`${tickets.rating}`.mapWith(Number), note: tickets.ratingNote, resolvedAt: tickets.resolvedAt })
      .from(tickets)
      .where(and(mine, isNotNull(tickets.rating)))
      .orderBy(desc(tickets.resolvedAt))
      .limit(10)
    const thanks = and(eq(kudos.societyId, society.id), eq(kudos.toUserId, me.userId))
    const kinds = await db.select({ kind: kudos.kind, n: count() }).from(kudos).where(thanks).groupBy(kudos.kind)
    const cards = await db.select({ id: kudos.id, kind: kudos.kind, note: kudos.note, from: users.name, createdAt: kudos.createdAt }).from(kudos).innerJoin(users, eq(users.id, kudos.fromUserId)).where(thanks).orderBy(desc(kudos.createdAt)).limit(5)
    const n = done?.n ?? 0
    const rated = stars?.n ?? 0
    return {
      month,
      done: n,
      onTimePct: share(done?.onTime ?? 0, n),
      firstVisitPct: share(done?.firstVisit ?? 0, n),
      rating: rated >= RATINGS_FOR_AVERAGE ? Math.round((stars?.average ?? 0) * 10) / 10 : null,
      ratings: rated,
      ratingsNeeded: Math.max(0, RATINGS_FOR_AVERAGE - rated),
      latestRatings: latest,
      kudos: { total: kinds.reduce((sum, k) => sum + k.n, 0), byKind: kinds, latest: cards },
    }
  }),

  // ── Raising ────────────────────────────────────────────────────────
  raise: allow('ticket.raise')
    .input(
      z.object({
        category: z.string().max(40),
        sub: z.string().max(40),
        title: f.line(120).default(''),
        detail: f.line(1000).default(''),
        /** A flat, or else say where in the shared areas. */
        unitId: f.id.optional(),
        place: f.line(80).default(''),
        priority: z.enum(PRIORITIES).optional(),
        photoIds: photoIds.default([]),
        slot: z.object({ from: z.date(), to: z.date() }).optional(),
        contact: z.object({ name: f.line(80).default(''), phone: f.optionalPhone }).optional(),
        source: z.enum(['phone', 'walkin']).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { db, me, society, platform } = ctx
      const category = CATEGORIES.find((c) => c.id === input.category)
      const sub = category?.subs.find((x) => x.id === input.sub)
      if (!category || !sub) throw refuse('Choose what the problem is.', 'चुनें कि दिक्कत क्या है।')
      const forOthers = me.can('ticket.raiseForOthers')
      // The catalogue knows what cannot wait. A person may say it is worse, never better.
      const priority = input.priority && PRIORITIES.indexOf(input.priority) > PRIORITIES.indexOf(sub.priority) ? input.priority : sub.priority
      const emergency = priority === 'emergency'
      const [chosen] = input.unitId ? await db.select({ id: units.id, label: units.label }).from(units).where(and(eq(units.id, input.unitId), eq(units.societyId, society.id))) : []
      if (input.unitId && (!chosen || (me.role === 'resident' && !me.unitIds.includes(chosen.id)))) throw notFound('flat')
      if (chosen && !forOthers && me.role !== 'resident' && !emergency) throw forbid('You can report problems in shared areas. For a flat, ask the helpdesk.', 'आप साझा जगहों की दिक्कत बता सकते हैं। फ्लैट के लिए हेल्पडेस्क से कहें।')
      if (chosen && category.where === 'common') throw refuse(`"${category.en}" is about shared areas. Say where it is instead of choosing a flat.`, `"${category.hi}" साझा जगह की शिकायत है। फ्लैट न चुनें, जगह बताएं।`)
      if (!chosen && category.where === 'home') throw refuse('Choose the flat.', 'फ्लैट चुनें।')
      if (!chosen && !input.place) throw refuse('Say where it is, such as "Tower A lobby".', 'बताएं कि कहां है, जैसे "टावर A की लॉबी"।')
      const named = chosen ? [] : await flatsIn(ctx, input.place)
      const theirs = named.some((u) => forOthers || me.unitIds.includes(u.id))
      // What is raised for a place can be read by every resident. A flat written there instead would open somebody's home to all of them.
      if (named.length && !emergency)
        throw category.where === 'common'
          ? refuse('Every resident can read this, so write the place and not the flat, such as "Tower B, floor 9".', 'इसे हर निवासी पढ़ सकता है, इसलिए फ्लैट नहीं, जगह लिखें, जैसे "टावर B, मंज़िल 9"।')
          : theirs
            ? refuse('That is a flat. Choose it as the flat, so that only the people there and the staff can read this.', 'यह एक फ्लैट है। इसे फ्लैट के तौर पर चुनें, ताकि सिर्फ़ वहां रहने वाले और स्टाफ़ इसे पढ़ सकें।')
            : me.role === 'resident'
              ? refuse(`That is somebody else's flat, and every resident can read this. Write a place such as "Tower B, floor 9", or call the office.`, 'यह किसी और का फ्लैट है, और इसे हर निवासी पढ़ सकता है। "टावर B, मंज़िल 9" जैसी जगह लिखें, या ऑफिस को फ़ोन करें।')
              : forbid('That is a flat. For a flat, ask the helpdesk.', 'यह एक फ्लैट है। फ्लैट के लिए हेल्पडेस्क से कहें।')
      // An emergency is never sent back. Where it can only be one flat it becomes that flat's, so the family is told and the crew gets its
      // number. From a neighbour it stays with the place, because they may not look into somebody else's home; the family hears of it too.
      const home = named.length === 1 && category.where !== 'common' ? named[0]! : null
      const unit = chosen ?? (theirs || me.role !== 'resident' ? home : null)
      const justTheFlat = !chosen && unit !== null && flatFinder([unit])(input.place).length > 0
      const now = platform.now()
      const { slot } = input
      if (slot && slot.to <= slot.from) throw refuse('The end of the visit time must be after its start.', 'खत्म होने का समय शुरू होने के बाद का चुनें।')
      if (slot && slot.to <= now) throw refuse('That visit time has already passed.', 'आने का वह समय निकल चुका है।')
      if (slot && slot.from.getTime() > now.getTime() + 30 * DAY) throw refuse('Choose a visit time in the next 30 days.', 'आने का समय अगले 30 दिनों में से चुनें।')
      const usual = await contactFor(ctx, unit?.id ?? null, input.contact?.name)
      const { id } = await createTicket(ctx, {
        society, raisedBy: me.userId, role: me.role, unit, place: justTheFlat ? '' : input.place, category: category.id, sub: sub.id, title: input.title || sub.en, detail: input.detail, slot, priority,
        source: (forOthers && input.source) || sourceFor(me.role),
        contact: { name: input.contact?.name || usual.name, phone: input.contact?.phone || usual.phone },
        photoIds: await ownPhotos(ctx, input.photoIds),
        tellFlat: unit !== null && !me.lives.some((mine) => mine.unitId === unit.id),
        alsoTell: unit ? undefined : home?.id,
      })
      return ticketDetail(ctx, id)
    }),

  // ── The desk ───────────────────────────────────────────────────────
  /** Who could take this, best first, and why. */
  candidates: allow('ticket.triage').input(one).query(async ({ ctx, input }) => {
    const t = await findTicket(ctx, input.ticketId)
    const crew = await rankCrew(ctx.db, ctx.society.id, t.category, ctx.platform.now())
    return crew.map((c) => ({ ...c, current: c.userId === t.assigneeId }))
  }),
  assign: allow('ticket.triage').input(one.extend({ userId: f.id, note: f.line(300).default('') })).mutation(({ ctx, input }) => after(ctx, input.ticketId, assign(ctx, input))),
  setPriority: allow('ticket.triage').input(one.extend({ priority: z.enum(PRIORITIES), note: f.line(300).default('') })).mutation(({ ctx, input }) => after(ctx, input.ticketId, setPriority(ctx, input))),
  setDefect: allow('ticket.triage').input(one.extend({ defect: z.boolean() })).mutation(({ ctx, input }) => after(ctx, input.ticketId, setDefect(ctx, input))),

  // ── The work ───────────────────────────────────────────────────────
  /** Every step but `assign`. What a caller may do depends on what they are to this complaint, not only on their role. */
  act: member.input(actInput).mutation(({ ctx, input }) => after(ctx, input.ticketId, act(ctx, input))),
  addPart: allow('ticket.work').input(one.extend({ itemId: f.id, qty: z.number().int().min(1, say('Add at least one.', 'कम से कम एक जोड़ें।')).max(100, say('A hundred at most in one go.', 'एक बार में सौ तक जोड़ सकते हैं।')) })).mutation(({ ctx, input }) => after(ctx, input.ticketId, addPart(ctx, input))),
  addLabour: allow('ticket.work').input(one).mutation(({ ctx, input }) => after(ctx, input.ticketId, addLabour(ctx, input))),
  removePart: allow('ticket.work').input(one.extend({ id: f.id })).mutation(({ ctx, input }) => after(ctx, input.ticketId, removePart(ctx, input))),

  // ── The conversation ───────────────────────────────────────────────
  comment: member.input(one.extend({ note: f.need('your message', 'अपनी बात लिखें।', 1000), internal: z.boolean().default(false) })).mutation(async ({ ctx, input }) => {
    const { db, me } = ctx
    const t = await findTicket(ctx, input.ticketId)
    if (!writesHere(ctx, t)) throw forbid('Only the person who raised this and the staff can write here. You can follow it instead.', 'यहां सिर्फ़ शिकायत करने वाले और स्टाफ़ लिख सकते हैं। आप इसे फ़ॉलो कर सकते हैं।')
    if (input.internal && me.role === 'resident') throw forbid('Private notes are for staff only.', 'स्टाफ़ वाला नोट सिर्फ़ स्टाफ़ लिख सकता है।')
    if (isOver(t) && !input.internal) throw refuse(...OVER)
    await addEvent(ctx, db, t.id, 'comment', { note: input.note, internal: input.internal })
    const params = { name: me.name, title: t.title, note: input.note }
    const crew = t.assigneeId ? [t.assigneeId] : []
    const office = { roles: ['supervisor', 'helpdesk'] as Role[] }
    const actors = actorsOf(ctx, t)
    const fromOwner = actors.includes('owner') && !actors.includes('desk') && !actors.includes('worker')
    if (input.internal) await tell(ctx, t, { userIds: crew, roles: ['supervisor'] }, 'ticket_comment', params)
    else if (fromOwner) await tell(ctx, t, crew.length ? { userIds: crew } : office, 'ticket_comment', params)
    else await tell(ctx, t, { ...ownersOf(t), userIds: [...ownersOf(t).userIds, ...crew] }, 'ticket_comment', params)
    refreshScreens(ctx, ctx.society, t, crew)
    return ticketDetail(ctx, t.id)
  }),

  addPhoto: member.input(one.extend({ photoIds: photoIds.min(1, say('Add a photo.', 'फ़ोटो जोड़ें।')), stage: z.enum(ticketPhotos.stage.enumValues).default('issue') })).mutation(async ({ ctx, input }) => {
    const t = await findTicket(ctx, input.ticketId)
    const actors = actorsOf(ctx, t)
    if (!actors.length) throw forbid('Only the person who raised this and the people working on it can add photos.', 'फ़ोटो सिर्फ़ शिकायत करने वाले और काम करने वाले जोड़ सकते हैं।')
    if (isOver(t)) throw refuse(...OVER)
    // Before and after are the crew's proof of work, so only they can file a photo there.
    const stage = actors.some((a) => a !== 'owner') ? input.stage : 'issue'
    const ids = await ownPhotos(ctx, input.photoIds)
    await ctx.db.transaction(async (tx) => {
      await addPhotos(ctx, tx, t.id, ids, stage)
      await addEvent(ctx, tx, t.id, 'photo', { data: { stage, count: ids.length } })
    })
    refreshScreens(ctx, ctx.society, t, [t.assigneeId])
    return ticketDetail(ctx, t.id)
  }),

  /** "When will someone come?" Goes to whoever has the job and the supervisor. */
  remind: member.input(one).mutation(async ({ ctx, input }) => {
    const { me, platform } = ctx
    const t = await findTicket(ctx, input.ticketId)
    if (!actorsOf(ctx, t).includes('owner')) throw forbid('Only the person who raised this can send a reminder.', 'याद सिर्फ़ शिकायत करने वाले दिला सकते हैं।')
    if (!isOpen(t.status)) throw refuse('This has already been fixed. Reopen it if the problem is still there.', 'यह ठीक हो चुका है। दिक्कत अब भी है तो इसे दोबारा खोलें।')
    await ctx.db.transaction(async (tx) => {
      // Holding the row makes two people in one flat, tapping together, send one reminder.
      await tx.select({ id: tickets.id }).from(tickets).where(eq(tickets.id, t.id)).for('update')
      const [last] = await tx.select({ at: ticketEvents.createdAt }).from(ticketEvents).where(and(eq(ticketEvents.ticketId, t.id), eq(ticketEvents.kind, 'reminded'))).orderBy(desc(ticketEvents.createdAt)).limit(1)
      if (last && platform.now().getTime() - last.at.getTime() < REMIND_EVERY) throw refuse(`A reminder went out at ${fmtTime(last.at)}. You can send the next one after ${fmtTime(last.at.getTime() + REMIND_EVERY)}.`, `${fmtTime(last.at)} पर याद दिला चुके हैं। अगली बार ${fmtTime(last.at.getTime() + REMIND_EVERY)} के बाद याद दिला सकते हैं।`)
      await addEvent(ctx, tx, t.id, 'reminded')
    })
    await tell(ctx, t, t.assigneeId ? { userIds: [t.assigneeId], roles: ['supervisor'] } : { roles: ['supervisor', 'helpdesk'] }, 'ticket_reminder', { number: t.number, title: t.title, where: whereOf(t), name: me.name }, { must: true })
    refreshScreens(ctx, ctx.society, t, [t.assigneeId])
    return ticketDetail(ctx, t.id)
  }),

  /** One answer per repair, from the people it was for. */
  rate: member
    .input(one.extend({ stars: z.number().int().min(1, STARS).max(5, STARS), note: f.line(300).default(''), thanks: z.enum(kudos.kind.enumValues).optional() }))
    .mutation(async ({ ctx, input }) => {
      const { me, society, platform } = ctx
      const t = await findTicket(ctx, input.ticketId)
      if (!canRate(ctx, t)) {
        mustBeGrown(me)
        throw forbid('Only the person this work was done for can rate it.', 'रेटिंग सिर्फ़ वही दे सकते हैं जिनके लिए काम हुआ।')
      }
      if (t.status !== 'resolved' && t.status !== 'closed') throw refuse('You can rate this once it is fixed.', 'काम ठीक होने के बाद रेटिंग दे सकते हैं।')
      const now = platform.now()
      const card = input.thanks && t.assigneeId ? { kind: input.thanks, toUserId: t.assigneeId } : null
      await ctx.db.transaction(async (tx) => {
        const [rated] = await tx
          .update(tickets)
          .set({ rating: input.stars, ratingNote: input.note, updatedAt: now })
          .where(and(eq(tickets.id, t.id), isNull(tickets.rating), inArray(tickets.status, ['resolved', 'closed'])))
          .returning({ id: tickets.id })
        if (!rated) throw conflict('This job has already been rated.', 'इस काम को रेटिंग मिल चुकी है।')
        await addEvent(ctx, tx, t.id, 'rated', { note: input.note, data: { stars: input.stars, thanks: card?.kind ?? null } })
        if (card) await tx.insert(kudos).values({ ...card, id: newId('kud'), societyId: society.id, fromUserId: me.userId, ticketId: t.id, note: input.note, createdAt: now })
      })
      if (card) await tell(ctx, t, { userIds: [card.toUserId] }, 'kudos', { name: me.name, note: input.note || thanksWords[card.kind] })
      refreshScreens(ctx, society, t, [t.assigneeId])
      return ticketDetail(ctx, t.id)
    }),

  /** "Me too." The neighbour hears when it is fixed. */
  follow: member.input(one).mutation(async ({ ctx, input }) => {
    const t = await findTicket(ctx, input.ticketId)
    if (!t.shared) throw refuse('Only problems in shared areas can be followed.', 'सिर्फ़ साझा जगहों की शिकायतें फ़ॉलो कर सकते हैं।')
    if (t.raisedBy === ctx.me.userId) throw refuse('You raised this one, so you will hear about it anyway.', 'यह शिकायत आपकी ही है, इसकी खबर आपको वैसे भी मिलेगी।')
    if (isOver(t)) throw refuse('This complaint is finished. Raise a new one if the problem is back.', 'यह शिकायत पूरी हो चुकी है। दिक्कत फिर आई है तो नई शिकायत करें।')
    await ctx.db.insert(ticketFollowers).values({ ticketId: t.id, userId: ctx.me.userId, createdAt: ctx.platform.now() }).onConflictDoNothing()
    return followed(ctx, t)
  }),
  unfollow: member.input(one).mutation(async ({ ctx, input }) => {
    const t = await findTicket(ctx, input.ticketId)
    await ctx.db.delete(ticketFollowers).where(and(eq(ticketFollowers.ticketId, t.id), eq(ticketFollowers.userId, ctx.me.userId)))
    return followed(ctx, t)
  }),
})

/** Only the office's boards change at once: two hundred neighbours tapping in a power cut should not reload everybody's phone. */
async function followed(ctx: InSociety, t: Ticket) {
  const people = await ctx.db.select({ userId: ticketFollowers.userId }).from(ticketFollowers).where(eq(ticketFollowers.ticketId, t.id))
  touch(ctx, ctx.society.orgId, ctx.society.id, ['tickets'], { roles: ['supervisor', 'helpdesk', 'admin', 'hq'], userIds: [ctx.me.userId, t.raisedBy] })
  return { following: people.some((p) => p.userId === ctx.me.userId), followers: people.length }
}
