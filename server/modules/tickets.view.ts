import { and, asc, desc, eq, isNull, ne, notInArray, sql, type SQL } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { subOf } from '@shared/catalog'
import { maskPhone } from '@shared/forms'
import { plural } from '@shared/money'
import { DAY, HOUR } from '@shared/time'
import { isOpen, statusShort, TICKET_FLOW, ticketActions, type TicketAction, type TicketActor, type TicketStatus } from '@shared/tickets'
import type { Audience } from '../core/notify'
import { conflict, forbid, notFound, refuse, type InSociety } from '../core/trpc'
import { schema, type Db } from '../db/client'

const { tickets, ticketEvents, ticketPhotos, ticketFollowers, units, users, residents, assets, stockItems, stockMoves, charges } = schema
const worker = alias(users, 'worker')
const raiser = alias(users, 'raiser')

export const REMIND_EVERY = 4 * HOUR
const EVENTS_SHOWN = 200

/** The promised time in SQL: the deadline, moved by as much as holds have moved it. */
export const dueAt = sql`(${tickets.resolveBy} + ${tickets.heldMs} * interval '1 millisecond')`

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
 * What `ownersOf` needs to know: whether anyone lives in the flat, and whether whoever raised it belongs there.
 * Only for queries that join other tables: alone, the column names would not say whose they are.
 */
export const belongs = {
  occupied: sql<boolean>`exists (select 1 from ${residents} where ${residents.unitId} = ${tickets.unitId} and ${residents.status} = 'active' and ${residents.livesHere})`,
  raisedFromFlat: sql<boolean>`exists (select 1 from ${residents} where ${residents.unitId} = ${tickets.unitId} and ${residents.status} = 'active' and ${residents.userId} = ${tickets.raisedBy})`,
}
/**
 * Whose complaint it is: whoever reported a shared area, or else the people living in the flat. While nobody does, it is
 * its owner's. An owner who has let the flat only hears about what they raised themselves.
 */
export const ownersOf = (t: { unitId: string | null; raisedBy: string; occupied: boolean; raisedFromFlat: boolean }): { userIds: string[] } & Audience =>
  t.unitId ? { unitIds: [t.unitId], livingThere: t.occupied, userIds: t.raisedFromFlat ? [t.raisedBy] : [] } : { userIds: [t.raisedBy] }

/** A complaint with everything the rules look at. Only ever returned through `ticketDetail`: it holds the closing code. */
export async function findTicket(ctx: InSociety, id: string) {
  const { me, society } = ctx
  const [t] = await ctx.db
    .select({
      ...itemColumns,
      detail: tickets.detail, assigneeId: tickets.assigneeId, raisedBy: tickets.raisedBy, raiser: raiser.name, contact, startedAt: tickets.startedAt, fixNote: tickets.fixNote, ratingNote: tickets.ratingNote,
      closeCode: tickets.closeCode, closedWithCode: tickets.closedWithCode, asset: { id: assets.id, name: assets.name, code: assets.code },
      handsOn: sql<boolean>`exists (select 1 from ${ticketEvents} where ${ticketEvents.ticketId} = ${tickets.id} and ${ticketEvents.actorId} = ${me.userId} and ${ticketEvents.kind} in ('started', 'resolved'))`,
      shared: isShared,
      ...belongs,
    })
    .from(tickets)
    .innerJoin(raiser, eq(raiser.id, tickets.raisedBy))
    .leftJoin(units, eq(units.id, tickets.unitId))
    .leftJoin(worker, eq(worker.id, tickets.assigneeId))
    .leftJoin(assets, eq(assets.id, tickets.assetId))
    .where(and(eq(tickets.id, id), eq(tickets.societyId, society.id)))
  if (!t) throw notFound('complaint')
  if (!t.shared && !me.can('ticket.viewAll') && !me.can('ticket.work') && t.raisedBy !== me.userId && !isMyFlat(ctx, t)) throw notFound('complaint')
  return t
}
export type Ticket = Awaited<ReturnType<typeof findTicket>>

/** An owner who has let the flat still belongs to it: they pay its bills, so they may look on. */
export const isMyFlat = (ctx: InSociety, t: { unitId: string | null }): boolean => t.unitId !== null && ctx.me.unitIds.includes(t.unitId)
/** Their home, or a flat of theirs that stands empty. */
const isHome = (ctx: InSociety, t: Ticket): boolean => ctx.me.lives.some((home) => home.unitId === t.unitId) || (isMyFlat(ctx, t) && !t.occupied)
/** The person the work was for. Office staff who typed in a phone call are not, so they never confirm or rate in the resident's name. */
export const isServed = (ctx: InSociety, t: Ticket): boolean => isHome(ctx, t) || (t.raisedBy === ctx.me.userId && (t.unitId === null || ctx.me.role === 'resident'))
/** They did this job, or said it was done. */
export const didTheWork = (ctx: InSociety, t: Ticket): boolean => t.assigneeId === ctx.me.userId || t.handsOn

