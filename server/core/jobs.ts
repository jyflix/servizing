import { sql } from 'drizzle-orm'
import { istDay, istMinutes, minutesOf } from '@shared/time'
import { rows, schema } from '../db/client'
import type { Services } from './context'

export interface Job {
  name: string
  /** Run this often, or once a day after this IST time. */
  every: { seconds: number } | { dailyAt: string }
  run: (services: Services) => Promise<void>
}

/**
 * Runs whatever is due. Each run is claimed in the database first, so several server instances never do the same work twice.
 * `now` comes from the platform clock, which lets tests walk through a month in milliseconds.
 */
export async function runDueJobs(services: Services, jobs: readonly Job[]): Promise<string[]> {
  const ran: string[] = []
  const now = services.platform.now()
  for (const job of jobs) {
    if ('dailyAt' in job.every && istMinutes(now) < minutesOf(job.every.dailyAt)) continue
    const mark = 'dailyAt' in job.every ? istDay(now) : ''
    const claimed = await rows<{ key: string }>(
      services.db,
      'dailyAt' in job.every
        ? sql`insert into app_state (key, value, updated_at) values (${`job:${job.name}`}, ${JSON.stringify(mark)}::jsonb, ${now.toISOString()}::timestamptz)
              on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at
              where app_state.value is distinct from excluded.value returning key`
        : sql`insert into app_state (key, value, updated_at) values (${`job:${job.name}`}, '"run"'::jsonb, ${now.toISOString()}::timestamptz)
              on conflict (key) do update set updated_at = excluded.updated_at
              where app_state.updated_at <= ${new Date(now.getTime() - job.every.seconds * 1000).toISOString()}::timestamptz returning key`,
    )
    if (!claimed.length) continue
    try {
      await job.run(services)
      ran.push(job.name)
    } catch (error) {
      console.error(`job ${job.name} failed`, error)
    }
  }
  return ran
}

/** Every live society, for jobs that work one society at a time. */
export const liveSocieties = (services: Services) => services.db.select().from(schema.societies)
