import type { Detail, Work } from './words'

type Fault = Detail['tickets']['items'][number]
export type Happening =
  | { kind: 'check'; at: number; id: string; work: Work; /** The complaint this check raised. */ raised?: Fault }
  /** Checks in a row that all passed. One line is enough for them. */
  | { kind: 'fine'; at: number; id: string; list: Work[] }
  | { kind: 'fault'; at: number; id: string; fault: Fault }

/** A complaint raised by a check comes within the same breath. */
const SAME = 60_000
/** `Water pump 2, Delivery pressure: 1.4 bar` on the page of that pump is `Delivery pressure: 1.4 bar`. */
export const faultOf = (title: string, about: string): string => (title.toLowerCase().startsWith(`${about.toLowerCase()}, `) || title.toLowerCase().startsWith(`${about.toLowerCase()}: `) ? title.slice(about.length + 2) : title)

/** From this many clean checks in a row they are folded into one line, so that what went wrong stands out between them. */
const FOLD = 3

/** Everything that was done to a machine and everything that broke, newest first, as one story. */
export function storyOf(work: readonly Work[], faults: readonly Fault[]): Happening[] {
  const told = new Map<string, Fault>()
  for (const w of work) {
    const f = w.problems.length ? faults.find((x) => Math.abs(x.createdAt.getTime() - w.doneAt!.getTime()) < SAME) : undefined
    if (f) told.set(w.id, f)
  }
  const raised = new Set([...told.values()].map((f) => f.id))
  const all: Happening[] = [
    ...work.filter((w) => w.doneAt).map((w): Happening => ({ kind: 'check', at: w.doneAt!.getTime(), id: w.id, work: w, raised: told.get(w.id) })),
    ...faults.filter((f) => !raised.has(f.id)).map((f): Happening => ({ kind: 'fault', at: f.createdAt.getTime(), id: f.id, fault: f })),
  ].sort((a, b) => b.at - a.at)
  const out: Happening[] = []
  let run: Work[] = []
  const flush = () => {
    if (run.length >= FOLD) out.push({ kind: 'fine', at: run[0]!.doneAt!.getTime(), id: `run-${run[0]!.id}`, list: run })
    else out.push(...run.map((w): Happening => ({ kind: 'check', at: w.doneAt!.getTime(), id: w.id, work: w })))
    run = []
  }
  for (const h of all) {
    if (h.kind === 'check' && h.work.status === 'done' && !h.work.problems.length && !h.work.note && !h.work.photoId) {
      if (run.length && run[0]!.planId !== h.work.planId) flush()
      run.push(h.work)
    } else {
      flush()
      out.push(h)
    }
  }
  flush()
  return out
}
