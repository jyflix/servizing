import { SHIFTS } from '@shared/duty'
import { addDays, atTime, HOUR, istDay, MINUTE } from '@shared/time'

/** The part of a round this file needs, so it can be tested without a server. */
export interface Walked {
  startedAt: Date
  endedAt: Date | null
}
export interface Gap {
  from: number
  to: number
}
export interface Night<R extends Walked> {
  /** The day its shifts started on: a round at 2 am counts for the day before. */
  day: string
  /** Oldest first, the way the hours run. */
  rounds: R[]
  /** Those of them walked while the night shift was on. */
  late: R[]
  /** The longest stretch of the night without anybody walking. */
  gap: Gap | null
  /** That stretch is long for this society. */
  long: boolean
  /** It is still going on. */
  now: boolean
}

/** Shifts change at six in the morning, so a day of rounds runs from six to six and the night stays in one piece. */
export const nightOf = (at: Date | number): string => istDay(new Date(at).getTime() - 6 * HOUR)
export const dawnOf = (night: string): number => atTime(night, SHIFTS.C.to).getTime()
/** The night shift: the hours when a round matters most. */
export const watchOf = (night: string): Gap => ({ from: atTime(night, SHIFTS.C.from).getTime(), to: atTime(addDays(night, 1), SHIFTS.C.to).getTime() })

export function longestGap(night: string, rounds: Walked[], now: number): Gap | null {
  const watch = watchOf(night)
  const end = Math.min(watch.to, now)
  let worst: Gap | null = null
  const weigh = (from: number, to: number) => {
    if (to > from && (!worst || to - from > worst.to - worst.from)) worst = { from, to }
  }
  let at = watch.from
  for (const r of [...rounds].sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime())) {
    weigh(at, Math.min(end, r.startedAt.getTime()))
    at = Math.max(at, r.endedAt?.getTime() ?? now)
  }
  weigh(at, end)
  return worst
}

export function median(list: number[]): number | null {
  if (!list.length) return null
  const s = [...list].sort((a, b) => a - b)
  const mid = s.length >> 1
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2
}

/** Nobody is worried by a short pause, whatever is usual here. */
const FINE = 2.5 * HOUR
/** The round that ends on the stroke of ten is the first of the night, not the last of the day. */
const NEARLY = 20 * MINUTE
/** Until a few nights are on record there is nothing to compare with. */
const NEW_HERE = 4 * HOUR

/**
 * Rounds by night, newest first, with an empty row for every night nobody walked. `more` says older rounds were not loaded:
 * the oldest night may then be missing some, so it is left out rather than shown with a gap that was not there.
 */
export function byNight<R extends Walked>(rounds: R[], now: number, more: boolean): { nights: Night<R>[]; usualCount: number | null } {
  const tonight = nightOf(now)
  const oldest = rounds.length ? nightOf(rounds[rounds.length - 1]!.startedAt) : tonight
  const days: string[] = []
  for (let day = tonight; day >= oldest; day = addDays(day, -1)) days.push(day)
  if (more && days.length > 1) days.pop()
  const nights = days.map((day) => {
    const mine = rounds.filter((r) => nightOf(r.startedAt) === day).sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime())
    const watch = watchOf(day)
    const late = mine.filter((r) => (r.endedAt?.getTime() ?? now) > watch.from - NEARLY && r.startedAt.getTime() < watch.to)
    return { day, rounds: mine, late, gap: longestGap(day, mine, now), long: false, now: now < watch.to }
  })
  const over = nights.filter((n) => !n.now && n.late.length)
  const usual = over.length > 2 ? median(over.map((n) => (n.gap ? n.gap.to - n.gap.from : 0)))! : null
  const limit = usual === null ? NEW_HERE : Math.max(FINE, usual * 1.5)
  return {
    nights: nights.map((n) => ({ ...n, long: Boolean(n.gap && n.gap.to - n.gap.from > limit) })),
    usualCount: over.length > 2 ? Math.round(median(over.map((n) => n.late.length))!) : null,
  }
}

/** Minutes after six in the morning where the picture starts and ends: the night, and earlier only if somebody walked by day. */
export function hoursShown(nights: Night<Walked>[]): [from: number, to: number] {
  let from = 15 * 60
  let to = 24 * 60
  for (const n of nights) {
    const dawn = dawnOf(n.day)
    for (const r of n.rounds) {
      from = Math.min(from, Math.floor((r.startedAt.getTime() - dawn) / HOUR) * 60)
      to = Math.max(to, Math.ceil(((r.endedAt ?? r.startedAt).getTime() - dawn) / HOUR) * 60)
    }
  }
  return [Math.max(0, from), Math.min(26 * 60, to)]
}

/** Nobody gets from one point to the next in a few seconds. Whoever did had the stickers in his pocket. */
export const tooQuick = (scans: { at: Date }[]): boolean => scans.length >= 4 && scans[scans.length - 1]!.at.getTime() - scans[0]!.at.getTime() < (scans.length - 1) * (MINUTE / 5)
