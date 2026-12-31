import { and, desc, eq, ne } from 'drizzle-orm'
import { newId, secretToken, sha256 } from '@shared/ids'
import { DAY } from '@shared/time'
import { schema, type Db } from '../db/client'
import { sessionCookie, SESSION_DAYS, type Ctx } from './context'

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

/**
 * Whether this person has another role that is active. Somebody else has held a joining link before it reaches its owner, so a
 * link must never lead into a role other than the one it was made for.
 */
export async function hasOtherRole(db: Db, userId: string, membershipId: string | null): Promise<boolean> {
  const { memberships } = schema
  const [other] = await db
    .select({ id: memberships.id })
    .from(memberships)
    .where(and(eq(memberships.userId, userId), eq(memberships.status, 'active'), membershipId ? ne(memberships.id, membershipId) : undefined))
    .limit(1)
  return Boolean(other)
}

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
