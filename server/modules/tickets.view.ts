import { and, asc, desc, eq, gte, isNotNull, isNull, ne, notInArray, or, sql, type SQL } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { subOf } from '@shared/catalog'
import { maskPhone } from '@shared/forms'
import { plural } from '@shared/money'
import type { Pair } from '@shared/say'
import { DAY, HOUR } from '@shared/time'
import { isOpen, statusHi, statusShort, TICKET_FLOW, ticketActions, type TicketAction, type TicketActor, type TicketStatus } from '@shared/tickets'
import { sinceIn } from '../core/context'
import type { Audience } from '../core/notify'
import { conflict, forbid, mustBeGrown, notFound, refuse, type InSociety } from '../core/trpc'
import { schema, type Db } from '../db/client'

const { tickets, ticketEvents, ticketPhotos, ticketFollowers, units, users, residents, assets, stockItems, stockMoves, charges } = schema
const worker = alias(users, 'worker')
const raiser = alias(users, 'raiser')

export const REMIND_EVERY = 4 * HOUR
const EVENTS_SHOWN = 200

/** The promised time in SQL: the deadline, moved by as much as holds have moved it. */
export const dueAt = sql`(${tickets.resolveBy} + ${tickets.heldMs} * interval '1 millisecond')`

/** A wait begins when the job is put on hold. It ends when work goes on, somebody else gets the job, or it is taken back from a person who is away. */
export const ofWaits = (e: string) => sql.raw(`(${e}.kind in ('held', 'resumed', 'assigned') or ${e}.data ->> 'offHold' = 'true')`)
/** How long a complaint really stood on hold, in milliseconds. `heldMs` is how far that moved the deadline, which can be a whole night more. */
export const waitedMs = sql`(select coalesce(sum(extract(epoch from w.ended - w.began)), 0) * 1000 from (select e.kind, e.created_at as began, lead(e.created_at) over (order by e.created_at, e.id) as ended from ticket_events e where e.ticket_id = tickets.id and ${ofWaits('e')}) w where w.kind = 'held')`
/** Every wait since the complaint was raised or last reopened, oldest first. One that is still going on has no end. */
export async function waitsOf(db: Db, t: { id: string; clockFrom: Date }): Promise<{ from: Date; to: Date | null }[]> {
  const steps = await db
    .select({ kind: ticketEvents.kind, at: ticketEvents.createdAt })
    .from(ticketEvents)
    .where(and(eq(ticketEvents.ticketId, t.id), gte(ticketEvents.createdAt, t.clockFrom), ofWaits('ticket_events')))
    .orderBy(asc(ticketEvents.createdAt), asc(ticketEvents.id))
  return steps.flatMap((s, i) => (s.kind === 'held' ? [{ from: s.at, to: steps[i + 1]?.at ?? null }] : []))
}

/** What lists, boards and phones all show about a complaint. */
export const itemColumns = {
  id: tickets.id, number: tickets.number, title: tickets.title, category: tickets.category, sub: tickets.sub, place: tickets.place, unitId: tickets.unitId, unit: units.label, priority: tickets.priority, status: tickets.status, source: tickets.source,
  assignee: { id: worker.id, name: worker.name, phone: worker.phone },
  createdAt: tickets.createdAt, respondBy: tickets.respondBy, respondedAt: tickets.respondedAt, resolveBy: tickets.resolveBy, heldAt: tickets.heldAt, heldMs: tickets.heldMs, holdReason: tickets.holdReason,
  slotFrom: tickets.slotFrom, slotTo: tickets.slotTo, resolvedAt: tickets.resolvedAt, closedAt: tickets.closedAt, rating: tickets.rating, reopens: tickets.reopens, visits: tickets.visits, escalation: tickets.escalation, defect: tickets.defect,
  clockFrom: sql`coalesce(case when ${tickets.reopens} > 0 then (select max(${ticketEvents.createdAt}) from ${ticketEvents} where ${ticketEvents.ticketId} = ${tickets.id} and ${ticketEvents.kind} = 'reopened') end, ${tickets.createdAt})`.mapWith(tickets.createdAt),
  holdUntil: sql`case when ${tickets.status} = 'on_hold' then (select ${ticketEvents.data} ->> 'until' from ${ticketEvents} where ${ticketEvents.ticketId} = ${tickets.id} and ${ticketEvents.kind} = 'held' order by ${ticketEvents.createdAt} desc limit 1) end`.mapWith((v: string) => new Date(v)) as SQL<Date | null>,
  followers: sql`(select count(*) from ${ticketFollowers} where ${ticketFollowers.ticketId} = ${tickets.id})`.mapWith(Number),
  photoId: sql<string | null>`(select ${ticketPhotos.fileId} from ${ticketPhotos} where ${ticketPhotos.ticketId} = ${tickets.id} and ${ticketPhotos.stage} = 'issue' order by ${ticketPhotos.createdAt}, ${ticketPhotos.id} limit 1)`,
}
export const selectItems = (db: Db) => db.select(itemColumns).from(tickets).leftJoin(units, eq(units.id, tickets.unitId)).leftJoin(worker, eq(worker.id, tickets.assigneeId))
/** Who to call before going up. */
const contact = { name: tickets.contactName, phone: tickets.contactPhone }
/** Nobody to call about something the system found by itself. */
export const someone = <C extends { name: string; phone: string }>(c: C): C | null => (c.name || c.phone ? c : null)
/** The same, with what the person at the door needs to know. */
export const selectJobs = (db: Db) => db.select({ ...itemColumns, detail: tickets.detail, contact }).from(tickets).leftJoin(units, eq(units.id, tickets.unitId)).leftJoin(worker, eq(worker.id, tickets.assigneeId))
export { worker as assigneeUser }
type Item = Awaited<ReturnType<typeof selectItems>>[number]

