import { eq } from 'drizzle-orm'
import { secretToken } from '@shared/ids'
import { PERSONAS } from '@shared/personas'
import { schema, type Db } from '../db/client'
import { Problem, type Config } from './config'

const { orgs, users, appState } = schema

type Seed = (db: Db, opts: { now: Date }) => Promise<void>
/** Fetched only when it is needed: a real installation never loads the sample societies. */
const samples = async (): Promise<Seed> => (await import('../db/seed/index')).seed

/**
 * What an empty database needs. A demo is filled with sample societies. A real one gets a key that lets the builder make the
 * first account; it is returned while that is still to be done.
 */
export async function firstStart(db: Db, config: Pick<Config, 'demo' | 'setupKey'>, loadSeed = samples): Promise<string | undefined> {
  const [org] = await db.select({ id: orgs.id }).from(orgs).limit(1)
  const [sample] = await db.select({ id: users.id }).from(users).where(eq(users.phone, PERSONAS[0]!.phone))
  if (config.demo) {
    // A demo lets anyone sign in as anyone. That must never happen to real residents because of one wrong setting.
    if (org && !sample) throw new Problem('This database belongs to a real society, and DEMO=1 would let anyone sign in as anyone.\nSet DEMO=0, or give the demo a database of its own.')
    if (!org) await fillDemo(db, await loadSeed())
    return undefined
  }
  if (sample) console.warn('This database holds the sample societies from the demo. Start with an empty one for real use.')
  if (org) return undefined
  return config.setupKey ?? keptSetupKey(db)
}

async function fillDemo(db: Db, seed: Seed): Promise<void> {
  console.log('Filling the demo with sample societies…')
  // All of it or none: a half-filled demo would never be completed.
  await db.transaction((tx) => seed(tx as unknown as Db, { now: new Date() }))
}

/** Kept in the database, so that a restart or a second server shows the same key. */
async function keptSetupKey(db: Db): Promise<string> {
  const fresh = secretToken(16).match(/.{4}/g)!.join('-')
  await db.insert(appState).values({ key: 'setup_key', value: fresh }).onConflictDoNothing()
  const [row] = await db.select({ value: appState.value }).from(appState).where(eq(appState.key, 'setup_key'))
  return row!.value as string
}
