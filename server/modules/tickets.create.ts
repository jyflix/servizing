import { and, asc, count, eq, inArray, isNotNull } from 'drizzle-orm'
import { categoryOf, SKILLS, subOf, troubleHi, type Skill } from '@shared/catalog'
import { currentDuty, dutyState, type Duty, type DutyState, type Shift } from '@shared/duty'
import { newId, numericCode } from '@shared/ids'
import { plural } from '@shared/money'
import { PERMISSIONS, type Role } from '@shared/roles'
import type { SocietySettings } from '@shared/settings'
import { deadlines } from '@shared/sla'
import { addDays, istDay } from '@shared/time'
import { OPEN_STATUSES, type Priority, type TicketSource } from '@shared/tickets'
import { nextNumber } from '../core/audit'
import type { Services, Society } from '../core/context'
import { notify, touch } from '../core/notify'
import { schema, type Db } from '../db/client'
import { belongs, ownersOf } from './tickets.view'

const { tickets, ticketEvents, ticketPhotos, users, memberships, attendance, roster, residents } = schema

/** Who can be given a job. */
export const WORKERS: Role[] = [...PERMISSIONS['ticket.work']]
/** Every message about a complaint opens this address. The app puts the reader's own area in front of it. */
export const linkTo = (ticketId: string): string => `/complaints/${ticketId}`
export const whereOf = (t: { unit: string | null; place: string }): string => [t.unit, t.place].filter(Boolean).join(', ') || 'Common area'
/** What a message says about a job. The kind is for those who read only Hindi: what the resident wrote is mostly in English. */
export const jobOf = (t: Parameters<typeof whereOf>[0] & { number: number; title: string; category: string; sub: string }) => ({ number: t.number, title: t.title, where: whereOf(t), kind: troubleHi(t.category, t.sub) })

const ON_DUTY: Record<DutyState, string> = { on_duty: 'here now', expected: 'shift not started', missing: 'not in yet', finished: 'gone for the day', leave: 'on leave today', absent: 'absent today', week_off: 'day off today' }

/**
 * Everyone who could take a job of this category, best first: the right trade and here now, then the fewest open jobs.
 * `fits` marks the ones the system may choose by itself. Who is here follows the same rule as the team page.
 */
export async function rankCrew(db: Db, societyId: string, category: string, now: Date) {
  const wanted = categoryOf(category).skill
  const today = istDay(now)
  const yesterday = addDays(today, -1)
  const people = await db
    .select({ userId: users.id, name: users.name, phone: users.phone, photoId: users.photoId, role: memberships.role, title: memberships.title, skills: memberships.skills, shift: memberships.shift })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.societyId, societyId), eq(memberships.status, 'active'), inArray(memberships.role, WORKERS)))
    .orderBy(asc(users.name), asc(users.id))
  const book = await db
    .select({ userId: attendance.userId, day: attendance.day, status: attendance.status, inAt: attendance.inAt, outAt: attendance.outAt })
    .from(attendance)
    .where(and(eq(attendance.societyId, societyId), inArray(attendance.day, [yesterday, today])))
  const plan = await db.select({ userId: roster.userId, day: roster.day, shift: roster.shift }).from(roster).where(and(eq(roster.societyId, societyId), inArray(roster.day, [yesterday, today])))
  const load = await db
    .select({ userId: tickets.assigneeId, n: count() })
    .from(tickets)
    .where(and(eq(tickets.societyId, societyId), inArray(tickets.status, [...OPEN_STATUSES]), isNotNull(tickets.assigneeId)))
    .groupBy(tickets.assigneeId)

  const dutyOn = (p: { userId: string; shift: Shift }, day: string): Duty => {
    const planned = plan.find((r) => r.userId === p.userId && r.day === day)
    const written = book.find((a) => a.userId === p.userId && a.day === day)
    return { day, shift: planned?.shift ?? p.shift, usual: p.shift, rostered: Boolean(planned), status: written?.status ?? null, inAt: written?.inAt ?? null, outAt: written?.outAt ?? null }
  }
  // Someone who is both supervisor and technician here is still one person.
  const crew = new Map<string, (typeof people)[number]>()
  for (const p of people) {
    const seen = crew.get(p.userId)
    crew.set(p.userId, seen ? { ...seen, skills: [...seen.skills, ...p.skills] } : p)
  }
  return [...crew.values()]
    .map((p) => {
      const duty = dutyState(currentDuty(now, dutyOn(p, yesterday), dutyOn(p, today)), now)
      const here = duty === 'on_duty'
      const match = p.skills.includes(wanted) ? ('exact' as const) : p.skills.includes('multi_skill') ? ('multi' as const) : ('none' as const)
      const openJobs = load.find((l) => l.userId === p.userId)?.n ?? 0
      const trade = SKILLS[p.skills[0] as Skill]?.en
      const words = [
        match === 'exact' ? SKILLS[wanted].en : match === 'multi' ? SKILLS.multi_skill.en : trade ? `${trade} by trade` : 'No trade recorded',
        ON_DUTY[duty],
        openJobs ? plural(openJobs, 'open job') : 'no open jobs',
      ]
      return { ...p, match, here, openJobs, fits: here && match !== 'none', reason: words.join(', ') }
    })
    .sort((a, b) => rank(a) - rank(b) || a.openJobs - b.openJobs || Number(a.match !== 'exact') - Number(b.match !== 'exact'))
}
type Candidate = Awaited<ReturnType<typeof rankCrew>>[number]

