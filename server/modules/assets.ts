import { and, arrayContains, asc, count, desc, eq, getTableColumns, gte, ilike, inArray, isNotNull, isNull, lt, lte, max, min, ne, or, sql, type SQL } from 'drizzle-orm'
import { alias, type AnyPgColumn } from 'drizzle-orm/pg-core'
import { z } from 'zod'
import { SKILLS, type Skill } from '@shared/catalog'
import * as f from '@shared/forms'
import { newId } from '@shared/ids'
import type { LiveEvent } from '@shared/live'
import { PERMISSIONS, type Role } from '@shared/roles'
import { inHindi, say } from '@shared/say'
import type { CheckItem, CheckResult } from '@shared/settings'
import { AWAY } from '@shared/duty'
import { lastDays } from '@shared/sla'
import { addDays, dateHi, daysBetween, fmtDate, istDay, startOfDay } from '@shared/time'
import { OPEN_STATUSES } from '@shared/tickets'
import { ASSET_KINDS, isAnswered, isFine, problemText, READING_KINDS, type AssetKind, type ReadingKind } from '@shared/upkeep'
import { audit } from '../core/audit'
import { Bus } from '../core/bus'
import type { Services, Society } from '../core/context'
import { liveSocieties, type Job } from '../core/jobs'
import { notify, touch } from '../core/notify'
import { allow, conflict, forbid, notFound, refuse, router, type InSociety } from '../core/trpc'
import { schema, type Db } from '../db/client'
import { raiseSystemTicket } from './tickets'
import { mayRead as mayReadTicket } from './tickets.view'

const { assets, vendors, upkeepPlans, workOrders, compliances, readings, users, memberships, tickets, ticketPhotos, files, appState, societies, attendance, roster } = schema

/** Work is put in front of the crew this many days before it is due. */
const AHEAD_DAYS = 7
/** Plans, and the work of one stretch of days, in one answer. More than the largest society has, so that nothing planned is out of sight. */
const MOST = 1000
/** A licence or contract with this many days left is "ending soon". */
const SOON_DAYS = 60
/** Days before an end date at which the office is told. -1 is the first morning after it has lapsed. */
const WARN_AT = [SOON_DAYS, 30, 7, 0, -1]
const OPEN_WORK = ['due', 'in_progress'] as const
const CLOSED_WORK = ['done', 'skipped'] as const
/** What a failed check becomes at the helpdesk. Anything not listed is "something else". */
const COMPLAINTS: Partial<Record<AssetKind, [category: string, sub: string]>> = {
  lift: ['lift', 'stopped'], pump: ['water', 'pressure'], wtp: ['water', 'pressure'], stp: ['water', 'sewage'], dg: ['common_power', 'backup'],
}
/** Who looks after the machines, renews the papers and decides what happens when something cannot be done. */
const OFFICE: Role[] = ['supervisor', 'admin']
/** Everyone with a screen that lists equipment or counts it. */
const AUDIENCE = [...new Set([...PERMISSIONS['asset.view'], ...PERMISSIONS['society.dashboard']])]

const { day } = f
const optionalDay = z.string().nullable().default(null).transform((d) => d || null).refine((d) => d === null || day.safeParse(d).success, f.PICK_A_DATE)
const HELPLINE = say('Check the phone number.', 'फ़ोन नंबर फिर से देखें।')
/** Helplines and landlines too, so looser than a mobile number. */
const helpline = z.string().trim().max(40, HELPLINE).transform((s) => s.replace(/(?!^\+)\D/g, '')).refine((s) => s === '' || /^\+?\d{3,14}$/.test(s), HELPLINE)
/** What stands on record for a check that went with its machine. */
const TAKEN_AWAY = say('The equipment was taken out of use.', 'मशीन काम से हटा दी गई।')

/** Lists fetch one row more than they show, which is how they know there is more. */
const page = <T>(found: T[], size: number) => ({ items: found.slice(0, size), more: found.length > size })
const refresh = (s: Services, society: Pick<Society, 'id' | 'orgId'>) => touch(s, society.orgId, society.id, ['assets', 'society'], { roles: AUDIENCE })

/** How long a licence or a contract still runs. */
function endsIn(today: string, on: string) {
  const daysLeft = daysBetween(today, on)
  return { daysLeft, state: daysLeft < 0 ? ('expired' as const) : daysLeft <= SOON_DAYS ? ('soon' as const) : ('ok' as const) }
}
const NO_END = { daysLeft: null, state: null }

async function findAsset(ctx: InSociety, id: string) {
  const [a] = await ctx.db.select().from(assets).where(and(eq(assets.id, id), eq(assets.societyId, ctx.society.id)))
  if (!a) throw notFound('equipment')
  return a
}
async function findVendor(ctx: InSociety, id: string) {
  const [v] = await ctx.db.select().from(vendors).where(and(eq(vendors.id, id), eq(vendors.societyId, ctx.society.id)))
  if (!v) throw notFound('vendor')
  return v
}
async function checkFiles(ctx: InSociety, what: 'photo' | 'scan', ids: string[]) {
  if (!ids.length) return
  // Everyone who may see the equipment can open a scan once it hangs on a licence, so it has to be this person's own upload and not somebody else's paper.
  const fits = what === 'photo' ? eq(files.kind, 'upkeep') : and(eq(files.kind, 'document'), eq(files.ownerId, ctx.me.userId))
  const found = await ctx.db.select({ id: files.id }).from(files).where(and(inArray(files.id, ids), eq(files.societyId, ctx.society.id), fits))
  if (found.length < new Set(ids).size) throw what === 'photo' ? refuse('We could not find that photo. Please add it again.', 'वह फ़ोटो नहीं मिली। दोबारा जोड़ें।') : refuse('We could not find that scan. Please add it again.', 'वह स्कैन नहीं मिला। दोबारा जोड़ें।')
}
async function checkCrew(ctx: InSociety, userId: string) {
  const [m] = await ctx.db
    .select({ id: memberships.id })
    .from(memberships)
    .where(and(eq(memberships.userId, userId), eq(memberships.societyId, ctx.society.id), eq(memberships.status, 'active'), inArray(memberships.role, PERMISSIONS['upkeep.work'])))
    .limit(1)
  if (!m) throw refuse('Choose someone from the maintenance crew.', 'मेंटेनेंस टीम में से किसी को चुनें।')
}

/** LIFT-1, LIFT-2: short enough to read out over the phone when the label will not scan. */
async function freeCode(db: Db, societyId: string, kind: AssetKind): Promise<string> {
  const prefix = `${kind.toUpperCase()}-`
  const taken = await db.select({ code: assets.code }).from(assets).where(and(eq(assets.societyId, societyId), ilike(assets.code, `${prefix}%`)))
  return prefix + (Math.max(0, ...taken.map((a) => Number(a.code.slice(prefix.length)) || 0)) + 1)
}

// ── Work orders ────────────────────────────────────────────────────────
/** Whoever could not do it, beside the one it is with. */
const returner = alias(users, 'returner')
/** A work order with names in place of ids. The assignee is whoever did it or started it, or else whoever the plan names. */
const workColumns = {
  id: workOrders.id, planId: workOrders.planId, title: workOrders.title, dueOn: workOrders.dueOn, status: workOrders.status, startedAt: workOrders.startedAt, doneAt: workOrders.doneAt, note: workOrders.note, photoId: workOrders.photoId,
  checklist: workOrders.checklist, results: workOrders.results, everyDays: upkeepPlans.everyDays, skill: upkeepPlans.skill,
  assetId: workOrders.assetId, asset: assets.name, assetCode: assets.code, kind: assets.kind, place: assets.place, assetStatus: assets.status, assigneeId: workOrders.assigneeId, assignee: users.name,
  handedBackBy: workOrders.handedBackBy, returner: returner.name, handedBackAt: workOrders.handedBackAt, handedBackReason: workOrders.handedBackReason, ticketId: workOrders.ticketId,
}
/** Wanted again, from whoever it is with. */
const NOT_BACK = { handedBackBy: null, handedBackAt: null, handedBackReason: '' }
/**
 * Whoever a check is with is not here on its day, or today once that has gone by: away by the book, by the roster where the book is
 * still empty, or no longer on the crew. It is asked of the trade then, or nobody would look at that machine until they are back.
 */
