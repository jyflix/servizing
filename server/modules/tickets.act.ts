import { and, eq, gte, inArray, isNull, ne, sql } from 'drizzle-orm'
import type { PgUpdateSetSource } from 'drizzle-orm/pg-core'
import { z } from 'zod'
import { HOLD_REASONS } from '@shared/catalog'
import * as f from '@shared/forms'
import { newId, numericCode } from '@shared/ids'
import type { MessageKind, MessageParams } from '@shared/messages'
import { say, type Pair } from '@shared/say'
import { heldAfterResume } from '@shared/sla'
import { dateHi, DAY, fmtDayName, fmtTime } from '@shared/time'
import { isOpen, TICKET_FLOW, type Priority, type TicketAction, type TicketStatus } from '@shared/tickets'
import { audit } from '../core/audit'
import { limit } from '../core/limit'
import { notify, type Audience } from '../core/notify'
import { conflict, notFound, refuse, type InSociety } from '../core/trpc'
import { schema, type Db } from '../db/client'
import { jobOf, linkTo, promisedTimes, rankCrew, refreshScreens, whereOf, WORKERS } from './tickets.create'
import { lateLevel } from './tickets.jobs'
import { actorsOf, findTicket, isServed, mustAllow, ownersOf, waitsOf, type Ticket } from './tickets.view'

const { tickets, ticketEvents, ticketPhotos, ticketFollowers, users, memberships, files } = schema
type EventKind = (typeof ticketEvents.$inferSelect)['kind']
export type PhotoStage = (typeof ticketPhotos.$inferSelect)['stage']

/** Another person was quicker with the same complaint. */
export const CHANGED: Pair = ['Someone else has just changed this complaint. Please look again.', 'किसी और ने अभी इस शिकायत में कुछ बदला है। कृपया फिर से देखें।']
const CODE_TRIES = 5
/** What the `heldMs` column can hold, a little under 25 days. */
const MAX_HELD = 2_147_483_647
/** How each step reads in the complaint's story. */
const STORY: Record<TicketAction, EventKind> = { assign: 'assigned', accept: 'accepted', decline: 'declined', travel: 'on_the_way', start: 'started', hold: 'held', resume: 'resumed', resolve: 'resolved', close: 'closed', reopen: 'reopened', cancel: 'cancelled' }
/** What a photo sent along with a step shows. Anything else is a photo from before the work. */
const PHOTO_STAGE: Partial<Record<TicketAction, PhotoStage>> = { resolve: 'after', close: 'after', reopen: 'issue', cancel: 'issue' }

/** `assign` is not here: it needs a person, and has its own call. */
const ACTIONS = ['accept', 'decline', 'travel', 'start', 'hold', 'resume', 'resolve', 'close', 'reopen', 'cancel'] as const satisfies readonly TicketAction[]
export const photoIds = z.array(f.id).max(6, say('Six photos at most in one go.', 'एक बार में छह फ़ोटो तक जोड़ सकते हैं।'))
export const actInput = z.object({
  ticketId: f.id,
  action: z.enum(ACTIONS),
  note: f.line(500).default(''),
  holdReason: z.enum(HOLD_REASONS.map((r) => r.id)).optional(),
  /** When the wait should be over. */
  until: z.date().optional(),
  /** The resident's code, to finish and close in one step. */
  code: f.pin.optional(),
  photoIds: photoIds.default([]),
})
type ActInput = z.infer<typeof actInput>

/** Sends a message about this complaint to everyone named but the person who caused it. `must` is for people whose job it is: they cannot silence it. */
export const tell = <K extends MessageKind>(ctx: InSociety, t: { id: string }, to: Audience, kind: K, params: MessageParams<K>, how: { must?: boolean; urgent?: boolean } = {}) =>
  notify(ctx, { orgId: ctx.society.orgId, societyId: ctx.society.id, to: { ...to, except: ctx.me.userId }, kind, params, link: linkTo(t.id), tag: `ticket-${t.id}`, topic: how.must ? undefined : 'tickets', urgent: how.urgent })
/** Work that is somebody's job, and rings through when it is an emergency. */
const work = (t: { priority: Priority }) => ({ must: true, urgent: t.priority === 'emergency' })

