import { Bank, Certificate, ClipboardText, Confetti, Files, Megaphone, NotePencil, Scroll, UsersThree, Warning, Wrench, type Icon } from '@phosphor-icons/react'
import { rupees } from '@shared/money'
import { addDays, fmtDate, fmtMonth, fmtWeekday, fmtWhen, istDay, istMinutes, istWeekday, MINUTE, minutesOf, present } from '@shared/time'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import type { Out } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import type { Tone } from '@/ui/Lamp'

export type T = (en: string, hi: string) => string
interface Both {
  en: string
  hi: string
}

/** Residents have these pages under Society; everyone else has them at the top of their menu. */
export function useHere(): string {
  const base = useBase()
  return useMe().active.role === 'resident' ? `${base}/society` : base
}

// ── Notices ──────────────────────────────────────────────────────────
export type Notice = Omit<Out['community']['notices']['items'][number], 'counts'>
export type NoticeKind = Notice['kind']
export type Audience = Notice['audience']

export const noticeFace: Record<NoticeKind, Both & { icon: Icon; tone: Tone }> = {
  general: { icon: Megaphone, tone: 'off', en: 'Notice', hi: 'सूचना' },
  maintenance: { icon: Wrench, tone: 'off', en: 'Upkeep work', hi: 'मरम्मत का काम' },
  urgent: { icon: Warning, tone: 'stop', en: 'Urgent', hi: 'बहुत ज़रूरी' },
  event: { icon: Confetti, tone: 'off', en: 'Event', hi: 'कार्यक्रम' },
  meeting: { icon: UsersThree, tone: 'off', en: 'Meeting', hi: 'बैठक' },
}

export const audienceWords: Record<Audience, Both> = {
  residents: { en: 'Residents', hi: 'सभी निवासी' },
  owners: { en: 'Owners', hi: 'फ्लैट मालिक' },
  tenants: { en: 'Tenants', hi: 'किरायेदार' },
  staff: { en: 'Staff', hi: 'स्टाफ़' },
  everyone: { en: 'Everyone', hi: 'सभी' },
}
/** `Owners in tower B` */
export const sentTo = (n: { audience: Audience; tower: string | null }, t: T): string => {
  const a = audienceWords[n.audience]
  return n.tower ? t(`${a.en} in tower ${n.tower}`, `टावर ${n.tower} के ${n.audience === 'everyone' ? 'सभी लोग' : a.hi.replace('सभी ', '')}`) : t(a.en, a.hi)
}
const forHi: Record<Audience, string> = { residents: 'निवासियों', owners: 'फ्लैट मालिकों', tenants: 'किरायेदारों', staff: 'स्टाफ़', everyone: 'सभी लोगों' }
/** `For owners in tower B` */
export const forWhom = (n: { audience: Audience; tower: string | null }, t: T): string =>
  t(`For ${sentTo(n, (en) => en).replace(/^./, (c) => c.toLowerCase())}`, `${n.tower ? `टावर ${n.tower} के ` : n.audience === 'residents' ? 'सभी ' : ''}${forHi[n.audience]} के लिए`)
/** What the reader still has to do with a notice. */
export const asksOf = (n: Notice): 'confirm' | 'read' | null => (n.needsAck && !n.ackAt ? 'confirm' : n.kind === 'urgent' && !n.readAt ? 'read' : null)