function isAway({ db, platform }: InSociety) {
  const { assigneeId, societyId, dueOn } = workOrders
  const on = sql`greatest(${dueOn}, ${istDay(platform.now())}::text)`
  const book = db.select({ off: inArray(attendance.status, [...AWAY]) }).from(attendance).where(and(eq(attendance.societyId, societyId), eq(attendance.userId, assigneeId), eq(attendance.day, on)))
  const plan = db.select({ off: eq(roster.shift, 'OFF') }).from(roster).where(and(eq(roster.societyId, societyId), eq(roster.userId, assigneeId), eq(roster.day, on)))
  const crew = db.select({ id: memberships.id }).from(memberships).where(and(eq(memberships.societyId, societyId), eq(memberships.userId, assigneeId), eq(memberships.status, 'active'), inArray(memberships.role, PERMISSIONS['upkeep.work'])))
  return sql<boolean>`(${assigneeId} is not null and (coalesce((${book}), (${plan}), false) or not exists (${crew})))`
}
const selectWork = (ctx: InSociety) =>
  ctx.db
    .select({ ...workColumns, away: isAway(ctx) })
    .from(workOrders)
    .leftJoin(upkeepPlans, eq(upkeepPlans.id, workOrders.planId))
    .leftJoin(assets, eq(assets.id, workOrders.assetId))
    .leftJoin(users, eq(users.id, workOrders.assigneeId))
    .leftJoin(returner, eq(returner.id, workOrders.handedBackBy))
type WorkRow = Awaited<ReturnType<typeof selectWork>>[number]

/** Each item on the checklist beside its answer, if it has one yet. */
const checksOf = (w: Pick<WorkRow, 'checklist' | 'results'>) =>
  w.checklist.map((item) => {
    const r = w.results.find((x) => x.id === item.id)
    return { ...item, ok: r?.ok ?? null, value: r?.value ?? null, note: r?.note ?? '', photoId: r?.photoId ?? null }
  })
const failedIn = (w: Pick<WorkRow, 'checklist' | 'results'>) => checksOf(w).filter((c) => c.ok === false)

const skillOf = (w: WorkRow) => (w.skill ?? 'multi_skill') as Skill
/** A supervisor may do any of it. The crew may do what is given to them by name, what needs their trade, and what they could not do before. */
const mayDo = (ctx: InSociety, w: WorkRow) => ctx.me.can('upkeep.work') && (ctx.me.role !== 'technician' || w.assigneeId === ctx.me.userId || w.handedBackBy === ctx.me.userId || ctx.member.skills.includes(skillOf(w)))
/**
 * What belongs on somebody's list. One that is with a person by name is asked of nobody else while they are here, until they have begun it: then the
 * trade sees it, because the next shift may have to finish it. People who only look on see all of it.
 */
const forMe = (ctx: InSociety) =>
  ctx.me.role === 'technician' ? or(eq(workOrders.assigneeId, ctx.me.userId), eq(workOrders.handedBackBy, ctx.me.userId), and(inArray(upkeepPlans.skill, ctx.member.skills), or(isNull(workOrders.assigneeId), ne(workOrders.status, 'due'), isAway(ctx)))) : undefined

/** For lists: everything but the checklist itself. `back` says that somebody could not do it, and that the supervisor has to decide. */
function brief(ctx: InSociety, w: WorkRow) {
  const { checklist, results: _, handedBackBy, returner: by, handedBackAt, handedBackReason, ...row } = w
  const today = istDay(ctx.platform.now())
  const open = w.status === 'due' || w.status === 'in_progress'
  return {
    ...row, away: open && w.away, note: ctx.t(w.note, inHindi(w.note) ?? w.note), open, daysLeft: daysBetween(today, w.dueOn), late: open && w.dueOn < today, mine: w.assigneeId === ctx.me.userId, canDo: open && mayDo(ctx, w), checkCount: checklist.length, problems: failedIn(w).map(problemText),
    back: handedBackAt && { by, byId: handedBackBy, at: handedBackAt, reason: handedBackReason, mine: handedBackBy === ctx.me.userId },
  }
}
/** The numbers read off a machine in one check, for the line that shows a slow leak weeks before it is a fault. */
const numbersOf = (w: WorkRow) => checksOf(w).flatMap(({ id, label, kind, unit, min, max, value }) => (kind === 'number' && value !== null ? [{ id, label, kind, unit, min, max, value }] : []))
interface Raised {
  id: string
  number: number
}
const full = (ctx: InSociety, w: WorkRow, ticket: Raised | null = null) => ({ ...brief(ctx, w), checks: checksOf(w), ticket })
/** The same with the complaint it has led to, for those who may open that. */
async function inFull(ctx: InSociety, w: WorkRow) {
  // The rule for reading a complaint names its columns in full, which takes a second table beside it.
  const [ticket] = w.ticketId ? await ctx.db.select({ id: tickets.id, number: tickets.number }).from(workOrders).innerJoin(tickets, eq(tickets.id, workOrders.ticketId)).where(and(eq(workOrders.id, w.id), mayReadTicket(ctx))) : []
  return full(ctx, w, ticket)
}
/** The check and where it is, for a message whose title already says which machine. */
const about = (w: WorkRow) => [w.asset && w.title, w.place].filter(Boolean).join(', ')

async function findWork(ctx: InSociety, id: string) {
  const [w] = await selectWork(ctx).where(and(eq(workOrders.id, id), eq(workOrders.societyId, ctx.society.id)))
  if (!w) throw notFound('work')
  return w
}
/** The same, for someone about to start it or hand it in. */
async function findMyWork(ctx: InSociety, id: string) {
  const w = await findWork(ctx, id)
  if (!mayDo(ctx, w)) throw forbid(`This needs another skill: ${SKILLS[skillOf(w)].en}. Ask your supervisor to give it to you.`, `यह दूसरे का काम है: ${SKILLS[skillOf(w)].hi}। सुपरवाइज़र से कहें कि यह आपको दें।`)
  return w
}

function takenBy({ status, assignee }: WorkRow) {
  if (status === 'skipped') return conflict('This was skipped, so there is nothing left to do.', 'यह जांच छोड़ दी गई है, इसलिए करने को कुछ नहीं बचा।')
  return status === 'done'
    ? conflict(`${assignee ?? 'Someone else'} has already finished this.`, `${assignee ?? 'किसी और'} ने यह पहले ही पूरी कर दी है।`)
    : conflict(`${assignee ?? 'Someone else'} has already started this.`, `${assignee ?? 'किसी और'} ने यह पहले ही शुरू कर दी है।`)
}

/**
 * Turns plans that fall due within a week into work for the crew, once for each plan and date.
 * The plans are locked first, so two runs at the same moment cannot both add the same work.
 */
async function createDue(tx: Db, societyId: string, now: Date, planId?: string): Promise<number> {
  const plans = await tx
    .select()
    .from(upkeepPlans)
    .where(and(eq(upkeepPlans.societyId, societyId), eq(upkeepPlans.active, true), lte(upkeepPlans.nextOn, addDays(istDay(now), AHEAD_DAYS)), planId ? eq(upkeepPlans.id, planId) : undefined))
    .orderBy(asc(upkeepPlans.id))
    .for('update')
  if (!plans.length) return 0
  const made = await tx
    .select({ planId: upkeepPlans.id })
    .from(workOrders)
    .innerJoin(upkeepPlans, and(eq(upkeepPlans.id, workOrders.planId), eq(upkeepPlans.nextOn, workOrders.dueOn)))
    .where(and(eq(workOrders.societyId, societyId), inArray(upkeepPlans.id, plans.map((p) => p.id))))
  const missing = plans.filter((p) => !made.some((m) => m.planId === p.id))
  if (missing.length) await tx.insert(workOrders).values(missing.map((p) => ({ id: newId('wrk'), societyId, planId: p.id, assetId: p.assetId, title: p.title, dueOn: p.nextOn, checklist: p.checklist, assigneeId: p.assigneeId, createdAt: now })))
  return missing.length
}

/**
 * Counted from the date it was due, not the day somebody got to it, so a Monday check stays on Mondays. Rounds that have
 * already gone by are passed over. Today still counts: a night shift that ends yesterday's check has not done today's.
 */
const nextDue = (dueOn: string, everyDays: number, today: string): string => addDays(dueOn, everyDays * Math.max(1, Math.ceil(daysBetween(dueOn, today) / everyDays)))

/**
 * Ends a work order, as done or skipped, and moves its plan to the next date. False when somebody else ended it first.
 * The plan is locked before the work order, here and in savePlan, so the two can never wait for each other.
 */
