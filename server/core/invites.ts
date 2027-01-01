import { and, eq, gt, isNull } from 'drizzle-orm'
import { newId, secretToken, sha256 } from '@shared/ids'
import { DAY } from '@shared/time'
import { schema, type Db } from '../db/client'

const { invites } = schema
const LINK_DAYS = 7

/** Ends the links for this role that nobody has opened yet. */
export const endLinks = (db: Db, membershipId: string, now: Date) =>
  db.update(invites).set({ expiresAt: now }).where(and(eq(invites.membershipId, membershipId), isNull(invites.usedAt), gt(invites.expiresAt, now)))

/**
 * A link that signs one person in, once. An earlier one for the same role may have gone to the wrong chat, so it stops working.
 * Who made it is kept: without a text service it opens the person's other roles as well only when that is somebody who runs them all.
 */
export async function makeLink(db: Db, { userId, membershipId }: { userId: string; membershipId: string }, madeBy: string, now: Date): Promise<{ token: string; expiresAt: Date }> {
  const token = secretToken()
  const expiresAt = new Date(now.getTime() + LINK_DAYS * DAY)
  await endLinks(db, membershipId, now)
  await db.insert(invites).values({ id: newId('inv'), tokenHash: await sha256(token), userId, membershipId, createdBy: madeBy, expiresAt, createdAt: now })
  return { token, expiresAt }
}
