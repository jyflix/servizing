import { existsSync, mkdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { hostname } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/node-postgres'
import pg from 'pg'
import { brand } from '@shared/brand'
import { schema, wrapPglite, type Db } from '../db/client'
import { Problem, type Config } from './config'

export interface Database {
  db: Db
  /** Where the data is, for the start-up message. Never holds a password. */
  about: string
  /** Runs what two servers must not do at the same moment, such as changing the tables. The second one waits its turn. */
  alone: <T>(work: () => Promise<T>) => Promise<T>
  close: () => Promise<void>
}

/** Postgres when there is an address for it, otherwise a database in a local folder. */
export const openDatabase = ({ databaseUrl, dataDir }: Pick<Config, 'databaseUrl' | 'dataDir'>): Promise<Database> => (databaseUrl ? openPostgres(databaseUrl) : openFolder(dataDir))

const WAIT_MS = 60_000
/** Any number will do, as long as every server uses the same one. */
const START_LOCK = 8787
/** What a database says while it is still starting, or its container is. */
const STARTING = new Set(['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT', '57P03'])
const PROBLEMS: Record<string, string> = {
  '28P01': 'The database refused the user name or password in DATABASE_URL.',
  '28000': 'The database refused the user name or password in DATABASE_URL.',
  '3D000': 'DATABASE_URL names a database that does not exist. Create it first.',
}

async function openPostgres(url: string): Promise<Database> {
  const pool = new pg.Pool({
    connectionString: url, max: 10, connectionTimeoutMillis: 10_000, application_name: brand.name,
    // Postgres compiles a question it takes for a big one, and that alone takes longer than answering any of ours. One that cannot be told so still works.
    onConnect: (client) => client.query('set jit = off').then(() => undefined, () => undefined),
  })
  // An idle connection can drop at any time. The pool replaces it; without this line the drop would end the process.
  pool.on('error', (error) => console.error('database connection lost:', error.message))
  const { host, pathname } = new URL(url)
  const until = Date.now() + WAIT_MS
  for (let tries = 1; ; tries++) {
    try {
      await pool.query('select 1')
      break
    } catch (error) {
      const { code = '', message } = error as { code?: string; message: string }
      if (STARTING.has(code) && Date.now() < until) {
        if (tries === 1) console.log(`Waiting for the database at ${host}…`)
        await sleep(2_000)
        continue
      }
      await pool.end()
      throw new Problem(PROBLEMS[code] ?? `The database at ${host} cannot be reached: ${message || code}`)
    }
  }
  return {
    db: drizzle(pool, { schema, casing: 'snake_case' }) as unknown as Db,
    about: `Postgres at ${host}${pathname}`,
    alone: async (work) => {
      const holder = await pool.connect()
      try {
        // Tied to an open transaction, because a connection pooler in front of Postgres would lose track of any other kind of lock.
        await holder.query('begin')
        await holder.query('select pg_advisory_xact_lock($1)', [START_LOCK])
        return await work()
      } finally {
        holder.release(true) // closing the connection gives the lock back, whatever happened
      }
    },
    close: () => pool.end(),
  }
}

async function openFolder(dataDir: string): Promise<Database> {
  const alone: Database['alone'] = (work) => work()
  if (dataDir.startsWith('memory:')) {
    const client = await PGlite.create()
    return { db: wrapPglite(client), about: 'memory only, gone when the server stops', alone, close: () => client.close() }
  }
  const folder = resolve(dataDir)
  mkdirSync(folder, { recursive: true })
  const release = holdFolder(folder)
  try {
    const client = await PGlite.create(join(folder, 'db'))
    return {
      db: wrapPglite(client),
      about: `the folder ${folder}`,
      alone,
      close: async () => {
        await client.close()
        release()
      },
    }
  } catch (error) {
    release()
    throw error
  }
}

const BEAT_MS = 10_000

/** Two servers writing to one folder would ruin it, and the local database does not guard against that itself. */
function holdFolder(folder: string): () => void {
  const file = join(folder, 'in-use')
  if (isHeld(file)) throw new Problem(`Another copy of the server is already using ${folder}.\nStop it first, or give this one its own DATA_DIR. If it has only just crashed, try again in half a minute.`)
  writeFileSync(file, `${hostname()} ${process.pid}`)
  const beat = setInterval(() => {
    try {
      utimesSync(file, new Date(), new Date())
    } catch {
      /* somebody deleted the folder; the database will say so */
    }
  }, BEAT_MS)
  beat.unref()
  return () => {
    clearInterval(beat)
    rmSync(file, { force: true })
  }
}

/** Whoever holds the folder keeps the file fresh. After a power cut it goes stale, or names a process that is gone. */
function isHeld(file: string): boolean {
  if (!existsSync(file) || Date.now() - statSync(file).mtimeMs > 3 * BEAT_MS) return false
  const [host, pid] = readFileSync(file, 'utf8').split(' ')
  // Another machine or container sharing the folder: its process numbers mean nothing here.
  if (host !== hostname()) return true
  if (Number(pid) === process.pid) return false
  try {
    process.kill(Number(pid), 0)
    return true
  } catch (error) {
    return (error as { code?: string }).code === 'EPERM'
  }
}
