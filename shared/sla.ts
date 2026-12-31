import { SLA, WORK_FROM, WORK_TO } from './catalog'
import type { SocietySettings } from './settings'
import { addDays, DAY, istDay, istMinutes, MINUTE, startOfDay } from './time'
import type { Priority } from './tickets'

/**
 * Adds minutes to an instant. Round-the-clock promises simply add up; the others only count the working day,
 * so a tap reported at 7:50 pm is not already late at breakfast.
 */
export function addServiceMinutes(from: Date, minutes: number, always: boolean): Date {
  if (always) return new Date(from.getTime() + minutes * MINUTE)
  let day = istDay(from)
  let at = Math.max(istMinutes(from), WORK_FROM)
  let left = minutes
  if (istMinutes(from) >= WORK_TO) {
    day = addDays(day, 1)
    at = WORK_FROM
  }
  for (;;) {
    const room = WORK_TO - at
    if (left <= room) return new Date(startOfDay(day).getTime() + (at + left) * MINUTE)
    left -= room
    day = addDays(day, 1)
    at = WORK_FROM
  }
}

/** When somebody must respond, and when it must be fixed, for a complaint raised at `from`. */
export function deadlines(from: Date, category: string, priority: Priority, settings?: SocietySettings): { respondBy: Date; resolveBy: Date } {
  const base = SLA[priority]
  const custom = priority === 'normal' || priority === 'low' ? settings?.helpdesk.sla[category] : undefined
  const respond = custom?.respond ?? base.respond
  const resolve = custom?.resolve ?? base.resolve
  return { respondBy: addServiceMinutes(from, respond, base.always), resolveBy: addServiceMinutes(from, resolve, base.always) }
}

/** `26-Q4` style quarter for the resident pulse. */
export const quarterOf = (at: Date | number = Date.now()): string => {
  const [y = '', m = '1'] = istDay(at).split('-')
  return `${y}-Q${Math.ceil(Number(m) / 3)}`
}

/** Net promoter score from 0 to 10 answers: promoters minus detractors, as a whole number from -100 to 100. */
export function nps(scores: readonly number[]): number | null {
  if (!scores.length) return null
  const up = scores.filter((s) => s >= 9).length
  const down = scores.filter((s) => s <= 6).length
  return Math.round(((up - down) / scores.length) * 100)
}

/** The last `n` IST days ending today, oldest first. */
export const lastDays = (n: number, now: Date | number = Date.now()): string[] =>
  Array.from({ length: n }, (_, i) => istDay(new Date(now).getTime() - (n - 1 - i) * DAY))