export async function addEvent(ctx: InSociety, db: Db, ticketId: string, kind: EventKind, more: { id?: string; note?: string; data?: Record<string, unknown>; internal?: boolean; createdAt?: Date } = {}): Promise<void> {
  await db.insert(ticketEvents).values({ id: newId('evt'), ticketId, actorId: ctx.me.userId, actorRole: ctx.me.role, kind, createdAt: ctx.platform.now(), ...more })
}
export async function addPhotos(ctx: InSociety, db: Db, ticketId: string, ids: string[], stage: PhotoStage): Promise<void> {
  if (ids.length) await db.insert(ticketPhotos).values(ids.map((fileId) => ({ id: newId('pho'), ticketId, fileId, stage, byUserId: ctx.me.userId, createdAt: ctx.platform.now() })))
}
/** Only photos this person has just taken for a complaint, so nobody can attach (and so open) somebody else's. */
export async function ownPhotos(ctx: InSociety, ids: string[]): Promise<string[]> {
  const wanted = [...new Set(ids)]
  if (!wanted.length) return wanted
  const found = await ctx.db.select({ id: files.id }).from(files).where(and(inArray(files.id, wanted), eq(files.kind, 'ticket'), eq(files.societyId, ctx.society.id), eq(files.ownerId, ctx.user.id)))
  if (found.length !== wanted.length) throw refuse('A photo did not upload properly. Please add it again.', 'एक फ़ोटो ठीक से नहीं पहुंची। उसे दोबारा जोड़ें।')
  return wanted
}

interface Step {
  set?: PgUpdateSetSource<typeof tickets>
  data?: Record<string, unknown>
  /** The resident's code was right, so finishing the job also closes the complaint. */
  closes?: boolean
  /** A sentence for the audit log, when a manager would ask about this step. */
  audit?: string
}
interface Move extends Step {
  action: TicketAction
  /** From `mustAllow`. */
  to: TicketStatus
  note: string
  photos?: { ids: string[]; stage: PhotoStage }
}

const stamp = (at: Date) => sql`${at.toISOString()}::timestamptz`
/** Still as this person saw it: with the same crew member, just as urgent, and neither paused nor taken up again since. */
const unchanged = (ctx: InSociety, t: Ticket) =>
  and(
    eq(tickets.id, t.id), eq(tickets.societyId, ctx.society.id), eq(tickets.priority, t.priority),
    t.assigneeId ? eq(tickets.assigneeId, t.assigneeId) : isNull(tickets.assigneeId),
    t.heldAt ? sql`date_trunc('milliseconds', ${tickets.heldAt}) = ${stamp(t.heldAt)}` : isNull(tickets.heldAt),
  )

/**
 * Moves a complaint one step, but only if nobody moved it or gave it away first. The database decides the race, and the
 * step is saved together with its place in the story.
 */
async function move(ctx: InSociety, t: Ticket, m: Move): Promise<void> {
  const now = ctx.platform.now()
  await ctx.db.transaction(async (tx) => {
    const [moved] = await tx
      .update(tickets)
      .set({ ...m.set, status: m.closes ? 'closed' : m.to, updatedAt: now })
      .where(and(unchanged(ctx, t), inArray(tickets.status, [...TICKET_FLOW[m.action].from])))
      .returning({ id: tickets.id })
    if (!moved) throw conflict(...CHANGED)
    // Both lines are timed from the same moment: read afresh, the clock could put the first one after the second.
    await addEvent(ctx, tx, t.id, STORY[m.action], { note: m.note, data: m.data, createdAt: now })
    if (m.closes) await addEvent(ctx, tx, t.id, 'closed', { data: { withCode: true }, createdAt: new Date(now.getTime() + 1) })
    if (m.photos) await addPhotos(ctx, tx, t.id, m.photos.ids, m.photos.stage)
    if (m.audit) await audit(tx, ctx.me, `ticket.${m.action}`, 'ticket', t.id, m.audit)
  })
}

/** What the column cannot hold moves the deadline itself, so nobody is called late for a very long wait. */
export const heldFor = (heldMs: number, resolveBy: Date) => ({ heldMs: Math.min(heldMs, MAX_HELD), resolveBy: new Date(resolveBy.getTime() + Math.max(0, heldMs - MAX_HELD)) })
/** The clock runs again, with the working time that was left when it stopped. */
const offHold = (t: Ticket, now: Date) => (t.heldAt ? { heldAt: null, holdReason: '', ...heldFor(heldAfterResume({ ...t, heldAt: t.heldAt }, now), t.resolveBy) } : {})

