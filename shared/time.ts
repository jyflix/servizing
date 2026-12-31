/**
 * All societies run on Indian Standard Time. IST has no daylight saving, so a fixed offset is exact
 * and keeps day boundaries identical on a UTC server, a laptop and a phone set to another zone.
 */
export const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000
export const MINUTE = 60_000
export const HOUR = 60 * MINUTE
export const DAY = 24 * HOUR

/** A Date whose UTC getters read as IST wall-clock values. */
const shifted = (at: Date | number) => new Date(new Date(at).getTime() + IST_OFFSET_MS)
const pad = (n: number, width = 2) => String(n).padStart(width, '0')

/**
 * What time it is where nobody says otherwise. The web app puts the server's clock in here, because a phone's own can be wrong,
 * and a page that asks for "today" by it would show another day.
 */
let clock = (): number => Date.now()
export const setClockTo = (now: () => number): void => void (clock = now)
export const present = (): number => clock()

/** `2026-12-31` for the IST calendar day containing `at`. */
export function istDay(at: Date | number = present()): string {
  const d = shifted(at)
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}

/** `2026-12` for the IST month containing `at`. */
export const istMonth = (at: Date | number = present()): string => istDay(at).slice(0, 7)

/** Minutes since IST midnight, 0 to 1439. */
export function istMinutes(at: Date | number = present()): number {
  const d = shifted(at)
  return d.getUTCHours() * 60 + d.getUTCMinutes()
}

/** 0 is Sunday. */
export const istWeekday = (at: Date | number = present()): number => shifted(at).getUTCDay()

/** The instant an IST calendar day starts. */
export const startOfDay = (day: string): Date => new Date(`${day}T00:00:00+05:30`)
export const endOfDay = (day: string): Date => new Date(startOfDay(day).getTime() + DAY)

/** The instant of `HH:mm` IST on a given IST day. */
export const atTime = (day: string, hhmm: string): Date => new Date(`${day}T${hhmm}:00+05:30`)

/** Moves a `YYYY-MM-DD` day by whole days. */
export const addDays = (day: string, n: number): string => istDay(startOfDay(day).getTime() + n * DAY)

