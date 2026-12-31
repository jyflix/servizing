import { useQuery } from '@tanstack/react-query'
import { categoryOf } from '@shared/catalog'
import type { SocietySettings } from '@shared/settings'
import { deadlines } from '@shared/sla'
import { addDays, atTime, fmtClock, istDay, istMinutes, minutesOf } from '@shared/time'
import type { Priority } from '@shared/tickets'
import { useMe } from '@/app/me'
import { useApi } from '@/lib/api'
import { crewWords, inWords } from './words'

/**
 * The society's own promises, where the app lets this person read them. Only an admin's app does today, so for everyone else the
 * words shown before sending are the usual ones. The slip that prints afterwards always carries what the server decided.
 */
export function useRules(): SocietySettings | undefined {
  const api = useApi()
  const me = useMe()
  return useQuery(api.society.settings.queryOptions(undefined, { enabled: me.can('society.settings'), staleTime: 10 * 60_000 })).data?.settings
}

export interface Slot {
  from: Date
  to: Date
}
export interface Promise_ {
  crew: { en: string; hi: string }
  respondBy: Date
  by: Date
}
/** Who comes and by when, worked out exactly as the server will. */
export function promiseFor(category: string, priority: Priority, at: Date, rules?: SocietySettings, slot?: Slot | null): Promise_ {
  const due = deadlines(at, category, priority, rules)
  const by = slot && priority !== 'emergency' && slot.to > due.resolveBy ? slot.to : due.resolveBy
  return { crew: crewWords[categoryOf(category).skill], respondBy: due.respondBy, by }
}

interface Words {
  t: (en: string, hi: string) => string
  day: (at: Date | number | string) => string
  time: (at: Date | number) => string
}
/** The promise as one person would say it to another. A chosen time is something we aim for; the last moment is what we promise. */
export function sayPromise(p: Promise_, slot: Slot | null, w: Words): string {
  const by = inWords(p.by, w)
  if (!slot) return w.t(`${p.crew.en} will fix it by ${by}.`, `${p.crew.hi} ${by} तक ठीक करेंगे।`)
  const span = `${inWords(slot.from, w)} ${w.t('to', 'से')} ${w.time(slot.to)}`
  return w.t(`${p.crew.en} will aim to come ${span}, and fix it by ${by} at the latest.`, `${p.crew.hi} ${span} के बीच आने की कोशिश करेंगे, और ${by} तक ठीक कर देंगे।`)
}

/** Two- to four-hour windows inside the crew's working day. */
export const WINDOWS = [
  { id: 'morning', from: '09:00', to: '12:00', en: 'Morning', hi: 'सुबह' },
  { id: 'noon', from: '12:00', to: '16:00', en: 'Afternoon', hi: 'दोपहर' },
  { id: 'evening', from: '16:00', to: '20:00', en: 'Evening', hi: 'शाम' },
] as const
export type WindowId = (typeof WINDOWS)[number]['id']
export const windowHours = (w: (typeof WINDOWS)[number]): string => `${fmtClock(minutesOf(w.from)).replace(':00', '')} to ${fmtClock(minutesOf(w.to)).replace(':00', '')}`

/** The next days somebody could come. Today drops off once the last window has under an hour left. */
export function visitDays(now: number, n = 7): string[] {
  const today = istDay(now)
  const first = istMinutes(now) < minutesOf('19:00') ? 0 : 1
  return Array.from({ length: n }, (_, i) => addDays(today, first + i))
}
export const windowOpen = (day: string, w: (typeof WINDOWS)[number], now: number): boolean => atTime(day, w.to).getTime() - now > 60 * 60_000
export function slotOf(day: string, id: WindowId, now: number): Slot {
  const w = WINDOWS.find((x) => x.id === id)!
  const from = atTime(day, w.from)
  return { from: from.getTime() < now ? new Date(now) : from, to: atTime(day, w.to) }
}