const rank = (c: { match: string; here: boolean }) => (c.match === 'none' ? 2 : 0) + (c.here ? 0 : 1)

export interface NewTicket {
  society: Society
  /** Gets the updates when the complaint is not about a flat. */
  raisedBy: string
  role: Role | 'system'
  unit: { id: string; label: string } | null
  place: string
  category: string
  sub: string
  title: string
  detail: string
  priority: Priority
  source: TicketSource
  contact?: { name: string; phone: string }
  assetId?: string | null
  /** When the resident wants someone to come. */
  slot?: { from: Date; to: Date }
  photoIds?: string[]
  /** The people in the flat did not raise this themselves, so they need to hear about it. */
  tellFlat?: boolean
  /** A flat this place belongs to, when a neighbour has reported an emergency there. Its people are told, and it stays a complaint about a place. */
  alsoTell?: string
}

/** When someone must answer and when it must be fixed. Someone who asks for Saturday is not let down when it is not done by Thursday. */
export function promisedTimes(from: Date, t: { category: string; priority: Priority; slotTo: Date | null }, settings: SocietySettings): { respondBy: Date; resolveBy: Date } {
  const due = deadlines(from, t.category, t.priority, settings)
  const canWait = t.priority !== 'emergency' && t.slotTo && t.slotTo > due.resolveBy
  return { respondBy: due.respondBy, resolveBy: canWait ? t.slotTo! : due.resolveBy }
}

/** The one road every complaint takes in: numbered, timed, given to someone at once when it cannot wait, and announced. */
export async function createTicket(services: Services, t: NewTicket): Promise<{ id: string; number: number }> {
  const { db, platform } = services
  const { society } = t
  const now = platform.now()
  const id = newId('tkt')
  const slot = t.priority === 'emergency' ? undefined : t.slot
  const cannotWait = t.priority === 'emergency' || t.priority === 'high'
  const made = await db.transaction(async (tx) => {
    // The counter row stays locked until this commits, so two urgent complaints at once go to two different people.
    const number = await nextNumber(tx, `${society.id}:ticket`)
    const crew = cannotWait ? await rankCrew(tx, society.id, t.category, now) : []
    const best = crew.find((c) => c.fits)
    await tx.insert(tickets).values({
      id, number, societyId: society.id, unitId: t.unit?.id ?? null, place: t.place, category: t.category, sub: t.sub, title: t.title, detail: t.detail, priority: t.priority, source: t.source, raisedBy: t.raisedBy,
      contactName: t.contact?.name ?? '', contactPhone: t.contact?.phone ?? '', assetId: t.assetId ?? null, slotFrom: slot?.from ?? null, slotTo: slot?.to ?? null,
      status: best ? 'assigned' : 'new', assigneeId: best?.userId ?? null, ...promisedTimes(now, { ...t, slotTo: slot?.to ?? null }, society.settings), closeCode: numericCode(4), createdAt: now, updatedAt: now,
    })
    await tx.insert(ticketEvents).values({ id: newId('evt'), ticketId: id, actorId: t.raisedBy, actorRole: t.role, kind: 'created', createdAt: now })
    if (best) await tx.insert(ticketEvents).values({ id: newId('evt'), ticketId: id, actorRole: 'system', kind: 'assigned', data: { to: best.name, toUserId: best.userId, auto: true, reason: best.reason }, createdAt: new Date(now.getTime() + 1) })
    if (t.photoIds?.length) await tx.insert(ticketPhotos).values(t.photoIds.map((fileId) => ({ id: newId('pho'), ticketId: id, fileId, stage: 'issue' as const, byUserId: t.raisedBy, createdAt: now })))
    return { number, crew, best }
  })
  await announce(services, t, { id, ...made })
  refreshScreens(services, society, { unitId: t.unit?.id ?? null, raisedBy: t.raisedBy }, [made.best?.userId])
  return { id, number: made.number }
}