/** Adds the promised time, and keeps full phone numbers away from the gate. */
export const present = <T extends Item>(ctx: InSociety, t: T) => ({
  ...t,
  dueAt: new Date(t.resolveBy.getTime() + t.heldMs),
  assignee: t.assignee && ctx.me.role === 'guard' ? { ...t.assignee, phone: maskPhone(t.assignee.phone) } : t.assignee,
})

/** Complaints about people or money stay between whoever raised them and the office, though no flat is named. */
const PRIVATE = ['security.wrong_parking', 'security.guard', 'security.noise', 'other.billing', 'other.app']
/** Everyone in the society may read this one and say "me too". */
export const isShared = sql<boolean>`(${isNull(tickets.unitId)} and ${notInArray(sql`${tickets.category} || '.' || ${tickets.sub}`, PRIVATE)})`

/**
 * This person's own complaints. For staff, what they raised. For residents, what they raised about a shared area and what is
 * about a flat of theirs. That one goes with the flat: a family that leaves leaves it behind, and the next family sees it if
 * it was still open when they came, because somebody has to let the crew in. What was over by then stays with those before them.
 */
export function isMine(ctx: InSociety): SQL<boolean> {
  const { me } = ctx
  const raised = eq(tickets.raisedBy, me.userId)
  if (me.role !== 'resident') return sql<boolean>`(${raised})`
  const aboutMyFlats = me.belongs.map(({ unitId, since }) =>
    and(
      eq(tickets.unitId, unitId),
      or(raised, gte(tickets.createdAt, since), notInArray(tickets.status, ['closed', 'cancelled']), sql`coalesce(${tickets.closedAt}, ${tickets.updatedAt}) >= ${since.toISOString()}::timestamptz`),
    ),
  )
  return sql<boolean>`(${or(and(isNull(tickets.unitId), raised), ...aboutMyFlats)})`
}

/** Who may read a complaint, and so open its photos. `ticketDetail` then cuts it to what each of them may know. */
export function mayRead(ctx: InSociety): SQL | undefined {
  const { me } = ctx
  if (me.can('ticket.viewAll')) return undefined
  const given = sql`exists (select 1 from ${ticketEvents} where ${ticketEvents.ticketId} = ${tickets.id} and ${ticketEvents.kind} = 'assigned' and ${ticketEvents.data} ->> 'toUserId' = ${me.userId})`
  // Neither shared nor about a flat: that is somebody's conduct or somebody's money, and the crew only knows of it when the job is theirs.
  return or(isShared, isMine(ctx), me.can('ticket.work') ? or(isNotNull(tickets.unitId), eq(tickets.assigneeId, me.userId), given) : undefined)
}

/**
 * What `ownersOf` needs to know: whether anyone lives in the flat, whether whoever raised it belongs there, and whether they did so as a resident.
 * Only for queries that join other tables: alone, the column names would not say whose they are.
 */
