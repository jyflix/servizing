import { and, eq, gt, isNull, type SQL } from 'drizzle-orm'
import { newId, secretToken, sha256 } from '@shared/ids'
import { DAY } from '@shared/time'
import { schema, type Db } from '../db/client'

const { invites } = schema
const LINK_DAYS = 7

const end = (db: Db, which: SQL, now: Date) => db.update(invites).set({ expiresAt: now }).where(and(which, isNull(invites.usedAt), gt(invites.expiresAt, now)))
/** Ends the links to this person that nobody has opened yet, for whichever of their roles they were made: one can open all of them. */
export const endLinks = (db: Db, userId: string, now: Date) => end(db, eq(invites.userId, userId), now)
/** The same for the links this person has made. When their own role ends they may have kept one, and come back with it as somebody else. */
export const endLinksBy = (db: Db, userId: string, now: Date) => end(db, eq(invites.createdBy, userId), now)

/**
 * A link that signs one person in, once. An earlier one may have gone to the wrong chat, so it stops working.
 * Who made it is kept: without a text service it opens the person's other roles as well only when that is somebody who runs them all.
 */
export async function makeLink(db: Db, { userId, membershipId }: { userId: string; membershipId: string }, madeBy: string, now: Date): Promise<{ token: string; expiresAt: Date }> {
  const token = secretToken()
  const expiresAt = new Date(now.getTime() + LINK_DAYS * DAY)
  await endLinks(db, userId, now)
  await db.insert(invites).values({ id: newId('inv'), tokenHash: await sha256(token), userId, membershipId, createdBy: madeBy, expiresAt, createdAt: now })
  return { token, expiresAt }
}
