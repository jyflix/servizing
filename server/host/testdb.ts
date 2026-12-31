import pg from 'pg'
import { secretToken } from '@shared/ids'

/** For tests that need the real Postgres: set TEST_DATABASE_URL to any database on a server where databases may be created. */
export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL

/** An empty database of its own, so a test never meets what another one left behind. */
export async function freshPostgres(): Promise<{ url: string; admin: pg.Client; drop: () => Promise<void> }> {
  const admin = new pg.Client({ connectionString: TEST_DATABASE_URL })
  await admin.connect()
  const name = `test_${secretToken(10)}`
  await admin.query(`create database ${name}`)
  const url = new URL(TEST_DATABASE_URL!)
  url.pathname = `/${name}`
  return {
    url: url.href,
    admin,
    drop: async () => {
      // Postgres gives connections that are just closing a few seconds. Only what still hangs on after that is cut off.
      await admin.query(`drop database ${name}`).catch(() => admin.query(`drop database ${name} with (force)`))
      await admin.end()
    },
  }
}
