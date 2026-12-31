import { Broom, CloudMoon, Desk, Factory, MoonStars, ShieldCheck, Sun, SunHorizon, Umbrella, Wrench, type Icon } from '@phosphor-icons/react'
import { SKILLS, type Skill } from '@shared/catalog'
import { SHIFTS, shiftHours, type DayStatus, type DutyState, type RosterShift, type Shift } from '@shared/duty'
import { roleInfo, type Role } from '@shared/roles'
import { fmtClock, fmtDate, istWeekday, minutesOf, startOfDay } from '@shared/time'
import { dayNight } from '@/lib/dayNight'
import { useMe } from '@/app/me'
import { dateHi, useWords } from '@/lib/i18n'
import type { Tone } from '@/ui/Lamp'

/**
 * A shift wears the sky it works under: pale at sunrise, blue at midday, plum at dusk, navy at night. The later the hour the
 * darker the patch, which is also what keeps the four apart for people who do not see colour well.
 */
export const shiftFace: Record<RosterShift, { icon: Icon; en: string; hi: string; key: string; bg: string; ink: string }> = {
  A: { icon: SunHorizon, en: SHIFTS.A.en, hi: SHIFTS.A.hi, key: 'M', bg: dayNight('#ffdf9a', '#b98f43'), ink: dayNight('#5a3a00', '#1a1302') },
  G: { icon: Sun, en: SHIFTS.G.en, hi: SHIFTS.G.hi, key: 'G', bg: dayNight('#b4dcf6', '#4688ac'), ink: dayNight('#0b3b5a', '#03121b') },
  B: { icon: CloudMoon, en: SHIFTS.B.en, hi: SHIFTS.B.hi, key: 'E', bg: dayNight('#935f93', '#84508c'), ink: '#fff' },
  C: { icon: MoonStars, en: SHIFTS.C.en, hi: SHIFTS.C.hi, key: 'N', bg: dayNight('#22306b', '#28367f'), ink: '#e9edff' },
  OFF: { icon: Umbrella, en: 'Off', hi: 'छुट्टी', key: 'O', bg: 'transparent', ink: 'var(--ink-3)' },
}
/** In the order the day runs. */
export const SHIFT_ORDER: readonly Shift[] = ['A', 'G', 'B', 'C']
export const BRUSHES: readonly RosterShift[] = ['A', 'G', 'B', 'C', 'OFF']

const clockWord = (hhmm: string) => fmtClock(minutesOf(hhmm)).replace(':00', '')
/** `6 am`, for places too small for the whole span. */
export const startsAt = (s: Shift): string => clockWord(SHIFTS[s].from)
export const endsAt = (s: Shift): string => clockWord(SHIFTS[s].to)
/** `6 am to 2 pm` */
export const hoursShort = (s: Shift, lang: 'en' | 'hi'): string => `${clockWord(SHIFTS[s].from)} ${lang === 'hi' ? 'से' : 'to'} ${clockWord(SHIFTS[s].to)}`

const LETTERS = { en: ['S', 'M', 'T', 'W', 'T', 'F', 'S'], hi: ['र', 'सो', 'मं', 'बु', 'गु', 'शु', 'श'] }
/** A date stays on one line: `6` at the end of one and `January` at the start of the next is hard to read. */
const whole = (date: string) => date.replace(/ /g, '\u00a0')
const dayWord = (day: string, lang: 'en' | 'hi') => {
  const s = fmtDate(day, { weekday: true, year: false })
  return whole(lang === 'hi' ? dateHi(s) : s)
}

/** Words for days and shifts in the reader's language. */
export function useDays() {
  const words = useWords()
  const { t, lang, pick } = words
  return {
    ...words,
    /** `Mon, 4 Jan`, never "Today" and never with a year: for tables and spans. */
    date: (day: string) => dayWord(day, lang),
    /** `M`, over a narrow column. */
    letter: (day: string) => LETTERS[lang][istWeekday(startOfDay(day))],
    /** `4 Jan 2026` and the like, from `shared/time`, in the reader's language. */
    dated: (text: string) => whole(t(text, dateHi(text))),
    /** `Mon, 4 Jan to Wed, 6 Jan` */
    span: (from: string, to: string) => (from === to ? dayWord(from, lang) : t(`${dayWord(from, lang)} to ${dayWord(to, lang)}`, `${dayWord(from, lang)} से ${dayWord(to, lang)}`)),
    shift: (s: RosterShift) => pick(shiftFace[s]),
    /** `Morning shift`, or `Day off`. */
    shiftLong: (s: RosterShift) => (s === 'OFF' ? t('Day off', 'छुट्टी का दिन') : t(`${shiftFace[s].en} shift`, s === 'G' ? 'जनरल शिफ्ट' : `${shiftFace[s].hi} की शिफ्ट`)),
    hours: (s: RosterShift) => (s === 'OFF' ? '' : shiftHours(s, lang)),
    /** Minutes as `7 h 45 min`. */
    mins: (n: number) => words.length(n * 60_000),
    /** A month of work in hours, never in days: a day at work is not a day of the calendar. */
    workHours: (minutes: number) => t(`${Math.round(minutes / 60)} hours`, `${Math.round(minutes / 60)} घंटे`),
  }
}