/** A right code is the resident's word that the work is done. Guessing is cut off quickly and leaves a trace. */
async function checkCode(ctx: InSociety, t: Ticket, code: string): Promise<void> {
  if (!t.unitId) throw refuse('There is no code for shared areas. The helpdesk will confirm this job.', 'साझा जगहों के काम में कोड नहीं होता। इसकी पुष्टि हेल्पडेस्क करेगा।')
  limit(`close-code:${t.id}`, CODE_TRIES, DAY / 1000, 'Too many wrong codes. Finish the job without a code, and the resident can confirm it in the app.', 'कई बार गलत कोड डाला गया। काम बिना कोड के पूरा करें, निवासी ऐप में पुष्टि कर देंगे।')
  if (code === t.closeCode) return
  await audit(ctx.db, ctx.me, 'ticket.wrong_code', 'ticket', t.id, `${ctx.me.name} entered a wrong closing code for complaint #${t.number}, ${whereOf(t)}`)
  throw refuse('That code is not right. Ask the resident to open this complaint in their app and read it to you.', 'कोड सही नहीं है। निवासी से कहें कि ऐप में यह शिकायत खोलकर कोड पढ़कर बताएं।')
}

/** The crew may have heard the old code, so it must never work a second time. */
function newCode(old: string): string {
  const next = numericCode(4)
  return next === old ? newCode(old) : next
}

/** A photo of the finished work, taken since the complaint was raised or last reopened. */
async function hasAfterPhoto(ctx: InSociety, t: Ticket): Promise<boolean> {
  const [photo] = await ctx.db.select({ id: ticketPhotos.id }).from(ticketPhotos).where(and(eq(ticketPhotos.ticketId, t.id), eq(ticketPhotos.stage, 'after'), gte(ticketPhotos.createdAt, t.clockFrom))).limit(1)
  return Boolean(photo)
}

/** What each step needs from the person, and what it changes besides the status. */
async function prepare(ctx: InSociety, t: Ticket, input: ActInput): Promise<Step> {
  const { me, society, platform } = ctx
  const now = platform.now()
  const responded = { respondedAt: sql`coalesce(${tickets.respondedAt}, ${stamp(now)})` }
  const began = { startedAt: sql`coalesce(${tickets.startedAt}, ${stamp(now)})` }
  const what = `complaint #${t.number} (${t.title}, ${whereOf(t)})`
  switch (input.action) {
    case 'accept':
    case 'travel':
      return { set: responded }
    case 'decline':
      return { set: { assigneeId: null, respondedAt: null } }
    case 'start':
      return { set: { ...responded, ...began, visits: sql`${tickets.visits} + 1` } }
    case 'hold':
      if (!input.holdReason) throw refuse('Say what the job is waiting for.', 'बताएं कि काम क्यों रुका है।')
      if (input.until && input.until <= now) throw refuse('Choose a time that is still to come.', 'आगे का समय चुनें।')
      return { set: { ...responded, heldAt: now, holdReason: input.holdReason }, data: { reason: input.holdReason, until: input.until?.toISOString() ?? null } }
    case 'resume':
      // Work that went on hold before anyone started it starts here.
      return { set: { ...offHold(t, now), ...began, visits: sql`${tickets.visits} + case when ${tickets.startedAt} is null then 1 else 0 end` } }
    case 'resolve':
      if (!input.note) throw refuse('Write what you did, so the resident knows.', 'लिखें कि क्या किया, ताकि निवासी को पता चले।')
      if (!input.photoIds.length && !(await hasAfterPhoto(ctx, t))) throw refuse('Add a photo of the finished work.', 'पूरे हुए काम की फ़ोटो जोड़ें।')
      if (!input.code) return { set: { resolvedAt: now, fixNote: input.note } }
      await checkCode(ctx, t, input.code)
      return { set: { resolvedAt: now, fixNote: input.note, closedAt: now, closedWithCode: true }, closes: true }
    case 'close': {
      if (t.unitId === null || isServed(ctx, t)) return { set: { closedAt: now } }
      if (!input.note) throw refuse('Write how you know it is fixed. The resident has not confirmed it yet.', 'लिखें कि आपको कैसे पता कि यह ठीक हो गया। निवासी ने अभी पुष्टि नहीं की है।')
      return { set: { closedAt: now }, data: { byOffice: true }, audit: `${me.name} closed ${what} without the resident's confirmation: ${input.note}` }
    }
    case 'reopen':
      return {
        set: {
          ...promisedTimes(now, { ...t, slotTo: null }, society.settings),
          assigneeId: null, respondedAt: null, startedAt: null, resolvedAt: null, closedAt: null, closedWithCode: false, fixNote: '', rating: null, ratingNote: '', slotFrom: null, slotTo: null, heldMs: 0, escalation: 0,
          reopens: sql`${tickets.reopens} + 1`,
          closeCode: newCode(t.closeCode),
        },
        data: { was: t.assignee?.name ?? null, wasUserId: t.assigneeId },
      }
    case 'cancel': {
      if (actorsOf(ctx, t).includes('owner')) return {}
      if (!input.note) throw refuse('Say why it is being cancelled. The person who raised it will see this.', 'रद्द करने का कारण लिखें। शिकायत करने वाले को यह दिखेगा।')
      return { audit: `${me.name} cancelled ${what}: ${input.note}` }
    }
  }
}

