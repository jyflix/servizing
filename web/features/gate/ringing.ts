import { createContext, use } from 'react'
import type { Out } from '@/lib/api'

export type Ringing = Out['gate']['ringing'][number]
interface Bell {
  list: Ringing[]
  /** It is known what rings, and what does not. */
  ready: boolean
  /** Brings one up that somebody wants to see now. */
  open: (id: string) => void
}
/** Apart from the screen that rings: the page of the SOS button exists in every role, and only has to know that somebody is at the gate. */
export const RingContext = createContext<Bell>({ list: [], ready: false, open: () => {} })
/** Requests waiting for this flat, and a way to bring one back up after "Not now". */
export const useRinging = (): Bell => use(RingContext)