/** What this person is to this complaint. A supervisor doing the job themselves is both worker and desk. */
export function actorsOf(ctx: InSociety, t: Ticket): TicketActor[] {
  const { me } = ctx
  const actors: TicketActor[] = []
  if (t.assigneeId === me.userId && me.can('ticket.work')) actors.push('worker')
  if (me.can('ticket.triage')) actors.push('desk')
  if (t.raisedBy === me.userId || isHome(ctx, t)) actors.push('owner')
  return actors
}

/** The rules a status table cannot express, as what to tell the person. Null when nothing stands in the way. */
function whyNot(ctx: InSociety, t: Ticket, action: TicketAction): string | null {
  const { me, society, platform } = ctx
  if (action === 'close' && didTheWork(ctx, t)) return 'You cannot close your own work. Ask the resident to confirm it or read you their code. In shared areas the helpdesk confirms.'
  if (action === 'close' && me.role === 'technician') return 'Only the resident or the helpdesk can close a job.'
  if (action === 'hold' && t.priority === 'emergency') return 'An emergency cannot be put on hold. Call for more help instead.'
  if (action === 'assign' && t.status === 'in_progress') return 'Work has already started. Put the job on hold before giving it to someone else.'
  if (action === 'reopen' && t.closedAt && platform.now() > reopenUntil(ctx, t.closedAt)) return `This was closed more than ${plural(society.settings.helpdesk.reopenDays, 'day')} ago. Please raise a new complaint.`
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
  if (why) throw refuse(why)
  if (!actors.some((a) => by.includes(a))) throw forbid(by.includes('owner') ? 'Only the resident or the office can do that.' : by.includes('desk') ? 'Only the person who has this job, or the office, can do that.' : 'Only the person who has this job can do that.')
  if (!from.includes(t.status)) throw conflict(`This complaint is "${statusShort[t.status]}" now, so that cannot be done.`)
  return to
}

/** Parts and labour go on while the work is under way, by whoever is doing it or runs the shift. */
export const canCharge = (ctx: InSociety, t: Ticket): boolean => (t.status === 'in_progress' || t.status === 'on_hold') && actorsOf(ctx, t).some((a) => a !== 'owner') && ctx.me.can('ticket.work')
export const labourFor = (t: Pick<Ticket, 'unitId' | 'defect' | 'category' | 'sub'>): number | null => (t.unitId && !t.defect ? (subOf(t.category, t.sub)?.labourPaise ?? null) : null)
export const canRate = (ctx: InSociety, t: Ticket): boolean => isServed(ctx, t) && !didTheWork(ctx, t) && !ctx.me.can('ticket.work')

/** `Raju Kumar` to `Raju`, and `Md. Imran Khan` to `Md. Imran`. */
const firstName = (name: string): string => /^((md|mohd|dr|smt|shri|mr|mrs|ms)\.?\s+)?\S+/i.exec(name)?.[0] ?? name

/** One complaint in full, cut to what this person may know. */
export async function ticketDetail(ctx: InSociety, id: string) {
  const { db, me, society, platform } = ctx
  const now = platform.now()
  const t = await findTicket(ctx, id)
  const { closeCode, raisedBy, raiser: raisedByName, shared, handsOn: _handsOn, assigneeId: _assigneeId, raisedFromFlat: _raisedFromFlat, occupied: _occupied, ...shown } = t
  const actors = actorsOf(ctx, t)
  const oversees = me.can('ticket.viewAll') || me.can('ticket.work')
  // Neighbours looking at a shared area learn what is being done about it, not who complained.
  const insider = actors.length > 0 || oversees || isMyFlat(ctx, t)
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

  const story = events.slice(0, EVENTS_SHOWN).toReversed()
  const lastReminder = events.find((e) => e.kind === 'reminded')?.createdAt
  const remindAgainAt = lastReminder && now.getTime() - lastReminder.getTime() < REMIND_EVERY ? new Date(lastReminder.getTime() + REMIND_EVERY) : null
  const labourAdded = events.some((e) => e.kind === 'part' && e.data?.labour === true && e.data?.undone !== true)
  const seesMoney = me.role !== 'guard' && (oversees || isMyFlat(ctx, t))
  const over = t.status === 'closed' || t.status === 'cancelled'
  const { autoCloseHours } = society.settings.helpdesk
  return {
    ...present(ctx, shown),
    rating: seesRating ? t.rating : null,
    ratingNote: seesRating ? t.ratingNote : '',
    /** The one person to call about this. */
    owner: t.assignee && { name: firstName(t.assignee.name), phone: mask(t.assignee.phone) },
    raisedBy: insider ? raisedByName : null,
    raisedByMe: raisedBy === me.userId,
    contact: actors.length > 0 || me.role === 'hq' ? someone({ name: t.contact.name, phone: mask(t.contact.phone) }) : null,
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
    photos: insider ? photos : photos.map((p) => ({ ...p, by: null })),
    parts: insider ? parts : [],
    charges: seesMoney ? bills.map(({ invoiceId, waivedAt, ...c }) => ({ ...c, state: waivedAt ? ('waived' as const) : invoiceId ? ('billed' as const) : ('next_bill' as const) })) : [],
    events: story.map((e) => ({ ...e, by: insider || e.role !== 'resident' ? e.by : null })),
    olderEvents: events.length > EVENTS_SHOWN,
  }
}
