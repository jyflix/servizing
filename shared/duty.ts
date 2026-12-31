import { addDays, atTime, dateHi, fmtClock, fmtDate, HOUR, istDay, istWeekday, MINUTE, minutesOf, startOfDay } from './time'

/** The shifts a society runs. A night belongs to the day it starts on. */
export const SHIFTS = {
  A: { en: 'Morning', hi: 'सुबह', from: '06:00', to: '14:00' },
  B: { en: 'Evening', hi: 'शाम', from: '14:00', to: '22:00' },
  C: { en: 'Night', hi: 'रात', from: '22:00', to: '06:00' },
  G: { en: 'General', hi: 'जनरल', from: '09:00', to: '18:00' },
} as const
export type Shift = keyof typeof SHIFTS
/** What a roster cell can hold. */
export type RosterShift = Shift | 'OFF'
export const DAY_LABELS = {
  present: { en: 'present', hi: 'हाज़िर' },
  late: { en: 'late', hi: 'देर से आए' },
  half_day: { en: 'half day', hi: 'आधा दिन' },
  leave: { en: 'on leave', hi: 'छुट्टी पर' },
  absent: { en: 'absent', hi: 'गैरहाज़िर' },
  week_off: { en: 'day off', hi: 'साप्ताहिक छुट्टी' },
} as const
export type DayStatus = keyof typeof DAY_LABELS
/** Days without work. A punch-in on one of these replaces it. */
export const AWAY: readonly DayStatus[] = ['leave', 'absent', 'week_off']

export function shiftSpan(day: string, shift: Shift): { from: Date; to: Date } {
  const { from, to } = SHIFTS[shift]
  return { from: atTime(day, from), to: atTime(to > from ? day : addDays(day, 1), to) }
}

const TO = { en: 'to', hi: 'से' } as const
/** `10:00 pm to 6:00 am` */
export const shiftHours = (shift: Shift, lang: 'en' | 'hi' = 'en'): string => `${fmtClock(minutesOf(SHIFTS[shift].from))} ${TO[lang]} ${fmtClock(minutesOf(SHIFTS[shift].to))}`

/** Monday to Sunday of the week this day is in. */
export function weekOf(day: string): string[] {
  const monday = addDays(day, -((istWeekday(startOfDay(day)) + 6) % 7))
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i))
}

/** `Thu, 31 Dec`, or `Thu, 31 Dec to Sat, 2 Jan`. */
export function fmtSpan(from: string, to: string, lang: 'en' | 'hi' = 'en'): string {
  const name = (day: string) => fmtDate(day, { weekday: true, year: false })
  return from === to ? name(from) : `${name(from)} ${TO[lang]} ${name(to)}`
}

/** `गुरु, 31 दिसंबर से शनि, 2 जनवरी` */
export const spanHi = (from: string, to: string): string => dateHi(fmtSpan(from, to, 'hi'))

/** False for a day that does not exist, such as 31 February. */
export const isRealDay = (day: string): boolean => istDay(startOfDay(day)) === day

/** One person's day: what was planned for it, and what happened. */
export interface Duty {
  day: string
  shift: RosterShift
  /** Their normal shift, which counts when they come in on a day off. */
  usual: Shift
  /** True when the roster says so, false when it is only their normal shift. */
  rostered: boolean
  status: DayStatus | null
  inAt: Date | null
  outAt: Date | null
}

/** Everyone gets this many minutes before they count as late. */
const LATE_AFTER = 15
/** People may come in this long before a shift. Any earlier is a slip of the thumb, usually just after a night shift ends. */
const EARLY = 4 * HOUR
/** People may stay this long after a shift. Any later means the punch-out was forgotten. */
const OVERTIME = 6 * HOUR

const hoursOf = (d: Duty) => shiftSpan(d.day, d.shift === 'OFF' ? d.usual : d.shift)

/** When punching in opens. Null on a day off: whoever comes in then was asked to. */
export const punchOpens = (d: Duty): Date | null => (d.shift === 'OFF' ? null : new Date(hoursOf(d).from.getTime() - EARLY))

/**
 * The day a person's work belongs to at this moment. Usually today. While a night shift runs it is still yesterday,
 * so a guard who arrives after midnight or leaves at 6 am is counted on the day the shift started.
 */
export function currentDuty<T extends Duty>(now: Date, yesterday: T, today: T): T {
  if (today.inAt) return today
  const end = hoursOf(yesterday).to.getTime()
  if (yesterday.inAt && !yesterday.outAt) return now.getTime() < end + OVERTIME ? yesterday : today
  const opens = punchOpens(today)
  const nextIsOpen = opens !== null && now >= opens
  return yesterday.shift === 'C' && now.getTime() < end && !nextIsOpen ? yesterday : today
}

/** Whole minutes past the start of the shift. Zero while within the allowance, and on a day off. */
export function minutesLate(d: Duty, at: Date): number {
  if (d.shift === 'OFF') return 0
  const late = Math.floor((at.getTime() - hoursOf(d).from.getTime()) / MINUTE)
  return late > LATE_AFTER ? late : 0
}

/** `expected` is before the shift, `missing` is after it began with nobody there. */
export type DutyState = 'expected' | 'missing' | 'on_duty' | 'finished' | 'leave' | 'absent' | 'week_off'

/** `since` is the day they were added. Nobody is missing on it, or before it, unless that day had been planned for them. */
export function dutyState(d: Duty, now: Date, since?: string): DutyState {
  const { to } = hoursOf(d)
  if (d.status === 'leave' || d.status === 'absent' || d.status === 'week_off') return d.status
  if (d.inAt && !d.outAt) return now.getTime() < to.getTime() + OVERTIME ? 'on_duty' : 'finished'
  // Marked present by a supervisor, so there may be no times to go by.
  if (d.status) return d.outAt || now >= to ? 'finished' : 'on_duty'
  if (d.shift === 'OFF') return 'week_off'
  if (since && !d.rostered && d.day <= since) return 'expected'
  return minutesLate(d, now) ? 'missing' : 'expected'
}

/**
 * How a day counts in the attendance book. A rostered shift nobody came to is an absence once it is over. A day that was
 * never rostered and never marked stays blank: nobody is called absent on a guess.
 */
export function dayStatus(d: Duty, now: Date): DayStatus | null {
  if (d.status) return d.status
  if (!d.rostered || d.day > istDay(now)) return null
  if (d.shift === 'OFF') return 'week_off'
  return now >= hoursOf(d).to ? 'absent' : null
}

export interface Place {
  lat: number
  lng: number
}

/** Metres between two places, along the ground. */
export function metresBetween(a: Place, b: Place): number {
  const rad = (degrees: number) => (degrees * Math.PI) / 180
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2
  return Math.round(2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h))))
}

/** `240 m`, `2.4 km` */
export const fmtMetres = (metres: number): string => (metres < 1000 ? `${metres} m` : `${(metres / 1000).toFixed(1).replace(/\.0$/, '')} km`)
