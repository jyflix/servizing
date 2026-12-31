import { ArrowLineUpRight, PaintRoller, Truck, type Icon } from '@phosphor-icons/react'
import type { PermitKind } from '@shared/security'
import { addDays, addMonths, daysBetween, fmtClock, fmtDate, fmtMonth, istDay, minutesOf } from '@shared/time'
import type { HelperKind } from '@shared/visits'
import type { Tone } from '@/ui/Lamp'
import type { Out } from '@/lib/api'

type T = (en: string, hi: string) => string

const DATE_HI: Record<string, string> = {
  Jan: 'जनवरी', Feb: 'फ़रवरी', Mar: 'मार्च', Apr: 'अप्रैल', May: 'मई', Jun: 'जून', Jul: 'जुलाई', Aug: 'अगस्त', Sep: 'सितंबर', Oct: 'अक्टूबर', Nov: 'नवंबर', Dec: 'दिसंबर',
  Sun: 'रवि', Mon: 'सोम', Tue: 'मंगल', Wed: 'बुध', Thu: 'गुरु', Fri: 'शुक्र', Sat: 'शनि',
}
/** Dates are made in English by `shared/time`. This says their months and weekdays in the reader's language. */
export const dated = (text: string, t: T): string => t(text, text.replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|Sun|Mon|Tue|Wed|Thu|Fri|Sat)[a-z]*/g, (_, w: string) => DATE_HI[w]!))
export type Relation = Out['people']['flat']['people'][number]['relation']
export type Occupancy = Out['people']['flats'][number]['occupancy']
export type VehicleKind = Out['people']['flat']['vehicles'][number]['kind']

export const relationWords: Record<Relation, { en: string; hi: string }> = {
  owner: { en: 'Owner', hi: 'मकान मालिक' },
  tenant: { en: 'Tenant', hi: 'किरायेदार' },
  family: { en: 'Family', hi: 'परिवार' },
}
/** What somebody says who asks to join. */
export const claims: Record<Relation, string> = { owner: 'says they own it', tenant: 'says they are renting it', family: 'says they are family' }
export const occupancyWords: Record<Occupancy, string> = { owner: 'Owner lives here', tenant: 'Rented', vacant: 'Vacant' }

export const vehicleWords: Record<VehicleKind, { en: string; hi: string }> = {
  car: { en: 'Car', hi: 'कार' },
  bike: { en: 'Motorcycle', hi: 'मोटरसाइकिल' },
  scooter: { en: 'Scooter', hi: 'स्कूटर' },
  cycle: { en: 'Cycle', hi: 'साइकिल' },
}

/** Work, not people: "cook" can be a man or a woman, and Hindi would have to choose. */
export const helperWords: Record<HelperKind, { en: string; hi: string }> = {
  maid: { en: 'House help', hi: 'घर का काम' },
  cook: { en: 'Cook', hi: 'खाना बनाना' },
  driver: { en: 'Driver', hi: 'ड्राइवर' },
  nanny: { en: 'Nanny', hi: 'बच्चों की देखभाल' },
  car_cleaner: { en: 'Car cleaner', hi: 'गाड़ी की सफ़ाई' },
  milk: { en: 'Milk', hi: 'दूध' },
  newspaper: { en: 'Newspaper', hi: 'अखबार' },
  tutor: { en: 'Tutor', hi: 'ट्यूटर' },
  nurse: { en: 'Nurse', hi: 'नर्स' },
  gardener: { en: 'Gardener', hi: 'माली' },
  other: { en: 'Other', hi: 'अन्य' },
}

export const permitFace: Record<PermitKind, { icon: Icon; en: string; hi: string; short: string; shortHi: string }> = {
  move_in: { icon: Truck, en: 'Moving in', hi: 'घर में शिफ्ट होना', short: 'In', shortHi: 'अंदर' },
  move_out: { icon: Truck, en: 'Moving out', hi: 'घर खाली करना', short: 'Out', shortHi: 'बाहर' },
  renovation: { icon: PaintRoller, en: 'Renovation', hi: 'घर में मरम्मत', short: 'Work', shortHi: 'काम' },
  goods_out: { icon: ArrowLineUpRight, en: 'Taking goods out', hi: 'सामान बाहर ले जाना', short: 'Goods', shortHi: 'सामान' },
}