async function closeWork(tx: Db, w: WorkRow, now: Date, set: Partial<typeof workOrders.$inferInsert>): Promise<boolean> {
  const [plan] = w.planId ? await tx.select().from(upkeepPlans).where(eq(upkeepPlans.id, w.planId)).for('update') : []
  const [closed] = await tx.update(workOrders).set({ ...set, doneAt: now }).where(and(eq(workOrders.id, w.id), inArray(workOrders.status, OPEN_WORK))).returning({ dueOn: workOrders.dueOn })
  if (!closed) return false
  // A supervisor may already have picked a later date by hand.
  if (plan && plan.nextOn <= closed.dueOn) {
    await tx.update(upkeepPlans).set({ nextOn: nextDue(closed.dueOn, plan.everyDays, istDay(now)) }).where(eq(upkeepPlans.id, plan.id))
    await createDue(tx, plan.societyId, now, plan.id)
  }
  return true
}

/** Judges every answer, in the order of the checklist. Nothing may be left out. */
function judge(checklist: CheckItem[], given: { id: string; ok?: boolean; value?: number; note: string; photoId?: string }[]): CheckResult[] {
  const answers = new Map(given.map((a) => [a.id, a]))
  const left = checklist.filter((item) => !isAnswered(item, answers.get(item.id))).map((item) => item.label)
  if (left.length) throw refuse(`Please answer every item. Still to do: ${left.slice(0, 3).join(', ')}${left.length > 3 ? ` and ${left.length - 3} more` : ''}.`, `हर चीज़ का जवाब दें। अभी ${left.length} का जवाब बाकी है।`)
  return checklist.map((item) => {
    const a = answers.get(item.id)!
    const ok = isFine(item, a)
    // A picture shows what is wrong. One that came up while the answer was being put right belongs to nothing.
    return { id: item.id, ok, ...(item.kind === 'number' ? { value: a.value } : {}), ...(a.note ? { note: a.note } : {}), ...(a.photoId && !ok ? { photoId: a.photoId } : {}) }
  })
}

/**
 * Hangs the pictures of a check on the complaint it raised, as copies: whoever may see the machines can open those of a check, and
 * a complaint about a shared area is read by everybody.
 */
async function showProblems(ctx: InSociety, ticketId: string, photoIds: string[]) {
  const now = ctx.platform.now()
  for (const [i, photoId] of photoIds.entries()) {
    const fileId = newId('fil')
    await ctx.db.insert(files).select(ctx.db.select({ ...getTableColumns(files), id: sql<string>`${fileId}`.as('id'), kind: sql<'ticket'>`'ticket'`.as('kind') }).from(files).where(and(eq(files.id, photoId), eq(files.societyId, ctx.society.id))))
    // In the order of the checklist, which is also the order in which the complaint names them.
    await ctx.db.insert(ticketPhotos).values({ id: newId('pho'), ticketId, fileId, stage: 'issue', byUserId: ctx.me.userId, createdAt: new Date(now.getTime() + i) })
  }
}

/** Raises the complaint for a failed check and flags the equipment. Something already marked down stays down. */
async function reportProblems(ctx: InSociety, w: WorkRow, failed: ReturnType<typeof failedIn>, note: string, photoId?: string) {
  const [category, sub] = (w.kind && COMPLAINTS[w.kind]) ?? ['other', 'other']
  const problems = failed.map(problemText)
  const name = w.asset ?? w.title
  const ticket = await raiseSystemTicket(ctx, {
    society: ctx.society, actorId: ctx.me.userId, category, sub, place: w.place ?? '', assetId: w.assetId,
    title: problems.length === 1 ? `${name}, ${problems[0]}` : `${name}: ${problems.length} problems found`,
    detail: [`${ctx.me.name} found this during "${w.title}".`, ...failed.map((c, i) => (c.note ? `${problems[i]} (${c.note})` : problems[i])), note].filter(Boolean).join('\n'),
  })
  await showProblems(ctx, ticket.id, [...new Set([...failed.map((c) => c.photoId), photoId].filter((id) => id != null))])
  await ctx.db.update(workOrders).set({ ticketId: ticket.id }).where(eq(workOrders.id, w.id))
  if (w.assetId) await ctx.db.update(assets).set({ status: 'attention' }).where(and(eq(assets.id, w.assetId), eq(assets.status, 'running')))
  await audit(ctx.db, ctx.me, 'upkeep.failed', 'work_order', w.id, `${ctx.me.name} found a problem during "${w.title}"${w.asset ? ` on ${w.asset}` : ''}: ${problems.join('; ')}. Complaint #${ticket.number} was raised`, { ticket })
}

/** What the crew is told once a check is in: the same answer however many times they tap. */
async function outcome(ctx: InSociety, id: string) {
  const w = await findWork(ctx, id)
  if (w.status !== 'done' || w.assigneeId !== ctx.me.userId) throw takenBy(w)
  const [plan] = w.planId ? await ctx.db.select({ nextOn: upkeepPlans.nextOn, active: upkeepPlans.active }).from(upkeepPlans).where(eq(upkeepPlans.id, w.planId)) : []
  return { ...(await inFull(ctx, w)), nextOn: plan?.active ? plan.nextOn : null }
}

// ── Plans ──────────────────────────────────────────────────────────────
/** What a gauge can show. Anything past this is a slip of the finger, and would stand in a complaint as 1e+300. */
const gauge = z.number().min(-100_000_000, say('That reading is too small.', 'यह नंबर बहुत छोटा है।')).max(100_000_000, say('That reading is too large.', 'यह नंबर बहुत बड़ा है।'))
const planInput = z.object({
  id: f.id.optional(),
  assetId: f.id.nullable().default(null),
  title: f.need('what has to be done', 'लिखें कि क्या करना है।', 80),
  everyDays: z.number().int(say('Enter whole days.', 'पूरे दिन लिखें।')).min(1, say('Once a day is the most often.', 'दिन में एक बार से ज़्यादा नहीं हो सकता।')).max(3650, say('Ten years is the longest gap.', 'दस साल से लंबा अंतर नहीं हो सकता।')),
  skill: z.enum(Object.keys(SKILLS) as [Skill, ...Skill[]]).default('multi_skill'),
  checklist: z
    .array(z.object({ id: z.string().max(40).optional(), label: f.need('what to check', 'लिखें कि क्या देखना है।', 100), kind: z.enum(['tick', 'number']), unit: f.line(12).nullish(), min: gauge.nullish(), max: gauge.nullish() }))
    .min(1, say('Add at least one thing to check.', 'जांच की कम से कम एक लाइन जोड़ें।'))
    .max(40, say('Forty checks at most. Split a longer list into two plans.', 'चालीस लाइनों तक जोड़ सकते हैं। लंबी सूची को दो प्लान में बांटें।')),
  assigneeId: f.id.nullable().default(null),
  nextOn: day,
  active: z.boolean().default(true),
})

/** Gives every item an id of its own and drops a range from anything that is only ticked. */
function tidyChecklist(items: z.output<typeof planInput>['checklist']): CheckItem[] {
  const used = new Set<string>()
  return items.map(({ id: given, label, kind, unit, min: low, max: high }) => {
    if (kind === 'number' && low != null && high != null && low > high) throw refuse(`For "${label}", the lowest value is above the highest.`, `"${label}" में सबसे कम वाला नंबर सबसे ज़्यादा वाले से बड़ा है।`)
    const id = given && !used.has(given) ? given : newId('chk')
    used.add(id)
    return kind === 'tick' ? { id, label, kind } : { id, label, kind, unit: unit || undefined, min: low ?? undefined, max: high ?? undefined }
  })
}

