import { weekOf } from '@shared/duty'
import { addDays, addMonths, daysBetween, daysInMonth, fmtDate, fmtMonth, istWeekday, startOfDay } from '@shared/time'
import type { Lang } from '@/lib/i18n'

export type By = 'week' | 'month' | 'quarter' | 'dates'

/** The days a report covers, first and last both counted. */
export interface Period {
  by: By
  from: string
  to: string
  /** Not over yet: it is counted up to today, and compared with as many days of the one before. */
  running: boolean
  /** The days it is compared with. */
  before: { from: string; to: string }
}

const MOST_DAYS = 366
const lastOf = (month: string) => `${month}-${String(daysInMonth(month)).padStart(2, '0')}`
const quarterStart = (month: string) => addMonths(month, -((Number(month.slice(5)) - 1) % 3))

/** The week, month or quarter that `day` falls in. */
export function periodAt(by: Exclude<By, 'dates'>, day: string, today: string): Period {
  const month = day.slice(0, 7)
  const week = weekOf(day)
  const [from, end] = by === 'week' ? [week[0]!, week[6]!] : by === 'month' ? [`${month}-01`, lastOf(month)] : [`${quarterStart(month)}-01`, lastOf(addMonths(quarterStart(month), 2))]
  const running = end > today
  const to = running ? today : end
  const start = by === 'week' ? addDays(from, -7) : `${addMonths(from.slice(0, 7), by === 'month' ? -1 : -3)}-01`
  // Ten days are held against ten days, and a whole month against a whole one, however long each is.
  const stop = running ? addDays(start, daysBetween(from, to)) : addDays(from, -1)
  return { by, from, to, running, before: { from: start, to: stop < from ? stop : addDays(from, -1) } }
}

export function customPeriod(from: string, to: string): Period {
  const days = daysBetween(from, to)
  return { by: 'dates', from, to, running: false, before: { from: addDays(from, -days - 1), to: addDays(from, -1) } }
}

/** Why these two days cannot be a report, or null. */
export function badDates(from: string, to: string, today: string, lang: Lang): string | null {
  if (!from || !to) return lang === 'hi' ? 'दोनों तारीखें चुनें।' : 'Choose both dates.'
  if (from > to) return lang === 'hi' ? 'पहली तारीख आखिरी से पहले होनी चाहिए।' : 'The first day has to come before the last.'
  if (from > today) return lang === 'hi' ? 'वह दिन अभी आया नहीं है।' : 'That day has not come yet.'
  if (daysBetween(from, to) >= MOST_DAYS) return lang === 'hi' ? 'ज़्यादा से ज़्यादा एक साल चुनें।' : 'Choose a year at most.'
  return null
}

/** Any day in the period before or after this one. */
export const step = (p: Period, by: 1 | -1): string => (p.by === 'week' ? addDays(p.from, 7 * by) : p.by === 'month' ? `${addMonths(p.from.slice(0, 7), by)}-01` : `${addMonths(p.from.slice(0, 7), 3 * by)}-01`)

const MONTHS_HI = ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर']
export const monthWord = (month: string, lang: Lang, year = true): string => {
  const name = lang === 'hi' ? MONTHS_HI[Number(month.slice(5)) - 1]! : fmtMonth(month).split(' ')[0]!
  return year ? `${name} ${month.slice(0, 4)}` : name
}

/** `1 to 14 Dec 2026`, `28 Dec 2026 to 3 Jan 2027` */
export function daysWord(from: string, to: string, lang: Lang, year = true): string {
  const till = lang === 'hi' ? 'से' : 'to'
  if (from === to) return fmtDate(from, { year })
  if (from.slice(0, 7) === to.slice(0, 7)) return `${Number(from.slice(8))} ${till} ${fmtDate(to, { year })}`
  return `${fmtDate(from, { year: year && from.slice(0, 4) !== to.slice(0, 4) })} ${till} ${fmtDate(to, { year })}`
}

/** What the period is called: `December 2026`, `October to December 2026`, `21 to 27 Dec 2026`. */
export function periodName(p: Period, lang: Lang): string {
  if (p.by === 'month') return monthWord(p.from.slice(0, 7), lang)
  if (p.by === 'quarter') return `${monthWord(p.from.slice(0, 7), lang, false)} ${lang === 'hi' ? 'से' : 'to'} ${monthWord(addMonths(p.from.slice(0, 7), 2), lang)}`
  return daysWord(p.from, p.to, lang)
}

/** What it is held against, for `up from 80%, in November`. */
export function beforeName(p: Period, lang: Lang): string {
  const hi = lang === 'hi'
  if (p.by === 'week') return p.running ? (hi ? 'पिछले हफ़्ते के इन्हीं दिनों' : 'the same days last week') : hi ? 'उससे पिछले हफ़्ते' : 'the week before'
  if (p.by === 'month') return p.running ? (hi ? `${monthWord(p.before.from.slice(0, 7), lang, false)} के इन्हीं दिनों` : `the same days of ${monthWord(p.before.from.slice(0, 7), lang, false)}`) : monthWord(p.before.from.slice(0, 7), lang, false)
  if (p.by === 'quarter') return hi ? 'पिछली तिमाही' : p.running ? 'the same part of the last quarter' : 'the quarter before'
  const n = daysBetween(p.from, p.to) + 1
  if (n === 1) return hi ? 'उससे पहले के दिन' : 'the day before'
  return hi ? `उससे पहले के ${n} दिनों` : `the ${n} days before`
}

const WEEKDAYS_HI: Record<string, string> = { Mon: 'सोम', Tue: 'मंगल', Wed: 'बुध', Thu: 'गुरु', Fri: 'शुक्र', Sat: 'शनि', Sun: 'रवि' }
/** `Thu, 31 Dec` */
const dayWord = (day: string, lang: Lang) => fmtDate(day, { weekday: true, year: false }).replace(/^\w{3}/, (w) => (lang === 'hi' ? WEEKDAYS_HI[w]! : w))

export interface Bucket {
  label: string
  full: string
  days: string[]
}
/** Days for a month or less, weeks for anything longer, so a chart never has more marks than room. */
export function buckets(from: string, to: string, lang: Lang): Bucket[] {
  const n = daysBetween(from, to) + 1
  const all = Array.from({ length: n }, (_, i) => addDays(from, i))
  if (n <= 45) return all.map((d) => ({ label: n <= 7 ? dayWord(d, lang).split(',')[0]! : String(Number(d.slice(8))), full: dayWord(d, lang), days: [d] }))
  const out: Bucket[] = []
  for (const d of all) {
    if (!out.length || istWeekday(startOfDay(d)) === 1) out.push({ label: fmtDate(d, { year: false }), full: '', days: [] })
    out[out.length - 1]!.days.push(d)
  }
  return out.map((b) => ({ ...b, full: daysWord(b.days[0]!, b.days[b.days.length - 1]!, lang, false) }))
}
