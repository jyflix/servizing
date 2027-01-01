import type { ReactNode } from 'react'
import { count, plural, rupees } from '@shared/money'
import { DAY, fmtAgo, fmtDuration } from '@shared/time'
import type { Out } from '@/lib/api'
import { Plate } from '@/ui/Plate'

type Overview = Out['society']['overview']
export interface Need {
  id: string
  /** Heaviest first. 80 and more is wrong already, 50 and more will be soon. */
  weight: number
  /** Set large in front of the sentence, and the first word of it. */
  figure: number
  text: ReactNode
  sub?: ReactNode
  to: string
}
export interface Details {
  asked?: Out['people']['requests']['items']
  missing?: string[]
  claims?: { amountPaise: number; oldest: Date | undefined }
}

const is = (n: number) => (n === 1 ? 'is' : 'are')
const has = (n: number) => (n === 1 ? 'has' : 'have')
/** `Mohan Gurjar`, `Mohan Gurjar and Lakhan Chauhan`, `Mohan Gurjar, Lakhan Chauhan and 3 more` */
const names = (list: string[]) => (list.length > 3 ? `${list.slice(0, 2).join(', ')} and ${list.length - 2} more` : list.join(', ').replace(/, ([^,]*)$/, ' and $1'))
const days = (ms: number) => (ms >= DAY ? plural(Math.floor(ms / DAY), 'day') : fmtDuration(ms))

/** What an admin acts on today, heaviest first. Everything else is on the pages behind it. */
export function needsOf(o: Overview, base: string, d: Details): Need[] {
  const { complaints: c, staff, upkeep, licences, requests, decide, money } = o
  const list: (Need | false)[] = []

  list.push(c.emergencies > 0 && { id: 'emergency', weight: 100, figure: c.emergencies, text: `${c.emergencies === 1 ? 'emergency' : 'emergencies'} ${is(c.emergencies)} open`, sub: 'Somebody has to be there within ten minutes', to: `${base}/complaints` })

  const rise = c.late - c.lateLastWeek
  const since = !rise ? 'The same as a week ago' : rise > 0 ? `${count(rise)} more than a week ago` : `${count(-rise)} fewer than a week ago`
  const today = c.dueToday ? `${plural(c.dueToday, c.late ? 'other' : 'complaint')} ${is(c.dueToday)} due by tonight` : ''
  list.push(c.late > 0 && { id: 'late', weight: 84 + Math.min(10, c.late), figure: c.late, text: `${c.late === 1 ? 'complaint is past its' : 'complaints are past their'} deadline`, sub: [since, today].filter(Boolean).join('. '), to: `${base}/complaints?lateOnly=1` })
  list.push(!c.late && c.dueToday > 0 && { id: 'today', weight: 38, figure: c.dueToday, text: `${c.dueToday === 1 ? 'complaint has' : 'complaints have'} to be fixed by tonight`, sub: 'None is late yet', to: `${base}/complaints` })
  list.push(c.unassigned > 0 && { id: 'unassigned', weight: 72, figure: c.unassigned, text: `new ${c.unassigned === 1 ? 'complaint has' : 'complaints have'} nobody on ${c.unassigned === 1 ? 'it' : 'them'}`, to: `${base}/complaints?status=new` })

  const [first] = d.asked ?? []
  list.push(requests > 0 && { id: 'requests', weight: 66, figure: requests, text: `${requests === 1 ? 'person is' : 'people are'} waiting to join`, sub: first && <>{first.name} asked {days(first.waitingMs)} ago, for <Plate label={first.unit} size="s" className="relative -top-px align-middle" /></>, to: `${base}/requests` })
  list.push(Boolean(money?.toCheck) && { id: 'payments', weight: 62, figure: money!.toCheck, text: `${money!.toCheck === 1 ? 'payment' : 'payments'} to check`, sub: d.claims && `${rupees(d.claims.amountPaise)}${money!.toCheck > 1 ? ' in all' : ''}${d.claims.oldest ? `, ${money!.toCheck > 1 ? 'the oldest reported' : 'reported'} ${fmtAgo(d.claims.oldest).replace(/^T/, 't').replace(/^Y/, 'y')}` : ''}`, to: `${base}/payments` })

  const { spending, leave, bookings } = decide
  list.push(spending.count > 0 && { id: 'spending', weight: 60, figure: spending.count, text: `${spending.count === 1 ? 'bill' : 'bills'} to approve`, sub: `${rupees(spending.paise)}${spending.count > 1 ? ' in all' : ''}`, to: `${base}/expenses?tab=pending` })
  list.push(leave > 0 && { id: 'leave', weight: 57, figure: leave, text: `${leave === 1 ? 'request' : 'requests'} for leave to answer`, to: `${base}/leaves` })
  list.push(bookings > 0 && { id: 'bookings', weight: 52, figure: bookings, text: `${bookings === 1 ? 'booking' : 'bookings'} to answer`, to: `${base}/bookings` })

  const away = staff.expected - staff.present
  list.push(away > 0 && { id: 'staff', weight: 58 + Math.min(10, away * 2), figure: away, text: `of ${count(staff.expected)} staff ${has(away)} not come in`, sub: d.missing?.length ? names(d.missing) : undefined, to: `${base}/attendance` })

  const [next, ...rest] = licences
  if (next) {
    const gone = next.daysLeft < 0
    const n = Math.abs(next.daysLeft)
    const [then] = rest
    list.push({
      id: 'licence', weight: gone ? 90 : next.daysLeft <= 7 ? 70 : next.daysLeft <= 30 ? 54 : 30, figure: n,
      text: gone ? `${n === 1 ? 'day' : 'days'} since the ${lower(next.title)} ran out` : next.daysLeft === 0 ? `days left. The ${lower(next.title)} ends today` : `${n === 1 ? 'day' : 'days'} until the ${lower(next.title)} ends`,
      sub: !then ? undefined : rest.length > 1 ? `${rest.length} more ${gone ? 'end' : 'follow'} within sixty days` : then.daysLeft < 0 ? `The ${lower(then.title)} has run out too` : `Then the ${lower(then.title)}, in ${plural(then.daysLeft, 'day')}`,
      to: `${base}/licences?id=${next.id}`,
    })
  }
  list.push(upkeep.overdue > 0 && { id: 'upkeep', weight: 50, figure: upkeep.overdue, text: `${upkeep.overdue === 1 ? 'upkeep check is' : 'upkeep checks are'} overdue`, sub: upkeep.today ? `${count(upkeep.today)} more ${is(upkeep.today)} due today` : undefined, to: `${base}/upkeep` })
  list.push(!upkeep.overdue && upkeep.today > 0 && { id: 'upkeep', weight: 28, figure: upkeep.today, text: `${upkeep.today === 1 ? 'upkeep check is' : 'upkeep checks are'} due today`, to: `${base}/upkeep` })
  return list.filter((n): n is Need => Boolean(n)).sort((a, b) => b.weight - a.weight)
}
/** `Fire safety certificate` in the middle of a sentence. Names in capitals, such as `STP consent`, stay as they are. */
const lower = (s: string) => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s)
