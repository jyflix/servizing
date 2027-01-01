import { and, asc, eq } from 'drizzle-orm'
import { phone as phoneRule } from '@shared/forms'
import { fmtPhone } from '@shared/format'
import { fmtDate } from '@shared/time'
import { audit } from '../core/audit'
import { makeLink } from '../core/invites'
import { schema, type Db } from '../db/client'
import { Problem, type Config } from './config'
import { openDatabase } from './database'

const { memberships, users } = schema

/**
 * The last way in. When nobody at head office can sign in any more, there is nobody left in the app who could help them, so whoever
 * runs the server makes the joining link: `npm start -- link <mobile number>`.
 */
export async function headOfficeLink(db: Db, typed: string, now = new Date()): Promise<{ name: string; token: string; expiresAt: Date }> {
  const people = await db
    .select({ membershipId: memberships.id, orgId: memberships.orgId, userId: users.id, name: users.name, phone: users.phone })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.role, 'hq'), eq(memberships.status, 'active')))
    .orderBy(asc(memberships.createdAt), asc(memberships.id))
    .catch((error: { cause?: { code?: string } }) => {
      // No server has ever started on this database, so it has no tables yet.
      if (error.cause?.code === '42P01') return []
      throw error
    })
  if (!people.length) throw new Problem('Nobody is at head office yet. Start the server: it prints a setup key for the first account.')
  const number = phoneRule.safeParse(typed)
  const person = people.find((p) => p.phone === number.data)
  if (!person) throw new Problem(`${typed ? `Nobody at head office has the number ${typed}.` : 'Say for whom, by mobile number.'} At head office are:\n${people.map((p) => `  ${fmtPhone(p.phone)}  ${p.name}`).join('\n')}`)
  return db.transaction(async (tx) => {
    // In their own name, so that it opens everything they run.
    const link = await makeLink(tx, person, person.userId, now)
    await audit(tx, { userId: person.userId, role: 'hq', orgId: person.orgId, societyId: null }, 'hq.link', 'membership', person.membershipId, `A joining link for ${person.name} at head office was made on the server`)
    return { name: person.name, ...link }
  })
}

export async function printLink(config: Config, typed = ''): Promise<void> {
  const database = await openDatabase(config)
  try {
    const { name, token, expiresAt } = await headOfficeLink(database.db, typed)
    console.log(`\nA joining link for ${name}. It works once, until ${fmtDate(expiresAt)}. Whoever opens it signs in as ${name}.\n\n  ${new URL(`/join/${token}`, config.appUrl ?? `http://localhost:${config.port}`).href}\n`)
  } finally {
    await database.close()
  }
}
