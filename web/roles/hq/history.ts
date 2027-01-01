import { Key, type Icon } from '@phosphor-icons/react'
import { plural } from '@shared/money'
import { can } from '@shared/roles'
import { istDay } from '@shared/time'
import { pageOf as pageInside, partOf, parts } from '@/features/society/history'
import type { Out } from '@/lib/api'

export type Entry = Out['org']['audit']['items'][number]

/** The same picture as in the society's own history. Handovers are head office's work and have one of their own. */
export const iconOf = (e: Entry): Icon => (e.entity === 'handover' ? Key : parts[partOf(e.action)].icon)

/** Things that happen by the dozen. Three or more by one person on one day are told in one line. */
const often: Partial<Record<string, (n: number, who: string) => string>> = {
  // Children who go out alone are among them, so nobody is a visitor here, and nobody came in.
  'gate.call': (n, who) => `${who} phoned ${plural(n, 'flat')} from the gate`,
  'gate.override': (n, who) => `${who} let ${plural(n, 'person', 'people')} through without an answer from the flat`,
  'payment.confirm': (n, who) => `${who} confirmed ${plural(n, 'payment')}`,
  'payment.record': (n, who) => `${who} took ${plural(n, 'payment')} at the desk`,
  'handover.step': (n, who) => `${who} ticked ${plural(n, 'handover step')}`,
  'attendance.mark': (n, who) => `${who} marked attendance for ${plural(n, 'person', 'people')}`,
}

export interface Told {
  key: string
  text: string
  entry: Entry
  /** The entries behind a line that stands for several. */
  behind: Entry[]
}
export interface Day {
  day: string
  lines: Told[]
}

/** The trail as it is read: by day, with the routine folded together so that a decision is not lost among fifty telephone calls. */
export function tell(items: readonly Entry[], folded: boolean): Day[] {
  const days: Day[] = []
  const heaps = new Map<string, Told>()
  for (const e of items) {
    const day = istDay(e.at)
    if (days[days.length - 1]?.day !== day) days.push({ day, lines: [] })
    const say = often[e.action]
    const key = `${day}|${e.action}|${e.who}|${e.societyId}`
    const heap = say && folded ? heaps.get(key) : undefined
    if (heap) {
      heap.behind.push(e)
      continue
    }
    const line: Told = { key: e.id, text: e.summary, entry: e, behind: [e] }
    if (say) heaps.set(key, line)
    days[days.length - 1]!.lines.push(line)
  }
  // Two of a kind are still told separately. The second goes back to the hour it happened.
  for (const d of days) {
    d.lines = d.lines.flatMap((l) => {
      if (l.behind.length === 1) return [l]
      if (l.behind.length === 2) return l.behind.map((e) => ({ key: e.id, text: e.summary, entry: e, behind: [e] }))
      return [{ ...l, key: `heap-${l.key}`, text: often[l.entry.action]!(l.behind.length, l.entry.who) }]
    })
    d.lines.sort((a, b) => b.entry.at.getTime() - a.entry.at.getTime())
  }
  return days
}

/** The page where the thing itself can be seen, where there is one: head office's own, or the one inside its society. */
export function pageOf(e: Entry): string | null {
  if (e.entity === 'handover' && e.entityId) return `/hq/handovers?id=${e.entityId}`
  if (e.action === 'admin.invite') return '/hq/people'
  if (!e.societyId) return e.action === 'notice.broadcast' ? '/hq/broadcast' : null
  const inside = `/hq/society/${e.societyId}`
  if (e.action === 'society.create' || e.action === 'society.live' || e.action === 'society.update') return inside
  const page = pageInside(e, (p) => can('hq', p))
  return page && inside + page
}