/** Moves a `YYYY-MM` month by whole months. */
export function addMonths(month: string, n: number): string {
  const [y = 0, m = 1] = month.split('-').map(Number)
  const index = y * 12 + (m - 1) + n
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`
}

export const daysInMonth = (month: string): number => {
  const [y = 0, m = 1] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

/** Whole IST days from `a` to `b`; positive when `b` is later. */
export const daysBetween = (a: string, b: string): number =>
  Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / DAY)

export const minutesOf = (hhmm: string): number => {
  const [h = 0, m = 0] = hhmm.split(':').map(Number)
  return h * 60 + m
}
export const hhmmOf = (minutes: number): string => `${pad(Math.floor(minutes / 60) % 24)}:${pad(minutes % 60)}`

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** `4:30 pm` */
export function fmtTime(at: Date | number): string {
  const mins = istMinutes(at)
  return fmtClock(mins)
}
export function fmtClock(mins: number): string {
  const h = Math.floor(mins / 60) % 24
  return `${h % 12 === 0 ? 12 : h % 12}:${pad(mins % 60)} ${h < 12 ? 'am' : 'pm'}`
}

/** `31 Dec`, with the year when it is not the current one. Accepts an instant or a `YYYY-MM-DD` day. */
export function fmtDate(at: Date | number | string, opts: { weekday?: boolean; year?: boolean } = {}): string {
  const day = typeof at === 'string' ? at : istDay(at)
  const [y = 0, m = 1, d = 1] = day.split('-').map(Number)
  const showYear = opts.year ?? String(y) !== istDay().slice(0, 4)
  const wd = opts.weekday ? `${WEEKDAYS[istWeekday(startOfDay(day))]}, ` : ''
  return `${wd}${d} ${MONTHS[m - 1]}${showYear ? ` ${y}` : ''}`
}

export const fmtMonth = (month: string, long = true): string => {
  const [y = 0, m = 1] = month.split('-').map(Number)
  return `${(long ? MONTHS_LONG : MONTHS)[m - 1]} ${y}`
}

export const fmtWeekday = (day: string, long = true): string => (long ? WEEKDAYS_LONG : WEEKDAYS)[istWeekday(startOfDay(day))]!

/** `Today`, `Yesterday`, `Tomorrow`, else `Thu, 24 Dec`. */
export function fmtDayName(at: Date | number | string, now: Date | number = present()): string {
  const day = typeof at === 'string' ? at : istDay(at)
  const diff = daysBetween(istDay(now), day)
  if (diff === 0) return 'Today'
  if (diff === -1) return 'Yesterday'
  if (diff === 1) return 'Tomorrow'
  return fmtDate(day, { weekday: true })
}

/** `Today, 4:30 pm` */
export const fmtWhen = (at: Date | number): string => `${fmtDayName(at)}, ${fmtTime(at)}`

/** `just now`, `4 min ago`, `2 h ago`, then the day. */
export function fmtAgo(at: Date | number, now: Date | number = present()): string {
  const ms = new Date(now).getTime() - new Date(at).getTime()
  if (ms < 45_000) return 'just now'
  if (ms < 59.5 * MINUTE) return `${Math.round(ms / MINUTE)} min ago`
  if (ms < 12 * HOUR) return `${Math.round(ms / HOUR)} h ago`
  const name = fmtDayName(at, now)
  return name === 'Today' || name === 'Yesterday' ? `${name}, ${fmtTime(at)}` : fmtDate(at)
}

/** A compact length: `45 sec`, `12 min`, `3 h 20 min`, `2 days 4 h`. Always positive. */
export function fmtDuration(ms: number): string {
  const abs = Math.abs(ms)
  if (abs < 59_500) return `${Math.max(1, Math.round(abs / 1000))} sec`
  const mins = Math.round(abs / MINUTE)
  if (mins < 60) return `${mins} min`
  const h = Math.floor(mins / 60)
  if (h < 24) return mins % 60 ? `${h} h ${mins % 60} min` : `${h} h`
  const d = Math.floor(h / 24)
  return h % 24 ? `${d} ${d === 1 ? 'day' : 'days'} ${h % 24} h` : `${d} ${d === 1 ? 'day' : 'days'}`
}

const IN_HINDI: Record<string, string> = {
  Today: 'आज', Yesterday: 'कल', Tomorrow: 'कल',
  Sun: 'रवि', Mon: 'सोम', Tue: 'मंगल', Wed: 'बुध', Thu: 'गुरु', Fri: 'शुक्र', Sat: 'शनि',
  Jan: 'जनवरी', Feb: 'फ़रवरी', Mar: 'मार्च', Apr: 'अप्रैल', May: 'मई', Jun: 'जून', Jul: 'जुलाई', Aug: 'अगस्त', Sep: 'सितंबर', Oct: 'अक्टूबर', Nov: 'नवंबर', Dec: 'दिसंबर',
}
/** The days and months of any date made here, in Hindi. For dates alone: it would change names too. */
export const dateHi = (text: string): string => text.replace(/\b(Today|Yesterday|Tomorrow|Sun|Mon|Tue|Wed|Thu|Fri|Sat|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*/g, (_, w: string) => IN_HINDI[w]!)

/** The Indian financial year label for a day: `26-27` for December 2026. */
export function financialYear(day: string): string {
  const [y = 0, m = 1] = day.split('-').map(Number)
  const start = m >= 4 ? y : y - 1
  return `${pad(start % 100)}-${pad((start + 1) % 100)}`
}

export type DayPart = 'dawn' | 'day' | 'dusk' | 'night'
export function dayPart(at: Date | number = present()): DayPart {
  const m = istMinutes(at)
  if (m < 330 || m >= 1170) return 'night'
  if (m < 480) return 'dawn'
  if (m < 1020) return 'day'
  return 'dusk'
}

export function greeting(at: Date | number = present()): 'morning' | 'afternoon' | 'evening' {
  const m = istMinutes(at)
  if (m >= 240 && m < 720) return 'morning'
  if (m >= 720 && m < 1020) return 'afternoon'
  return 'evening'
}
