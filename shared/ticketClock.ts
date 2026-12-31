import { resolveClock, type Clock, type TicketStatus } from './tickets'

interface OnTheClock {
  status: TicketStatus
  /** When it was raised, or last reopened. */
  clockFrom: Date
  resolveBy: Date
  heldAt: Date | null
  heldMs: number
  resolvedAt: Date | null
}

/**
 * The clock for a complaint as the API returns it. Reopening makes a fresh promise, so time is counted from there.
 * The start moves along with every hold: otherwise a four-hour job that waited three days for a part would read as
 * nearly out of time the moment work resumed.
 */
export const clockOf = (t: OnTheClock, now?: number): Clock => resolveClock({ ...t, createdAt: new Date(t.clockFrom.getTime() + t.heldMs) }, now)
