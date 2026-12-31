import { addDays, istDay, istMinutes, MINUTE, minutesOf, startOfDay } from '@shared/time'

/** A small repeatable random generator (mulberry32). The same seed always tells the same story. */
export class Dice {
  constructor(private state: number) {}

  /** From 0 up to, but never, 1. */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) | 0
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  /** A whole number, both ends included. */
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1))
  }
  between(min: number, max: number): number {
    return min + this.next() * (max - min)
  }
  chance(p: number): boolean {
    return this.next() < p
  }
  pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.next() * list.length)]!
  }
  /** Picks by weight. */
  draw<T>(list: readonly (readonly [T, number])[]): T {
    let left = this.next() * list.reduce((sum, [, w]) => sum + w, 0)
    for (const [value, w] of list) if ((left -= w) < 0) return value
    return list.at(-1)![0]
  }
  shuffle<T>(list: readonly T[]): T[] {
    const out = [...list]
    for (let i = out.length - 1; i > 0; i--) {
      const j = this.int(0, i)
      ;[out[i], out[j]] = [out[j]!, out[i]!]
    }
    return out
  }
  /** `n` different ones, or all of them when there are fewer. */
  some<T>(list: readonly T[], n: number): T[] {
    return this.shuffle(list).slice(0, n)
  }
  /** Digits that do not start with a zero. */
  digits(n: number): string {
    let s = String(this.int(1, 9))
    while (s.length < n) s += this.int(0, 9)
    return s
  }
}

/** True for a share `p` of the numbers from 0 up, spread evenly. A story told in percentages needs them to come out exactly. */
export const nth = (i: number, p: number): boolean => Math.floor((i + 1) * p + 1e-9) > Math.floor(i * p + 1e-9)

type At = number | string
const minutes = (at: At): number => (typeof at === 'number' ? at : minutesOf(at))
export const DAY_MINUTES = 24 * 60

/** The moment the demo starts, and the days around it. India has no daylight saving, so plain arithmetic is exact. */
export class Clock {
  readonly today: string
  /** Minutes since midnight in India. */
  readonly minute: number
  private readonly midnight: number
  private readonly days = new Map<number, string>()

  constructor(readonly now: Date) {
    this.today = istDay(now)
    this.minute = istMinutes(now)
    this.midnight = startOfDay(this.today).getTime()
  }
  /** `YYYY-MM-DD`. 0 is today, -1 yesterday. */
  day(offset: number): string {
    let day = this.days.get(offset)
    if (!day) this.days.set(offset, (day = addDays(this.today, offset)))
    return day
  }
  /** A time of day, as `18:30` or minutes since midnight, on a day counted from today. */
  at(offset: number, time: At): Date {
    return new Date(this.midnight + (offset * DAY_MINUTES + minutes(time)) * MINUTE)
  }
  ago(mins: number): Date {
    return new Date(this.now.getTime() - mins * MINUTE)
  }
  /** Minutes from midnight today. Negative before it. */
  private from(at: Date): number {
    return (at.getTime() - this.midnight) / MINUTE
  }
  /** Which day this is, counted from today. */
  offset(at: Date): number {
    return Math.floor(this.from(at) / DAY_MINUTES)
  }
  /** Minutes since midnight of its own day. */
  timeOf(at: Date): number {
    return this.from(at) - this.offset(at) * DAY_MINUTES
  }
  /** The latest time it was `time` o'clock, at least so many minutes ago. */
  last(time: At, minsAgo = 0): Date {
    const latest = this.ago(minsAgo)
    const today = this.at(0, time)
    return today <= latest ? today : this.at(-1, time)
  }
  /** Some minutes ago if people were up then, or else late the evening before. */
  awake(minsAgo: number): Date {
    return this.atWork(this.ago(minsAgo), '07:10', '22:40')
  }
  /** This moment if it falls in the working day, or else the end of the last working day. Nothing is painted at 3 am. */
  atWork(at: Date, from: At = '09:15', to: At = '18:30'): Date {
    const time = this.timeOf(at)
    const day = this.offset(at)
    if (time < minutes(from)) return this.at(day - 1, to)
    return time > minutes(to) ? this.at(day, to) : at
  }
}

export const later = (at: Date, mins: number): Date => new Date(at.getTime() + mins * MINUTE)
export const earliest = (...dates: Date[]): Date => new Date(Math.min(...dates.map((d) => d.getTime())))
export const latest = (...dates: Date[]): Date => new Date(Math.max(...dates.map((d) => d.getTime())))

/**
 * Ten-digit numbers that no Indian mobile can have: they start with 5. Counted through the whole range in jumps, so
 * neighbours do not look alike and none comes twice.
 */
export class Phones {
  private n = 0
  next(): string {
    const spread = (++this.n * 73_856_093) % 1_000_000_000
    // The first hundred numbers are kept for the people a visitor can become, and for offices.
    return spread < 100 ? this.next() : `5${String(spread).padStart(9, '0')}`
  }
}
