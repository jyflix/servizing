import { useEffect } from 'react'
import type { DayStatus } from '@shared/duty'
import { plural } from '@shared/money'
import { useAct, useApi, type Out } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { useHeld } from './useHeld'

export type DayView = Extract<Out['team']['attendance'], { view: 'day' }>
export type MonthView = Extract<Out['team']['attendance'], { view: 'month' }>
export type DayRow = DayView['people'][number]

/**
 * Marks made with one tap, each held for a moment before it is sent: a person who is marked absent is told, and loses their open
 * jobs to somebody else, and neither can be undone afterwards.
 */
export function useMarks(day: string, rows: DayRow[]) {
  const api = useApi()
  const { t } = useWords()
  const send = useAct(api.team.markFor.mutationOptions(), {
    touch: ['team', 'tickets'],
    feel: 'none',
    done: (r) => (r.jobsReturned ? t(`${plural(r.jobsReturned, 'job')} went back to be assigned.`, `${r.jobsReturned} काम किसी और को देने के लिए वापस गए।`) : null),
  })
  const { held, hold, undo, drop } = useHeld<DayStatus>(day, (userId, status) => send.run({ userId, day, status }))
  // Once the book says the same, there is nothing left to hold.
  useEffect(() => {
    for (const r of rows) if (held[r.userId]?.sent && r.marked && r.status === held[r.userId]!.value) drop(r.userId)
  }, [rows, held, drop])
  return { held, mark: hold, undo }
}
export type Marks = ReturnType<typeof useMarks>
