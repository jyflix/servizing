import type { Detail, Work } from './words'

type Fault = Detail['tickets']['items'][number]
export type Happening =
  | { kind: 'check'; at: number; id: string; work: Work }
  /** Checks in a row that all passed. One line is enough for them. */
  | { kind: 'fine'; at: number; id: string; list: Work[] }
  | { kind: 'fault'; at: number; id: string; fault: Fault }

/** From this many clean checks in a row they are folded into one line, so that what went wrong stands out between them. */
const FOLD = 3

/** Everything that was done to a machine and everything that broke, newest first, as one story. */
export function storyOf(work: readonly Work[], faults: readonly Fault[]): Happening[] {
  const all: Happening[] = [
    ...work.filter((w) => w.doneAt).map((w): Happening => ({ kind: 'check', at: w.doneAt!.getTime(), id: w.id, work: w })),
    ...faults.map((f): Happening => ({ kind: 'fault', at: f.createdAt.getTime(), id: f.id, fault: f })),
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
