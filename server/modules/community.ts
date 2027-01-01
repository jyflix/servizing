import { alias } from 'drizzle-orm/pg-core'
import { and, asc, count, desc, eq, exists, getTableColumns, gt, inArray, isNotNull, isNull, lt, lte, ne, notExists, or, sql, type SQL } from 'drizzle-orm'
import { z } from 'zod'
import * as f from '@shared/forms'
import { newId } from '@shared/ids'
import { plural, share } from '@shared/money'
import { roleInfo, STAFF_ROLES } from '@shared/roles'
import { say, type Pair } from '@shared/say'
import { nps, quarterOf } from '@shared/sla'
import { endOfDay, istDay } from '@shared/time'
import { audit } from '../core/audit'
import { sinceIn } from '../core/context'
import { notify, touch } from '../core/notify'
import { allow, conflict, forbid, member, notAllowed, notFound, refuse, router, type InSociety } from '../core/trpc'
import { schema, type Db } from '../db/client'

const { notices, noticeReads, polls, pollVotes, documents, pulses, files, compliances, notifications, residents, units, towers, users, memberships } = schema
const caller = alias(users, 'caller')

const PAGE = 40
const PEOPLE_MAX = 500
const OFFICE = ['helpdesk', 'admin', 'hq'] as const
/** At or under this a resident is unhappy, and someone should call. */
const UNHAPPY = 6
/** Nobody can say how life is here in their first weeks. */
const SETTLES_IN_DAYS = 30

type Audience = (typeof notices.$inferSelect)['audience']
type Poll = typeof polls.$inferSelect

// ── Who it is for ────────────────────────────────────────────────────
/** My flats and what I am in each. Empty for staff, and for a resident the office has not approved yet. */
const myHomes = async (ctx: InSociety) =>
  ctx.me.unitIds.length
    ? ctx.db
        .select({ unitId: units.id, unit: units.label, towerId: units.towerId, relation: residents.relation, child: residents.child })
        .from(residents)
        .innerJoin(units, eq(units.id, residents.unitId))
        .where(and(eq(residents.userId, ctx.me.userId), eq(residents.societyId, ctx.society.id), eq(residents.status, 'active')))
        .orderBy(asc(units.label))
    : []
type Home = Awaited<ReturnType<typeof myHomes>>[number]

/** Notices of this society, and those head office sends to all of its societies. */
const ofThisSociety = (ctx: InSociety): SQL => and(eq(notices.orgId, ctx.society.orgId), or(eq(notices.societyId, ctx.society.id), isNull(notices.societyId)))!

/** Notices meant for me. What I am and which tower I am in are read together, so an owner in one tower who rents in another is not mixed up. */
export async function meantForMe(ctx: InSociety): Promise<SQL> {
  if (ctx.me.role !== 'resident') return inArray(notices.audience, ['everyone', 'staff'])
  const homes = await myHomes(ctx)
  const reaches = (audiences: Audience[], list: Home[]) =>
    list.length ? and(inArray(notices.audience, audiences), or(isNull(notices.towerId), inArray(notices.towerId, list.map((h) => h.towerId)))) : undefined
  return (
    or(
      reaches(['everyone', 'residents'], homes),
      reaches(['owners'], homes.filter((h) => h.relation === 'owner')),
      reaches(['tenants'], homes.filter((h) => h.relation === 'tenant')),
    ) ?? sql`false`
  )
}

interface Reader {
  userId: string
  name: string
  phone: string
  /** The flat or job that makes them part of it. */
  place: string
  lives: boolean
  works: boolean
}
/** As what each of them is told. What is for everyone is for whoever lives and works here in both roles. */
const asReaders = (people: readonly Reader[]) => ({ residentIds: people.filter((p) => p.lives).map((p) => p.userId), staffIds: people.filter((p) => p.works).map((p) => p.userId) })
/** Everyone in this society a notice or poll is for, once each. */
async function peopleFor(ctx: InSociety, to: { audience: Audience; towerId: string | null }): Promise<Reader[]> {
  const { db, society } = ctx
  const found = new Map<string, Reader>()
  if (to.audience !== 'staff') {
    const relation = to.audience === 'owners' ? 'owner' : to.audience === 'tenants' ? 'tenant' : undefined
    const list = await db
      .select({ userId: users.id, name: users.name, phone: users.phone, place: units.label })
      .from(residents)
      .innerJoin(users, eq(users.id, residents.userId))
      .innerJoin(units, eq(units.id, residents.unitId))
      .where(and(eq(residents.societyId, society.id), eq(residents.status, 'active'), eq(residents.child, false), relation && eq(residents.relation, relation), to.towerId ? eq(units.towerId, to.towerId) : undefined))
      .orderBy(asc(units.label), asc(users.name))
    for (const p of list) if (!found.has(p.userId)) found.set(p.userId, { ...p, lives: true, works: false })
  }
  if (to.audience === 'everyone' || to.audience === 'staff') {
    const list = await db
      .select({ userId: users.id, name: users.name, phone: users.phone, title: memberships.title, role: memberships.role })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(and(eq(memberships.societyId, society.id), eq(memberships.status, 'active'), inArray(memberships.role, [...STAFF_ROLES])))
      .orderBy(asc(users.name))
    for (const { title, role, ...p } of list) found.set(p.userId, { ...p, place: title || roleInfo[role].label, lives: false, ...found.get(p.userId), works: true })
  }
  return [...found.values()]
}