/** Who needs to hear about each step. */
async function tellAbout(ctx: InSociety, t: Ticket, input: ActInput): Promise<void> {
  const { me, society, platform } = ctx
  const owners = ownersOf(t)
  const crew = t.assigneeId ? [t.assigneeId] : []
  const job = jobOf(t)
  const days = society.settings.helpdesk.reopenDays
  switch (input.action) {
    case 'decline':
      return void (await tell(ctx, t, { roles: ['supervisor'] }, 'ticket_declined', { ...job, name: me.name, note: input.note }, work(t)))
    case 'travel':
      return void (await tell(ctx, t, owners, 'ticket_on_the_way', { title: t.title, name: me.name }))
    case 'hold': {
      const why = HOLD_REASONS.find((r) => r.id === input.holdReason)!
      const day = input.until ? fmtDayName(input.until, platform.now()) : ''
      const reason = `${why.en}${input.until ? ` until ${day.replace(/^To/, 'to')}, ${fmtTime(input.until)}` : ''}.`
      const reasonHi = `${why.hi}${input.until ? `, ${dateHi(day)} ${fmtTime(input.until)} तक` : ''}।`
      return void (await tell(ctx, t, { ...owners, staffIds: crew }, 'ticket_held', { title: t.title, reason, reasonHi }))
    }
    case 'resume':
      return void (await tell(ctx, t, { staffIds: crew }, 'ticket_resumed', job, work(t)))
    case 'resolve': {
      if (input.code) await tell(ctx, t, owners, 'ticket_closed', { title: t.title, how: 'code', days })
      // Nobody lives in a shared area, so the office is asked to look at it too.
      else await tell(ctx, t, t.unitId ? owners : { ...owners, roles: ['supervisor', 'helpdesk'] }, 'ticket_resolved', { title: t.title, name: t.assignee?.name ?? me.name })
      // "Me too" is mostly said at home, and not every role has a page for complaints. So a neighbour who also works here hears it as one.
      const home = and(eq(memberships.userId, ticketFollowers.userId), eq(memberships.societyId, society.id), eq(memberships.role, 'resident'), eq(memberships.status, 'active'))
      const followers = await ctx.db.select({ userId: ticketFollowers.userId, home: memberships.id }).from(ticketFollowers).leftJoin(memberships, home).where(and(eq(ticketFollowers.ticketId, t.id), ne(ticketFollowers.userId, t.raisedBy)))
      return void (await tell(ctx, t, { residentIds: followers.filter((x) => x.home).map((x) => x.userId), staffIds: followers.filter((x) => !x.home).map((x) => x.userId) }, 'ticket_fixed', job))
    }
    case 'close':
      if (!isServed(ctx, t)) await tell(ctx, t, owners, 'ticket_closed', { title: t.title, how: 'office', days })
      return
    case 'reopen':
      return void (await tell(ctx, t, { staffIds: crew, roles: ['supervisor'] }, 'ticket_reopened', job, work(t)))
    case 'cancel':
      await tell(ctx, t, { staffIds: crew }, 'ticket_released', { ...job, to: '' }, work(t))
      if (!actorsOf(ctx, t).includes('owner')) await tell(ctx, t, owners, 'ticket_cancelled', { title: t.title, note: input.note })
  }
}

/** One step by whoever is asking: accept, start, hold, finish, confirm, reopen and so on. */
export async function act(ctx: InSociety, input: ActInput): Promise<void> {
  const t = await findTicket(ctx, input.ticketId)
  const { action, note } = input
  const to = mustAllow(ctx, t, action)
  if (input.code && action !== 'resolve') throw refuse('The code is only for finishing a job.', 'यह कोड सिर्फ़ काम पूरा करने के लिए है।')
  const photos = { ids: await ownPhotos(ctx, input.photoIds), stage: PHOTO_STAGE[action] ?? ('before' as const) }
  await move(ctx, t, { ...(await prepare(ctx, t, input)), action, to, note, photos })
  await tellAbout(ctx, t, input)
  refreshScreens(ctx, ctx.society, t, [t.assigneeId])
}