/** Tells the office, the person chosen and the flat. An emergency also reaches the admin and everyone on duty who could help. */
async function announce(services: Services, t: NewTicket, made: { id: string; number: number; crew: Candidate[]; best?: Candidate }) {
  const { best } = made
  const emergency = t.priority === 'emergency'
  const nobody = !best && (emergency || t.priority === 'high')
  const params = jobOf({ ...t, number: made.number, unit: t.unit?.label ?? null })
  // People may mute the everyday flow of complaints, but not the ones that cannot wait.
  const base = { orgId: t.society.orgId, societyId: t.society.id, link: linkTo(made.id), tag: `ticket-${made.id}`, urgent: emergency, topic: emergency || nobody ? undefined : ('tickets' as const) }
  const office: Role[] = emergency ? ['supervisor', 'helpdesk', 'admin'] : ['supervisor', 'helpdesk']
  const onDuty = emergency ? made.crew.filter((c) => c.fits && c !== best).map((c) => c.userId) : []
  await notify(services, { ...base, to: { roles: office, staffIds: onDuty, except: nobody ? undefined : t.raisedBy }, kind: nobody ? 'ticket_nobody' : 'ticket_new', params })
  const [whose] = await services.db.select({ unitId: tickets.unitId, raisedBy: tickets.raisedBy, ...belongs }).from(tickets).innerJoin(users, eq(users.id, tickets.raisedBy)).where(eq(tickets.id, made.id))
  const owners = ownersOf(whose!)
  if (best) {
    await notify(services, { ...base, topic: undefined, to: { staffIds: [best.userId] }, kind: 'ticket_assigned', params })
    await notify(services, { ...base, to: owners, kind: 'ticket_owner', params: { title: t.title, name: best.name } })
  } else if (t.tellFlat) await notify(services, { ...base, to: { ...owners, except: t.raisedBy }, kind: 'ticket_new', params })
  if (t.alsoTell) {
    const [lives] = await services.db.select({ id: residents.id }).from(residents).where(and(eq(residents.unitId, t.alsoTell), eq(residents.status, 'active'), eq(residents.livesHere, true))).limit(1)
    await notify(services, { ...base, to: { unitIds: [t.alsoTell], livingThere: lives !== undefined, except: t.raisedBy }, kind: 'ticket_new', params })
  }
}

/** Marks this complaint stale on every screen that may show it. Shared areas are everyone's business. */
export function refreshScreens(services: Services, society: Pick<Society, 'id' | 'orgId'>, t: { unitId: string | null; raisedBy: string }, people: (string | null | undefined)[] = []): void {
  touch(services, society.orgId, society.id, ['tickets', 'society', 'team'], t.unitId ? { roles: ['supervisor', 'helpdesk', 'admin', 'hq'], unitIds: [t.unitId], userIds: [t.raisedBy, ...people.filter((p) => p != null)] } : undefined)
}

/** A complaint the system raises on somebody's behalf, such as an upkeep check that failed. It takes the same road as any other. */
export function raiseSystemTicket(
  services: Services,
  input: { society: Society; actorId: string; category: string; sub: string; title: string; detail: string; place: string; assetId?: string | null; priority?: Priority },
): Promise<{ id: string; number: number }> {
  const { actorId, priority, ...rest } = input
  const sub = subOf(input.category, input.sub)
  return createTicket(services, { ...rest, title: input.title || sub?.en || categoryOf(input.category).en, priority: priority ?? sub?.priority ?? 'normal', raisedBy: actorId, role: 'system', source: 'upkeep', unit: null })
}