export const belongs = {
  occupied: sql<boolean>`exists (select 1 from ${residents} where ${residents.unitId} = ${tickets.unitId} and ${residents.status} = 'active' and ${residents.livesHere})`,
  raisedFromFlat: sql<boolean>`exists (select 1 from ${residents} where ${residents.unitId} = ${tickets.unitId} and ${residents.status} = 'active' and ${residents.userId} = ${tickets.raisedBy})`,
  byResident: sql<boolean>`exists (select 1 from ${ticketEvents} where ${ticketEvents.ticketId} = ${tickets.id} and ${ticketEvents.kind} = 'created' and ${ticketEvents.actorRole} = 'resident')`,
}
/**
 * Whose complaint it is: whoever reported a shared area, or else the people living in the flat. While nobody does, it is
 * its owner's. An owner who has let the flat only hears about what they raised themselves.
 */
export const ownersOf = (t: { unitId: string | null; raisedBy: string; occupied: boolean; raisedFromFlat: boolean; byResident: boolean }): Audience =>
  t.unitId ? { unitIds: [t.unitId], livingThere: t.occupied, residentIds: t.raisedFromFlat ? [t.raisedBy] : [] } : t.byResident ? { residentIds: [t.raisedBy] } : { userIds: [t.raisedBy] }

/** A complaint with everything the rules look at. Only ever returned through `ticketDetail`: it holds the closing code. */
export async function findTicket(ctx: InSociety, id: string) {
  const { me, society } = ctx
  const [t] = await ctx.db
    .select({
      ...itemColumns,
      detail: tickets.detail, assigneeId: tickets.assigneeId, raisedBy: tickets.raisedBy, raiser: raiser.name, contact, startedAt: tickets.startedAt, fixNote: tickets.fixNote, ratingNote: tickets.ratingNote,
      closeCode: tickets.closeCode, closedWithCode: tickets.closedWithCode, asset: { id: assets.id, name: assets.name, code: assets.code },
      handsOn: sql<boolean>`exists (select 1 from ${ticketEvents} where ${ticketEvents.ticketId} = ${tickets.id} and ${ticketEvents.actorId} = ${me.userId} and ${ticketEvents.kind} in ('started', 'resolved'))`,
      mine: isMine(ctx),
      shared: isShared,
      ...belongs,
    })
    .from(tickets)
    .innerJoin(raiser, eq(raiser.id, tickets.raisedBy))
    .leftJoin(units, eq(units.id, tickets.unitId))
    .leftJoin(worker, eq(worker.id, tickets.assigneeId))
    .leftJoin(assets, eq(assets.id, tickets.assetId))
    .where(and(eq(tickets.id, id), eq(tickets.societyId, society.id), mayRead(ctx)))
  if (!t) throw notFound('complaint')
  return t
}
export type Ticket = Awaited<ReturnType<typeof findTicket>>

/** An owner who has let the flat still belongs to it: they pay its bills, so they may look on. */
export const isMyFlat = (ctx: InSociety, t: Pick<Ticket, 'unitId' | 'mine'>): boolean => t.mine && t.unitId !== null && ctx.me.unitIds.includes(t.unitId)
/** Their home, or a flat of theirs that stands empty. */
const isHome = (ctx: InSociety, t: Ticket): boolean => isMyFlat(ctx, t) && (!t.occupied || ctx.me.lives.some((home) => home.unitId === t.unitId))
/** They answer for the flat it is about. A child does so only for what it has reported itself. */
const answersFor = (ctx: InSociety, t: Ticket): boolean => isHome(ctx, t) && !ctx.me.child
/** They raised it, and have not left the flat it is about. */
const raisedIt = (ctx: InSociety, t: Ticket): boolean => t.raisedBy === ctx.me.userId && t.mine
/** When this household came, or this owner, when the complaint was made by somebody before them. */
function takenOver(ctx: InSociety, t: Ticket): Date | null {
  const since = sinceIn(ctx.me, t.unitId)
  return since && t.createdAt < since && t.raisedBy !== ctx.me.userId ? since : null
}
/** The person the work was for. Office staff who typed in a phone call are not, so they never confirm or rate in the resident's name. */
export const isServed = (ctx: InSociety, t: Ticket): boolean => answersFor(ctx, t) || (raisedIt(ctx, t) && (t.unitId === null || ctx.me.role === 'resident'))
/** They did this job, or said it was done. */
export const didTheWork = (ctx: InSociety, t: Ticket): boolean => t.assigneeId === ctx.me.userId || t.handsOn