export type Permit = Out['security']['permits']['items'][number]
/** What a permit is waiting for, in words. */
export function permitState(p: Pick<Permit, 'status' | 'over' | 'fromDay' | 'toDay'>, today = istDay()): { tone: Tone; live?: boolean; en: string; hi: string } {
  if (p.status === 'asked') return p.over ? { tone: 'off', en: 'Not decided in time', hi: 'समय पर फ़ैसला नहीं हुआ' } : { tone: 'bay', en: 'With the office', hi: 'ऑफिस के पास' }
  if (p.status === 'rejected') return { tone: 'stop', en: 'Not approved', hi: 'मंज़ूर नहीं हुआ' }
  if (p.status === 'cancelled') return { tone: 'off', en: 'Cancelled', hi: 'रद्द' }
  if (p.status === 'done') return { tone: 'off', en: 'Finished', hi: 'पूरा हुआ' }
  if (p.over) return { tone: 'off', en: 'Days are over', hi: 'तारीख निकल गई' }
  if (p.fromDay <= today) return { tone: 'go', live: true, en: 'Going on now', hi: 'अभी चल रहा है' }
  const days = daysBetween(today, p.fromDay)
  return { tone: 'go', en: days === 1 ? 'Approved, tomorrow' : `Approved, in ${days} days`, hi: days === 1 ? 'मंज़ूर, कल' : `मंज़ूर, ${days} दिन में` }
}

export const first = (name: string): string => name.trim().split(/\s+/)[0] ?? name

/** `7:30 am` from the `07:30` a helper usually comes at. The space inside never breaks: "pm" alone on a line says nothing. */
export const usual = (hhmm: string): string => fmtClock(minutesOf(hhmm)).replace(' ', '\u00a0')

const floorHi: Record<number, string> = { 0: 'ग्राउंड फ्लोर', 1: 'पहली मंज़िल', 2: 'दूसरी मंज़िल', 3: 'तीसरी मंज़िल', 4: 'चौथी मंज़िल', 6: 'छठी मंज़िल' }
const suffix = (n: number) => (n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'))
/** `9th floor` */
export const floorWords = (n: number, t: T): string => t(n === 0 ? 'Ground floor' : `${n}${suffix(n)} floor`, floorHi[n] ?? `${n}वीं मंज़िल`)

/** `Meera, Dev and 2 more`, for a line that must stay short. */
export function names(list: readonly string[], t: T, most = 2): string {
  const shown = list.slice(0, most).map(first)
  const more = list.length - shown.length
  if (more > 0) return t(`${shown.join(', ')} and ${more} more`, `${shown.join(', ')} और ${more} लोग`)
  return shown.length < 2 ? shown.join('') : t(`${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}`, `${shown.slice(0, -1).join(', ')} और ${shown.at(-1)}`)
}

/** `Rohan Gupta, Asha Rao and Tara Rao`: everybody, as given, for a sentence that has to be exact. */
export const everyone = (list: readonly string[], t: T): string => (list.length < 2 ? list.join('') : t(`${list.slice(0, -1).join(', ')} and ${list.at(-1)}`, `${list.slice(0, -1).join(', ')} और ${list.at(-1)}`))

/** One household on one line: `Asif and Huma Rizvi` when they share the last name. */
export function household(list: readonly string[], t: T): string {
  const last = (n: string) => n.trim().split(/\s+/).at(-1)
  const same = list.length > 1 && list.every((n) => n.includes(' ') && last(n) === last(list[0]!))
  return same ? `${everyone(list.map((n) => n.slice(0, n.lastIndexOf(' '))), t)} ${last(list[0]!)}` : everyone(list, t)
}

/** For a day or a time inside a sentence: "asked yesterday", not "asked Yesterday". */
export const low = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1)

/** A police check says something about one day in the past. An old one is said to be old. */
const OLD_CHECK_MONTHS = 24
export function policeCheck(verifiedOn: string | null, t: T): { tone: Tone; text: string; short: string } {
  if (!verifiedOn) return { tone: 'bay', text: t('No police check on record', 'पुलिस जांच का रिकॉर्ड नहीं है'), short: t('No police check', 'पुलिस जांच नहीं') }
  const date = dated(fmtDate(verifiedOn, { year: true }), t)
  const month = dated(fmtMonth(verifiedOn.slice(0, 7), false), t)
  if (verifiedOn.slice(0, 7) < addMonths(istDay().slice(0, 7), -OLD_CHECK_MONTHS)) return { tone: 'bay', text: t(`Police check is old: ${date}`, `पुलिस जांच पुरानी है: ${date}`), short: t(`Checked ${month}, old`, `जांच ${month}, पुरानी`) }
  return { tone: 'go', text: t(`Police check done on ${date}`, `पुलिस जांच ${date} को हुई`), short: t(`Checked ${month}`, `जांच ${month}`) }
}

export const tomorrow = (): string => addDays(istDay(), 1)