/** Papers this person may read: residents what is for them, and owners' papers only if they own a flat or sit on the committee. The office sees everything. */
async function papersFor(ctx: InSociety): Promise<SQL | undefined> {
  const { me } = ctx
  if (me.role !== 'resident') return me.can('document.manage') || me.role === 'hq' ? undefined : inArray(documents.audience, ['everyone', 'staff'])
  const homes = await myHomes(ctx)
  if (!homes.length) return sql`false`
  return inArray(documents.audience, me.committee || homes.some((h) => h.relation === 'owner') ? ['everyone', 'residents', 'owners'] : ['everyone', 'residents'])
}

/** Whether an upload hangs on a document or notice this person may read. What may be read and what may be opened are the same thing. */
export async function mayOpenPaper(ctx: InSociety, fileId: string): Promise<boolean> {
  const { db, me, society } = ctx
  const [paper] = await db.select({ id: documents.id }).from(documents).where(and(eq(documents.fileId, fileId), eq(documents.societyId, society.id), await papersFor(ctx))).limit(1)
  if (paper) return true
  const [notice] = await db.select({ id: notices.id }).from(notices).where(and(eq(notices.fileId, fileId), ofThisSociety(ctx), me.can('notice.publish') ? undefined : await meantForMe(ctx))).limit(1)
  return Boolean(notice)
}

const audienceLabels: Record<Audience, string> = { everyone: 'Everyone', residents: 'Residents', owners: 'Owners', tenants: 'Tenants', staff: 'Staff' }
/** `Owners in tower A` */
const sentTo = (n: { audience: Audience; tower: string | null }): string => `${audienceLabels[n.audience]}${n.tower ? ` in tower ${n.tower}` : ''}`
const midSentence = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1)

// ── Notices ──────────────────────────────────────────────────────────
const noticeColumns = {
  id: notices.id, kind: notices.kind, title: notices.title, body: notices.body, audience: notices.audience, towerId: notices.towerId, tower: towers.name, pinned: notices.pinned, needsAck: notices.needsAck, startsAt: notices.startsAt, venue: notices.venue, asksRsvp: notices.rsvp,
  expiresAt: notices.expiresAt, createdAt: notices.createdAt, by: users.name, societyId: notices.societyId, file: { id: files.id, name: files.name, mime: files.mime, size: files.size },
  readAt: noticeReads.readAt, ackAt: noticeReads.ackAt, myAnswer: noticeReads.rsvp, myPeople: noticeReads.people,
}
const selectNotices = (ctx: InSociety) =>
  ctx.db
    .select(noticeColumns)
    .from(notices)
    .innerJoin(users, eq(users.id, notices.createdBy))
    .leftJoin(towers, eq(towers.id, notices.towerId))
    .leftJoin(files, eq(files.id, notices.fileId))
    .leftJoin(noticeReads, and(eq(noticeReads.noticeId, notices.id), eq(noticeReads.userId, ctx.me.userId)))
type NoticeRow = Awaited<ReturnType<typeof selectNotices>>[number]

/** A notice as every screen shows it, with what I have done about it. */
function show({ societyId, ...n }: NoticeRow, now: Date) {
  const expired = n.expiresAt !== null && n.expiresAt <= now
  return {
    ...n,
    to: sentTo(n),
    fromHeadOffice: societyId === null,
    myPeople: n.myAnswer === 'yes' ? n.myPeople : null,
    expired,
    /** Whether "are you coming?" can still be answered. */
    canAnswer: n.asksRsvp && !expired && (n.startsAt === null || n.startsAt > now),
  }
}

/** A notice sent to me. Publishers may also open the ones sent to others, which `mine` tells apart. */
async function findNotice(ctx: InSociety, id: string): Promise<NoticeRow & { mine: boolean }> {
  const [n] = await selectNotices(ctx).where(and(ofThisSociety(ctx), eq(notices.id, id), await meantForMe(ctx)))
  if (n) return { ...n, mine: true }
  const [other] = ctx.me.can('notice.publish') ? await selectNotices(ctx).where(and(ofThisSociety(ctx), eq(notices.id, id))) : []
  if (!other) throw notFound('notice')
  return { ...other, mine: false }
}

/** How each notice is doing among this society's people. One from head office is read elsewhere too, and that is not ours to count. */
const countReads = (ctx: InSociety, ids: string[]) =>
  ctx.db
    .select({ noticeId: noticeReads.noticeId, read: count(), acknowledged: count(noticeReads.ackAt), coming: sql`coalesce(sum(${noticeReads.people}) filter (where ${noticeReads.rsvp} = 'yes'), 0)`.mapWith(Number) })
    .from(noticeReads)
    .where(and(inArray(noticeReads.noticeId, ids), exists(ctx.db.select({ one: sql`1` }).from(memberships).where(and(eq(memberships.userId, noticeReads.userId), eq(memberships.societyId, ctx.society.id))))))
    .groupBy(noticeReads.noticeId)

