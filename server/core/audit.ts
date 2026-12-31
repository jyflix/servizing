import { sql } from 'drizzle-orm'
import { newId } from '@shared/ids'
import { schema, type Db } from '../db/client'
import type { Me } from './context'

/** Records who did what. `summary` is a full sentence a manager can read. */
export async function audit(
  db: Db,
  me: Pick<Me, 'userId' | 'role' | 'orgId' | 'societyId'>,
  action: string,
  entity: string,
  entityId: string | null,
  summary: string,
  data?: Record<string, unknown>,
): Promise<void> {
  await db.insert(schema.auditLog).values({
    id: newId('aud'),
    orgId: me.orgId,
    societyId: me.societyId,
    actorId: me.userId,
    actorRole: me.role,
    action,
    entity,
    entityId,
    summary,
    data: data ?? null,
  })
}

/** The next number in a gapless series. Call it inside the transaction that uses the number. */
export async function nextNumber(db: Db, key: string, count = 1): Promise<number> {
  const [row] = await db
    .insert(schema.counters)
    .values({ key, value: count })
    .onConflictDoUpdate({ target: schema.counters.key, set: { value: sql`${schema.counters.value} + ${count}` } })
    .returning({ value: schema.counters.value })
  return row!.value - count + 1
}