/** What this person is to this complaint. A supervisor doing the job themselves is both worker and desk. */
export function actorsOf(ctx: InSociety, t: Ticket): TicketActor[] {
  const { me } = ctx
  const actors: TicketActor[] = []
  if (t.assigneeId === me.userId && me.can('ticket.work')) actors.push('worker')
  if (me.can('ticket.triage')) actors.push('desk')
  if (raisedIt(ctx, t) || answersFor(ctx, t)) actors.push('owner')
  return actors
}

/** The rules a status table cannot express, as what to tell the person. Null when nothing stands in the way. */
function whyNot(ctx: InSociety, t: Ticket, action: TicketAction): Pair | null {
  const { me, society, platform } = ctx
  if (action === 'close' && didTheWork(ctx, t)) return ['You cannot close your own work. Ask the resident to confirm it or read you their code. In shared areas the helpdesk confirms.', 'अपना किया काम आप खुद बंद नहीं कर सकते। निवासी से पुष्टि करने या कोड बताने को कहें। साझा जगहों में पुष्टि हेल्पडेस्क करता है।']
  if (action === 'close' && me.role === 'technician') return ['Only the resident or the helpdesk can close a job.', 'काम को सिर्फ़ निवासी या हेल्पडेस्क बंद कर सकते हैं।']
  if (action === 'hold' && t.priority === 'emergency') return ['An emergency cannot be put on hold. Call for more help instead.', 'इमरजेंसी को रोका नहीं जा सकता। मदद के लिए किसी और को बुलाएं।']
  if (action === 'assign' && t.status === 'in_progress') return ['Work has already started. Put the job on hold before giving it to someone else.', 'काम शुरू हो चुका है। किसी और को देने से पहले इसे रोकें।']
  if (action === 'reopen' && t.closedAt && platform.now() > reopenUntil(ctx, t.closedAt)) {
    const { reopenDays } = society.settings.helpdesk
    return [`This was closed more than ${plural(reopenDays, 'day')} ago. Please raise a new complaint.`, `इसे बंद हुए ${reopenDays} दिन से ज़्यादा हो गए। कृपया नई शिकायत करें।`]
  }
  return null
}
const reopenUntil = (ctx: InSociety, closedAt: Date) => new Date(closedAt.getTime() + ctx.society.settings.helpdesk.reopenDays * DAY)

/** Every step this person may take right now: what the buttons show and what the server accepts are the same thing. */
export const allowedActions = (ctx: InSociety, t: Ticket): TicketAction[] =>
  [...new Set(actorsOf(ctx, t).flatMap((who) => ticketActions(t.status, who)))].filter((a) => !whyNot(ctx, t, a))

/** The status this step leads to, or a plain reason why this person cannot take it. */
export function mustAllow(ctx: InSociety, t: Ticket, action: TicketAction): TicketStatus {
  const { by, from, to } = TICKET_FLOW[action]
  const actors = actorsOf(ctx, t)
  const why = actors.length ? whyNot(ctx, t, action) : null
  if (why) throw refuse(...why)
  if (!actors.some((a) => by.includes(a))) {
    if (by.includes('owner')) mustBeGrown(ctx.me)
    throw by.includes('owner')
      ? forbid('Only the resident or the office can do that.', 'यह सिर्फ़ निवासी या ऑफिस कर सकते हैं।')
      : by.includes('desk')
        ? forbid('Only the person who has this job, or the office, can do that.', 'यह सिर्फ़ वही कर सकते हैं जिनके पास यह काम है, या ऑफिस।')
        : forbid('Only the person who has this job can do that.', 'यह सिर्फ़ वही कर सकते हैं जिनके पास यह काम है।')
  }
  if (!from.includes(t.status)) throw conflict(`This complaint is "${statusShort[t.status]}" now, so that cannot be done.`, `इस शिकायत पर अब "${statusHi[t.status]}" लिखा है, इसलिए यह नहीं हो सकता।`)
  return to
}