/** Writes down that I have seen a notice, and what I said to it. What was said before stays unless it is said again. */
async function mark(ctx: InSociety, noticeId: string, said: { ackAt?: Date; rsvp?: 'yes' | 'no'; people?: number }) {
  const row = ctx.db.insert(noticeReads).values({ noticeId, userId: ctx.me.userId, readAt: ctx.platform.now(), ...said })
  const target = [noticeReads.noticeId, noticeReads.userId]
  await (Object.keys(said).length ? row.onConflictDoUpdate({ target, set: said }) : row.onConflictDoNothing({ target }))
  const { orgId, id } = ctx.society
  touch(ctx, orgId, id, ['community'], { userIds: [ctx.me.userId], roles: Object.keys(said).length ? OFFICE : undefined })
}

/** The upload behind a notice or document. It has to be this society's, and of the kind its readers are allowed to open. */
async function ourFile(ctx: InSociety, fileId: string): Promise<string> {
  const [file] = await ctx.db.select({ id: files.id }).from(files).where(and(eq(files.id, fileId), eq(files.societyId, ctx.society.id), eq(files.kind, 'document')))
  if (!file) throw refuse('We could not find the attached file. Please add it again.', 'साथ लगाई फ़ाइल नहीं मिली। उसे दोबारा जोड़ें।')
  return file.id
}

/** An upload goes with the notice or document that showed it, unless something else still does. */
async function dropFile(db: Db, fileId: string | null) {
  if (!fileId) return
  const one = { one: sql`1` }
  await db
    .delete(files)
    .where(
      and(
        eq(files.id, fileId),
        notExists(db.select(one).from(notices).where(eq(notices.fileId, fileId))),
        notExists(db.select(one).from(documents).where(eq(documents.fileId, fileId))),
        notExists(db.select(one).from(compliances).where(eq(compliances.fileId, fileId))),
      ),
    )
}

// ── Polls ────────────────────────────────────────────────────────────
/** Why this person cannot vote for this flat, or null. */
const whyNoVote = (p: Pick<Poll, 'ownersOnly'>, h: Home): Pair | null =>
  h.child
    ? ['A grown-up in the flat has to vote.', 'वोट घर के किसी बड़े को देना है।']
    : p.ownersOnly && h.relation !== 'owner'
      ? [`Only the owner of ${h.unit} can vote on this one.`, `इस पर सिर्फ़ ${h.unit} के मालिक वोट दे सकते हैं।`]
      : null
const POLL_OVER: Pair = ['This poll has closed.', 'यह वोटिंग बंद हो चुकी है।']

const selectPolls = (db: Db) => db.select({ ...getTableColumns(polls), by: users.name }).from(polls).innerJoin(users, eq(users.id, polls.createdBy))

/** Polls as every screen shows them: what my flats said, how many flats have voted, and the count once it may be seen. */
async function showPolls(ctx: InSociety, list: Awaited<ReturnType<typeof selectPolls>>) {
  if (!list.length) return []
  const { db, society, platform } = ctx
  const now = platform.now()
  const ids = list.map((p) => p.id)
  const tally = await db.select({ pollId: pollVotes.pollId, optionId: pollVotes.optionId, n: count() }).from(pollVotes).where(inArray(pollVotes.pollId, ids)).groupBy(pollVotes.pollId, pollVotes.optionId)
  const [flats] = await db.select({ n: count() }).from(units).where(and(eq(units.societyId, society.id), ne(units.occupancy, 'vacant')))
  const homes = await myHomes(ctx)
  const votes = homes.length
    ? await db
        .select({ pollId: pollVotes.pollId, unitId: pollVotes.unitId, optionId: pollVotes.optionId, by: users.name, at: pollVotes.createdAt })
        .from(pollVotes)
        .innerJoin(users, eq(users.id, pollVotes.userId))
        .where(and(inArray(pollVotes.pollId, ids), inArray(pollVotes.unitId, homes.map((h) => h.unitId))))
    : []
  return list.map(({ options, societyId: _societyId, createdBy: _createdBy, ...p }) => {
    const open = p.closesAt > now
    const resultsHidden = open && p.hideUntilClosed
    const votesFor = (optionId: string) => tally.find((t) => t.pollId === p.id && t.optionId === optionId)?.n ?? 0
    const voted = options.reduce((n, o) => n + votesFor(o.id), 0)
    return {
      ...p,
      open,
      /** Nobody sees the count early, the office included. How many have voted is no secret. */
      resultsHidden,
      options: options.map((o) => ({ ...o, votes: resultsHidden ? null : votesFor(o.id), pct: resultsHidden ? null : (share(votesFor(o.id), voted) ?? 0) })),
      flatsVoted: voted,
      flatsOccupied: flats!.n,
      turnoutPct: share(voted, flats!.n) ?? 0,
      myFlats: homes.map((h) => {
        const why = whyNoVote(p, h)
        const since = sinceIn(ctx.me, h.unitId)
        // The poll card knows each `why` by its English and says it in Hindi itself.
        // How the owner voted on a resolution is not the tenant's to see, and how the last family voted is not the next one's.
        const vote = why ? undefined : votes.find((v) => v.pollId === p.id && v.unitId === h.unitId && !(since && v.at < since))
        return { unitId: h.unitId, unit: h.unit, optionId: vote?.optionId ?? null, votedBy: vote?.by ?? null, votedAt: vote?.at ?? null, canVote: open && !why, why: why?.[0] ?? (open ? null : POLL_OVER[0]) }
      }),
    }
  })
}

