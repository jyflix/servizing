import { and, eq, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { sha256 } from '@shared/ids'
import { can, type Permission, type Role } from '@shared/roles'
import { DAY } from '@shared/time'
import { schema, type Db } from '../db/client'
import type { Bus } from './bus'
import type { Platform } from './platform'

export type User = typeof schema.users.$inferSelect
export type Membership = typeof schema.memberships.$inferSelect
export type Society = typeof schema.societies.$inferSelect

export const SESSION_COOKIE = 'chowk_session'
export const SESSION_DAYS = 90
/** Someone who uses the app is never signed out: once this much of the time has gone, it starts again. */
const RENEW_AFTER_DAYS = 14
export const sessionCookie = (token: string, days: number, secure: boolean): string =>
  `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${days * 86_400}${secure ? '; Secure' : ''}`

/** The caller, in the hat and society they are acting in. */
export interface Me {
  userId: string
  name: string
  role: Role
  orgId: string
  /** Null only for head office looking at the whole organisation. */
  societyId: string | null
  /** Flats a resident belongs to in this society. Empty for staff, and for residents still waiting to be approved. */
  unitIds: string[]
  /** The ones they actually live in, and since when. Gate alerts and visitor history follow this, not ownership. */
  lives: { unitId: string; since: Date }[]
  /** All of them, and from when the flat's complaints are their business: an owner's since the flat is theirs, everyone else's since they moved in. */
  belongs: { unitId: string; since: Date }[]
  committee: boolean
  /** Listed as a child in their flat. A child may have a phone, but does not answer the gate or say who belongs to the family. */
  child: boolean
  can: (permission: Permission) => boolean
}

/** From when on a flat is this person's: since they moved in, or while they live elsewhere, since it is theirs. What came before is not for them. */
export const sinceIn = (me: Me, unitId: string | null): Date | undefined => [...me.lives, ...me.belongs].find((h) => h.unitId === unitId)?.since

export interface Ctx {
  db: Db
  bus: Bus
  platform: Platform
  resHeaders: Headers
  ip: string
  userAgent: string
  /** As on the pages: `t('This pass is for later.', 'यह पास बाद के लिए है।')`. For what goes back to whoever asks, and to nobody else. */
  t: Say
  /** The number a page gives to each change it asks for, so that the same tap is known when it comes a second time. */
  tap: string | null
  sessionId: string | null
  /** Signed in with a joining link and not yet with a code or PIN, so this session stays in the one role the link was for. */
  viaLink: boolean
  user: User | null
  member: Membership | null
  society: Society | null
  me: Me | null
}

export interface Services {
  db: Db
  bus: Bus
  platform: Platform
}

export function readToken(headers: Headers): string | null {
  const bearer = headers.get('authorization')
  if (bearer?.startsWith('Bearer ')) return bearer.slice(7)
  const cookies = headers.get('cookie') ?? ''
  const found = cookies.split(/;\s*/).find((c) => c.startsWith(`${SESSION_COOKIE}=`))
  return found ? found.slice(SESSION_COOKIE.length + 1) : null
}

const r = alias(schema.residents, 'r')
/**
 * From when on a resident is tied to a flat: since the first of their household was added, because the gate has rung them from then
 * on, also when their day is still to come. Somebody who was added late has been here since the day the office wrote down. The household
 * before may have left that very morning, so of that day nothing is theirs.
 */
const joinedAt = sql`coalesce(least((r.moved_in_on || 'T00:00:00+05:30')::timestamptz + interval '1 day', (select min(coalesce(h.lives_since, h.created_at)) from residents h where h.unit_id = r.unit_id and h.moved_in_on = r.moved_in_on and h.lives_here and h.status <> 'pending')), r.lives_since, r.created_at)`.mapWith(schema.residents.createdAt)
/**
 * From when on what happens at the gate of a flat is a resident's own, in a query that calls their row `r`: never before the
 * last household was gone, whatever day was written down for them.
 */
export const movedInAt = sql`greatest(${joinedAt}, (select u.last_left_at from units u where u.id = r.unit_id))`.mapWith(schema.residents.createdAt)

type Say = (en: string, hi: string) => string
/** Speaks the language of the page that asks. Who does not say gets English. */
export const speaking = (headers: Headers): Say => (headers.get('x-lang') === 'hi' ? (_en, hi) => hi : (en) => en)

export async function createContext(services: Services, req: Request, answer?: Headers, ip = ''): Promise<Ctx> {
  const { db, platform } = services
  const ctx: Ctx = {
    ...services,
    resHeaders: answer ?? new Headers(),
    ip,
    userAgent: (req.headers.get('user-agent') ?? '').slice(0, 200),
    t: speaking(req.headers),
    tap: /^\w{16,64}$/.exec(req.headers.get('x-tap') ?? '')?.[0] ?? null,
    sessionId: null,
    viaLink: false,
    user: null,
    member: null,
    society: null,
    me: null,
  }
  const token = readToken(req.headers)
  if (!token) return ctx

  const sessionId = await sha256(token)
  const [found] = await db
    .select({ session: schema.sessions, user: schema.users, member: schema.memberships })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .leftJoin(schema.memberships, eq(schema.memberships.id, schema.sessions.membershipId))
    .where(eq(schema.sessions.id, sessionId))
  const now = platform.now()
  if (!found || found.session.expiresAt < now) return ctx

  ctx.sessionId = sessionId
  ctx.viaLink = found.session.viaLink
  ctx.user = found.user
  // Touch the session at most every ten minutes: enough for "last seen", cheap enough for every request.
  if (now.getTime() - found.session.lastSeenAt.getTime() > 600_000) {
    // A browser's cookie has to be renewed with it, so this waits for a request whose answer can carry one.
    const byCookie = !req.headers.get('authorization')
    const renew = (answer || !byCookie) && found.session.expiresAt.getTime() - now.getTime() < (SESSION_DAYS - RENEW_AFTER_DAYS) * DAY
    await db.update(schema.sessions).set({ lastSeenAt: now, ...(renew ? { expiresAt: new Date(now.getTime() + SESSION_DAYS * DAY) } : {}) }).where(eq(schema.sessions.id, sessionId))
    if (renew && byCookie) ctx.resHeaders.append('set-cookie', sessionCookie(token, SESSION_DAYS, platform.secureCookies))
    await db.update(schema.users).set({ lastSeenAt: now }).where(eq(schema.users.id, found.user.id))
  }

  let member = found.member
  if (!member || member.status !== 'active' || member.userId !== found.user.id) {
    // The role that was on has ended: a family has moved out, say, and one of them works here as well. Their app goes on in the next one
    // they have, because otherwise nothing would lead there, and no alarm would reach them. A joining link is for one role only.
    if (ctx.viaLink) return ctx
    ;[member = null] = await db.select().from(schema.memberships).where(and(eq(schema.memberships.userId, found.user.id), eq(schema.memberships.status, 'active'))).orderBy(schema.memberships.createdAt, schema.memberships.id).limit(1)
    if (!member) return ctx
    await db.update(schema.sessions).set({ membershipId: member.id }).where(eq(schema.sessions.id, sessionId))
  }
  return Object.assign(ctx, await wear(db, found.user, member, req.headers.get('x-society')))
}

/**
 * Every flat this person lives in, in whichever society. The bell at the gate looks for the person, as an emergency does, and not for
 * the role their app happens to be on. A joining link is for one role only. `child`: nothing else than a child in that society.
 */
export async function everyHome(ctx: Pick<Ctx, 'db' | 'user' | 'member' | 'viaLink'>): Promise<{ unitId: string; societyId: string; since: Date; child: boolean }[]> {
  if (!ctx.user) return []
  const { memberships: m } = schema
  const homes = await ctx.db
    .select({ unitId: r.unitId, societyId: r.societyId, livesHere: r.livesHere, child: r.child, since: movedInAt })
    .from(r)
    .innerJoin(m, and(eq(m.userId, r.userId), eq(m.societyId, r.societyId), eq(m.role, 'resident'), eq(m.status, 'active')))
    .where(and(eq(r.userId, ctx.user.id), eq(r.status, 'active'), ctx.viaLink ? eq(m.id, ctx.member?.id ?? '-') : undefined))
    .orderBy(r.createdAt, r.id)
  return homes.filter((h) => h.livesHere).map(({ unitId, societyId, since }) => ({ unitId, societyId, since, child: homes.every((o) => o.societyId !== societyId || o.child) }))
}

/** What somebody is in one of their roles. `asked` is the society head office has opened. */
export async function wear(db: Db, user: User, member: Membership, asked: string | null): Promise<Pick<Ctx, 'member' | 'society' | 'me'>> {
  const societyId = member.role === 'hq' ? asked : member.societyId
  let society: Society | null = null
  if (societyId) [society = null] = await db.select().from(schema.societies).where(and(eq(schema.societies.id, societyId), eq(schema.societies.orgId, member.orgId)))
  const homes =
    member.role === 'resident' && member.societyId
      ? await db
          .select({ unitId: r.unitId, relation: r.relation, child: r.child, livesHere: r.livesHere, createdAt: r.createdAt, joined: joinedAt, since: movedInAt })
          .from(r)
          .where(and(eq(r.userId, member.userId), eq(r.societyId, member.societyId), eq(r.status, 'active')))
          .orderBy(r.createdAt, r.id)
      : []
  const child = homes.length > 0 && homes.every((h) => h.child)
  const me: Me = {
    userId: user.id,
    name: user.name,
    role: member.role,
    orgId: member.orgId,
    societyId: society?.id ?? null,
    unitIds: homes.map((h) => h.unitId),
    lives: homes.filter((h) => h.livesHere).map((h) => ({ unitId: h.unitId, since: h.since })),
    belongs: homes.map((h) => {
      const since = h.livesHere ? h.since : h.joined
      return { unitId: h.unitId, since: h.relation === 'owner' && h.createdAt < since ? h.createdAt : since }
    }),
    committee: member.committee,
    child,
    can: (p) => can(member.role, p, member.committee) && !(child && p === 'gate.approve'),
  }
  return { member, society, me }
}