/** Plans with the date each was last done, so a supervisor can tell a new plan from a forgotten one. */
async function listPlans(ctx: InSociety, assetId?: string) {
  const { db, society } = ctx
  const today = istDay(ctx.platform.now())
  const last = db.select({ planId: workOrders.planId, at: max(workOrders.doneAt).as('last_done') }).from(workOrders).where(and(eq(workOrders.societyId, society.id), eq(workOrders.status, 'done'))).groupBy(workOrders.planId).as('last')
  const found = await db
    .select({
      id: upkeepPlans.id, title: upkeepPlans.title, assetId: upkeepPlans.assetId, asset: assets.name, kind: assets.kind, place: assets.place, everyDays: upkeepPlans.everyDays, skill: upkeepPlans.skill, checklist: upkeepPlans.checklist,
      assigneeId: upkeepPlans.assigneeId, assignee: users.name, nextOn: upkeepPlans.nextOn, active: upkeepPlans.active, lastDoneAt: last.at,
    })
    .from(upkeepPlans)
    .leftJoin(assets, eq(assets.id, upkeepPlans.assetId))
    .leftJoin(users, eq(users.id, upkeepPlans.assigneeId))
    .leftJoin(last, eq(last.planId, upkeepPlans.id))
    .where(and(eq(upkeepPlans.societyId, society.id), assetId ? eq(upkeepPlans.assetId, assetId) : undefined))
    .orderBy(desc(upkeepPlans.active), asc(upkeepPlans.nextOn), asc(upkeepPlans.title))
    .limit(MOST + 1)
  return found.map((p) => ({ ...p, daysLeft: daysBetween(today, p.nextOn), late: p.active && p.nextOn < today }))
}

// ── Equipment ──────────────────────────────────────────────────────────
/** One machine with everything ever done to it: what is due, what was done, and what people complained about. */
async function describe(ctx: InSociety, which: SQL) {
  const { db, society, platform } = ctx
  const today = istDay(platform.now())
  const [asset] = await db
    .select({
      id: assets.id, name: assets.name, kind: assets.kind, place: assets.place, make: assets.make, model: assets.model, serial: assets.serial, installedOn: assets.installedOn, warrantyTill: assets.warrantyTill, code: assets.code, status: assets.status, note: assets.note, archivedAt: assets.archivedAt,
      vendorId: assets.vendorId, vendor: vendors.name, vendorContact: vendors.contact, vendorPhone: vendors.phone, contractTo: vendors.contractTo,
    })
    .from(assets)
    .leftJoin(vendors, eq(vendors.id, assets.vendorId))
    .where(and(eq(assets.societyId, society.id), which))
  if (!asset) return null
  const plans = await listPlans(ctx, asset.id)
  const work = (statuses: typeof OPEN_WORK | typeof CLOSED_WORK) => selectWork(ctx).where(and(eq(workOrders.societyId, society.id), eq(workOrders.assetId, asset.id), inArray(workOrders.status, statuses)))
  const open = await work(OPEN_WORK).orderBy(asc(workOrders.dueOn)).limit(50)
  const past = await work(CLOSED_WORK).orderBy(desc(workOrders.doneAt)).limit(21)
  const complaints = await db
    .select({ id: tickets.id, number: tickets.number, title: tickets.title, status: tickets.status, priority: tickets.priority, createdAt: tickets.createdAt, resolvedAt: tickets.resolvedAt })
    .from(tickets)
    .where(and(eq(tickets.societyId, society.id), eq(tickets.assetId, asset.id)))
    .orderBy(desc(tickets.createdAt))
    .limit(21)
  const next = plans.find((p) => p.active)
  return {
    ...asset,
    inWarranty: Boolean(asset.warrantyTill && asset.warrantyTill >= today),
    contract: asset.contractTo ? endsIn(today, asset.contractTo) : NO_END,
    nextService: next ? { planId: next.id, title: next.title, on: next.nextOn, daysLeft: next.daysLeft, late: next.late } : null,
    plans,
    openWork: open.map((w) => brief(ctx, w)),
    history: page(past.map((w) => ({ ...brief(ctx, w), numbers: numbersOf(w) })), 20),
    tickets: page(complaints.map((t) => ({ ...t, open: OPEN_STATUSES.includes(t.status) })), 20),
  }
}

const assetInput = z.object({
  id: f.id.optional(),
  name: f.need('a name', 'नाम लिखें।', 60),
  kind: z.enum(assets.kind.enumValues),
  place: f.line(80).default(''),
  make: f.line(60).default(''),
  model: f.line(60).default(''),
  serial: f.line(60).default(''),
  installedOn: optionalDay,
  warrantyTill: optionalDay,
  vendorId: f.id.nullable().default(null),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{0,20}$/, say('Use only letters, numbers and dashes in the code.', 'कोड में सिर्फ़ अंग्रेज़ी अक्षर, अंक और डैश रखें।')).default(''),
  note: f.line(300).default(''),
})
/** Lists show what is in use. Asking for the archived ones shows only those. */
const archivedOnly = z.object({ archived: z.boolean().default(false) }).optional()
const statusWords = { running: 'running', attention: 'needing attention', down: 'not working' }

