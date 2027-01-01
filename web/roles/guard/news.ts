import { MINUTE } from '@shared/time'
import type { VisitStatus } from '@shared/visits'
import type { Out } from '@/lib/api'

type Waiting = Out['gate']['board']['waiting'][number]

/** How long an answer is news. Then a refusal leaves the list, and no answer fills the screen of a phone that has just woken up. */
export const NEWS_MS = 10 * MINUTE
const ASKED: readonly VisitStatus[] = ['waiting', 'no_reply']
const ANSWERED: readonly VisitStatus[] = ['approved', 'denied', 'leave_at_gate']

/** One answer. The same visit can get another one: until the visitor is through, the flat can still say no. */
export const answer = (v: Pick<Waiting, 'id' | 'status'>) => `${v.id} ${v.status}`
/** A yes that was read on this phone. Somebody has been told to go in, so what the flat says after that is news however late it comes. */
export const saidYes = (id: string) => answer({ id, status: 'approved' })

const old = (v: Pick<Waiting, 'decidedAt'>, now: Date) => v.decidedAt !== null && now.getTime() - v.decidedAt.getTime() > NEWS_MS
/** The flat is still asked, or has said yes a moment ago and can take it back. */
export const isOpen = (v: Pick<Waiting, 'status' | 'decidedAt'>, now: Date) => ASKED.includes(v.status) || (v.status === 'approved' && v.decidedAt !== null && !old(v, now))

/** What the guard at this phone last knew of a visit. The page may have been loaded again since. What was read here before that is remembered all the same. */
export const knewOf = (v: Pick<Waiting, 'id'>, had: VisitStatus | undefined, read: (key: string) => boolean) => had ?? (read(saidYes(v.id)) ? 'approved' : undefined)

/** Whether what a flat has said is news to the guard at this phone. `had` is how the visit stood on the last board, `read` says what was read here before. */
export function isNews(v: Pick<Waiting, 'id' | 'status' | 'decidedAt' | 'decidedVia'>, { had, read, now }: { had: VisitStatus | undefined; read: (key: string) => boolean; now: Date }): boolean {
  const was = knewOf(v, had, read)
  if (!ANSWERED.includes(v.status) || !v.decidedAt || was === v.status) return false
  // What a flat says on the phone is typed in by a guard, and no news here. Unless it takes back a yes: then it is for everybody who did not type it.
  if (v.decidedVia === 'call' ? was !== 'approved' || v.status !== 'denied' || read(answer(v)) : v.decidedVia !== 'app') return false
  if (!had && (read(v.id) || read(answer(v)))) return false
  // Any change is news, also from yes to no, and however late the line brings it. On a bad line the answer can be here before this phone has
  // seen the question, and after the page was loaded again it is the first thing it sees: that is news for a while, until it has been read.
  return Boolean(was) || !old(v, now)
}

/** A refusal leaves the list after a while. Not where somebody was told here to go in: that has to be put right first. */
export const inList = (v: Pick<Waiting, 'id' | 'status' | 'decidedAt'>, { read, now }: { read: (key: string) => boolean; now: Date }): boolean => !read(v.id) && !(v.status === 'denied' && old(v, now) && !read(saidYes(v.id)))
