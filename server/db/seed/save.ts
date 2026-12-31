import { getTableColumns, getTableName, is, sql, SQL, type InferInsertModel } from 'drizzle-orm'
import { schema, type Db } from '../client'

/** Every table the seed fills, each after the ones it points to. */
const ORDER = [
  'orgs', 'societies', 'towers', 'units', 'users', 'memberships', 'residents', 'vehicles', 'sessions', 'files', 'notifications', 'auditLog', 'appState', 'counters',
  'vendors', 'assets', 'tickets', 'ticketEvents', 'ticketPhotos', 'ticketFollowers', 'stockItems', 'stockMoves', 'upkeepPlans', 'workOrders', 'compliances', 'readings', 'attendance', 'roster', 'leaves',
  'passes', 'visits', 'helpers', 'helperUnits', 'helperLogs', 'parcels', 'checkpoints', 'patrols', 'patrolScans', 'logEntries', 'permits', 'incidents', 'sosAlerts', 'wellbeingChecks',
  'invoices', 'payments', 'charges', 'allocations', 'rateChanges', 'expenses',
  'notices', 'noticeReads', 'polls', 'pollVotes', 'amenities', 'bookings', 'documents', 'handovers', 'pulses', 'kudos',
] as const
type TableKey = (typeof ORDER)[number]

export type Row<K extends TableKey> = InferInsertModel<(typeof schema)[K]>
/** Everything about to be saved, table by table. */
export type Rows = { [K in TableKey]: Row<K>[] }
export const noRows = (): Rows => Object.fromEntries(ORDER.map((key) => [key, []])) as unknown as Rows

/** Big enough to be quick, small enough for a phone's memory. */
const BATCH = 1500
const snake = (key: string) => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)
const BYTES = Array.from({ length: 256 }, (_, b) => b.toString(16).padStart(2, '0'))
/** The same picture can hang on several complaints, so each is written out once. */
const written = new WeakMap<Uint8Array, string>()
function hex(bytes: Uint8Array): string {
  let text = written.get(bytes)
  if (!text) {
    text = '\\x'
    for (const byte of bytes) text += BYTES[byte]
    written.set(bytes, text)
  }
  return text
}

/**
 * Sends each batch as one JSON value for the database to unpack. That takes a third of the time of a parameter for every
 * cell, and can never run into the limit of 65,535 parameters in one statement.
 */
async function saveTable(db: Db, key: TableKey, rows: Record<string, unknown>[]): Promise<void> {
  if (!rows.length) return
  const table = schema[key]
  const used = new Set<string>()
  for (const row of rows) for (const name in row) used.add(name)
  const mine = Object.entries(getTableColumns(table)).filter(([name]) => used.has(name))
  // A default only counts when a column is left out altogether, so rows that leave out what others give get it here.
  const defaults = Object.fromEntries(mine.flatMap(([name, c]) => (c.default !== undefined && !is(c.default, SQL) ? [[name, c.default]] : [])))
  const bytes = mine.find(([, c]) => c.getSQLType() === 'bytea')?.[0]
  const list = (names: SQL[]) => sql.join(names, sql`, `)
  const into = list(mine.map(([name]) => sql`${sql.identifier(snake(name))}`))
  const from = list(mine.map(([name]) => sql`${sql.identifier(name)}`))
  const typed = list(mine.map(([name, c]) => sql`${sql.identifier(name)} ${sql.raw(c.getSQLType())}`))
  for (let i = 0; i < rows.length; i += BATCH) {
    const batch = rows.slice(i, i + BATCH).map((row) => ({ ...defaults, ...row, ...(bytes ? { [bytes]: hex(row[bytes] as Uint8Array) } : {}) }))
    await db.execute(sql`insert into ${sql.identifier(getTableName(table))} (${into}) select ${from} from json_to_recordset(${JSON.stringify(batch)}::json) as r(${typed})`)
  }
}

/**
 * Checking every pointer in 45,000 rows takes as long as writing them. The tests check them all, so a database that lets us skips
 * it here, for this one transaction. Where only a superuser may do that, nothing changes and the checks simply run.
 */
const trust = (on: boolean) => sql`select set_config('session_replication_role', ${on ? 'replica' : 'origin'}, true) from pg_roles where rolname = current_user and rolsuper`

export async function save(db: Db, rows: Rows): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.execute(trust(true))
    for (const key of ORDER) await saveTable(tx, key, rows[key])
    await tx.execute(trust(false))
  })
}