export const assetsRouter = router({
  // ── The register ───────────────────────────────────────────────────
  /** Everything the society keeps running, trouble first. */
  list: allow('asset.view')
    .input(z.object({ kind: z.enum(assets.kind.enumValues).optional(), status: z.enum(assets.status.enumValues).optional(), search: z.string().trim().max(60).default(''), archived: z.boolean().default(false) }))
    .query(async ({ ctx, input }) => {
      const { db, society, platform } = ctx
      const today = istDay(platform.now())
      const words = input.search.toLowerCase()
      const q = `%${input.search.replace(/[%_\\]/g, '')}%`
      const called = (Object.keys(ASSET_KINDS) as AssetKind[]).filter((k) => `${ASSET_KINDS[k].en} ${ASSET_KINDS[k].hi}`.toLowerCase().includes(words))
      const next = db.select({ assetId: upkeepPlans.assetId, on: min(upkeepPlans.nextOn).as('next_on') }).from(upkeepPlans).where(and(eq(upkeepPlans.societyId, society.id), eq(upkeepPlans.active, true))).groupBy(upkeepPlans.assetId).as('next')
      const complaints = db.select({ assetId: tickets.assetId, n: sql<number>`count(*)::int`.as('open_tickets') }).from(tickets).where(and(eq(tickets.societyId, society.id), inArray(tickets.status, [...OPEN_STATUSES]))).groupBy(tickets.assetId).as('complaints')
      const found = await db
        .select({
          id: assets.id, name: assets.name, kind: assets.kind, place: assets.place, make: assets.make, model: assets.model, code: assets.code, status: assets.status, note: assets.note, vendorId: assets.vendorId, vendor: vendors.name, vendorPhone: vendors.phone, warrantyTill: assets.warrantyTill,
          nextOn: next.on, openTickets: sql<number>`coalesce(${complaints.n}, 0)::int`,
        })
        .from(assets)
        .leftJoin(vendors, eq(vendors.id, assets.vendorId))
        .leftJoin(next, eq(next.assetId, assets.id))
        .leftJoin(complaints, eq(complaints.assetId, assets.id))
        .where(
          and(
            eq(assets.societyId, society.id),
            input.archived ? isNotNull(assets.archivedAt) : isNull(assets.archivedAt),
            input.kind ? eq(assets.kind, input.kind) : undefined,
            input.status ? eq(assets.status, input.status) : undefined,
            input.search ? or(ilike(assets.name, q), ilike(assets.code, q), ilike(assets.place, q), ilike(assets.make, q), ilike(assets.serial, q), inArray(assets.kind, called)) : undefined,
          ),
        )
        .orderBy(sql`array_position(array['down', 'attention', 'running'], ${assets.status})`, asc(assets.kind), asc(assets.name))
        .limit(201)
      const tally = await db.select({ status: assets.status, n: count() }).from(assets).where(and(eq(assets.societyId, society.id), isNull(assets.archivedAt))).groupBy(assets.status)
      const total = (status: (typeof assets.$inferSelect)['status']) => tally.find((t) => t.status === status)?.n ?? 0
      return {
        ...page(found.map((a) => ({ ...a, inWarranty: Boolean(a.warrantyTill && a.warrantyTill >= today), daysLeft: a.nextOn ? daysBetween(today, a.nextOn) : null, late: Boolean(a.nextOn && a.nextOn < today) })), 200),
        counts: { running: total('running'), attention: total('attention'), down: total('down') },
      }
    }),

  get: allow('asset.view').input(z.object({ assetId: f.id })).query(async ({ ctx, input }) => {
    const found = await describe(ctx, eq(assets.id, input.assetId))
    if (!found) throw notFound('equipment')
    return found
  }),
  /** What the label on the machine opens. */
  byCode: allow('asset.view').input(z.object({ code: z.string().trim().toUpperCase().min(1, say('Enter the code on the label.', 'प्लेट का कोड लिखें।')).max(40) })).query(async ({ ctx, input }) => {
    const found = await describe(ctx, eq(assets.code, input.code))
    if (!found) throw refuse('No equipment here has this code. Check the label and try again.', 'यहां इस कोड की कोई मशीन नहीं है। प्लेट देखकर फिर कोशिश करें।')
    return found
  }),

  save: allow('asset.manage').input(assetInput).mutation(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
    const { id, ...fields } = input
    const before = id ? await findAsset(ctx, id) : null
    if (fields.installedOn && fields.warrantyTill && fields.warrantyTill < fields.installedOn) throw refuse('The warranty must end after the installation date.', 'वारंटी की तारीख मशीन लगने के बाद की होनी चाहिए।')
    if (fields.vendorId) await findVendor(ctx, fields.vendorId)
    const code = fields.code || before?.code || (await freeCode(db, society.id, fields.kind))
    const [clash] = await db.select({ name: assets.name }).from(assets).where(and(eq(assets.societyId, society.id), eq(assets.code, code), before ? ne(assets.id, before.id) : undefined))
    if (clash) throw refuse(`${clash.name} already has the code ${code}. Choose another.`, `कोड ${code} पहले से ${clash.name} का है। कोई और चुनें।`)
    const [saved] = before
      ? await db.update(assets).set({ ...fields, code }).where(eq(assets.id, before.id)).returning({ id: assets.id })
      : await db.insert(assets).values({ ...fields, code, id: newId('ast'), societyId: society.id, createdAt: platform.now() }).onConflictDoNothing().returning({ id: assets.id })
    if (!saved) throw conflict('Someone else has just used this code. Please save again.', 'किसी और ने अभी यह कोड ले लिया है। फिर से सेव करें।')
    await audit(db, me, before ? 'asset.edit' : 'asset.add', 'asset', saved.id, before ? `${me.name} changed the details of ${fields.name}` : `${me.name} added ${fields.name} (${code}) to the equipment register`)
    refresh(ctx, society)
    return { id: saved.id, code }
  }),

  /** The crew may report trouble. Only a supervisor or the admin may say it is over. */
  setStatus: allow('asset.manage', 'upkeep.work')
    .input(z.object({ assetId: f.id, status: z.enum(assets.status.enumValues), note: f.line(300).optional() }))
    .mutation(async ({ ctx, input }) => {
      const { db, society, me } = ctx
      if (input.status === 'running' && !me.can('asset.manage')) throw forbid('Your supervisor has to check it before it is marked as running.', '"चल रही है" लिखने से पहले सुपरवाइज़र को इसे देखना होगा।')
      const asset = await findAsset(ctx, input.assetId)
      if (input.note !== undefined) await db.update(assets).set({ note: input.note }).where(eq(assets.id, asset.id))
      const [changed] = await db.update(assets).set({ status: input.status }).where(and(eq(assets.id, asset.id), ne(assets.status, input.status))).returning({ id: assets.id })
      if (changed) {
        await audit(db, me, 'asset.status', 'asset', asset.id, `${me.name} marked ${asset.name} as ${statusWords[input.status]}${input.note ? `: ${input.note}` : ''}`, { from: asset.status, to: input.status })
        // Not `/assets`: the web server keeps that address for the built app's own files, so an alert opened there would find nothing.
        if (input.status === 'down') await notify(ctx, { orgId: society.orgId, societyId: society.id, to: { roles: OFFICE, except: me.userId }, kind: 'asset_down', params: { name: asset.name, place: asset.place, by: me.name, note: input.note ?? '' }, link: `/equipment/${asset.id}` })
      }
      refresh(ctx, society)
      return { id: asset.id, status: input.status }
    }),

  /**
   * Takes something off the lists without losing its history: a replaced pump, a vendor who has left, a licence that no longer
   * applies. A machine's checks stop with it. Bringing it back does not restart them; that is for the supervisor to decide.
   */
  archive: allow('asset.manage')
    .input(z.object({ what: z.enum(['asset', 'vendor', 'licence']), id: f.id, archived: z.boolean().default(true) }))
    .mutation(async ({ ctx, input }) => {
      const { db, society, me, platform } = ctx
      const { what, id, archived } = input
      const now = platform.now()
      const archivedAt = archived ? now : null
      const name = await db.transaction(async (tx) => {
        if (what === 'vendor') return (await tx.update(vendors).set({ archivedAt }).where(and(eq(vendors.id, id), eq(vendors.societyId, society.id))).returning({ name: vendors.name }))[0]?.name
        if (what === 'licence') return (await tx.update(compliances).set({ archivedAt }).where(and(eq(compliances.id, id), eq(compliances.societyId, society.id))).returning({ name: compliances.title }))[0]?.name
        const [asset] = await tx.update(assets).set({ archivedAt }).where(and(eq(assets.id, id), eq(assets.societyId, society.id))).returning({ name: assets.name })
        if (asset && archived) {
          await tx.update(upkeepPlans).set({ active: false }).where(and(eq(upkeepPlans.societyId, society.id), eq(upkeepPlans.assetId, id)))
          await tx.update(workOrders).set({ status: 'skipped', note: TAKEN_AWAY, doneAt: now }).where(and(eq(workOrders.societyId, society.id), eq(workOrders.assetId, id), inArray(workOrders.status, OPEN_WORK)))
        }
        return asset?.name
      })
      if (!name) throw notFound(what === 'asset' ? 'equipment' : what)
      await audit(db, me, `${what}.${archived ? 'archive' : 'restore'}`, what, id, archived ? `${me.name} took ${name} off the list` : `${me.name} put ${name} back on the list`)
      refresh(ctx, society)
      return { ok: true }
    }),

  // ── Upkeep ─────────────────────────────────────────────────────────
  plans: allow('asset.view').input(z.object({ assetId: f.id.optional() })).query(async ({ ctx, input }) => page(await listPlans(ctx, input.assetId), MOST)),

  /** Adds or changes a plan. Work nobody has started yet follows the change; work under way keeps the list it was started with. */
  savePlan: allow('asset.manage').input(planInput).mutation(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
    const now = platform.now()
    const today = istDay(now)
    const { id: known, ...fields } = input
    const asset = fields.assetId ? await findAsset(ctx, fields.assetId) : null
    if (fields.active && asset?.archivedAt) throw refuse(`${asset.name} has been taken out of use. Bring it back first.`, `${asset.name} काम से हटाई जा चुकी है। पहले उसे वापस लाएं।`)
    if (fields.assigneeId) await checkCrew(ctx, fields.assigneeId)
    const plan = { ...fields, checklist: tidyChecklist(fields.checklist) }
    const id = known ?? newId('pln')
    const before = await db.transaction(async (tx) => {
      const [old] = known ? await tx.select().from(upkeepPlans).where(and(eq(upkeepPlans.id, known), eq(upkeepPlans.societyId, society.id))).for('update') : []
      if (known && !old) throw notFound('upkeep plan')
      // An overdue plan may be edited without touching its date. Any other date in the past is a slip.
      if (plan.active && plan.nextOn < today && !(old?.active && old.nextOn === plan.nextOn)) throw refuse('Pick today or a later date for the next service.', 'अगली जांच के लिए आज या आगे की तारीख चुनें।')
      const [begun] = await tx.select({ status: workOrders.status }).from(workOrders).where(and(eq(workOrders.planId, id), eq(workOrders.dueOn, plan.nextOn), ne(workOrders.status, 'due'))).limit(1)
      if (plan.active && begun && begun.status !== 'in_progress') throw refuse(`This was already done or skipped for ${fmtDate(plan.nextOn)}. Pick a later date.`, `${dateHi(fmtDate(plan.nextOn))} की जांच हो चुकी है या छोड़ी जा चुकी है। आगे की तारीख चुनें।`)
      if (old) await tx.update(upkeepPlans).set(plan).where(eq(upkeepPlans.id, id))
      else await tx.insert(upkeepPlans).values({ ...plan, id, societyId: society.id, createdAt: now })
      const waiting = and(eq(workOrders.planId, id), eq(workOrders.status, 'due'))
      // Another day or another person is an answer to whoever could not do it.
      const decided = old && (old.nextOn !== plan.nextOn || old.assigneeId !== plan.assigneeId)
      // When somebody is already on the work for that date, nothing else has to wait for it.
      // Two can be waiting: one was under way when the plan moved on, and has come back since. The later one is the next one.
      if (plan.active && !begun) await tx.delete(workOrders).where(and(waiting, sql`${workOrders.dueOn} < (select max(o.due_on) from work_orders o where o.plan_id = ${id} and o.status = 'due')`))
      if (plan.active && !begun) await tx.update(workOrders).set({ title: plan.title, assetId: plan.assetId, checklist: plan.checklist, ...(old?.assigneeId === plan.assigneeId ? {} : { assigneeId: plan.assigneeId }), dueOn: plan.nextOn, ...(decided ? NOT_BACK : {}) }).where(waiting)
      else await tx.delete(workOrders).where(waiting)
      await createDue(tx, society.id, now, id)
      return old ?? null
    })
    const what = `"${plan.title}"${asset ? ` for ${asset.name}` : ''}`
    const summary = !before
      ? `${me.name} planned ${what}, every ${plan.everyDays === 1 ? 'day' : `${plan.everyDays} days`} from ${fmtDate(plan.nextOn)}`
      : before.active === plan.active ? `${me.name} changed the plan ${what}` : `${me.name} switched the plan ${what} ${plan.active ? 'on' : 'off'}`
    await audit(db, me, 'upkeep.plan', 'upkeep_plan', id, summary)
    refresh(ctx, society)
    return { id }
  }),

  /** Work by due date. Open work has no first day unless one is asked for, so nothing overdue is hidden. */
  work: allow('asset.view')
    .input(z.object({ from: day.optional(), to: day.optional(), status: z.enum(['all', 'open', 'closed']).default('all'), assetId: f.id.optional() }))
    .query(async ({ ctx, input }) => {
      const today = istDay(ctx.platform.now())
      const from = input.from ?? (input.status === 'open' ? undefined : addDays(today, -30))
      if (from && input.to && input.to < from) throw refuse('The last day must come after the first.', 'आखिरी दिन पहले दिन के बाद का होना चाहिए।')
      const here = and(eq(workOrders.societyId, ctx.society.id), forMe(ctx))
      const found = await selectWork(ctx)
        .where(
          and(
            here,
            from ? gte(workOrders.dueOn, from) : undefined,
            input.to ? lte(workOrders.dueOn, input.to) : undefined,
            input.status === 'open' ? inArray(workOrders.status, OPEN_WORK) : input.status === 'closed' ? inArray(workOrders.status, CLOSED_WORK) : undefined,
            input.assetId ? eq(workOrders.assetId, input.assetId) : undefined,
          ),
        )
        .orderBy(input.status === 'closed' ? desc(workOrders.dueOn) : asc(workOrders.dueOn), asc(workOrders.title))
        .limit(MOST + 1)
      const [late] = await ctx.db.select({ n: count() }).from(workOrders).leftJoin(upkeepPlans, eq(upkeepPlans.id, workOrders.planId)).where(and(here, inArray(workOrders.status, OPEN_WORK), lt(workOrders.dueOn, today)))
      return { ...page(found.map((w) => brief(ctx, w)), MOST), overdue: late?.n ?? 0 }
    }),
  workOrder: allow('asset.view').input(z.object({ workId: f.id })).query(async ({ ctx, input }) => inFull(ctx, await findWork(ctx, input.workId))),

  /** What this person can do today, oldest first, with what they have already started on top and what waits for the supervisor at the end. */
  myWork: allow('upkeep.work').query(async ({ ctx }) => {
    const { db, society, me, platform } = ctx
    const today = istDay(platform.now())
    const found = await selectWork(ctx)
      .where(and(eq(workOrders.societyId, society.id), inArray(workOrders.status, OPEN_WORK), or(lte(workOrders.dueOn, today), eq(workOrders.handedBackBy, me.userId)), forMe(ctx)))
      .orderBy(sql`${workOrders.handedBackAt} is not null`, sql`(${workOrders.status} = 'in_progress' and ${workOrders.assigneeId} = ${me.userId}) is not true`, asc(workOrders.dueOn), sql`(${workOrders.assigneeId} = ${me.userId}) is not true`, asc(workOrders.title))
      .limit(61)
    const [done] = await db.select({ n: count() }).from(workOrders).where(and(eq(workOrders.societyId, society.id), eq(workOrders.assigneeId, me.userId), eq(workOrders.status, 'done'), gte(workOrders.doneAt, startOfDay(today))))
    return { ...page(found.map((w) => full(ctx, w)), 60), doneToday: done?.n ?? 0 }
  }),

  /**
   * Somebody is on it. `after` says that they have read who handed it back and why, and begin it all the same. Without that a hand-back
   * stands: the news that a check was begun can arrive long after the news that it could not be done.
   */
  startWork: allow('upkeep.work').input(z.object({ workId: f.id, after: z.boolean().default(false) })).mutation(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
    const before = await findMyWork(ctx, input.workId)
    const [started] = await db.update(workOrders).set({ status: 'in_progress', startedAt: platform.now(), assigneeId: me.userId, ...NOT_BACK }).where(and(eq(workOrders.id, before.id), eq(workOrders.status, 'due'), input.after ? undefined : isNull(workOrders.handedBackAt))).returning({ id: workOrders.id })
    const after = await findWork(ctx, before.id)
    if (started) refresh(ctx, society)
    else if (after.status === 'due') throw conflict('This was handed back. Read why before you begin.', 'यह जांच वापस की गई है। शुरू करने से पहले कारण पढ़ें।')
    else if (after.status !== 'in_progress' || after.assigneeId !== me.userId) throw takenBy(after)
    return full(ctx, after)
  }),

  /** Hands in a finished check. A second tap, or a retry after the network dropped, gets the first answer again. */
  finishWork: allow('upkeep.work')
    .input(
      z.object({
        workId: f.id,
        results: z.array(z.object({ id: z.string().max(60), ok: z.boolean().optional(), value: gauge.optional(), note: f.line(200).default(''), photoId: f.id.optional() })).max(60),
        note: f.line(400).default(''),
        /** Of the whole check. What an answer looked like goes with that answer. */
        photoId: f.id.optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { db, bus, society, me, platform } = ctx
      const w = await findMyWork(ctx, input.workId)
      if (w.status === 'done' || w.status === 'skipped') return outcome(ctx, w.id)
      const results = judge(w.checklist, input.results)
      const failed = failedIn({ checklist: w.checklist, results })
      await checkFiles(ctx, 'photo', [...results.map((r) => r.photoId), input.photoId].filter((id) => id !== undefined))
      const now = platform.now()
      // The check and its complaint are saved together or not at all. Screens hear of the complaint only once it is saved.
      const events: LiveEvent[] = []
      const later = new Bus()
      later.subscribe((e) => events.push(e))
      const finished = await db.transaction(async (tx) => {
        // The list goes in with its answers, in case the plan was edited in the meantime.
        const mine = await closeWork(tx, w, now, { status: 'done', checklist: w.checklist, results, note: input.note, photoId: input.photoId ?? null, startedAt: w.startedAt ?? now, assigneeId: me.userId, ...NOT_BACK })
        if (mine && failed.length) await reportProblems({ ...ctx, db: tx, bus: later }, w, failed, input.note, input.photoId)
        return mine
      })
      for (const e of events) bus.publish(e)
      if (finished) refresh(ctx, society)
      return outcome(ctx, w.id)
    }),

  /**
   * Cannot be done just now: a locked door, no power. It stays open and is again what the plan made of it, and whoever runs the place
   * hears who could not do it and why. Said twice, or tried again after the network dropped, it is still said once.
   */
  handBack: allow('upkeep.work').input(z.object({ workId: f.id, reason: f.need('the reason', 'कारण लिखें।', 200) })).mutation(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
    const w = await findMyWork(ctx, input.workId)
    // The plan may have been changed while this one was under way, and what waits follows the plan.
    const planned = (column: 'title' | 'asset_id' | 'checklist', own: AnyPgColumn) => sql`coalesce((select p.${sql.identifier(column)} from upkeep_plans p where p.id = ${workOrders.planId}), ${own})`
    const [back] = await db
      .update(workOrders)
      .set({ status: 'due', startedAt: null, title: planned('title', workOrders.title), assetId: planned('asset_id', workOrders.assetId), checklist: planned('checklist', workOrders.checklist), assigneeId: sql`(select p.assignee_id from upkeep_plans p where p.id = ${workOrders.planId})`, handedBackBy: me.userId, handedBackAt: platform.now(), handedBackReason: input.reason })
      .where(and(eq(workOrders.id, w.id), isNull(workOrders.handedBackAt), or(eq(workOrders.status, 'due'), and(eq(workOrders.status, 'in_progress'), eq(workOrders.assigneeId, me.userId)))))
      .returning({ id: workOrders.id })
    const after = await findWork(ctx, w.id)
    if (back) {
      await audit(db, me, 'upkeep.handed_back', 'work_order', w.id, `${me.name} could not do "${w.title}"${w.asset ? ` on ${w.asset}` : ''}, due ${fmtDate(w.dueOn)}: ${input.reason}`)
      await notify(ctx, { orgId: society.orgId, societyId: society.id, to: { roles: OFFICE, except: me.userId }, kind: 'upkeep_back', params: { by: me.name, what: w.asset ?? w.title, about: about(w), reason: input.reason }, link: `/upkeep/${w.id}` })
      refresh(ctx, society)
    } else if (after.status !== 'due' || !after.handedBackAt) throw takenBy(after)
    return full(ctx, after)
  }),

  /**
   * The answer to that: it is wanted after all, from the crew as before or from one person. The plan stays as it is. One that nobody has
   * handed back is given to somebody else the same way: `from` is who has it on the page of whoever decides.
   */
  putBack: allow('asset.manage').input(z.object({ workId: f.id, assigneeId: f.id.nullable().optional(), from: f.id.nullable().optional() })).mutation(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
    const { assigneeId } = input
    const w = await findWork(ctx, input.workId)
    if (assigneeId) await checkCrew(ctx, assigneeId)
    const [put] = await db
      .update(workOrders)
      .set({ ...NOT_BACK, ...(assigneeId === undefined ? {} : { assigneeId }) })
      .where(and(eq(workOrders.id, w.id), eq(workOrders.status, 'due'), or(isNotNull(workOrders.handedBackAt), input.from === undefined ? undefined : input.from === null ? isNull(workOrders.assigneeId) : eq(workOrders.assigneeId, input.from))))
      .returning({ id: workOrders.id })
    const after = await findWork(ctx, w.id)
    if (put) {
      await audit(db, me, 'upkeep.put_back', 'work_order', w.id, `${me.name} ${assigneeId ? `gave "${w.title}"${w.asset ? ` on ${w.asset}` : ''} to ${after.assignee}` : `put "${w.title}"${w.asset ? ` on ${w.asset}` : ''} back on the list`}`)
      // Whoever has it now. When that is anybody of the trade: the one who could not do it, if it is their trade.
      const [theirs] = !after.assigneeId && w.handedBackBy ? await db.select({ userId: memberships.userId }).from(memberships).where(and(eq(memberships.userId, w.handedBackBy), eq(memberships.societyId, society.id), arrayContains(memberships.skills, [skillOf(w)]))) : []
      const who = after.assigneeId ?? theirs?.userId
      if (who) await notify(ctx, { orgId: society.orgId, societyId: society.id, to: { staffIds: [who], except: me.userId }, kind: 'upkeep_given', params: { by: me.name, what: w.asset ?? w.title, about: about(w), again: who === w.handedBackBy, on: w.dueOn > istDay(platform.now()) ? fmtDate(w.dueOn, { weekday: true }) : '' }, link: `/upkeep/${w.id}` })
      refresh(ctx, society)
    } else if (after.status !== 'due') throw takenBy(after)
    // Two people deciding at once: the first answer stands, and the other one learns what it was.
    else if (assigneeId !== undefined && after.assigneeId !== assigneeId) {
      throw after.assignee
        ? conflict(`This is back on the list already, with ${after.assignee}.`, `यह पहले ही सूची में वापस आ गई है और ${after.assignee} के पास है।`)
        : conflict('This is back on the list already, for anyone of the trade.', 'यह पहले ही सूची में वापस आ गई है। इस काम वाला कोई भी इसे कर सकता है।')
    }
    return full(ctx, after)
  }),

  /** Will not be done this time. The reason is kept, and the plan moves on to its next date. */
  skipWork: allow('asset.manage').input(z.object({ workId: f.id, reason: f.need('the reason', 'कारण लिखें।', 200) })).mutation(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
    const w = await findWork(ctx, input.workId)
    if (!(await db.transaction((tx) => closeWork(tx, w, platform.now(), { status: 'skipped', note: input.reason })))) throw takenBy(await findWork(ctx, w.id))
    await audit(db, me, 'upkeep.skipped', 'work_order', w.id, `${me.name} skipped "${w.title}"${w.asset ? ` for ${w.asset}` : ''}, due ${fmtDate(w.dueOn)}: ${input.reason}`)
    refresh(ctx, society)
    return { ok: true }
  }),

  // ── Vendors and licences ───────────────────────────────────────────
  /** Who to call for what. The yearly amount is only for those who look after the money. */
  vendors: allow('asset.view', 'expense.view').input(archivedOnly).query(async ({ ctx, input }) => {
    const { db, society, me, platform } = ctx
    const today = istDay(platform.now())
    const seesMoney = me.can('expense.view') || me.can('asset.manage')
    const found = await db.select().from(vendors).where(and(eq(vendors.societyId, society.id), input?.archived ? isNotNull(vendors.archivedAt) : isNull(vendors.archivedAt))).orderBy(asc(vendors.name)).limit(201)
    const machines = await db.select({ id: assets.id, name: assets.name, vendorId: assets.vendorId }).from(assets).where(and(eq(assets.societyId, society.id), isNotNull(assets.vendorId), isNull(assets.archivedAt))).orderBy(asc(assets.name))
    return page(
      found.map((v) => ({
        id: v.id, name: v.name, service: v.service, contact: v.contact, phone: v.phone, contractFrom: v.contractFrom, contractTo: v.contractTo, ...(v.contractTo ? endsIn(today, v.contractTo) : NO_END), yearlyPaise: seesMoney ? v.yearlyPaise : null, note: v.note,
        assets: machines.filter((m) => m.vendorId === v.id).map((m) => ({ id: m.id, name: m.name })),
      })),
      200,
    )
  }),
  saveVendor: allow('asset.manage')
    .input(
      z.object({
        id: f.id.optional(), name: f.need('the company name', 'कंपनी का नाम लिखें।', 80), service: f.need('what they do', 'लिखें कि वे क्या काम करते हैं।', 80), contact: f.line(80).default(''), phone: helpline.default(''), contractFrom: optionalDay, contractTo: optionalDay,
        yearlyPaise: z.number().int(say('Enter a whole amount.', 'पूरी रकम लिखें।')).min(0, say('Enter an amount.', 'रकम लिखें।')).max(1_00_00_000_00, say('That amount is too large.', 'यह रकम बहुत बड़ी है।')).default(0), note: f.line(300).default(''),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { db, society, me, platform } = ctx
      const { id: known, ...fields } = input
      if (fields.contractFrom && fields.contractTo && fields.contractTo < fields.contractFrom) throw refuse('The contract must end after it starts.', 'कॉन्ट्रैक्ट खत्म होने की तारीख शुरू होने के बाद की होनी चाहिए।')
      if (known) await findVendor(ctx, known)
      const id = known ?? newId('vnd')
      if (known) await db.update(vendors).set(fields).where(eq(vendors.id, id))
      else await db.insert(vendors).values({ ...fields, id, societyId: society.id, createdAt: platform.now() })
      await audit(db, me, known ? 'vendor.edit' : 'vendor.add', 'vendor', id, `${me.name} ${known ? 'changed the details of' : 'added'} the vendor ${fields.name}${fields.contractTo ? `, contract till ${fmtDate(fields.contractTo, { year: true })}` : ''}`)
      refresh(ctx, society)
      return { id }
    }),

  /** Soonest to lapse first. */
  licences: allow('asset.view').input(archivedOnly).query(async ({ ctx, input }) => {
    const today = istDay(ctx.platform.now())
    const found = await ctx.db
      .select({ id: compliances.id, title: compliances.title, authority: compliances.authority, number: compliances.number, issuedOn: compliances.issuedOn, expiresOn: compliances.expiresOn, fileId: compliances.fileId, note: compliances.note })
      .from(compliances)
      .where(and(eq(compliances.societyId, ctx.society.id), input?.archived ? isNotNull(compliances.archivedAt) : isNull(compliances.archivedAt)))
      .orderBy(asc(compliances.expiresOn), asc(compliances.title))
      .limit(201)
    return page(found.map((l) => ({ ...l, ...endsIn(today, l.expiresOn) })), 200)
  }),
  /** A renewal is the same licence with a new end date, so its warnings start again by themselves. */
  saveLicence: allow('asset.manage')
    .input(z.object({ id: f.id.optional(), title: f.need('the name of the licence', 'लाइसेंस का नाम लिखें।', 80), authority: f.line(80).default(''), number: f.line(60).default(''), issuedOn: optionalDay, expiresOn: day, fileId: f.id.nullable().default(null), note: f.line(300).default('') }))
    .mutation(async ({ ctx, input }) => {
      const { db, society, me, platform } = ctx
      const { id: known, ...fields } = input
      if (fields.issuedOn && fields.expiresOn < fields.issuedOn) throw refuse('The licence must end after the day it was issued.', 'लाइसेंस खत्म होने की तारीख जारी होने के बाद की होनी चाहिए।')
      const [before] = known ? await db.select().from(compliances).where(and(eq(compliances.id, known), eq(compliances.societyId, society.id))) : []
      if (known && !before) throw notFound('licence')
      if (fields.fileId && fields.fileId !== before?.fileId) await checkFiles(ctx, 'scan', [fields.fileId])
      const id = known ?? newId('lic')
      if (before) await db.update(compliances).set(fields).where(eq(compliances.id, id))
      else await db.insert(compliances).values({ ...fields, id, societyId: society.id, createdAt: platform.now() })
      const till = `till ${fmtDate(fields.expiresOn, { year: true })}`
      const did = !before ? `added ${fields.title}, valid ${till}` : before.expiresOn < fields.expiresOn ? `renewed ${fields.title} ${till}` : `changed the details of ${fields.title}, valid ${till}`
      await audit(db, me, before ? 'licence.edit' : 'licence.add', 'licence', id, `${me.name} ${did}`)
      refresh(ctx, society)
      return { id, ...endsIn(istDay(platform.now()), fields.expiresOn) }
    }),

  // ── The plant-room log book ────────────────────────────────────────
  /** The last thirty days of every kind, so a missing day shows as a gap. */
  readings: allow('asset.view').query(async ({ ctx }) => {
    const days = lastDays(30, ctx.platform.now())
    const found = await ctx.db
      .select({ kind: readings.kind, day: readings.day, value: readings.value, note: readings.note, by: users.name })
      .from(readings)
      .leftJoin(users, eq(users.id, readings.byUserId))
      .where(and(eq(readings.societyId, ctx.society.id), gte(readings.day, days[0]!), lte(readings.day, days[29]!)))
      .orderBy(asc(readings.day))
    return {
      days,
      kinds: (Object.keys(READING_KINDS) as ReadingKind[]).map((kind) => {
        const points = found.filter((r) => r.kind === kind).map((r) => ({ day: r.day, value: r.value, note: r.note, by: r.by }))
        const total = points.reduce((sum, p) => sum + p.value, 0)
        // A few tenths are all there is of some, and whole numbers would make nothing of them.
        const exact = READING_KINDS[kind].normal ? 100 : 1
        return { kind, unit: READING_KINDS[kind].unit, points, total, average: points.length ? Math.round((total / points.length) * exact) / exact : null, latest: points.at(-1) ?? null, loggedToday: points.at(-1)?.day === days[29] }
      }),
    }
  }),
  /** One figure a day for each kind. Writing it again corrects it, and the correction is on record. */
  logReading: allow('upkeep.work', 'asset.manage')
    .input(z.object({ kind: z.enum(readings.kind.enumValues), value: z.number(say('Enter the reading.', 'मीटर का नंबर लिखें।')).min(0, say('A reading cannot be below zero.', 'नंबर 0 से कम नहीं हो सकता।')).max(100_000_000, say('That reading is too large.', 'यह नंबर बहुत बड़ा है।')), day: day.optional(), note: f.line(160).default('') }))
    .mutation(async ({ ctx, input }) => {
      const { db, society, me, platform } = ctx
      const now = platform.now()
      const today = istDay(now)
      const on = input.day ?? today
      if (on > today) throw refuse('That day has not come yet.', 'वह दिन अभी नहीं आया है।')
      if (on < addDays(today, -29)) throw refuse('You can fill in the last thirty days only.', 'सिर्फ़ पिछले तीस दिनों के नंबर भर सकते हैं।')
      const { en, hi, unit, unitHi, most } = READING_KINDS[input.kind]
      if (most !== undefined && input.value > most) throw refuse(`${en} cannot be more than ${most} ${unit}. Please check the figure.`, `${hi} ${most} ${unitHi} से ज़्यादा नहीं हो सकता। नंबर फिर से देखें।`)
      const row = { value: input.value, note: input.note, byUserId: me.userId }
      const replaced = await db.transaction(async (tx) => {
        const [added] = await tx.insert(readings).values({ ...row, id: newId('rdg'), societyId: society.id, kind: input.kind, day: on, createdAt: now }).onConflictDoNothing().returning({ id: readings.id })
        if (added) return null
        const same = and(eq(readings.societyId, society.id), eq(readings.kind, input.kind), eq(readings.day, on))
        const [old] = await tx.select({ value: readings.value }).from(readings).where(same).for('update')
        await tx.update(readings).set(row).where(same)
        return old!.value
      })
      if (replaced !== null && replaced !== input.value) await audit(db, me, 'reading.corrected', 'reading', null, `${me.name} corrected ${en.toLowerCase()} for ${fmtDate(on)} from ${replaced} to ${input.value} ${unit}`, { kind: input.kind, day: on })
      refresh(ctx, society)
      return { day: on, replaced }
    }),
})