const SCORES = say('Choose a number from 0 to 10.', '0 से 10 के बीच का नंबर चुनें।')
const tellVoters = (ctx: InSociety) => touch(ctx, ctx.society.orgId, ctx.society.id, ['community'], { roles: ['resident', ...OFFICE] })

export const communityRouter = router({
  // ── Notices ────────────────────────────────────────────────────────
  /** `mine` is what was sent to me. Publishers can also ask for `all` that is up now, whoever it is for, and the `archive` of what has expired, both with counts. */
  notices: member.input(z.object({ view: z.enum(['mine', 'all', 'archive']).default('mine'), before: z.date().optional() })).query(async ({ ctx, input }) => {
    const { view, before } = input
    const now = ctx.platform.now()
    if (view !== 'mine' && !ctx.me.can('notice.publish')) throw notAllowed()
    const found = await selectNotices(ctx)
      .where(
        and(
          ofThisSociety(ctx),
          view === 'mine' ? await meantForMe(ctx) : undefined,
          view === 'archive' ? lte(notices.expiresAt, now) : or(isNull(notices.expiresAt), gt(notices.expiresAt, now)),
          // Pinned notices all come with the first page.
          before ? and(lt(notices.createdAt, before), view === 'archive' ? undefined : eq(notices.pinned, false)) : undefined,
        ),
      )
      .orderBy(...(view === 'archive' ? [] : [desc(notices.pinned)]), desc(notices.createdAt))
      .limit(PAGE + 1)
    const page = found.slice(0, PAGE)
    const counts = view === 'mine' || !page.length ? [] : await countReads(ctx, page.map((n) => n.id))
    const none = { read: 0, acknowledged: 0, coming: 0 }
    return {
      items: page.map((n) => {
        const { read, acknowledged, coming } = counts.find((c) => c.noticeId === n.id) ?? none
        return { ...show(n, now), counts: view === 'mine' ? null : { read, acknowledged, coming } }
      }),
      more: found.length > PAGE,
    }
  }),

  /** One notice, for a link from an alert. Still opens after it has expired, so the link is never a dead end. */
  notice: member.input(z.object({ noticeId: f.id })).query(async ({ ctx, input }) => {
    const { mine, ...n } = await findNotice(ctx, input.noticeId)
    return { ...show(n, ctx.platform.now()), mine }
  }),

  readNotice: member.input(z.object({ noticeId: f.id })).mutation(async ({ ctx, input }) => {
    const n = await findNotice(ctx, input.noticeId)
    // A publisher checking a notice for residents is not one of its readers.
    if (n.mine && !n.readAt) await mark(ctx, n.id, {})
    return { ok: true }
  }),

  /** "I have read and understood this." The first time counts. */
  ackNotice: member.input(z.object({ noticeId: f.id })).mutation(async ({ ctx, input }) => {
    const n = await findNotice(ctx, input.noticeId)
    if (!n.mine) throw refuse('This notice was sent to other people, so there is nothing for you to confirm.', 'यह सूचना दूसरों के लिए थी, इसलिए आपको पुष्टि नहीं करनी है।')
    if (!n.needsAck) throw refuse('This notice does not ask for a confirmation.', 'इस सूचना में पुष्टि नहीं मांगी गई है।')
    if (!n.ackAt) await mark(ctx, n.id, { ackAt: ctx.platform.now() })
    return { ok: true }
  }),

  /** Coming or not, and how many. Can be changed until it starts. */
  rsvp: member.input(z.object({ noticeId: f.id, answer: z.enum(['yes', 'no']), people: z.number().int().min(1, say('At least one person has to come.', 'कम से कम एक व्यक्ति होना चाहिए।')).max(20, say('Twenty people at most. Please call the office for a bigger group.', 'बीस लोगों तक लिख सकते हैं। इससे ज़्यादा हों तो ऑफिस को फ़ोन करें।')).default(1) })).mutation(async ({ ctx, input }) => {
    const n = await findNotice(ctx, input.noticeId)
    if (!n.mine) throw refuse('This notice was sent to other people, so there is nothing for you to answer.', 'यह सूचना दूसरों के लिए थी, इसलिए आपको जवाब नहीं देना है।')
    if (!n.asksRsvp) throw refuse('This notice does not ask who is coming.', 'इस सूचना में यह नहीं पूछा गया है कि कौन आएगा।')
    if (!show(n, ctx.platform.now()).canAnswer) throw refuse('It is too late to answer, because this has already started or ended.', 'जवाब देने का समय निकल गया है। यह शुरू या खत्म हो चुका है।')
    await mark(ctx, n.id, { rsvp: input.answer, people: input.answer === 'yes' ? input.people : 1 })
    return { ok: true }
  }),

  publish: allow('notice.publish')
    .input(
      z.object({
        kind: z.enum(notices.kind.enumValues), title: f.need('a title', 'टाइटल लिखें।', 120), body: f.need('the notice', 'सूचना लिखें।', 4000), audience: z.enum(notices.audience.enumValues).default('residents'), towerId: f.id.optional(), pinned: z.boolean().default(false),
        needsAck: z.boolean().default(false), startsAt: z.date().optional(), venue: f.line(120).default(''), rsvp: z.boolean().default(false), fileId: f.id.optional(), expiresAt: z.date().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { db, society, me, platform } = ctx
      const { startsAt, audience } = input
      const now = platform.now()
      if (!startsAt && (input.kind === 'event' || input.kind === 'meeting')) throw refuse('Choose the day and time it starts.', 'शुरू होने का दिन और समय चुनें।')
      if (!startsAt && input.rsvp) throw refuse('Add a start time, so people know what they are saying yes to.', 'शुरू होने का समय लिखें, ताकि लोगों को पता हो कि कब आना है।')
      if (startsAt && startsAt <= now) throw refuse('That start time has already passed.', 'शुरू होने का वह समय निकल चुका है।')
      // Something with a date comes down by itself at the end of that day.
      const expiresAt = input.expiresAt ?? (startsAt ? endOfDay(istDay(startsAt)) : null)
      if (expiresAt && expiresAt <= now) throw refuse('Choose an end date that is still ahead.', 'आखिरी तारीख आगे की चुनें।')
      if (expiresAt && startsAt && expiresAt < startsAt) throw refuse('This notice would come down before it starts. Choose a later end date.', 'यह सूचना शुरू होने से पहले ही हट जाएगी। आखिरी तारीख और आगे की चुनें।')
      const [tower] = input.towerId ? await db.select({ id: towers.id, name: towers.name }).from(towers).where(and(eq(towers.id, input.towerId), eq(towers.societyId, society.id))) : []
      if (input.towerId && !tower) throw notFound('tower')
      if (tower && audience === 'staff') throw refuse('A staff notice goes to all staff. Leave the tower out.', 'स्टाफ़ की सूचना सारे स्टाफ़ को जाती है। टावर न चुनें।')
      const id = newId('ntc')
      const fileId = input.fileId ? await ourFile(ctx, input.fileId) : null
      await db.insert(notices).values({ ...input, id, orgId: society.orgId, societyId: society.id, towerId: tower?.id ?? null, fileId, expiresAt, createdBy: me.userId, createdAt: now })
      const people = await peopleFor(ctx, { audience, towerId: tower?.id ?? null })
      const urgent = input.kind === 'urgent'
      // Muting notices quietens the everyday ones. An urgent one still gets through.
      await notify(ctx, { orgId: society.orgId, societyId: society.id, to: { ...asReaders(people), except: me.userId }, kind: 'notice', params: { title: input.title, body: input.body }, link: `/notices/${id}`, topic: urgent ? undefined : 'notices', urgent, data: { noticeId: id } })
      await audit(db, me, 'notice.publish', 'notice', id, `${me.name} published "${input.title}" for ${midSentence(sentTo({ audience, tower: tower?.name ?? null }))}`)
      touch(ctx, society.orgId, society.id, ['community', 'society'])
      return { id, reach: people.length }
    }),

  /** Who has read it, confirmed it and is coming. Those the office still has to chase are listed first. */
  noticeStats: allow('notice.publish').input(z.object({ noticeId: f.id })).query(async ({ ctx, input }) => {
    const [notice] = await selectNotices(ctx).where(and(ofThisSociety(ctx), eq(notices.id, input.noticeId)))
    if (!notice) throw notFound('notice')
    const people = await peopleFor(ctx, notice)
    const marks = people.length ? await ctx.db.select().from(noticeReads).where(and(eq(noticeReads.noticeId, notice.id), inArray(noticeReads.userId, people.map((p) => p.userId)))) : []
    const byUser = new Map(marks.map((m) => [m.userId, m]))
    const list = people.map((p) => {
      const m = byUser.get(p.userId)
      return { ...p, readAt: m?.readAt ?? null, ackAt: m?.ackAt ?? null, answer: m?.rsvp ?? null, people: m?.rsvp === 'yes' ? m.people : 0 }
    })
    const steps = (p: (typeof list)[number]) => Number(p.readAt !== null) + Number(p.ackAt !== null)
    return {
      notice: show(notice, ctx.platform.now()),
      reach: list.length,
      read: list.filter((p) => p.readAt).length,
      acknowledged: list.filter((p) => p.ackAt).length,
      coming: list.reduce((n, p) => n + p.people, 0),
      notComing: list.filter((p) => p.answer === 'no').length,
      people: [...list].sort((a, b) => steps(a) - steps(b)).slice(0, PEOPLE_MAX),
      more: list.length > PEOPLE_MAX,
    }
  }),

  /** Takes a notice down everywhere, people's alerts included. */
  removeNotice: allow('notice.publish').input(z.object({ noticeId: f.id })).mutation(async ({ ctx, input }) => {
    const { db, society, me } = ctx
    const [n] = await db.select().from(notices).where(and(ofThisSociety(ctx), eq(notices.id, input.noticeId)))
    if (!n) throw notFound('notice')
    if (!n.societyId && !me.can('org.manage')) throw forbid('Head office sent this notice, so only head office can remove it.', 'यह सूचना मुख्यालय ने भेजी है, इसलिए इसे सिर्फ़ मुख्यालय हटा सकता है।')
    await db.transaction(async (tx) => {
      await tx.delete(notices).where(eq(notices.id, n.id))
      await tx.delete(notifications).where(and(eq(notifications.kind, 'notice'), eq(sql`${notifications.data}->>'noticeId'`, n.id)))
      await dropFile(tx, n.fileId)
    })
    await audit(db, me, 'notice.remove', 'notice', n.id, `${me.name} removed the notice "${n.title}"`, { body: n.body, audience: n.audience, publishedAt: n.createdAt })
    touch(ctx, society.orgId, n.societyId, ['community', 'society', 'me'])
    return { ok: true }
  }),

  // ── Polls ──────────────────────────────────────────────────────────
  /** Open polls, the one closing first on top, then closed ones with their results. */
  polls: member.input(z.object({ before: z.date().optional() })).query(async ({ ctx, input }) => {
    if (ctx.me.role === 'resident' && !ctx.me.unitIds.length) return { open: [], closed: [], more: false }
    const now = ctx.platform.now()
    const here = eq(polls.societyId, ctx.society.id)
    const open = input.before ? [] : await selectPolls(ctx.db).where(and(here, gt(polls.closesAt, now))).orderBy(asc(polls.closesAt)).limit(50)
    const closed = await selectPolls(ctx.db).where(and(here, input.before ? lt(polls.closesAt, input.before) : lte(polls.closesAt, now))).orderBy(desc(polls.closesAt)).limit(21)
    const shown = await showPolls(ctx, [...open, ...closed.slice(0, 20)])
    return { open: shown.filter((p) => p.open), closed: shown.filter((p) => !p.open), more: closed.length > 20 }
  }),

  /** One vote per flat. Anyone in it who may vote can change it until the poll closes. */
  vote: allow('poll.vote').input(z.object({ pollId: f.id, unitId: f.id, optionId: z.string().min(1).max(20) })).mutation(async ({ ctx, input }) => {
    const { me, society, platform } = ctx
    const home = (await myHomes(ctx)).find((h) => h.unitId === input.unitId)
    if (!home) throw notFound('flat')
    await ctx.db.transaction(async (tx) => {
      // Shared by voters but not with closing: a poll closes only after the votes under way are in, and nothing lands after it.
      const [poll] = await tx.select().from(polls).where(and(eq(polls.id, input.pollId), eq(polls.societyId, society.id))).for('share')
      if (!poll) throw notFound('poll')
      const now = platform.now()
      if (poll.closesAt <= now) throw refuse(...POLL_OVER)
      const why = whyNoVote(poll, home)
      if (why) throw refuse(...why)
      if (!poll.options.some((o) => o.id === input.optionId)) throw refuse('Choose one of the answers shown.', 'दिखाए गए जवाबों में से एक चुनें।')
      const said = { optionId: input.optionId, userId: me.userId, createdAt: now }
      await tx.insert(pollVotes).values({ pollId: poll.id, unitId: home.unitId, ...said }).onConflictDoUpdate({ target: [pollVotes.pollId, pollVotes.unitId], set: said })
    })
    tellVoters(ctx)
    return (await showPolls(ctx, await selectPolls(ctx.db).where(eq(polls.id, input.pollId))))[0]!
  }),

  createPoll: allow('poll.manage')
    .input(z.object({ question: f.need('the question', 'सवाल लिखें।', 200), detail: f.line(2000).default(''), options: z.array(f.need('an answer', 'जवाब लिखें।', 80)).min(2, say('Give at least two answers.', 'कम से कम दो जवाब लिखें।')).max(8, say('Eight answers at most.', 'आठ जवाब तक लिख सकते हैं।')), ownersOnly: z.boolean().default(false), hideUntilClosed: z.boolean().default(false), closesAt: z.date() }))
    .mutation(async ({ ctx, input }) => {
      const { db, society, me, platform } = ctx
      const now = platform.now()
      if (input.closesAt <= now) throw refuse('Choose a closing time that is still ahead.', 'बंद होने का समय आगे का चुनें।')
      if (new Set(input.options.map((o) => o.toLowerCase())).size !== input.options.length) throw refuse('Two of the answers are the same.', 'दो जवाब एक जैसे हैं।')
      const id = newId('pol')
      await db.insert(polls).values({ ...input, id, societyId: society.id, options: input.options.map((label, i) => ({ id: `o${i + 1}`, label })), createdBy: me.userId, createdAt: now })
      const people = await peopleFor(ctx, { audience: input.ownersOnly ? 'owners' : 'residents', towerId: null })
      await notify(ctx, { orgId: society.orgId, societyId: society.id, to: { ...asReaders(people), except: me.userId }, kind: 'poll_new', params: { question: input.question }, link: `/polls?id=${id}`, topic: 'notices', data: { pollId: id } })
      await audit(db, me, 'poll.create', 'poll', id, `${me.name} opened a poll${input.ownersOnly ? ' for owners' : ''}: ${input.question}`)
      tellVoters(ctx)
      return { id, reach: people.length }
    }),

  /** Closes a poll before its time. The result stands as it is. */
  closePoll: allow('poll.manage').input(z.object({ pollId: f.id })).mutation(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
    const mine = and(eq(polls.id, input.pollId), eq(polls.societyId, society.id))
    const now = platform.now()
    const [closed] = await db.update(polls).set({ closesAt: now }).where(and(mine, gt(polls.closesAt, now))).returning({ id: polls.id })
    const [poll] = await showPolls(ctx, await selectPolls(db).where(mine))
    if (!poll) throw notFound('poll')
    if (!closed) throw conflict('This poll has already closed.', 'यह वोटिंग पहले ही बंद हो चुकी है।')
    await audit(db, me, 'poll.close', 'poll', poll.id, `${me.name} closed the poll "${poll.question}" early, with ${plural(poll.flatsVoted, 'flat')} voting`)
    tellVoters(ctx)
    return poll
  }),

  // ── Documents ──────────────────────────────────────────────────────
  documents: member.input(z.object({ before: z.date().optional() })).query(async ({ ctx, input }) => {
    const found = await ctx.db
      .select({ id: documents.id, title: documents.title, category: documents.category, audience: documents.audience, fileId: documents.fileId, fileName: files.name, mime: files.mime, size: files.size, by: users.name, createdAt: documents.createdAt })
      .from(documents)
      .innerJoin(users, eq(users.id, documents.createdBy))
      .leftJoin(files, eq(files.id, documents.fileId))
      .where(and(eq(documents.societyId, ctx.society.id), await papersFor(ctx), input.before ? lt(documents.createdAt, input.before) : undefined))
      .orderBy(desc(documents.createdAt))
      .limit(101)
    return { items: found.slice(0, 100).map((d) => ({ ...d, to: audienceLabels[d.audience] })), more: found.length > 100 }
  }),

  addDocument: allow('document.manage')
    .input(z.object({ title: f.need('a title', 'टाइटल लिखें।', 120), category: z.enum(documents.category.enumValues), fileId: f.id, audience: z.enum(documents.audience.enumValues).default('residents') }))
    .mutation(async ({ ctx, input }) => {
      const { db, society, me, platform } = ctx
      const id = newId('doc')
      await db.insert(documents).values({ ...input, id, societyId: society.id, fileId: await ourFile(ctx, input.fileId), createdBy: me.userId, createdAt: platform.now() })
      await audit(db, me, 'document.add', 'document', id, `${me.name} added the document "${input.title}" for ${midSentence(audienceLabels[input.audience])}`)
      touch(ctx, society.orgId, society.id, ['community'])
      return { id }
    }),

  removeDocument: allow('document.manage').input(z.object({ documentId: f.id })).mutation(async ({ ctx, input }) => {
    const { db, society, me } = ctx
    const title = await db.transaction(async (tx) => {
      const [gone] = await tx.delete(documents).where(and(eq(documents.id, input.documentId), eq(documents.societyId, society.id))).returning()
      if (!gone) throw notFound('document')
      await dropFile(tx, gone.fileId)
      return gone.title
    })
    await audit(db, me, 'document.remove', 'document', input.documentId, `${me.name} removed the document "${title}"`)
    touch(ctx, society.orgId, society.id, ['community'])
    return { ok: true }
  }),

  // ── Pulse ──────────────────────────────────────────────────────────
  /** "Would you recommend living here?", once a quarter, to people who do live here. */
  pulse: member.query(async ({ ctx }) => {
    const { db, society, me, platform } = ctx
    const quarter = quarterOf(platform.now())
    if (!me.lives.length) return { quarter, due: false, asksFrom: null as string | null, answer: null }
    const [answer] = await db.select({ score: pulses.score, comment: pulses.comment, at: pulses.createdAt }).from(pulses).where(and(eq(pulses.societyId, society.id), eq(pulses.userId, me.userId), eq(pulses.quarter, quarter)))
    const asksAt = Math.min(...me.lives.map((h) => +h.since)) + SETTLES_IN_DAYS * 86_400_000
    const settled = +platform.now() >= asksAt
    return { quarter, due: !answer && settled, asksFrom: settled ? null : istDay(asksAt), answer: answer ?? null }
  }),

  answerPulse: member.input(z.object({ score: z.number().int().min(0, SCORES).max(10, SCORES), comment: f.line(500).default('') })).mutation(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
    const home = me.lives[0]
    if (!home) throw forbid('This question is for people who live here.', 'यह सवाल यहां रहने वालों के लिए है।')
    const id = newId('pls')
    const [saved] = await db.insert(pulses).values({ id, societyId: society.id, userId: me.userId, quarter: quarterOf(platform.now()), ...input, createdAt: platform.now() }).onConflictDoNothing().returning({ id: pulses.id })
    if (!saved) throw conflict('You have already answered this quarter. Thank you.', 'आप इस तिमाही का जवाब दे चुके हैं। धन्यवाद।')
    if (input.score <= UNHAPPY) {
      const [flat] = await db.select({ label: units.label }).from(units).where(eq(units.id, home.unitId))
      await notify(ctx, { orgId: society.orgId, societyId: society.id, to: { roles: ['admin'] }, kind: 'low_score', params: { score: input.score, unit: flat!.label }, link: `/pulse?id=${id}`, data: { pulseId: id } })
    }
    touch(ctx, society.orgId, society.id, ['community', 'society'], { userIds: [me.userId], roles: ['supervisor', 'accountant', ...OFFICE] })
    return { ok: true }
  }),

  /** The score by quarter, and what people said in one of them. Only those who call back see who said it; everyone else reads it without a name. */
  pulseResults: allow('society.dashboard').input(z.object({ quarter: z.string().regex(/^\d{4}-Q[1-4]$/, say('Choose a quarter.', 'तिमाही चुनें।')).optional() })).query(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
    const groups = await db
      .select({ quarter: pulses.quarter, score: pulses.score, n: count(), notCalled: sql`count(*) filter (where ${pulses.followedUpAt} is null)`.mapWith(Number) })
      .from(pulses)
      .where(eq(pulses.societyId, society.id))
      .groupBy(pulses.quarter, pulses.score)
      .orderBy(asc(pulses.quarter))
    const quarters = [...new Set(groups.map((g) => g.quarter))].slice(-8).map((quarter) => {
      const inIt = groups.filter((g) => g.quarter === quarter)
      const scores = inIt.flatMap((g) => Array<number>(g.n).fill(g.score))
      return {
        quarter,
        nps: nps(scores),
        answers: scores.length,
        happy: scores.filter((s) => s >= 9).length,
        unhappy: scores.filter((s) => s <= UNHAPPY).length,
        toCall: inIt.reduce((n, g) => n + (g.score <= UNHAPPY ? g.notCalled : 0), 0),
        /** How many gave each score, from 0 to 10. */
        spread: Array.from({ length: 11 }, (_, score) => inIt.find((g) => g.score === score)?.n ?? 0),
      }
    })
    const quarter = input.quarter ?? quarters.at(-1)?.quarter ?? quarterOf(platform.now())
    const found = await db
      .select({ id: pulses.id, userId: pulses.userId, score: pulses.score, comment: pulses.comment, at: pulses.createdAt, name: users.name, phone: users.phone, calledBy: caller.name, calledAt: pulses.followedUpAt, callNote: pulses.followUpNote })
      .from(pulses)
      .innerJoin(users, eq(users.id, pulses.userId))
      .leftJoin(caller, eq(caller.id, pulses.followedUpBy))
      .where(and(eq(pulses.societyId, society.id), eq(pulses.quarter, quarter)))
      .orderBy(desc(sql`${pulses.score} <= ${UNHAPPY}::int and ${pulses.followedUpAt} is null`), desc(pulses.createdAt))
      .limit(201)
    const named = me.can('people.manage')
    const flats = named && found.length
      ? await db.select({ userId: residents.userId, unit: units.label }).from(residents).innerJoin(units, eq(units.id, residents.unitId)).where(and(eq(residents.societyId, society.id), eq(residents.status, 'active'), isNotNull(residents.userId), inArray(residents.userId, found.map((p) => p.userId)))).orderBy(desc(residents.livesHere))
      : []
    return {
      quarter,
      quarters,
      answers: found.slice(0, 200).map(({ userId, name, phone, ...p }) => ({
        ...p,
        name: named ? name : null,
        unit: flats.find((x) => x.userId === userId)?.unit ?? null,
        phone: named ? phone : null,
        callNote: named ? p.callNote : null,
        toCall: p.score <= UNHAPPY && !p.calledAt,
      })),
      more: found.length > 200,
    }
  }),

  /** The office has called an unhappy resident back. */
  followUp: allow('people.manage').input(z.object({ pulseId: f.id, note: f.line(300).default('') })).mutation(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
    const it = and(eq(pulses.id, input.pulseId), eq(pulses.societyId, society.id))
    const [answer] = await db.select({ score: pulses.score, name: users.name, calledBy: caller.name }).from(pulses).innerJoin(users, eq(users.id, pulses.userId)).leftJoin(caller, eq(caller.id, pulses.followedUpBy)).where(it)
    if (!answer) throw notFound('answer')
    const [done] = await db.update(pulses).set({ followedUpBy: me.userId, followedUpAt: platform.now(), followUpNote: input.note }).where(and(it, isNull(pulses.followedUpAt))).returning({ id: pulses.id })
    if (!done) throw conflict(`${answer.calledBy ?? 'Someone else'} has already called them back.`, `${answer.calledBy ?? 'किसी और'} ने उन्हें पहले ही फ़ोन कर लिया है।`)
    await audit(db, me, 'pulse.followup', 'pulse', input.pulseId, `${me.name} called ${answer.name} back about a score of ${answer.score} out of 10${input.note ? `: ${input.note}` : ''}`)
    touch(ctx, society.orgId, society.id, ['community'], { roles: ['supervisor', 'accountant', ...OFFICE] })
    return { ok: true }
  }),
})
