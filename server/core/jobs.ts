import { sql } from 'drizzle-orm'
import { istDay, istMinutes, MINUTE, minutesOf } from '@shared/time'
import { rows, schema } from '../db/client'
import type { Services } from './context'

export interface Job {
  name: string
  /** Run this often, or once a day after this IST time. */
  every: { seconds: number } | { dailyAt: string }
  run: (services: Services) => Promise<void>
}

/** A day's work that failed, or whose server was stopped halfway, is tried again after this long. */
const TRY_AGAIN_MS = 15 * MINUTE

/**
 * Runs whatever is due. Each run is claimed in the database first, so several server instances never do the same work twice.
 * Work for the day counts as done only once it is: until then it can be claimed again after a while, or one lost connection
 * would leave a whole day without its reminders. `now` comes from the platform clock, which lets tests walk through a month
 * in milliseconds.
 */
export async function runDueJobs(services: Services, jobs: readonly Job[]): Promise<string[]> {
  const ran: string[] = []
  const now = services.platform.now()
  const before = (ms: number) => sql`${new Date(now.getTime() - ms).toISOString()}::timestamptz`
  const done = sql`${JSON.stringify(istDay(now))}::jsonb`
  const started = sql`${JSON.stringify({ started: istDay(now) })}::jsonb`
  for (const job of jobs) {
    const key = `job:${job.name}`
    const daily = 'dailyAt' in job.every
    if ('dailyAt' in job.every && istMinutes(now) < minutesOf(job.every.dailyAt)) continue
    const claimed = await rows<{ key: string }>(
      services.db,
      'seconds' in job.every
        ? sql`insert into app_state (key, value, updated_at) values (${key}, '"run"'::jsonb, ${before(0)})
              on conflict (key) do update set updated_at = excluded.updated_at
              where app_state.updated_at <= ${before(job.every.seconds * 1000)} returning key`
        : sql`insert into app_state (key, value, updated_at) values (${key}, ${started}, ${before(0)})
              on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at
              where app_state.value is distinct from ${done} and (app_state.value is distinct from excluded.value or app_state.updated_at <= ${before(TRY_AGAIN_MS)}) returning key`,
    )
    if (!claimed.length) continue
    try {
      await job.run(services)
      // Unless it took so long that the next day's work has begun.
      if (daily) await services.db.execute(sql`update app_state set value = ${done} where key = ${key} and value = ${started}`)
      ran.push(job.name)
    } catch (error) {
      console.error(`job ${job.name} failed`, error)
    }
  }
  return ran
}

/** Every live society, for jobs that work one society at a time. */
export const liveSocieties = (services: Services) => services.db.select().from(schema.societies)