/** The day end dates were last looked at. */
const EXPIRY_MARK = 'assets.expiry.day'

export const assetJobs: Job[] = [
  {
    /** Puts the coming week's upkeep in front of the crew before the morning shift. */
    name: 'assets.due',
    every: { dailyAt: '05:00' },
    run: async (s) => {
      for (const society of await liveSocieties(s)) {
        const made = await s.db.transaction((tx) => createDue(tx, society.id, s.platform.now()))
        if (made) refresh(s, society)
      }
    },
  },
  {
    /** Licences and contracts nearing their end, and those that ended yesterday. Head office hears of a lapsed licence too. */
    name: 'assets.expiry',
    every: { dailyAt: '09:00' },
    run: async (s) => {
      const today = istDay(s.platform.now())
      const [last] = await s.db.select({ day: appState.value }).from(appState).where(eq(appState.key, EXPIRY_MARK))
      // One day, as a rule. After an outage the days nobody looked are covered as well, so no warning is lost.
      const gap = last ? daysBetween(String(last.day), today) : 1
      const near = (on: AnyPgColumn) => and(gte(on, addDays(today, -gap)), lte(on, addDays(today, SOON_DAYS)))
      const isTime = (daysLeft: number) => WARN_AT.some((at) => daysLeft <= at && at < daysLeft + gap)

      // Both lists before anybody is told, so that a run that fails and is tried again does not say everything twice.
      const licences = await s.db.select({ id: compliances.id, title: compliances.title, on: compliances.expiresOn, societyId: societies.id, orgId: societies.orgId }).from(compliances).innerJoin(societies, eq(societies.id, compliances.societyId)).where(and(near(compliances.expiresOn), isNull(compliances.archivedAt)))
      const contracts = await s.db.select({ id: vendors.id, vendor: vendors.name, service: vendors.service, on: vendors.contractTo, societyId: societies.id, orgId: societies.orgId }).from(vendors).innerJoin(societies, eq(societies.id, vendors.societyId)).where(and(near(vendors.contractTo), isNull(vendors.archivedAt)))
      for (const { id, title, on, societyId, orgId } of licences) {
        const days = daysBetween(today, on)
        if (!isTime(days)) continue
        const base = { orgId, societyId, to: { roles: days < 0 ? [...OFFICE, 'hq' as const] : OFFICE }, link: `/licences?id=${id}` }
        if (days === 0) await notify(s, { ...base, kind: 'licence_today', params: { title } })
        else await notify(s, { ...base, kind: 'licence', params: { title, days } })
      }
      for (const { id, vendor, service, on, societyId, orgId } of contracts) {
        const days = daysBetween(today, on!)
        if (isTime(days)) await notify(s, { orgId, societyId, to: { roles: OFFICE }, kind: 'vendor_contract', params: { vendor, service, days }, link: `/vendors?id=${id}` })
      }
      await s.db.insert(appState).values({ key: EXPIRY_MARK, value: today, updatedAt: s.platform.now() }).onConflictDoUpdate({ target: appState.key, set: { value: today, updatedAt: s.platform.now() } })
    },
  },
]
