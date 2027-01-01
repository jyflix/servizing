import type { Ringing } from './ringing'

type Visit = Pick<Ringing, 'id' | 'status' | 'rings' | 'ringUntil' | 'askedAt'>

/** One ring. When the guard rings again it is another one, also for whoever has put the first away. */
export const callOf = (v: Pick<Visit, 'id' | 'rings'>): string => `${v.id} ${v.rings}`
/** The bell is going for them at this moment. */
export const isRinging = (v: Pick<Visit, 'status' | 'ringUntil'>, now: number): boolean => v.status === 'waiting' && v.ringUntil !== null && v.ringUntil.getTime() > now

interface Bell {
  now: number
  /** Rings that somebody has put away with "Not now". */
  away: ReadonlySet<string>
  /** Rings that went while this page was open. One that was over before is a line in a list, and no reason to take the screen. */
  met: ReadonlySet<string>
  /** The visit that somebody has opened themselves, and the one that has the screen now. */
  wanted: string | null
  shown: string | null
  /** The page of the SOS button is open. Over that nothing comes up that was not asked for. */
  held: boolean
  /** Answered here, and the answer is on a slow line. Nothing more can be done for them, so everybody else comes first. */
  sent: { has: (id: string) => boolean }
}

/**
 * Whose question has the screen, and how many come after it. Whoever rings now is first: they have just arrived, and nobody at home knows
 * of them. One whose ring has stopped can still be answered, but on a phone that nobody has picked up it must not stand in their way.
 */
export function whoseTurn<V extends Visit>(list: readonly V[], { now, away, met, wanted, shown, held, sent }: Bell): { first: V | null; after: number } {
  const turns = list.filter((v) => v.id === wanted || (!held && !away.has(callOf(v)) && (isRinging(v, now) || met.has(callOf(v)))))
  const place = (v: V) => (sent.has(v.id) ? 6 : isRinging(v, now) ? 0 : 3) + (v.id === wanted ? 0 : v.id === shown ? 1 : 2)
  // Of those who ring, the one who has waited longest. Of the others, the one who came last: they are the likeliest to be there still.
  const since = (v: V) => (v.askedAt?.getTime() ?? 0) * (isRinging(v, now) ? 1 : -1)
  const [first = null, ...rest] = turns.sort((a, b) => place(a) - place(b) || since(a) - since(b))
  return { first, after: rest.filter((v) => !sent.has(v.id)).length }
}
