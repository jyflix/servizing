import { useMemo, useState } from 'react'
import { noStrokes, sameDraft, type Draft } from './roster'

interface History {
  past: Draft[]
  now: Draft
  future: Draft[]
  /** Where the running stroke began, while a finger or the mouse is down. */
  from: Draft | null
}
const DEEP = 60
const clean: History = { past: [], now: noStrokes, future: [], from: null }
const step = (x: History, start: Draft, now: Draft): History => ({ past: [...x.past, start].slice(-DEEP), now, future: [], from: null })

/** The painted cells with undo and redo. One drag across the week is one step, however many cells it touched. */
export function useRosterDraft() {
  const [h, setH] = useState(clean)
  return useMemo(
    () => ({
      draft: h.now,
      canUndo: h.past.length > 0,
      canRedo: h.future.length > 0,
      change: (next: (now: Draft) => Draft) =>
        setH((x) => {
          const now = next(x.now)
          if (sameDraft(now, x.now)) return x
          return x.from ? { ...x, now } : step(x, x.now, now)
        }),
      begin: () => setH((x) => ({ ...x, from: x.now })),
      finish: () => setH((x) => (!x.from || sameDraft(x.from, x.now) ? { ...x, from: null } : step(x, x.from, x.now))),
      undo: () => setH((x) => (x.past.length ? { past: x.past.slice(0, -1), now: x.past.at(-1)!, future: [x.now, ...x.future], from: null } : x)),
      redo: () => setH((x) => (x.future.length ? { past: [...x.past, x.now], now: x.future[0]!, future: x.future.slice(1), from: null } : x)),
      clear: () => setH(clean),
    }),
    [h],
  )
}
export type RosterDraft = ReturnType<typeof useRosterDraft>
