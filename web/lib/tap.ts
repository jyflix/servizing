import { TRPCClientError, type TRPCLink } from '@trpc/client'
import { observable } from '@trpc/server/observable'
import type { AppRouter } from '@server/router'
import { secretToken } from '@shared/ids'

/** Changes this page has asked for and not heard back about. `lostAt` is when it gave up waiting. */
const open = new Map<string, { tap: string; lostAt?: number }>()

/** After this long the same words are meant anew: whoever rings B-904 for a delivery now has another one at the gate. */
const SAME = 3 * 60_000
/** Two equal sums from one flat within minutes are one payment on a bad line, whatever else has been done in between. */
const MONEY = ['billing', 'expenses']
/**
 * Done twice they are still done once, and an old answer could be wrong by now: somebody else at home may have said no since. Above all
 * nobody's second call for help may be taken for the first.
 */
const HARMLESS = ['care.raiseSos', 'gate.decide', 'gate.seen', 'me.markRead', 'community.readNotice']

export const newTap = (): string => secretToken(24)

const area = (what: string) => what.slice(0, what.indexOf('.'))
const ids = (what: string): string[] => what.match(/"[a-z]{2,5}_\w+"/g) ?? []
/** Whether something that has been done since tells whoever did it what became of an earlier tap: signed out at the gate, a helper can be signed in again. */
const settles = (done: string, lost: string): boolean => area(done) === area(lost) && (!MONEY.includes(area(done)) || ids(done).some((id) => ids(lost).includes(id)))

/** The number for a change: a new one, or the one it had when its answer got lost. */
export function tapFor(what: string, now = Date.now()): string {
  if (HARMLESS.includes(what.slice(0, what.indexOf(' ')))) return newTap()
  const known = open.get(what)
  if (known && (known.lostAt === undefined || now - known.lostAt < SAME)) return known.tap
  const tap = newTap()
  open.set(what, { tap })
  return tap
}
/** What came of it: an answer, whatever it said, or none. */
export function tapEnded(what: string, tap: string, came: 'done' | 'refused' | 'lost', now = Date.now()): void {
  // Of two that were on their way under one number, one can give up long after the other has been answered.
  if (open.get(what)?.tap !== tap) return
  if (came === 'lost') return void open.set(what, { tap, lostAt: now })
  open.delete(what)
  if (came === 'done') for (const [other, o] of open) if (o.lostAt !== undefined && settles(what, other)) open.delete(other)
}

/**
 * One tap, one change, also when the line drops in between. A phone that gets no answer cannot know whether the server has done what it
 * was asked. So every change goes out with a number of its own, and when somebody taps again after an answer that never came, the same
 * number goes along: the server then gives the first answer again instead of doing it twice (`server/core/once.ts`). Whoever keeps
 * something back to send it later brings the number along: `mutate(input, { context: { tap } })`.
 */
export const oneTap: TRPCLink<AppRouter> =
  () =>
  ({ op, next }) => {
    if (op.type !== 'mutation') return next(op)
    const what = `${op.path} ${JSON.stringify(op.input) ?? ''}`
    const own = op.context.tap as string | undefined
    const tap = own ?? tapFor(what)
    return observable((out) =>
      next({ ...op, context: { ...op.context, tap } }).subscribe({
        next: (value) => {
          if (!own) tapEnded(what, tap, 'done')
          out.next(value)
        },
        error: (e) => {
          // Without words from the server it was never reached, or its answer was not.
          if (!own) tapEnded(what, tap, e instanceof TRPCClientError && e.data ? 'refused' : 'lost')
          out.error(e)
        },
        complete: () => out.complete(),
      }),
    )
  }
