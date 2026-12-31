import { SLA, WORK_FROM, WORK_TO } from './catalog'
import type { SocietySettings } from './settings'
import { DAY, MINUTE, addDays, daysBetween, istDay, istMinutes, present, startOfDay } from './time'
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

/** Counted minutes between two instants, on the same clock `addServiceMinutes` uses. Negative when `to` is earlier. */
export function serviceMinutesBetween(from: Date, to: Date, always: boolean): number {
  if (to < from) return -serviceMinutesBetween(to, from, always)
  if (always) return Math.round((to.getTime() - from.getTime()) / MINUTE)
  const clamp = (m: number) => Math.min(WORK_TO, Math.max(WORK_FROM, m))
  const a = clamp(istMinutes(from))
  const b = clamp(istMinutes(to))
  return daysBetween(istDay(from), istDay(to)) * (WORK_TO - WORK_FROM) + b - a
}

/**
 * The new `heldMs` when work resumes: how far the deadline has moved in all. The crew gets back the counted time they had
 * left when it was put on hold, so a job held overnight does not gain a free night.
 */
export function heldAfterResume(t: { priority: Priority; resolveBy: Date; heldMs: number; heldAt: Date }, now: Date): number {
  const { always } = SLA[t.priority]
  const left = serviceMinutesBetween(t.heldAt, new Date(t.resolveBy.getTime() + t.heldMs), always)
  const deadline = left >= 0 ? addServiceMinutes(now, left, always) : new Date(now.getTime() + left * MINUTE)
  return Math.max(t.heldMs, deadline.getTime() - t.resolveBy.getTime())
}

/** When somebody must respond, and when it must be fixed, for a complaint raised at `from`. */
export function deadlines(from: Date, category: string, priority: Priority, settings?: { helpdesk: Pick<SocietySettings['helpdesk'], 'sla'> }): { respondBy: Date; resolveBy: Date } {
  const base = SLA[priority]
  const custom = priority === 'normal' || priority === 'low' ? settings?.helpdesk.sla[category] : undefined
  const respond = custom?.respond ?? base.respond
  const resolve = custom?.resolve ?? base.resolve
  return { respondBy: addServiceMinutes(from, respond, base.always), resolveBy: addServiceMinutes(from, resolve, base.always) }
}

/** `26-Q4` style quarter for the resident pulse. */
export const quarterOf = (at: Date | number = present()): string => {
  const [y = '', m = '1'] = istDay(at).split('-')
  return `${y}-Q${Math.ceil(Number(m) / 3)}`
}

/** Net promoter score from 0 to 10 answers: promoters minus detractors, as a whole number from -100 to 100. */
/** A new quarter counts from its fifth answer, so that one early answer does not swing a society from 40 to -100. */
export const PULSE_COUNTS_FROM = 5
export function nps(scores: readonly number[]): number | null {
  if (!scores.length) return null
  const up = scores.filter((s) => s >= 9).length
  const down = scores.filter((s) => s <= 6).length
  return Math.round(((up - down) / scores.length) * 100)
}

/** The last `n` IST days ending today, oldest first. */
export const lastDays = (n: number, now: Date | number = present()): string[] =>
  Array.from({ length: n }, (_, i) => istDay(new Date(now).getTime() - (n - 1 - i) * DAY))