/** Parts and labour go on while the work is under way, by whoever is doing it or runs the shift. */
export const canCharge = (ctx: InSociety, t: Ticket): boolean => (t.status === 'in_progress' || t.status === 'on_hold') && actorsOf(ctx, t).some((a) => a !== 'owner') && ctx.me.can('ticket.work')
export const labourFor = (t: Pick<Ticket, 'unitId' | 'defect' | 'category' | 'sub'>): number | null => (t.unitId && !t.defect ? (subOf(t.category, t.sub)?.labourPaise ?? null) : null)
export const canRate = (ctx: InSociety, t: Ticket): boolean => isServed(ctx, t) && !didTheWork(ctx, t) && !ctx.me.can('ticket.work')

/** What the app wrote into the story by itself carries its Hindi along. What people wrote stays as it is. */
const inTheirWords = (ctx: InSociety, e: { note: string; data: Record<string, unknown> | null }): string => ctx.t(e.note, typeof e.data?.hi === 'string' ? e.data.hi : e.note)

/** `Raju Kumar` to `Raju`, and `Md. Imran Khan` to `Md. Imran`. */
const firstName = (name: string): string => /^((md|mohd|dr|smt|shri|mr|mrs|ms)\.?\s+)?\S+/i.exec(name)?.[0] ?? name

