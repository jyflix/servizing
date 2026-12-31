import { addDays, daysBetween, istDay } from '@shared/time'
import type { Plan, Work } from './words'

/**
 * `late` was done, but after its day. `missed` is a round that nobody did before the next one was due. `overdue` is still waiting.
 * `ahead` is only expected: the work for it is put up a week before.
 */
type MarkKind = 'done' | 'late' | 'skipped' | 'missed' | 'overdue' | 'today' | 'due' | 'ahead'
export interface Mark {
  kind: MarkKind
  /** The day it was due. */
  day: string
  /** For something late: the day it was done, or today while it is not. */
  to: string
  wrong: boolean
  work: Work | null
}
export interface PlanLine {
  key: string
  plan: Plan | null
  title: string
  asset: string | null
  kind: Work['kind']
  place: string | null
  marks: Mark[]
  /** Days that the oldest open one is late. */
  overdue: number
  dueToday: boolean
  missed: number
  next: string | null
  /** The one that came back because it could not be done, and waits for an answer. */
  returned: Work | null
}

const mark = (kind: MarkKind, day: string, work: Work | null = null, to = day): Mark => ({ kind, day, to, wrong: Boolean(work?.problems.length), work })

function marksOf(orders: readonly Work[], plan: Plan | null, today: string, until: string): Mark[] {
  const list = [...orders].sort((a, b) => a.dueOn.localeCompare(b.dueOn))
  const marks = list.map((w): Mark => {
    if (w.status === 'skipped') return mark('skipped', w.dueOn, w)
    if (w.status === 'done') {
      const day = istDay(w.doneAt!)
      return day > w.dueOn ? mark('late', w.dueOn, w, day) : mark('done', w.dueOn, w)
    }
    return w.dueOn < today ? mark('overdue', w.dueOn, w, today) : mark(w.dueOn === today ? 'today' : 'due', w.dueOn, w)
  })
  if (!plan) return marks
  const every = plan.everyDays
  // A round that was passed over leaves no record of its own, only a gap of exactly two or more rounds between its neighbours.
  const days = [...new Set([...list.map((w) => w.dueOn), ...(plan.active ? [plan.nextOn] : [])])].sort()
  days.forEach((day, i) => {
    const before = days[i - 1]
    if (!before) return
    const gap = daysBetween(before, day)
    if (gap <= every || gap % every) return
    for (let d = addDays(before, every); d < day && d < today; d = addDays(d, every)) marks.push(mark('missed', d))
  })
  if (plan.active) {
    const taken = new Set(list.map((w) => w.dueOn))
    for (let d = plan.nextOn; d <= until; d = addDays(d, every)) if (d > today && !taken.has(d)) marks.push(mark('ahead', d))
  }
  return marks.sort((a, b) => a.day.localeCompare(b.day))
}

/**
 * One line for every plan, with everything that happened under it. What somebody could not do is at the top, because it waits for an
 * answer, then what has waited longest, then what is due today, and the rest in the order they come up, so a neglected machine cannot
 * hide in the middle.
 */
export function linesOf(plans: readonly Plan[], work: readonly Work[], today: string, until: string): PlanLine[] {
  const of = new Map<string, Work[]>()
  for (const w of work) {
    const key = w.planId ?? `${w.assetId ?? ''}/${w.title}`
    of.set(key, [...(of.get(key) ?? []), w])
  }
  const make = (key: string, plan: Plan | null, orders: Work[]): PlanLine => {
    const about = plan ?? orders[0]!
    const marks = marksOf(orders, plan, today, until)
    const waiting = marks.filter((m) => m.kind === 'overdue')
    return {
      key, plan, title: about.title, asset: about.asset, kind: about.kind, place: about.place, marks,
      overdue: Math.max(0, ...waiting.map((m) => daysBetween(m.day, today))),
      dueToday: marks.some((m) => m.kind === 'today'),
      missed: marks.filter((m) => m.kind === 'missed').length,
      next: marks.find((m) => m.day > today && (m.kind === 'due' || m.kind === 'ahead'))?.day ?? (plan?.active ? plan.nextOn : null),
      returned: orders.find((w) => w.back && w.status === 'due') ?? null,
    }
  }
  const known = new Set(plans.map((p) => p.id))
  return [...plans.filter((p) => p.active || of.has(p.id)).map((p) => make(p.id, p, of.get(p.id) ?? [])), ...[...of].filter(([key]) => !known.has(key)).map(([key, orders]) => make(key, null, orders))].sort(
    (a, b) => Number(Boolean(b.returned)) - Number(Boolean(a.returned)) || b.overdue - a.overdue || Number(b.dueToday) - Number(a.dueToday) || Number(Boolean(b.plan?.active)) - Number(Boolean(a.plan?.active)) || (a.next ?? '9').localeCompare(b.next ?? '9') || (a.asset ?? a.title).localeCompare(b.asset ?? b.title, 'en', { numeric: true }),
  )
}

/** What is worth drawing between two days. A round passed over while the one before it was late is already told by that one's stretch. */
export const drawnOf = (marks: readonly Mark[], from: string, until: string): Mark[] =>
  marks.filter((m) => m.to >= from && m.day <= until && !(m.kind === 'missed' && marks.some((x) => x.kind === 'late' && x.day < m.day && m.day <= x.to)))

/** How many of the checks whose day has come were done on that day. */
export function keptOf(lines: readonly PlanLine[], from: string, today: string): { kept: number; of: number } {
  const due = lines.flatMap((l) => l.marks).filter((m) => m.day >= from && m.day < today && m.kind !== 'skipped' && m.kind !== 'ahead')
  return { kept: due.filter((m) => m.kind === 'done').length, of: due.length }
}