/** Gives the job to one named person. Taking it off someone else tells them too, so nobody makes the trip for nothing. */
export async function assign(ctx: InSociety, input: { ticketId: string; userId: string; note: string }): Promise<void> {
  const { db, society, platform } = ctx
  const t = await findTicket(ctx, input.ticketId)
  const to = mustAllow(ctx, t, 'assign')
  const [person] = await db
    .select({ id: users.id, name: users.name })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.userId, input.userId), eq(memberships.societyId, society.id), eq(memberships.status, 'active'), inArray(memberships.role, WORKERS)))
    .limit(1)
  if (!person) throw notFound('crew member')
  if (person.id === t.assigneeId) throw conflict(`${person.name} already has this job.`, `यह काम पहले से ${person.name} के पास है।`)
  await move(ctx, t, { action: 'assign', to, note: input.note, set: { ...offHold(t, platform.now()), assigneeId: person.id }, data: { to: person.name, toUserId: person.id } })
  const job = jobOf(t)
  await tell(ctx, t, { staffIds: [person.id] }, 'ticket_assigned', job, work(t))
  await tell(ctx, t, ownersOf(t), 'ticket_owner', { title: t.title, name: person.name })
  if (t.assigneeId) await tell(ctx, t, { staffIds: [t.assigneeId] }, 'ticket_released', { ...job, to: person.name }, work(t))
  refreshScreens(ctx, society, t, [person.id, t.assigneeId])
}

/**
 * A new priority is a new promise, counted from when the complaint was raised or last reopened. The time it stood on hold is
 * given back on the new clock too: a job that slept a night on hold has not used that night of its four hours.
 */
export async function setPriority(ctx: InSociety, input: { ticketId: string; priority: Priority; note: string }): Promise<void> {
  const { db, me, society, platform } = ctx
  const t = await findTicket(ctx, input.ticketId)
  const { priority, note } = input
  if (t.priority === priority) return
  if (!isOpen(t.status)) throw conflict('This complaint is already finished.', 'यह शिकायत पहले ही पूरी हो चुकी है।')
  if (priority === 'emergency' && t.status === 'on_hold') throw refuse('Take this job off hold first. An emergency cannot wait.', 'पहले यह रुका हुआ काम फिर शुरू करें। इमरजेंसी में इंतज़ार नहीं कर सकते।')
  const now = platform.now()
  const promised = promisedTimes(t.clockFrom, { ...t, priority }, society.settings)
  await db.transaction(async (tx) => {
    // Nobody can put it on hold or take it up again while the waits are added up, or be called because it runs late.
    const [row] = await tx.select({ escalation: tickets.escalation }).from(tickets).where(eq(tickets.id, t.id)).for('update')
    const waits = await waitsOf(tx, t)
    const heldMs = waits.reduce((ms, { from, to }) => (to ? heldAfterResume({ priority, resolveBy: promised.resolveBy, heldMs: ms, heldAt: from }, to) : ms), 0)
    const times = { ...promised, ...heldFor(heldMs, promised.resolveBy) }
    // A gentler promise that is not late yet starts the ladder again from where it now belongs.
    const escalation = Math.min(row!.escalation, lateLevel({ ...t, priority, ...times }, now))
    const [changed] = await tx
      .update(tickets)
      .set({ priority, ...times, escalation, updatedAt: now })
      .where(and(unchanged(ctx, t), eq(tickets.status, t.status)))
      .returning({ id: tickets.id })
    if (!changed) throw conflict(...CHANGED)
    await addEvent(ctx, tx, t.id, 'priority', { note, data: { from: t.priority, to: priority, late: escalation > 1 } })
    await audit(tx, me, 'ticket.priority', 'ticket', t.id, `${me.name} changed complaint #${t.number} (${t.title}) from ${t.priority} to ${priority}${note ? `: ${note}` : ''}`)
  })
  if (priority === 'emergency') {
    const onDuty = (await rankCrew(db, society.id, t.category, now)).filter((c) => c.fits).map((c) => c.userId)
    await tell(ctx, t, { roles: ['supervisor', 'helpdesk', 'admin'], staffIds: t.assigneeId ? [...onDuty, t.assigneeId] : onDuty }, 'ticket_urgent', jobOf(t), { must: true, urgent: true })
  }
  refreshScreens(ctx, society, t, [t.assigneeId])
}