/** One complaint in full, cut to what this person may know. */
export async function ticketDetail(ctx: InSociety, id: string) {
  const { db, me, society, platform } = ctx
  const now = platform.now()
  const t = await findTicket(ctx, id)
  const { closeCode, raisedBy, raiser: raisedByName, shared, mine: _mine, handsOn: _handsOn, assigneeId: _assigneeId, raisedFromFlat: _raisedFromFlat, byResident: _byResident, occupied: _occupied, ...shown } = t
  const actors = actorsOf(ctx, t)
  const oversees = me.can('ticket.viewAll') || me.can('ticket.work')
  const insider = actors.length > 0 || oversees || isMyFlat(ctx, t)
  // Neighbours looking at a shared area learn what is being done about it, not who complained. Neither does a committee member,
  // who looks after complaints and not after who among the neighbours made them.
  const knowsWho = actors.length > 0 || isMyFlat(ctx, t) || (oversees && me.role !== 'resident')
  // A new family takes over what is still broken, and not what the last one said about it or who they were.
  const since = takenOver(ctx, t)
  const wasTheirs = (e: { role: string; createdAt: Date }) => since !== null && e.role === 'resident' && e.createdAt < since
  // A rating is between the people served, whoever did the work and the office. Not for colleagues, not for neighbours.
  const seesRating = actors.length > 0 || me.can('ticket.viewAll')
  const mask = (phone: string) => (me.role === 'guard' ? maskPhone(phone) : phone)

  const [events, photos, parts, bills, [follow]] = await Promise.all([
    db
      .select({ id: ticketEvents.id, kind: ticketEvents.kind, note: ticketEvents.note, data: ticketEvents.data, internal: ticketEvents.internal, by: users.name, role: ticketEvents.actorRole, createdAt: ticketEvents.createdAt })
      .from(ticketEvents)
      .leftJoin(users, eq(users.id, ticketEvents.actorId))
      .where(and(eq(ticketEvents.ticketId, id), me.role === 'resident' ? eq(ticketEvents.internal, false) : undefined, seesRating ? undefined : ne(ticketEvents.kind, 'rated')))
      .orderBy(desc(ticketEvents.createdAt), desc(ticketEvents.id))
      .limit(EVENTS_SHOWN + 1),
    db
      .select({ id: ticketPhotos.fileId, stage: ticketPhotos.stage, by: users.name, createdAt: ticketPhotos.createdAt })
      .from(ticketPhotos)
      .leftJoin(users, eq(users.id, ticketPhotos.byUserId))
      .where(eq(ticketPhotos.ticketId, id))
      .orderBy(asc(ticketPhotos.createdAt), asc(ticketPhotos.id))
      .limit(60),
    db
      .select({ id: stockMoves.id, itemId: stockItems.id, name: stockItems.name, unit: stockItems.unit, qty: sql`-${stockMoves.delta}`.mapWith(Number), by: users.name, createdAt: stockMoves.createdAt })
      .from(stockMoves)
      .innerJoin(stockItems, eq(stockItems.id, stockMoves.itemId))
      .leftJoin(users, eq(users.id, stockMoves.byUserId))
      .leftJoin(ticketEvents, eq(ticketEvents.id, stockMoves.id))
      .where(and(eq(stockMoves.ticketId, id), eq(stockMoves.reason, 'used'), sql`coalesce(${ticketEvents.data} ->> 'undone', '') <> 'true'`))
      .orderBy(asc(stockMoves.createdAt), asc(stockMoves.id))
      .limit(100),
    db
      .select({ id: charges.id, label: charges.label, amountPaise: charges.amountPaise, invoiceId: charges.invoiceId, waivedAt: charges.waivedAt, createdAt: charges.createdAt })
      .from(charges)
      .where(and(eq(charges.source, 'ticket'), eq(charges.sourceId, id), eq(charges.societyId, society.id)))
      .orderBy(asc(charges.createdAt), asc(charges.id))
      .limit(100),
    db.select({ at: ticketFollowers.createdAt }).from(ticketFollowers).where(and(eq(ticketFollowers.ticketId, id), eq(ticketFollowers.userId, me.userId))),
  ])

  const story = events.slice(0, EVENTS_SHOWN).toReversed().map((e) => ({ ...e, note: inTheirWords(ctx, e) }))
  const lastReminder = events.find((e) => e.kind === 'reminded')?.createdAt
  const remindAgainAt = lastReminder && now.getTime() - lastReminder.getTime() < REMIND_EVERY ? new Date(lastReminder.getTime() + REMIND_EVERY) : null
  const labourAdded = events.some((e) => e.kind === 'part' && e.data?.labour === true && e.data?.undone !== true)
  const seesMoney = me.role !== 'guard' && (oversees || isMyFlat(ctx, t))
  const over = t.status === 'closed' || t.status === 'cancelled'
  const showsRating = seesRating && !events.some((e) => e.kind === 'rated' && wasTheirs(e))
  const { autoCloseHours } = society.settings.helpdesk
  return {
    ...present(ctx, shown),
    detail: since ? '' : t.detail,
    rating: showsRating ? t.rating : null,
    ratingNote: showsRating ? t.ratingNote : '',
    /** The one person to call about this. */
    owner: t.assignee && { name: firstName(t.assignee.name), phone: mask(t.assignee.phone) },
    raisedBy: knowsWho && !since ? raisedByName : null,
    raisedByMe: raisedBy === me.userId,
    contact: !since && (actors.length > 0 || me.role === 'hq') ? someone({ name: t.contact.name, phone: mask(t.contact.phone) }) : null,
    /** Read out to the crew when the work is really done. Only the flat ever sees it, never the person doing the job, and only while it still opens something. */
    closeCode: isMyFlat(ctx, t) && actors.includes('owner') && isOpen(t.status) && !didTheWork(ctx, t) ? closeCode : null,
    you: { worker: actors.includes('worker'), desk: actors.includes('desk'), owner: actors.includes('owner') },
    can: allowedActions(ctx, t),
    canRate: canRate(ctx, t) && t.rating === null && (t.status === 'resolved' || t.status === 'closed'),
    canRemind: actors.includes('owner') && isOpen(t.status) && !remindAgainAt,
    remindAgainAt,
    canAddParts: canCharge(ctx, t),
    /** What `addLabour` would charge the flat, or null when there is nothing to add. */
    labourPaise: canCharge(ctx, t) && !labourAdded ? labourFor(t) : null,
    canFollow: shared && !over && raisedBy !== me.userId,
    following: Boolean(follow),
    closesItselfAt: t.status === 'resolved' && t.resolvedAt && autoCloseHours ? new Date(t.resolvedAt.getTime() + autoCloseHours * HOUR) : null,
    reopenUntil: t.status === 'closed' && t.closedAt ? reopenUntil(ctx, t.closedAt) : null,
    photos: photos.map((p) => (knowsWho && !(since && p.createdAt < since) ? p : { ...p, by: null })),
    parts: insider ? parts : [],
    charges: seesMoney ? bills.map(({ invoiceId, waivedAt, ...c }) => ({ ...c, state: waivedAt ? ('waived' as const) : invoiceId ? ('billed' as const) : ('next_bill' as const) })) : [],
    events: story
      .filter((e) => !wasTheirs(e) || (e.kind !== 'comment' && e.kind !== 'rated'))
      .map((e) => (wasTheirs(e) ? { ...e, by: null, note: '' } : { ...e, by: knowsWho || e.role !== 'resident' ? e.by : null })),
    olderEvents: events.length > EVENTS_SHOWN,
  }
}
