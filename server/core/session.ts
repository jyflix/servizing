import { and, desc, eq } from 'drizzle-orm'
import { newId, secretToken, sha256 } from '@shared/ids'
import { oneRoleOnly } from '@shared/joining'
import { can } from '@shared/roles'
import type { Pair } from '@shared/say'
import { DAY } from '@shared/time'
import { schema, type Db } from '../db/client'
import { sessionCookie, SESSION_DAYS, type Ctx } from './context'
import { canSendCodes, type Platform } from './platform'

export { newId }

/** Starts a session in the hat the person used last, and sets the cookie. Returns the bearer token for non-browser clients. */
export async function startSession(ctx: Ctx, userId: string, membershipId?: string, viaLink = false): Promise<string> {
  const { db, platform } = ctx
  const now = platform.now()
  let chosen = membershipId ?? null
  if (!chosen) {
    const mine = await db
      .select({ id: schema.memberships.id })
      .from(schema.memberships)
      .where(and(eq(schema.memberships.userId, userId), eq(schema.memberships.status, 'active')))
      .orderBy(schema.memberships.createdAt)
    const [last] = await db.select({ membershipId: schema.sessions.membershipId }).from(schema.sessions).where(eq(schema.sessions.userId, userId)).orderBy(desc(schema.sessions.lastSeenAt)).limit(1)
    chosen = mine.find((m) => m.id === last?.membershipId)?.id ?? mine[0]?.id ?? null
  }
  const token = secretToken()
  await db.insert(schema.sessions).values({
    id: await sha256(token),
    userId,
    membershipId: chosen,
    viaLink,
    userAgent: ctx.userAgent,
    createdAt: now,
    lastSeenAt: now,
    expiresAt: new Date(now.getTime() + SESSION_DAYS * DAY),
  })
  ctx.resHeaders.append('set-cookie', sessionCookie(token, SESSION_DAYS, platform.secureCookies))
  return token
}

type Seat = Pick<typeof schema.memberships.$inferSelect, 'id' | 'role' | 'orgId' | 'societyId' | 'committee'>
export const activeRoles = (db: Db, userId: string): Promise<Seat[]> => {
  const { memberships: m } = schema
  return db.select({ id: m.id, role: m.role, orgId: m.orgId, societyId: m.societyId, committee: m.committee }).from(m).where(and(eq(m.userId, userId), eq(m.status, 'active')))
}
/** What else this person is, besides this role. Somebody else has held a joining link before it reaches its owner, so by itself it leads to none of it. */
export const otherRoles = async (db: Db, userId: string, membershipId: string | null): Promise<Seat[]> => (await activeRoles(db, userId)).filter((m) => m.id !== membershipId)

/**
 * Whether whoever made a joining link could make it now. It opens everything this person is, so they have to run all of that: head office its
 * societies, an admin their own, the helpdesk nobody but residents. Somebody whose own role has ended since runs nothing, and may have kept
 * it. Into head office it leads only when it was made for that.
 */
export async function runsAll(db: Db, { makerId, madeFor, roles }: { makerId: string | null; madeFor: string; roles: Seat[] }): Promise<boolean> {
  if (!makerId || roles.some((r) => r.role === 'hq' && r.id !== madeFor)) return false
  const makers = await activeRoles(db, makerId)
  const needs = roles.length === 1 && roles[0]!.role === 'resident' && !roles[0]!.committee ? 'people.manage' : 'staff.manage'
  return roles.every((r) => makers.some((m) => m.orgId === r.orgId && (m.role === 'hq' || (can(m.role, needs) && m.societyId === r.societyId))))
}

/** Whether somebody can sign in again once they are out. Without a PIN, and where no codes are sent, only a new joining link brings them back. */
const canComeBack = (platform: Platform, user: { pinHash: string | null }): boolean => user.pinHash !== null || canSendCodes(platform)
/** Nobody is sent out through a door that closes behind them. */
export const staysInOne = (ctx: { platform: Platform; user: { pinHash: string | null } }): Pair => oneRoleOnly(canComeBack(ctx.platform, ctx.user))

/**
 * For when somebody else may have been in this person's account: ends every session, forgets the PIN they may have set, and
 * stops their phone from ringing with visitors and parcel codes. Nothing says which phone that is, so all of them stop.
 */
export async function signOutEverywhere(db: Db, userId: string): Promise<void> {
  await db.delete(schema.sessions).where(eq(schema.sessions.userId, userId))
  await db.delete(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.userId, userId))
  await db.update(schema.users).set({ pinHash: null }).where(eq(schema.users.id, userId))
}

export function endCookie(ctx: Ctx): void {
  ctx.resHeaders.append('set-cookie', sessionCookie('', 0, ctx.platform.secureCookies))
}