/** Who settles leave and attendance for the person reading this. Supervisors lead the crew and the guards, the admin everybody else. */
export function useBoss(about: 'leave' | 'book' = 'book'): string {
  const { role } = useMe().active
  const { t } = useWords()
  if (role === 'admin') return about === 'leave' ? t('Another admin or head office', 'दूसरे एडमिन या मुख्यालय') : t('A supervisor or another admin', 'सुपरवाइज़र या दूसरे एडमिन')
  return role === 'technician' || role === 'guard' ? t('Your supervisor', 'सुपरवाइज़र') : t('The admin', 'एडमिन')
}

/** What someone is doing right now, for lists of people. */
export const stateFace: Record<DutyState, { tone: Tone; live?: boolean; en: string; hi: string }> = {
  on_duty: { tone: 'go', en: 'On duty', hi: 'ड्यूटी पर' },
  missing: { tone: 'bay', en: 'Not here yet', hi: 'अभी नहीं आए' },
  expected: { tone: 'off', en: 'Coming later', hi: 'बाद में आएंगे' },
  finished: { tone: 'off', en: 'Gone home', hi: 'घर गए' },
  leave: { tone: 'off', en: 'On leave', hi: 'छुट्टी पर' },
  absent: { tone: 'stop', en: 'Absent', hi: 'गैरहाज़िर' },
  week_off: { tone: 'off', en: 'Day off', hi: 'साप्ताहिक छुट्टी' },
}
/** Who comes first in a list about right now. */
export const STATE_ORDER: readonly DutyState[] = ['missing', 'on_duty', 'expected', 'finished', 'leave', 'absent', 'week_off']

/** How a day is written in the attendance book. The letters are for print, where colour is no help. */
export const markFace: Record<DayStatus, { en: string; hi: string; letter: string }> = {
  present: { en: 'Present', hi: 'हाज़िर', letter: 'P' },
  late: { en: 'Late', hi: 'देर से', letter: 'LT' },
  half_day: { en: 'Half day', hi: 'आधा दिन', letter: 'HD' },
  leave: { en: 'Leave', hi: 'छुट्टी', letter: 'L' },
  absent: { en: 'Absent', hi: 'गैरहाज़िर', letter: 'A' },
  week_off: { en: 'Day off', hi: 'साप्ताहिक छुट्टी', letter: 'WO' },
}
export const MARKS: readonly DayStatus[] = ['present', 'late', 'half_day', 'leave', 'absent', 'week_off']

export type Group = 'gate' | 'repairs' | 'plant' | 'grounds' | 'office'
export const groupFace: Record<Group, { icon: Icon; en: string; hi: string }> = {
  gate: { icon: ShieldCheck, en: 'Gate and security', hi: 'गेट और सुरक्षा' },
  repairs: { icon: Wrench, en: 'Repairs', hi: 'मरम्मत' },
  plant: { icon: Factory, en: 'Plant and lifts', hi: 'प्लांट और लिफ्ट' },
  grounds: { icon: Broom, en: 'Cleaning and garden', hi: 'सफ़ाई और बगीचा' },
  office: { icon: Desk, en: 'Office', hi: 'ऑफिस' },
}
export const GROUPS = Object.keys(groupFace) as Group[]

/** What somebody does all day, which is how a supervisor thinks of them. */
export function groupOf(p: { role: Role; skills: readonly string[] }): Group {
  if (p.role === 'guard') return 'gate'
  if (p.role !== 'technician') return 'office'
  const first = p.skills[0]
  if (first === 'plant' || first === 'lift') return 'plant'
  return first === 'housekeeping' || first === 'gardener' ? 'grounds' : 'repairs'
}

export const skillWord = (s: string): { en: string; hi: string } => SKILLS[s as Skill] ?? { en: s, hi: s }
/** Their title, else their role: `Guard, main gate`. */
export const jobTitle = (p: { title: string; role: Role }, lang: 'en' | 'hi'): string => p.title || (lang === 'hi' ? roleInfo[p.role].labelHi : roleInfo[p.role].label)
export const first = (name: string): string => name.split(' ')[0] ?? name
