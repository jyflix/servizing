import { HANDOVER_STAGES } from '@shared/catalog'
import { plural } from '@shared/money'
import { fmtDate } from '@shared/time'
import type { Out } from '@/lib/api'

export type Handover = Out['org']['handovers']['items'][number]
export type StageId = (typeof HANDOVER_STAGES)[number]['id']

/** The four stages as the office talks about them, in the order a flat goes through them. */
export const stages: { id: StageId; title: string; about: string; none: string }[] = [
  { id: 'prepare', title: 'Getting ready', about: 'More than 15 days to go', none: 'Nobody is this far out.' },
  { id: 'ready', title: 'Last 15 days', about: 'Flat, app and parking', none: 'No keys due in the next 15 days.' },
  { id: 'day', title: 'Keys today', about: 'Be there with the kit', none: 'No keys to give today.' },
  { id: 'settle', title: 'First 30 days', about: 'Living there, and still ours to help', none: 'Nobody has just moved in.' },
]
export const stageTitle = (id: Handover['stage']): string => (id === 'done' ? 'Finished' : stages.find((s) => s.id === id)!.title)

/** The day, counted from possession, by which each stage has to be finished: when the next one starts, and thirty days for the last. */
const lateFrom = Object.fromEntries(HANDOVER_STAGES.map((s, i) => [s.id, HANDOVER_STAGES[i + 1]?.dayFrom ?? 31])) as Record<StageId, number>
type StepNow = Handover['steps'][number]
/** Whole days a step has been overdue, or null when it is not. */
export const lateBy = (h: Pick<Handover, 'daysLeft'>, step: StepNow): number | null => (step.late ? Math.max(0, -h.daysLeft - lateFrom[step.stage]) : null)
/** How long the family has been waiting on us: the oldest step that should have been done. */
export function stuckFor(h: Handover): number | null {
  const all = h.steps.map((s) => lateBy(h, s)).filter((n): n is number => n !== null)
  return all.length ? Math.max(...all) : null
}
export const lateWords = (days: number): string => (days === 0 ? 'late since today' : `${plural(days, 'day')} late`)

/** `Keys 12 Jan, in 12 days`. The year is left out of dates everyone can place without it. */
export function keysWords(h: Pick<Handover, 'possessionOn' | 'daysLeft'>, short = false): string {
  const day = fmtDate(h.possessionOn, { year: Math.abs(h.daysLeft) > 200 })
  const near = { [0]: 'today', [1]: 'tomorrow', [-1]: 'yesterday' }[h.daysLeft]
  const when = near ?? (h.daysLeft > 0 ? `${day}, in ${h.daysLeft} days` : `${day}, ${-h.daysLeft} days ago`)
  return short && !near ? when : `Keys ${when}`
}

/** The same in a narrow column: `15 Dec, day 17` once the family has had the keys for a while. */
export const keysBrief = (h: Pick<Handover, 'possessionOn' | 'daysLeft'>): string =>
  h.daysLeft < -1 ? `${fmtDate(h.possessionOn, { year: h.daysLeft < -200 })}, day ${-h.daysLeft}` : keysWords(h, true)

/** Longest stuck first, then whoever gets the keys soonest. */
export const byUrgency = (a: Handover, b: Handover): number => (stuckFor(b) ?? -1) - (stuckFor(a) ?? -1) || a.daysLeft - b.daysLeft || a.unit.localeCompare(b.unit)
