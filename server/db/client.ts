import { sql, type SQL } from 'drizzle-orm'
import type { PgDatabase } from 'drizzle-orm/pg-core'
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite'
import type { PGlite } from '@electric-sql/pglite'
import * as schema from './schema/index'
import { migrations } from './migrations.gen'

export { schema }

/** One type for both engines: Postgres in production, PGlite for local work, tests and the browser demo. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Db = PgDatabase<any, typeof schema>

export const wrapPglite = (client: PGlite): Db => drizzlePglite(client, { schema, casing: 'snake_case' }) as unknown as Db

/**
 * Runs hand-written SQL and returns plain rows. Drivers disagree on types here, so cast in the query:
 * `count(*)::int`, `avg(x)::float8`, and expect timestamps as strings.
 */
export async function rows<T>(db: Db, query: SQL): Promise<T[]> {
  const result = (await db.execute(query)) as unknown as { rows: T[] }
  return result.rows
}

/** Applies any migrations this database has not seen. Safe to call on every start and from several instances at once. */
export async function migrate(db: Db): Promise<number> {
  await db.execute(sql`create table if not exists _migrations (id text primary key, applied_at timestamptz not null default now())`)
  const done = new Set((await rows<{ id: string }>(db, sql`select id from _migrations`)).map((r) => r.id))
  let applied = 0
  for (const m of migrations) {
    if (done.has(m.id)) continue
    await db.transaction(async (tx) => {
      await tx.execute(sql`lock table _migrations in exclusive mode`)
      const seen = await rows(tx as unknown as Db, sql`select 1 from _migrations where id = ${m.id}`)
      if (seen.length) return
      for (const statement of m.statements) await tx.execute(sql.raw(statement))
      await tx.execute(sql`insert into _migrations (id) values (${m.id})`)
      applied++
    })
  }
  return applied
}