// ── Documents ────────────────────────────────────────────────────────
export type Paper = Out['community']['documents']['items'][number]
/** In the order they stand on the shelf. */
export const shelves: { id: Paper['category']; en: string; hi: string; icon: Icon }[] = [
  { id: 'rules', en: 'Rules', hi: 'नियम', icon: Scroll },
  { id: 'minutes', en: 'Meeting minutes', hi: 'बैठकों का ब्योरा', icon: ClipboardText },
  { id: 'accounts', en: 'Accounts', hi: 'हिसाब-किताब', icon: Bank },
  { id: 'certificates', en: 'Certificates', hi: 'प्रमाणपत्र', icon: Certificate },
  { id: 'forms', en: 'Forms', hi: 'फ़ॉर्म', icon: NotePencil },
  { id: 'other', en: 'Other papers', hi: 'बाकी कागज़', icon: Files },
]
export interface StoredFile {
  id: string
  name: string
  mime: string
  size: number
}
export const fileSize = (bytes: number): string => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`)
export const isPdf = (mime: string | null): boolean => mime === 'application/pdf'

// ── Places and bookings ──────────────────────────────────────────────
export type Place = Out['amenities']['list'][number]
export type Booking = Out['amenities']['book']
export type Day = Out['amenities']['slots']
export type Slot = Day['slots'][number]

export const placeKinds: Record<Place['kind'], string> = {
  pool: 'Swimming pool', gym: 'Gym', badminton: 'Badminton', tennis: 'Tennis', squash: 'Squash', table_tennis: 'Table tennis', basketball: 'Basketball', clubhouse: 'Clubhouse', hall: 'Hall', guest_room: 'Guest room', theatre: 'Theatre', yoga: 'Yoga room', bbq: 'Barbecue', library: 'Library',
}
/** Places a flat takes for a party, where the head count runs to dozens. */
export const forCrowds = (kind: Place['kind']): boolean => ['hall', 'clubhouse', 'theatre', 'bbq'].includes(kind)

export const bookingWords: Record<Booking['status'], Both & { tone: Tone }> = {
  confirmed: { tone: 'go', en: 'Confirmed', hi: 'पक्की' },
  pending: { tone: 'bay', en: 'Waiting for the office', hi: 'ऑफिस से मंज़ूरी बाकी' },
  cancelled: { tone: 'off', en: 'Cancelled', hi: 'रद्द' },
  rejected: { tone: 'stop', en: 'Declined', hi: 'मंज़ूर नहीं हुई' },
}

/** The number on the ticket. The office sees the same one, so it can be read out over the phone. */
export const ticketNo = (bookingId: string): string => bookingId.replace(/[^a-z0-9]/gi, '').slice(-4).toUpperCase()

export const lengthWords = (minutes: number, t: T): string => {
  if (minutes >= 1380) return t('1 day', '1 दिन')
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (!h) return t(`${m} minutes`, `${m} मिनट`)
  return m ? t(`${h} h ${m} min`, `${h} घंटे ${m} मिनट`) : t(`${h} ${h === 1 ? 'hour' : 'hours'}`, `${h} ${h === 1 ? 'घंटा' : 'घंटे'}`)
}
/** `₹250 for 1 hour`, or `Free`. */
export const priceWords = (p: { pricePaise: number; slotMinutes: number }, t: T): string =>
  p.pricePaise ? t(`${rupees(p.pricePaise)} for ${lengthWords(p.slotMinutes, t)}`, `${lengthWords(p.slotMinutes, t)} के ${rupees(p.pricePaise)}`) : t('Free', 'मुफ़्त')

/** Keeps an hour and its `am` on one line. */
export const whole = (text: string): string => text.replace(/(\d) ([ap]m)\b/g, '$1\u00a0$2')

/** What is left of a price where there is no room for how long it lasts: `₹250`, or `Free`. */
export const priceShort = (p: { pricePaise: number }, t: T): string => (p.pricePaise ? rupees(p.pricePaise) : t('Free', 'मुफ़्त'))

/** Whether it ends on a later day than it starts, as a night in the guest room does. */
export const runsOver = (b: { startsAt: Date; endsAt: Date }): boolean => istDay(b.endsAt.getTime() - 1) !== istDay(b.startsAt)
/** `7:00 am to 8:00 am`, naming the second day when the booking runs into one. */
export function useSpan() {
  const { t, time, day } = useWords()
  return (b: { startsAt: Date; endsAt: Date }): string => {
    const over = runsOver(b) ? `${day(b.endsAt)}, ` : ''
    return t(`${time(b.startsAt)} to ${over}${time(b.endsAt)}`, `${time(b.startsAt)} से ${over}${time(b.endsAt)}`)
  }
}

/** The day to open a place on: today, or tomorrow once the last time of today has begun. */
export function firstDay(a: Pick<Place, 'opensAt' | 'closesAt' | 'slotMinutes' | 'advanceDays'>): string {
  const now = present()
  const opens = minutesOf(a.opensAt)
  const closes = a.closesAt === '23:59' ? 24 * 60 : minutesOf(a.closesAt)
  const open = closes > opens ? closes - opens : closes + 24 * 60 - opens
  const last = opens + (Math.max(1, Math.floor(open / a.slotMinutes)) - 1) * a.slotMinutes
  return addDays(istDay(now), a.advanceDays > 0 && istMinutes(now) >= last ? 1 : 0)
}

/** One visit: bookings of one place that follow on from each other are one ticket. */
export interface Visit {
  key: string
  parts: Booking[]
  first: Booking
  startsAt: Date
  endsAt: Date
  amountPaise: number
}
export function toVisits(list: readonly Booking[]): Visit[] {
  const visits: Visit[] = []
  for (const b of [...list].sort((a, z) => a.startsAt.getTime() - z.startsAt.getTime())) {
    const joins = visits.find((v) => v.endsAt.getTime() === b.startsAt.getTime() && v.first.amenityId === b.amenityId && v.first.unitId === b.unitId && v.first.status === b.status && v.first.people === b.people && v.first.bookedBy === b.bookedBy)
    if (joins) {
      joins.parts.push(b)
      joins.endsAt = b.endsAt
      joins.amountPaise += b.amountPaise
    } else visits.push({ key: b.id, parts: [b], first: b, startsAt: b.startsAt, endsAt: b.endsAt, amountPaise: b.amountPaise })
  }
  return visits
}
export const minutesOfVisit = (v: Visit): number => Math.round((v.endsAt.getTime() - v.startsAt.getTime()) / MINUTE)

/** A day in the middle of an English sentence: `today`, `tomorrow`, or `on Thu, 31 Dec`. */
export const onDay = (name: string): string => (/^(Today|Tomorrow|Yesterday)$/.test(name) ? name.toLowerCase() : `on ${name}`)
/** A day and hour in the middle of a sentence: `today, 8:19 pm`. For the office, which reads English. */
export const midWhen = (at: Date): string => fmtWhen(at).replace(/^(Today|Tomorrow|Yesterday)/, (w) => w.toLowerCase())
/** The Hindi for `onDay`, where today and tomorrow stand alone: `आज`, or `गुरु, 31 Dec को`. */
export const onDayHi = (name: string): string => (/^(आज|कल)$/.test(name) ? name : `${name} को`)

/** The one reason a flat cannot book that has a way out of its own: a bill that is long overdue. */
export const isPaused = (why: string | null): boolean => Boolean(why && /are paused because a bill/.test(why))

const WEEK_HI: Record<string, string> = { Sun: 'रवि', Mon: 'सोम', Tue: 'मंगल', Wed: 'बुध', Thu: 'गुरु', Fri: 'शुक्र', Sat: 'शनि' }
const weekHi = (text: string): string => text.replace(/\b(Sun|Mon|Tue|Wed|Thu|Fri|Sat)\b/g, (w) => WEEK_HI[w]!)
/** The server explains a closed time in English. These are the same sentences for people who read Hindi. */
const reasonsHi: [RegExp, (...m: string[]) => string][] = [
  [/^This time has already started/, () => 'यह समय शुरू हो चुका है।'],
  [/^(\S+) already has this time/, (_, flat = '') => `यह समय ${flat} के पास पहले से है।`],
  [/^This time is full/, () => 'यह समय भर गया है। कोई और समय चुनें।'],
  [/^Only (\d+) places? left/, (_, n = '') => `इस समय बस ${n} जगह बाकी है।`],
  [/^This day has passed/, () => 'यह दिन निकल गया। आगे का दिन चुनें।'],
  [/^Bookings for (.+) open on (.+)\.$/, (_, day = '', on = '') => `${weekHi(day)} की बुकिंग ${weekHi(on)} को खुलेगी।`],
  [/^(\S+) has used its (\d+) bookings? here for that week\..*choose a day from (.+)\.$/, (_, flat = '', n = '', from = '') => `${flat} की उस हफ़्ते की ${n} बुकिंग हो चुकी हैं। एक रद्द करें, या ${weekHi(from)} के बाद का दिन चुनें।`],
  [/^Bookings are for the people living in the flat/, () => 'बुकिंग फ्लैट में रहने वालों के लिए है। ज़रूरत हो तो ऑफिस आपके लिए बुक कर सकता है।'],
  [/^(.+) is closed\.\s*(.*)$/, (_, place = '', note = '') => `${place} बंद है। ${note}`.trim()],
]
export function reason(why: string, t: T): string {
  for (const [pattern, say] of reasonsHi) {
    const m = pattern.exec(why)
    if (m) return t(why, say(...m))
  }
  return why
}

// ── Pulse ────────────────────────────────────────────────────────────
const QUARTERS: [en: string, hi: string][] = [['January to March', 'जनवरी से मार्च'], ['April to June', 'अप्रैल से जून'], ['July to September', 'जुलाई से सितंबर'], ['October to December', 'अक्टूबर से दिसंबर']]
/** `2026-Q4` as people say it. Indian accounts start their quarters in April, so "Q4" would mislead. */
export const quarterWords = (q: string, t: T): string => {
  const [year = '', n = '1'] = q.split('-Q')
  const [en, hi] = QUARTERS[Number(n) - 1]!
  return `${t(en, hi)} ${year}`
}
/** The month in which the question comes round again: `January 2027`. */
export const nextAsk = (q: string, t: T): string => {
  const [year = '', n = '1'] = q.split('-Q')
  const over = n === '4'
  const [en, hi] = QUARTERS[over ? 0 : Number(n)]!
  return `${t(en.split(' ')[0]!, hi.split(' ')[0]!)} ${Number(year) + Number(over)}`
}
/** The month a quarter ends in, for the foot of a chart: `Dec 26`. */
export const quarterEnd = (q: string): string => {
  const [year = '', n = '1'] = q.split('-Q')
  return fmtMonth(`${year}-${String(Number(n) * 3).padStart(2, '0')}`, false).replace(/ 20/, ' ')
}

/** Why people answered as they did, one tap each. Kept in English, because the office reads them. */
export const praise: Both[] = [
  { en: 'Good neighbours', hi: 'अच्छे पड़ोसी' },
  { en: 'Repairs are quick', hi: 'मरम्मत जल्दी होती है' },
  { en: 'Safe for the family', hi: 'परिवार के लिए सुरक्षित' },
  { en: 'Clean and green', hi: 'साफ़ और हरा-भरा' },
  { en: 'Helpful staff', hi: 'मददगार स्टाफ़' },
  { en: 'Good places to play', hi: 'खेलने की अच्छी जगह' },
]
export const trouble: Both[] = [
  { en: 'Repairs take too long', hi: 'मरम्मत में देर' },
  { en: 'Water or power', hi: 'पानी या बिजली' },
  { en: 'Cleaning', hi: 'सफ़ाई' },
  { en: 'Gate and security', hi: 'गेट और सुरक्षा' },
  { en: 'Lifts', hi: 'लिफ्ट' },
  { en: 'Cost of upkeep', hi: 'मेंटेनेंस का खर्च' },
  { en: 'Noise or parking', hi: 'शोर या पार्किंग' },
]

/** The reasons someone tapped, given back in the language they tapped them in. What they typed stays as it is. */
export const ownWords = (comment: string, t: T): string => {
  const [first = '', ...typed] = comment.split('. ')
  const tapped = first.split(', ').map((r) => [...praise, ...trouble].find((b) => b.en.toLowerCase() === r.toLowerCase()))
  return tapped.every((b) => b !== undefined) ? t(comment, [tapped.map((b) => b.hi).join(', '), ...typed].join('। ')) : comment
}

const DAYS_HI = ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार']
/** `Sunday`, for when the date itself is already in sight. */
export const longWeekday = (at: Date, t: T): string => t(fmtWeekday(istDay(at)), DAYS_HI[istWeekday(at)]!)
/** The short name of a weekday, for the foot of a calendar leaf. */
export const weekday = (day: string, t: T): string => {
  const en = fmtDate(day, { weekday: true, year: false }).slice(0, 3)
  return t(en, WEEK_HI[en] ?? en)
}
